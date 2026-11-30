import { MedusaError } from "@medusajs/framework/utils";
import { isAllDigital, isDigitalShippingMethod } from "@craftynp/types";
import type { OrderStatus } from "@craftynp/types";

export type CartForDigitalShipping = {
  items?:
    | ({
        product_id?: string | null;
        variant?: { product?: { id?: string | null } | null } | null;
      } | null)[]
    | null;
  shipping_methods?: ({ data?: unknown } | null)[] | null;
};

type ProductQuery = {
  graph: (config: {
    entity: "product";
    fields: string[];
    filters: { id: string[] };
  }) => Promise<{ data: unknown[] }>;
};

export async function assertDigitalShippingHonoured(
  cart: CartForDigitalShipping,
  query: ProductQuery,
): Promise<void> {
  const claimsNoShipping = (cart.shipping_methods ?? []).some((method) =>
    isDigitalShippingMethod(method?.data),
  );
  if (!claimsNoShipping) return;

  const productIds = (cart.items ?? []).map(
    (item) => item?.product_id ?? item?.variant?.product?.id ?? null,
  );
  const knownIds = [
    ...new Set(productIds.filter((id): id is string => id != null)),
  ];

  const { data } =
    knownIds.length > 0
      ? await query.graph({
          entity: "product",
          fields: ["id", "metadata"],
          filters: { id: knownIds },
        })
      : { data: [] };

  const byId = new Map(
    (data as { id: string; metadata?: Record<string, unknown> | null }[]).map(
      (product) => [product.id, product],
    ),
  );

  if (!isAllDigital(productIds.map((id) => (id ? byId.get(id) : null)))) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This order was quoted no shipping, but not every item is digital. Return to checkout for a fresh shipping quote.",
    );
  }
}

export function isDigitalOrder(order: {
  shipping_methods?: ({ data?: unknown } | null)[] | null;
}): boolean {
  return (order.shipping_methods ?? []).some((method) =>
    isDigitalShippingMethod(method?.data),
  );
}

export function digitalFulfilmentRefusal(input: {
  status: OrderStatus;
  hasShipment: boolean;
  isDigital: boolean;
}): string | null {
  if (!input.isDigital) {
    return "This order has items to post, so it needs a shipping label.";
  }
  if (
    input.hasShipment ||
    input.status === "shipped" ||
    input.status === "delivered"
  ) {
    return "This order has already been fulfilled.";
  }
  if (input.status !== "packing") {
    return `This order is ${input.status.replace(/_/g, " ")}. Mark it packing before marking it fulfilled.`;
  }
  return null;
}
