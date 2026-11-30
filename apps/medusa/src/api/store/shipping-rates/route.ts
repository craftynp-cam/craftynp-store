import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { isAllDigital } from "@craftynp/types";
import type { ShippingRateRequest } from "@craftynp/types";

import { SITE_CONTENT_MODULE } from "../../../modules/site-content";
import type SiteContentModuleService from "../../../modules/site-content/service";
import {
  digitalShippingRate,
  flatShippingRate,
  loadFlatShippingAmount,
} from "../../../lib/flat-shipping";
import { cartSignature, signShippingQuote } from "../../../lib/shipping-quote";

export async function POST(
  req: MedusaRequest<ShippingRateRequest>,
  res: MedusaResponse,
) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const siteContent =
    req.scope.resolve<SiteContentModuleService>(SITE_CONTENT_MODULE);

  const { destination, items } = req.validatedBody;
  const variantIds = items.map((item) => item.variantId);

  const { data: variants } = await query.graph({
    entity: "variant",
    fields: ["id", "product.metadata"],
    filters: { id: variantIds },
  });

  const rows = variants as {
    id: string;
    product?: { metadata?: Record<string, unknown> | null } | null;
  }[];
  const knownIds = new Set(rows.map((v) => v.id));
  const unknownVariantIds = variantIds.filter((id) => !knownIds.has(id));
  if (unknownVariantIds.length > 0) {
    return res.status(400).json({
      error: "unknown_variant",
      variantIds: unknownVariantIds,
    });
  }

  const productByVariant = new Map(rows.map((v) => [v.id, v.product]));
  const rate = isAllDigital(variantIds.map((id) => productByVariant.get(id)))
    ? digitalShippingRate()
    : flatShippingRate(await loadFlatShippingAmount(siteContent));

  const quoteToken = signShippingQuote(
    {
      rid: rate.rateId,
      amt: rate.amount,
      cur: rate.currencyCode,
      svc: rate.serviceCode,
      car: rate.carrierName,
      cs: cartSignature({
        items,
        postalCode: destination.postalCode,
        countryCode: destination.countryCode,
      }),
      exp: Date.now() + 30 * 60_000,
    },
    process.env.SHIPPING_QUOTE_SECRET as string,
  );

  return res.json({ rates: [{ ...rate, quoteToken }] });
}
