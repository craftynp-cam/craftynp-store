import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import type { CheckoutPrepareRequest } from "@craftynp/types";

import {
  cartSignature,
  signShippingQuote,
} from "../../../../lib/shipping-quote";
import { signTaxQuote, taxSignature } from "../../../../lib/tax-quote";
import { priceSignature, signPriceQuote } from "../../../../lib/price-quote";
import type { ArtworkAssetRow } from "../../../../modules/artwork/service";

const mockCreateCartRun = jest.fn();
const mockUpdateCartRun = jest.fn();
const mockAddShippingMethodRun = jest.fn();
const mockCreatePaymentCollectionRun = jest.fn();
const mockCreatePaymentSessionsRun = jest.fn();

jest.mock("@medusajs/medusa/core-flows", () => ({
  createCartWorkflow: () => ({ run: mockCreateCartRun }),
  updateCartWorkflow: () => ({ run: mockUpdateCartRun }),
  addShippingMethodToCartWorkflow: () => ({ run: mockAddShippingMethodRun }),
  createPaymentCollectionForCartWorkflow: () => ({
    run: mockCreatePaymentCollectionRun,
  }),
  createPaymentSessionsWorkflow: () => ({ run: mockCreatePaymentSessionsRun }),
}));

import { DIGITAL_SHIPPING_SERVICE_CODE } from "@craftynp/types";

import { POST } from "./route";

const SHIPPING_SECRET = "shipping-secret";
const TAX_SECRET = "tax-secret";
const PRICE_SECRET = "price-secret";
const CART_ID = "cart_01";
const SHIPPING_AMOUNT = 8.45;

const ADDRESS = {
  firstName: "Ada",
  lastName: "Lovelace",
  phone: "5551234567",
  address1: "1 Analytical Way",
  address2: "",
  city: "Austin",
  state: "TX",
  postalCode: "78701",
  countryCode: "US",
};

const ITEMS = [{ variantId: "variant_01", quantity: 2 }];

const AREA_METADATA = {
  customizable: "true",
  customization_size: "optional",
  customization_size_min_inches: "2",
  customization_size_max_inches: "48",
  customization_size_rate_per_sq_inch: "0.055",
  customization_size_price_floor: "4",
};

const CONFIGURATOR_METADATA = {
  customizable: "true",
  customization_artwork: "optional",
  customization_text: "optional",
  customization_notes: "optional",
};

const DIMENSIONS = { widthInches: 8, heightInches: 10 };

function ledgerRow(overrides: Partial<ArtworkAssetRow> = {}): ArtworkAssetRow {
  return {
    id: "artasset_01",
    upload_id: "up_1",
    staging_key: "staging/up_1.png",
    file_name: "logo.png",
    mime_type: "image/png",
    size_bytes: 51_200,
    uploaded_at: new Date(),
    purged_at: null,
    purge_reason: null,
    width_px: 3000,
    height_px: 3000,
    inspected_at: new Date(),
    inspected_etag: '"etag-1"',
    claimed: false,
    ...overrides,
  };
}

// 1.15 * 0.055 * 80, with no tier in play since the mock prices every quantity
// the same.
const AREA_UNIT_PRICE = 5.06;

function priceQuoteToken(
  overrides: { quantity?: number; dimensions?: typeof DIMENSIONS } = {},
) {
  const dimensions = overrides.dimensions ?? DIMENSIONS;

  return signPriceQuote(
    {
      amt: AREA_UNIT_PRICE,
      cur: "usd",
      ps: priceSignature({
        variantId: "variant_01",
        quantity: overrides.quantity ?? 2,
        widthInches: dimensions.widthInches,
        heightInches: dimensions.heightInches,
      }),
      exp: Date.now() + 60_000,
    },
    PRICE_SECRET,
  );
}

function buildBody(
  overrides: Partial<CheckoutPrepareRequest> = {},
): CheckoutPrepareRequest {
  const quotedItems = (overrides.items ?? ITEMS).map(
    ({ variantId, quantity }) => ({ variantId, quantity }),
  );

  const shippingQuoteToken = signShippingQuote(
    {
      rid: "rate_01",
      amt: SHIPPING_AMOUNT,
      cur: "usd",
      svc: "usps_ground_advantage",
      car: "usps",
      cs: cartSignature({
        items: quotedItems,
        postalCode: ADDRESS.postalCode,
        countryCode: ADDRESS.countryCode,
      }),
      exp: Date.now() + 60_000,
    },
    SHIPPING_SECRET,
  );

  const taxQuoteToken = signTaxQuote(
    {
      cid: "taxcalc_01",
      amt: 1.23,
      cur: "usd",
      ts: taxSignature({
        items: quotedItems,
        postalCode: ADDRESS.postalCode,
        countryCode: ADDRESS.countryCode,
        state: ADDRESS.state,
        city: ADDRESS.city,
        shippingAmount: SHIPPING_AMOUNT,
      }),
      exp: Date.now() + 60_000,
    },
    TAX_SECRET,
  );

  return {
    email: "ada@example.com",
    shippingAddress: ADDRESS,
    billingAddress: ADDRESS,
    items: ITEMS,
    shippingRateId: "rate_01",
    shippingServiceCode: "usps_ground_advantage",
    shippingQuoteToken,
    taxQuoteToken,
    ...overrides,
  } as CheckoutPrepareRequest;
}

type PaymentSession = {
  id: string;
  provider_id: string;
  data: { client_secret: string };
};

type CartItemRow = {
  variant_id: string;
  quantity: number;
  unit_price?: number;
  is_custom_price?: boolean;
  metadata?: Record<string, unknown>;
};

type CartRow = {
  id: string;
  completed_at?: string | null;
  items?: CartItemRow[];
  currency_code: string;
  item_subtotal: number;
  shipping_subtotal: number;
  tax_total: number;
  total: number;
  shipping_methods?: { id: string; data?: Record<string, unknown> }[];
  payment_collection?: {
    id: string;
    amount: number;
    payment_sessions: PaymentSession[];
  } | null;
};

function cartRow(overrides: Partial<CartRow> = {}): CartRow {
  return {
    id: CART_ID,
    completed_at: null,
    // Matches ITEMS, because a cart this route created always does. Leave it
    // off and every reuse test silently exercises the fresh-cart branch.
    items: [{ variant_id: "variant_01", quantity: 2 }],
    currency_code: "usd",
    item_subtotal: 100,
    shipping_subtotal: SHIPPING_AMOUNT,
    tax_total: 1.23,
    total: 108.45,
    shipping_methods: [],
    payment_collection: null,
    ...overrides,
  };
}

type Harness = {
  req: MedusaRequest<CheckoutPrepareRequest>;
  res: MedusaResponse;
  json: jest.Mock;
  status: jest.Mock;
  listByStagingKeys: jest.Mock;
  graph: jest.Mock;
};

type OptionValueRow = {
  value: string;
  option: { title: string };
  metadata: Record<string, unknown>;
};

/**
 * Cart reads return `before` until a mutating workflow has run and `after`
 * once one has. That distinction is the whole point of this route's ordering:
 * `updateCartWorkflow`/`addShippingMethodToCartWorkflow` can move the total,
 * and Medusa responds by deleting the payment sessions — so a cart read taken
 * before them describes a payment session that no longer exists.
 */
function buildHarness(options: {
  body: CheckoutPrepareRequest;
  before?: CartRow | null;
  after?: CartRow;
  productMetadata?: Record<string, unknown>;
  optionValues?: OptionValueRow[];
  ledger?: ArtworkAssetRow[] | Error;
  pricingError?: Error;
  variants?: {
    id: string;
    metadata: Record<string, unknown>;
    profileId?: string | null;
  }[];
}): Harness {
  let mutated = false;
  const ledger = options.ledger ?? [ledgerRow()];
  const listByStagingKeys = jest.fn(async (keys: string[]) => {
    if (ledger instanceof Error) throw ledger;
    return ledger.filter((row) => keys.includes(row.staging_key));
  });
  const markMutated = async (result: unknown) => {
    mutated = true;
    return result;
  };

  mockCreateCartRun.mockImplementation(() =>
    markMutated({ result: { id: CART_ID } }),
  );
  mockUpdateCartRun.mockImplementation(() =>
    markMutated({ result: { id: CART_ID } }),
  );
  mockAddShippingMethodRun.mockImplementation(() =>
    markMutated({ result: {} }),
  );

  const graph = jest.fn(
    async ({ entity, context }: { entity: string; context?: unknown }) => {
      if (entity === "region") {
        return {
          data: [
            {
              id: "reg_01",
              currency_code: "usd",
              countries: [{ iso_2: "us" }],
            },
          ],
        };
      }
      if (entity === "shipping_option") {
        return { data: [{ id: "so_01", shipping_profile_id: "sp_default" }] };
      }
      if (entity === "variant") {
        if (context && options.pricingError) throw options.pricingError;
        if (options.variants) {
          return {
            data: options.variants.map((variant) => ({
              id: variant.id,
              product: {
                id: `prod_${variant.id}`,
                metadata: variant.metadata,
                product_options: [],
                shipping_profile:
                  variant.profileId === null
                    ? null
                    : { id: variant.profileId ?? "sp_default" },
              },
              options: [],
            })),
          };
        }
        return {
          data: [
            {
              id: "variant_01",
              product: {
                id: "prod_01",
                shipping_profile: { id: "sp_default" },
                metadata: options.productMetadata ?? AREA_METADATA,
                categories: [{ metadata: { artwork_min_dpi: "300" } }],
                product_options: (options.optionValues ?? []).map(
                  (optionValue) => ({
                    product_option: { title: optionValue.option.title },
                    values: [{ value: optionValue.value }],
                  }),
                ),
              },
              options: options.optionValues ?? [],
              calculated_price: {
                calculated_amount: 1.15,
                original_amount: 1.15,
                currency_code: "usd",
              },
            },
          ],
        };
      }
      if (!mutated) {
        return { data: options.before ? [options.before] : [] };
      }
      return { data: [options.after ?? cartRow()] };
    },
  );

  const json = jest.fn();
  const status = jest.fn(() => ({ json }));

  return {
    req: {
      validatedBody: options.body,
      scope: {
        resolve: (key: string) =>
          key === ContainerRegistrationKeys.QUERY
            ? { graph }
            : key === "artwork"
              ? { listByStagingKeys }
              : { error: jest.fn(), info: jest.fn(), warn: jest.fn() },
      },
    } as unknown as MedusaRequest<CheckoutPrepareRequest>,
    res: { json, status } as unknown as MedusaResponse,
    json,
    status,
    listByStagingKeys,
    graph,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env.SHIPPING_QUOTE_SECRET = SHIPPING_SECRET;
  process.env.TAX_QUOTE_SECRET = TAX_SECRET;
  process.env.PRICE_QUOTE_SECRET = PRICE_SECRET;

  mockCreatePaymentCollectionRun.mockResolvedValue({
    result: { id: "paycol_01" },
  });
  mockCreatePaymentSessionsRun.mockResolvedValue({
    result: { id: "payses_new", data: { client_secret: "pi_new_secret" } },
  });
});

describe("POST /store/checkout/prepare-cart area pricing", () => {
  const areaItems = [
    {
      variantId: "variant_01",
      quantity: 2,
      priceQuoteToken: priceQuoteToken(),
      customization: { dimensions: DIMENSIONS },
    },
  ];

  it("re-derives the area price and sets it on the line itself", async () => {
    const { req, res } = buildHarness({
      body: buildBody({ items: areaItems }),
      before: null,
    });

    await POST(req, res);

    const input = mockCreateCartRun.mock.calls[0]?.[0]?.input;
    expect(input.items[0]).toMatchObject({
      variant_id: "variant_01",
      quantity: 2,
      unit_price: AREA_UNIT_PRICE,
      metadata: expect.objectContaining({ dimensions: DIMENSIONS }),
    });
  });

  it("prices from the product, not from the amount the token carries", async () => {
    // A validly-signed token naming a penny. The signature only says which
    // line was quoted; the amount charged is the one re-derived here, so a
    // token minted against a rate the owner has since raised cannot hold.
    const stale = signPriceQuote(
      {
        amt: 0.01,
        cur: "usd",
        ps: priceSignature({
          variantId: "variant_01",
          quantity: 2,
          widthInches: DIMENSIONS.widthInches,
          heightInches: DIMENSIONS.heightInches,
        }),
        exp: Date.now() + 60_000,
      },
      PRICE_SECRET,
    );

    const { req, res } = buildHarness({
      body: buildBody({
        items: [{ ...areaItems[0]!, priceQuoteToken: stale }],
      }),
      before: null,
    });

    await POST(req, res);

    const input = mockCreateCartRun.mock.calls[0]?.[0]?.input;
    expect(input.items[0].unit_price).toBe(AREA_UNIT_PRICE);
  });

  it("leaves an ordinary line for Medusa to price, so its tier still applies", async () => {
    const { req, res } = buildHarness({ body: buildBody(), before: null });

    await POST(req, res);

    const input = mockCreateCartRun.mock.calls[0]?.[0]?.input;
    expect(input.items[0]).not.toHaveProperty("unit_price");
  });

  it("refuses a quote replayed against a different quantity", async () => {
    const { req, res, status, json } = buildHarness({
      body: buildBody({
        items: [
          {
            ...areaItems[0]!,
            priceQuoteToken: priceQuoteToken({ quantity: 99 }),
          },
        ],
      }),
      before: null,
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ error: "invalid_price_quote" }),
    );
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("refuses a quote for a smaller size than the one the line records", async () => {
    const quoted = { widthInches: 2, heightInches: 2 };
    const { req, res, status, json } = buildHarness({
      body: buildBody({
        items: [
          {
            variantId: "variant_01",
            quantity: 2,
            dimensions: quoted,
            priceQuoteToken: priceQuoteToken({ dimensions: quoted }),
            customization: {
              dimensions: { widthInches: 40, heightInches: 40 },
            },
          },
        ] as unknown as CheckoutPrepareRequest["items"],
      }),
      before: null,
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      error: "invalid_price_quote",
      reason: "line_mismatch",
      line: 0,
      lines: [
        { error: "invalid_price_quote", reason: "line_mismatch", line: 0 },
      ],
      message: "invalid_price_quote:line_mismatch@0",
    });
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("refuses a recorded size that carries no quote at all", async () => {
    const { req, res, status, json } = buildHarness({
      body: buildBody({
        items: [
          {
            variantId: "variant_01",
            quantity: 2,
            customization: {
              dimensions: { widthInches: 40, heightInches: 40 },
            },
          },
        ],
      }),
      before: null,
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      error: "invalid_price_quote",
      reason: "missing",
      line: 0,
      lines: [{ error: "invalid_price_quote", reason: "missing", line: 0 }],
      message: "invalid_price_quote:missing@0",
    });
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("names the line whose quote has expired, past a line that needs none", async () => {
    const expired = signPriceQuote(
      {
        amt: AREA_UNIT_PRICE,
        cur: "usd",
        ps: priceSignature({
          variantId: "variant_01",
          quantity: 2,
          widthInches: DIMENSIONS.widthInches,
          heightInches: DIMENSIONS.heightInches,
        }),
        exp: Date.now() - 1,
      },
      PRICE_SECRET,
    );
    const { req, res, status, json } = buildHarness({
      body: buildBody({
        items: [
          { variantId: "variant_01", quantity: 2 },
          { ...areaItems[0]!, priceQuoteToken: expired },
        ],
      }),
      before: null,
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: "invalid_price_quote",
        reason: "expired",
        line: 1,
        message: "invalid_price_quote:expired@1",
      }),
    );
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("answers 502 when pricing throws and no line was refused", async () => {
    const { req, res, status, json } = buildHarness({
      body: buildBody({ items: areaItems }),
      before: null,
      pricingError: new Error("connection refused"),
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(502);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "pricing_failed" }),
    );
  });

  it("still checks a later line's token after an earlier line's pricing throws", async () => {
    const { req, res, status, json } = buildHarness({
      body: buildBody({
        items: [
          areaItems[0]!,
          { ...areaItems[0]!, priceQuoteToken: undefined },
        ],
      }),
      before: null,
      pricingError: new Error("connection refused"),
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: "invalid_price_quote",
        reason: "missing",
        line: 1,
        message: "invalid_price_quote:missing@1",
      }),
    );
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("refuses dimensions outside the product's own bounds", async () => {
    const outOfBounds = { widthInches: 8, heightInches: 500 };
    const { req, res, status, json } = buildHarness({
      body: buildBody({
        items: [
          {
            variantId: "variant_01",
            quantity: 2,
            priceQuoteToken: priceQuoteToken({ dimensions: outOfBounds }),
            customization: { dimensions: outOfBounds },
          },
        ],
      }),
      before: null,
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ error: "invalid_customization" }),
    );
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });
});

describe("POST /store/checkout/prepare-cart", () => {
  it("mints a fresh payment session when the cart update cancelled the old one", async () => {
    // Medusa's refreshPaymentCollectionForCartWorkflow deletes the payment
    // sessions — cancelling their Stripe PaymentIntents — whenever the cart
    // total moves. Returning the pre-update snapshot's client secret hands the
    // storefront an intent in a terminal state, which Stripe.js refuses to
    // initialize Elements against.
    const { req, res, json } = buildHarness({
      body: buildBody({ cartId: CART_ID }),
      before: cartRow({
        payment_collection: {
          id: "paycol_01",
          amount: 108.45,
          payment_sessions: [
            {
              id: "payses_cancelled",
              provider_id: "pp_stripe_stripe",
              data: { client_secret: "pi_cancelled_secret" },
            },
          ],
        },
      }),
      after: cartRow({
        total: 112.9,
        payment_collection: {
          id: "paycol_01",
          amount: 112.9,
          payment_sessions: [],
        },
      }),
    });

    await POST(req, res);

    expect(mockCreatePaymentSessionsRun).toHaveBeenCalledTimes(1);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ clientSecret: "pi_new_secret" }),
    );
  });

  it("replaces a session whose collection amount no longer matches the cart total", async () => {
    const staleCollection = {
      id: "paycol_01",
      amount: 108.45,
      payment_sessions: [
        {
          id: "payses_stale",
          provider_id: "pp_stripe_stripe",
          data: { client_secret: "pi_stale_secret" },
        },
      ],
    };

    const { req, res, json } = buildHarness({
      body: buildBody({ cartId: CART_ID }),
      before: cartRow({ payment_collection: staleCollection }),
      after: cartRow({ total: 112.9, payment_collection: staleCollection }),
    });

    await POST(req, res);

    expect(mockCreatePaymentSessionsRun).toHaveBeenCalledTimes(1);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ clientSecret: "pi_new_secret" }),
    );
  });

  it("reuses a live session when the total is unchanged", async () => {
    const liveCollection = {
      id: "paycol_01",
      amount: 108.45,
      payment_sessions: [
        {
          id: "payses_live",
          provider_id: "pp_stripe_stripe",
          data: { client_secret: "pi_live_secret" },
        },
      ],
    };

    const { req, res, json } = buildHarness({
      body: buildBody({ cartId: CART_ID }),
      before: cartRow({ payment_collection: liveCollection }),
      after: cartRow({ payment_collection: liveCollection }),
    });

    await POST(req, res);

    expect(mockCreatePaymentSessionsRun).not.toHaveBeenCalled();
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ clientSecret: "pi_live_secret" }),
    );
  });

  it("re-attaches the shipping method with the request's own quote token", async () => {
    const body = buildBody({ cartId: CART_ID });
    // The cart already carries a method from the previous address, signed with
    // the previous quote token — it must not be left in place.
    const { req, res } = buildHarness({
      body,
      before: cartRow({ shipping_methods: [{ id: "sm_previous" }] }),
      after: cartRow({ shipping_methods: [{ id: "sm_fresh" }] }),
    });

    await POST(req, res);

    expect(mockAddShippingMethodRun).toHaveBeenCalledTimes(1);
    expect(mockAddShippingMethodRun).toHaveBeenCalledWith({
      input: {
        cart_id: CART_ID,
        options: [
          {
            id: "so_01",
            data: {
              rateId: "rate_01",
              serviceCode: "usps_ground_advantage",
              quoteToken: body.shippingQuoteToken,
              amount: SHIPPING_AMOUNT,
            },
          },
        ],
      },
    });
  });

  it("reuses the cart while only the address has changed", async () => {
    // This is what reuse is for: an address edit keeps the shopper's
    // PaymentIntent alive rather than minting a new one on every keystroke.
    const { req, res } = buildHarness({
      body: buildBody({ cartId: CART_ID }),
      before: cartRow(),
    });

    await POST(req, res);

    expect(mockUpdateCartRun).toHaveBeenCalled();
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("starts a fresh cart when the line items no longer match", async () => {
    // updateCartWorkflow cannot change line items, so reusing here would
    // prepare — and charge — the configuration the cart was created with.
    const { req, res } = buildHarness({
      body: buildBody({ cartId: CART_ID }),
      before: cartRow({
        items: [{ variant_id: "variant_01", quantity: 5 }],
      }),
    });

    await POST(req, res);

    expect(mockCreateCartRun).toHaveBeenCalled();
    expect(mockUpdateCartRun).not.toHaveBeenCalled();
  });

  it("starts a fresh cart when only the custom size changed", async () => {
    // Every custom size shares one variant, so the variant and quantity are
    // unchanged and the dimensions are the only thing that says otherwise.
    const areaItem = {
      variantId: "variant_01",
      quantity: 2,
      priceQuoteToken: priceQuoteToken(),
      customization: { dimensions: DIMENSIONS },
    };
    const previousSize = { widthInches: 12, heightInches: 16 };

    const { req, res } = buildHarness({
      body: buildBody({ cartId: CART_ID, items: [areaItem] }),
      before: cartRow({
        items: [
          {
            variant_id: "variant_01",
            quantity: 2,
            unit_price: AREA_UNIT_PRICE,
            is_custom_price: true,
            metadata: {
              dimensions: previousSize,
              customization: { dimensions: previousSize },
            },
          },
        ],
      }),
    });

    await POST(req, res);

    expect(mockCreateCartRun).toHaveBeenCalled();
    expect(mockUpdateCartRun).not.toHaveBeenCalled();
  });

  it("reuses a cart whose area-priced line is unchanged", async () => {
    const areaItem = {
      variantId: "variant_01",
      quantity: 2,
      priceQuoteToken: priceQuoteToken(),
      customization: { dimensions: DIMENSIONS },
    };

    const { req, res } = buildHarness({
      body: buildBody({ cartId: CART_ID, items: [areaItem] }),
      before: cartRow({
        items: [
          {
            variant_id: "variant_01",
            quantity: 2,
            unit_price: AREA_UNIT_PRICE,
            is_custom_price: true,
            metadata: {
              dimensions: DIMENSIONS,
              customization: { dimensions: DIMENSIONS },
            },
          },
        ],
      }),
    });

    await POST(req, res);

    expect(mockUpdateCartRun).toHaveBeenCalled();
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("starts a fresh cart when the owner has changed the rate since", async () => {
    // Same variant, quantity and size, but the price this backend now derives
    // differs from the one frozen on the line — so the cart is out of date.
    const areaItem = {
      variantId: "variant_01",
      quantity: 2,
      priceQuoteToken: priceQuoteToken(),
      customization: { dimensions: DIMENSIONS },
    };

    const { req, res } = buildHarness({
      body: buildBody({ cartId: CART_ID, items: [areaItem] }),
      before: cartRow({
        items: [
          {
            variant_id: "variant_01",
            quantity: 2,
            unit_price: 1.23,
            is_custom_price: true,
            metadata: {
              dimensions: DIMENSIONS,
              customization: { dimensions: DIMENSIONS },
            },
          },
        ],
      }),
    });

    await POST(req, res);

    expect(mockCreateCartRun).toHaveBeenCalled();
    expect(mockUpdateCartRun).not.toHaveBeenCalled();
  });

  it("starts a fresh cart when the draft's cart was already completed", async () => {
    // The storefront only clears its stored cartId once /checkout/complete
    // returns, so an order placed by the AC9 webhook after that call failed
    // leaves a completed cart id in the draft. Rejecting it would wedge the
    // shopper out of checkout behind a Try again button that re-sends the
    // same dead id.
    const { req, res, json } = buildHarness({
      body: buildBody({ cartId: CART_ID }),
      before: cartRow({ completed_at: "2026-07-30T00:00:00.000Z" }),
    });

    await POST(req, res);

    expect(mockUpdateCartRun).not.toHaveBeenCalled();
    expect(mockCreateCartRun).toHaveBeenCalledTimes(1);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ cartId: CART_ID }),
    );
  });

  it("starts a fresh cart when the draft's cart no longer exists", async () => {
    const { req, res, json } = buildHarness({
      body: buildBody({ cartId: CART_ID }),
      before: null,
    });

    await POST(req, res);

    expect(mockUpdateCartRun).not.toHaveBeenCalled();
    expect(mockCreateCartRun).toHaveBeenCalledTimes(1);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ cartId: CART_ID }),
    );
  });

  it("creates a cart, collection and session on a first prepare", async () => {
    const { req, res, json } = buildHarness({ body: buildBody() });

    await POST(req, res);

    expect(mockCreateCartRun).toHaveBeenCalledTimes(1);
    expect(mockUpdateCartRun).not.toHaveBeenCalled();
    expect(mockCreatePaymentCollectionRun).toHaveBeenCalledTimes(1);
    expect(mockCreatePaymentSessionsRun).toHaveBeenCalledWith({
      input: {
        payment_collection_id: "paycol_01",
        provider_id: "pp_stripe_stripe",
      },
    });
    expect(json).toHaveBeenCalledWith({
      cartId: CART_ID,
      clientSecret: "pi_new_secret",
      totals: {
        subtotal: 100,
        shipping: SHIPPING_AMOUNT,
        tax: 1.23,
        total: 108.45,
        currencyCode: "usd",
      },
    });
  });

  it("rejects a tampered shipping quote before touching any workflow", async () => {
    const { req, res, status, json } = buildHarness({
      body: buildBody({ shippingQuoteToken: "not.a.token" }),
      before: cartRow(),
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ error: "invalid_shipping_quote" }),
    );
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });
});

describe("POST /store/checkout/prepare-cart customization", () => {
  const ARTWORK = {
    storageKey: "staging/up_1.png",
    fileName: "logo.png",
    mimeType: "image/png" as const,
    sizeBytes: 51_200,
    widthPx: 3000,
    heightPx: 3000,
  };

  const PRESET_SIZE = [
    {
      value: "8 × 10",
      option: { title: "Size" },
      metadata: { width_inches: "8", height_inches: "10" },
    },
  ];

  function customizedItems(
    customization: Record<string, unknown>,
  ): CheckoutPrepareRequest["items"] {
    return [
      {
        variantId: "variant_01",
        quantity: 2,
        customization,
      },
    ] as CheckoutPrepareRequest["items"];
  }

  it("stores the validated customization, with the artwork facts the ledger recorded", async () => {
    const { req, res } = buildHarness({
      body: buildBody({
        items: customizedItems({
          artwork: {
            ...ARTWORK,
            fileName: "forged.svg",
            mimeType: "image/svg+xml",
            sizeBytes: 1,
            widthPx: null,
            heightPx: null,
          },
          customText: { value: "  Ellie  " },
          orderNotes: "Matte finish",
        }),
      }),
      before: null,
      productMetadata: CONFIGURATOR_METADATA,
      optionValues: PRESET_SIZE,
    });

    await POST(req, res);

    const input = mockCreateCartRun.mock.calls[0]?.[0]?.input;
    expect(input.items[0].metadata.customization).toEqual({
      artwork: ARTWORK,
      customText: { value: "Ellie" },
      orderNotes: "Matte finish",
    });
  });

  it("stores the detail rows and flag it derives, not the ones the request names (AC4)", async () => {
    const { req, res } = buildHarness({
      body: buildBody({
        items: [
          {
            variantId: "variant_01",
            quantity: 2,
            isCustomizable: false,
            details: [{ label: "Custom text", value: "Something else" }],
            customization: { customText: { value: "  Ellie  " } },
          },
        ] as unknown as CheckoutPrepareRequest["items"],
      }),
      before: null,
      productMetadata: CONFIGURATOR_METADATA,
      optionValues: PRESET_SIZE,
    });

    await POST(req, res);

    const input = mockCreateCartRun.mock.calls[0]?.[0]?.input;
    expect(input.items[0].metadata).toEqual({
      isCustomizable: true,
      details: [
        { label: "Size", value: "8 × 10" },
        { label: "Custom text", value: "Ellie" },
      ],
      customization: { customText: { value: "Ellie" } },
    });
  });

  it("refuses an artwork key the upload ledger has no row for", async () => {
    const { req, res, status, json } = buildHarness({
      body: buildBody({
        items: customizedItems({
          artwork: { ...ARTWORK, storageKey: "staging/made-up.png" },
        }),
      }),
      before: null,
      productMetadata: CONFIGURATOR_METADATA,
      optionValues: PRESET_SIZE,
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      error: "invalid_customization",
      reason: "artwork_not_found",
      line: 0,
      lines: [
        {
          error: "invalid_customization",
          reason: "artwork_not_found",
          line: 0,
        },
      ],
      message: "invalid_customization:artwork_not_found@0",
    });
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("names the second line when only it is refused", async () => {
    const { req, res, status, json } = buildHarness({
      body: buildBody({
        items: [
          ...customizedItems({ artwork: ARTWORK }),
          ...customizedItems({
            artwork: { ...ARTWORK, storageKey: "staging/made-up.png" },
          }),
        ],
      }),
      before: null,
      productMetadata: CONFIGURATOR_METADATA,
      optionValues: PRESET_SIZE,
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      error: "invalid_customization",
      reason: "artwork_not_found",
      line: 1,
      lines: [
        {
          error: "invalid_customization",
          reason: "artwork_not_found",
          line: 1,
        },
      ],
      message: "invalid_customization:artwork_not_found@1",
    });
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("lists every refused line in one answer, before reading or writing any cart", async () => {
    const { req, res, status, json, graph } = buildHarness({
      body: buildBody({
        cartId: CART_ID,
        items: [
          ...customizedItems({
            artwork: { ...ARTWORK, storageKey: "staging/made-up.png" },
          }),
          ...customizedItems({ dimensions: DIMENSIONS }),
        ],
      }),
      before: cartRow(),
      productMetadata: { ...AREA_METADATA, customization_artwork: "optional" },
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      error: "invalid_customization",
      reason: "artwork_not_found",
      line: 0,
      lines: [
        {
          error: "invalid_customization",
          reason: "artwork_not_found",
          line: 0,
        },
        { error: "invalid_price_quote", reason: "missing", line: 1 },
      ],
      message:
        "invalid_customization:artwork_not_found@0,invalid_price_quote:missing@1",
    });
    expect(graph).not.toHaveBeenCalledWith(
      expect.objectContaining({ entity: "cart" }),
    );
    expect(mockCreateCartRun).not.toHaveBeenCalled();
    expect(mockUpdateCartRun).not.toHaveBeenCalled();
  });

  it("still answers the refused line when a later line's pricing throws", async () => {
    const { req, res, status, json } = buildHarness({
      body: buildBody({
        items: [
          ...customizedItems({
            artwork: { ...ARTWORK, storageKey: "staging/made-up.png" },
          }),
          {
            variantId: "variant_01",
            quantity: 2,
            priceQuoteToken: priceQuoteToken(),
            customization: { dimensions: DIMENSIONS },
          },
        ],
      }),
      before: null,
      productMetadata: { ...AREA_METADATA, customization_artwork: "optional" },
      pricingError: new Error("connection refused"),
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: "invalid_customization",
        reason: "artwork_not_found",
        line: 0,
        message: "invalid_customization:artwork_not_found@0",
      }),
    );
  });

  it("holds a file claimed as SVG to the pixels the ledger measured on its PNG", async () => {
    const { req, res, status, json } = buildHarness({
      body: buildBody({
        items: customizedItems({
          artwork: {
            ...ARTWORK,
            mimeType: "image/svg+xml",
            widthPx: null,
            heightPx: null,
          },
        }),
      }),
      before: null,
      productMetadata: CONFIGURATOR_METADATA,
      optionValues: PRESET_SIZE,
      ledger: [ledgerRow({ width_px: 300, height_px: 300 })],
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: "invalid_customization",
        message: expect.stringContaining("300 DPI"),
      }),
    );
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("refuses a Custom-variant line that names no size, before any cart exists", async () => {
    const { req, res, status, json } = buildHarness({
      body: buildBody({ items: ITEMS }),
      before: null,
      productMetadata: {
        ...AREA_METADATA,
        customization_size_option: "Size",
        customization_size_option_value: "Custom",
      },
      optionValues: [
        { value: "Custom", option: { title: "Size" }, metadata: {} },
      ],
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      error: "invalid_customization",
      reason: "missing_required",
      line: 0,
      lines: [
        {
          error: "invalid_customization",
          reason: "missing_required",
          input: "dimensions",
          line: 0,
        },
      ],
      message: "invalid_customization:missing_required:dimensions@0",
    });
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("refuses artwork too coarse for the size the option value names", async () => {
    const { req, res, status, json } = buildHarness({
      body: buildBody({
        items: customizedItems({
          artwork: { ...ARTWORK, widthPx: 99_999, heightPx: 99_999 },
        }),
      }),
      before: null,
      productMetadata: CONFIGURATOR_METADATA,
      optionValues: PRESET_SIZE,
      ledger: [ledgerRow({ width_px: 300, height_px: 300 })],
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: "invalid_customization",
        message: expect.stringContaining("300 DPI"),
      }),
    );
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("accepts the same artwork once the preset size is small enough to print it", async () => {
    const { req, res } = buildHarness({
      body: buildBody({
        items: customizedItems({
          artwork: { ...ARTWORK, widthPx: 300, heightPx: 300 },
        }),
      }),
      before: null,
      ledger: [ledgerRow({ width_px: 300, height_px: 300 })],
      productMetadata: CONFIGURATOR_METADATA,
      optionValues: [
        {
          value: "1 × 1",
          option: { title: "Size" },
          metadata: { width_inches: "1", height_inches: "1" },
        },
      ],
    });

    await POST(req, res);

    expect(mockCreateCartRun).toHaveBeenCalled();
  });

  it("starts a fresh cart when only the artwork changed", async () => {
    const { req, res } = buildHarness({
      body: buildBody({
        cartId: CART_ID,
        items: customizedItems({ artwork: ARTWORK }),
      }),
      before: cartRow({
        items: [
          {
            variant_id: "variant_01",
            quantity: 2,
            metadata: {
              customization: {
                artwork: { ...ARTWORK, storageKey: "staging/up_2.png" },
              },
            },
          },
        ],
      }),
      productMetadata: CONFIGURATOR_METADATA,
      optionValues: PRESET_SIZE,
    });

    await POST(req, res);

    expect(mockCreateCartRun).toHaveBeenCalled();
    expect(mockUpdateCartRun).not.toHaveBeenCalled();
  });

  it("reuses the cart when the artwork is unchanged", async () => {
    const { req, res } = buildHarness({
      body: buildBody({
        cartId: CART_ID,
        items: customizedItems({ artwork: ARTWORK }),
      }),
      before: cartRow({
        items: [
          {
            variant_id: "variant_01",
            quantity: 2,
            metadata: { customization: { artwork: ARTWORK } },
          },
        ],
      }),
      productMetadata: CONFIGURATOR_METADATA,
      optionValues: PRESET_SIZE,
    });

    await POST(req, res);

    expect(mockUpdateCartRun).toHaveBeenCalled();
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("answers 502 when the upload ledger cannot be read, before any cart exists", async () => {
    const { req, res, status, json } = buildHarness({
      body: buildBody({ items: customizedItems({ artwork: ARTWORK }) }),
      before: null,
      productMetadata: CONFIGURATOR_METADATA,
      optionValues: PRESET_SIZE,
      ledger: new Error("connection refused"),
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(502);
    expect(json).toHaveBeenCalledWith({
      error: "checkout_unavailable",
      reason: "misconfigured",
      message: "checkout_unavailable:misconfigured",
    });
    expect(mockCreateCartRun).not.toHaveBeenCalled();
  });

  it("lets two lines of one request share an upload, each keeping its own text", async () => {
    const forged = {
      ...ARTWORK,
      fileName: "forged.svg",
      mimeType: "image/svg+xml" as const,
      sizeBytes: 1,
      widthPx: null,
      heightPx: null,
    };
    const { req, res, listByStagingKeys } = buildHarness({
      body: buildBody({
        items: [
          {
            variantId: "variant_01",
            quantity: 2,
            customization: { artwork: forged, customText: { value: "Ellie" } },
          },
          {
            variantId: "variant_01",
            quantity: 1,
            customization: { artwork: forged, customText: { value: "Max" } },
          },
        ],
      }),
      before: null,
      productMetadata: CONFIGURATOR_METADATA,
      optionValues: PRESET_SIZE,
    });

    await POST(req, res);

    expect(listByStagingKeys).toHaveBeenCalledWith([ARTWORK.storageKey]);
    expect(mockCreateCartRun).toHaveBeenCalledTimes(1);

    const input = mockCreateCartRun.mock.calls[0]?.[0]?.input;
    expect(input.items[0].metadata.customization).toEqual({
      artwork: ARTWORK,
      customText: { value: "Ellie" },
    });
    expect(input.items[1].metadata.customization).toEqual({
      artwork: ARTWORK,
      customText: { value: "Max" },
    });
  });
});

describe("POST /store/checkout/prepare-cart digital items", () => {
  const DIGITAL = { digital: "true" };
  const PHYSICAL = {};

  function noShippingBody(
    items: { variantId: string; quantity: number }[],
    serviceCode = DIGITAL_SHIPPING_SERVICE_CODE,
  ) {
    const shippingQuoteToken = signShippingQuote(
      {
        rid: DIGITAL_SHIPPING_SERVICE_CODE,
        amt: 0,
        cur: "usd",
        svc: DIGITAL_SHIPPING_SERVICE_CODE,
        car: "No shipping",
        cs: cartSignature({
          items,
          postalCode: ADDRESS.postalCode,
          countryCode: ADDRESS.countryCode,
        }),
        exp: Date.now() + 60_000,
      },
      SHIPPING_SECRET,
    );
    const taxQuoteToken = signTaxQuote(
      {
        cid: "taxcalc_01",
        amt: 0.5,
        cur: "usd",
        ts: taxSignature({
          items,
          postalCode: ADDRESS.postalCode,
          countryCode: ADDRESS.countryCode,
          state: ADDRESS.state,
          city: ADDRESS.city,
          shippingAmount: 0,
        }),
        exp: Date.now() + 60_000,
      },
      TAX_SECRET,
    );

    return buildBody({
      items,
      shippingRateId: DIGITAL_SHIPPING_SERVICE_CODE,
      shippingServiceCode: serviceCode,
      shippingQuoteToken,
      taxQuoteToken,
    });
  }

  it("attaches the no-shipping quote at no charge when every item is digital", async () => {
    const items = [
      { variantId: "variant_pdf", quantity: 1 },
      { variantId: "variant_svg", quantity: 1 },
    ];
    const body = noShippingBody(items);
    const { req, res, status } = buildHarness({
      body,
      before: null,
      variants: [
        { id: "variant_pdf", metadata: DIGITAL },
        { id: "variant_svg", metadata: DIGITAL },
      ],
    });

    await POST(req, res);

    expect(status).not.toHaveBeenCalled();
    expect(mockAddShippingMethodRun).toHaveBeenCalledWith({
      input: {
        cart_id: CART_ID,
        options: [
          {
            id: "so_01",
            data: {
              rateId: DIGITAL_SHIPPING_SERVICE_CODE,
              serviceCode: DIGITAL_SHIPPING_SERVICE_CODE,
              quoteToken: body.shippingQuoteToken,
              amount: 0,
            },
          },
        ],
      },
    });
  });

  it("refuses a no-shipping quote once one of its products is no longer digital", async () => {
    const items = [
      { variantId: "variant_pdf", quantity: 1 },
      { variantId: "variant_mug", quantity: 1 },
    ];
    const { req, res, status, json } = buildHarness({
      body: noShippingBody(items),
      before: null,
      variants: [
        { id: "variant_pdf", metadata: DIGITAL },
        { id: "variant_mug", metadata: PHYSICAL },
      ],
    });

    await POST(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: "invalid_shipping_quote",
        reason: "not_digital",
        message: "invalid_shipping_quote:not_digital",
      }),
    );
    expect(mockCreateCartRun).not.toHaveBeenCalled();
    expect(mockAddShippingMethodRun).not.toHaveBeenCalled();
  });

  it("records the signed service, not the one the request names", async () => {
    const body = buildBody({
      shippingServiceCode: DIGITAL_SHIPPING_SERVICE_CODE,
    });
    const { req, res } = buildHarness({
      body,
      before: null,
      variants: [{ id: "variant_01", metadata: PHYSICAL }],
    });

    await POST(req, res);

    const data =
      mockAddShippingMethodRun.mock.calls[0]?.[0]?.input.options[0].data;
    expect(data).toMatchObject({
      serviceCode: "usps_ground_advantage",
      amount: SHIPPING_AMOUNT,
    });
  });

  describe("reusing a cart already on the no-shipping method", () => {
    const items = [{ variantId: "variant_pdf", quantity: 1 }];

    function storedNoShipping(overrides: {
      postalCode?: string;
      exp?: number;
    }) {
      return {
        id: "sm_previous",
        data: {
          rateId: DIGITAL_SHIPPING_SERVICE_CODE,
          serviceCode: DIGITAL_SHIPPING_SERVICE_CODE,
          amount: 0,
          quoteToken: signShippingQuote(
            {
              rid: DIGITAL_SHIPPING_SERVICE_CODE,
              amt: 0,
              cur: "usd",
              svc: DIGITAL_SHIPPING_SERVICE_CODE,
              car: "No shipping",
              cs: cartSignature({
                items,
                postalCode: overrides.postalCode ?? ADDRESS.postalCode,
                countryCode: ADDRESS.countryCode,
              }),
              exp: overrides.exp ?? Date.now() + 60_000,
            },
            SHIPPING_SECRET,
          ),
        },
      };
    }

    function run(storedMethod: ReturnType<typeof storedNoShipping>) {
      return buildHarness({
        body: { ...noShippingBody(items), cartId: CART_ID },
        before: cartRow({
          items: [{ variant_id: "variant_pdf", quantity: 1 }],
          shipping_methods: [storedMethod],
        }),
        variants: [{ id: "variant_pdf", metadata: DIGITAL }],
      });
    }

    it("keeps the cart while its stored quote still holds", async () => {
      const { req, res } = run(storedNoShipping({}));

      await POST(req, res);

      expect(mockUpdateCartRun).toHaveBeenCalledTimes(1);
      expect(mockCreateCartRun).not.toHaveBeenCalled();
    });

    it("starts a fresh cart once the stored quote has expired", async () => {
      const { req, res } = run(storedNoShipping({ exp: Date.now() - 1 }));

      await POST(req, res);

      expect(mockCreateCartRun).toHaveBeenCalledTimes(1);
      expect(mockUpdateCartRun).not.toHaveBeenCalled();
    });

    it("starts a fresh cart once the postal code has changed", async () => {
      const { req, res } = run(storedNoShipping({ postalCode: "10001" }));

      await POST(req, res);

      expect(mockCreateCartRun).toHaveBeenCalledTimes(1);
      expect(mockUpdateCartRun).not.toHaveBeenCalled();
    });
  });

  describe("a product outside the flat-rate option's shipping profile", () => {
    it("names a digital line whose product has no shipping profile", async () => {
      const items = [{ variantId: "variant_pdf", quantity: 1 }];
      const { req, res, status, json } = buildHarness({
        body: noShippingBody(items),
        before: null,
        variants: [{ id: "variant_pdf", metadata: DIGITAL, profileId: null }],
      });

      await POST(req, res);

      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "unshippable",
          reason: "shipping_profile",
          line: 0,
          message: "unshippable:shipping_profile@0",
        }),
      );
      expect(mockCreateCartRun).not.toHaveBeenCalled();
      expect(mockAddShippingMethodRun).not.toHaveBeenCalled();
    });

    it("names a line whose product sits in another shipping profile", async () => {
      const items = [
        { variantId: "variant_mug", quantity: 1 },
        { variantId: "variant_poster", quantity: 1 },
      ];
      const { req, res, status, json } = buildHarness({
        body: buildBody({ items }),
        before: null,
        variants: [
          { id: "variant_mug", metadata: PHYSICAL },
          {
            id: "variant_poster",
            metadata: PHYSICAL,
            profileId: "sp_oversize",
          },
        ],
      });

      await POST(req, res);

      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "unshippable",
          lines: [
            { error: "unshippable", reason: "shipping_profile", line: 1 },
          ],
        }),
      );
      expect(mockCreateCartRun).not.toHaveBeenCalled();
    });

    it("leaves a flat-rate line with no shipping profile to Medusa", async () => {
      const { req, res, status } = buildHarness({
        body: buildBody(),
        before: null,
        variants: [{ id: "variant_01", metadata: PHYSICAL, profileId: null }],
      });

      await POST(req, res);

      expect(status).not.toHaveBeenCalled();
      expect(mockCreateCartRun).toHaveBeenCalledTimes(1);
    });
  });
});
