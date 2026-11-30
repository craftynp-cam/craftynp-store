import { DIGITAL_SHIPPING_SERVICE_CODE } from "@craftynp/types";

import {
  cartSignature,
  verifyShippingQuote,
} from "../../../lib/shipping-quote";
import { POST } from "./route";

const SECRET = "test-shipping-secret";

const destination = {
  countryCode: "us",
  postalCode: "78756",
  city: "Austin",
  state: "TX",
};
const items = [{ variantId: "variant_1", quantity: 2 }];

type Variant = { id: string; product?: { metadata: Record<string, unknown> } };

const DIGITAL = { metadata: { digital: "true" } };
const PHYSICAL = { metadata: {} };

function run(
  storedFlatRate: string | null,
  knownVariants: Variant[] = [{ id: "variant_1", product: PHYSICAL }],
  requestItems: unknown[] = items,
) {
  const graph = jest.fn(async () => ({ data: knownVariants }));
  const listSiteContentEntries = jest.fn(async () =>
    storedFlatRate == null
      ? []
      : [{ key: "shipping_flat_rate", value: storedFlatRate }],
  );
  const req = {
    validatedBody: { destination, items: requestItems },
    scope: {
      resolve: (key: string) =>
        key === "siteContent" ? { listSiteContentEntries } : { graph },
    },
  } as never;
  const json = jest.fn();
  const res = { json, status: jest.fn(() => ({ json })) };

  return POST(req, res as never).then(() => ({ json, res, graph }));
}

type RateBody = {
  rates: {
    amount: number;
    serviceCode: string;
    serviceName: string;
    quoteToken: string;
  }[];
};

function ratesFrom(json: jest.Mock): RateBody["rates"] {
  return (json.mock.calls[0] as [RateBody])[0].rates;
}

function signedFor(
  token: string,
  quoted: { variantId: string; quantity: number }[],
) {
  return verifyShippingQuote(token, SECRET, {
    cartSignature: cartSignature({
      items: quoted,
      postalCode: destination.postalCode,
      countryCode: destination.countryCode,
    }),
  });
}

describe("POST /store/shipping-rates", () => {
  const originalSecret = process.env.SHIPPING_QUOTE_SECRET;

  beforeEach(() => {
    process.env.SHIPPING_QUOTE_SECRET = SECRET;
  });

  afterAll(() => {
    process.env.SHIPPING_QUOTE_SECRET = originalSecret;
  });

  it("offers the owner's flat rate, signed for this cart and address", async () => {
    const { json } = await run("12.50");

    const [{ rates }] = json.mock.calls[0] as [
      { rates: { amount: number; serviceCode: string; quoteToken: string }[] },
    ];
    expect(rates).toHaveLength(1);
    expect(rates[0]).toMatchObject({ amount: 12.5, serviceCode: "flat_rate" });

    const verified = verifyShippingQuote(rates[0]!.quoteToken, SECRET, {
      cartSignature: cartSignature({
        items,
        postalCode: destination.postalCode,
        countryCode: destination.countryCode,
      }),
    });
    expect(verified).toMatchObject({ valid: true, payload: { amt: 12.5 } });
  });

  it("charges the default rate when the owner has never set one", async () => {
    const { json } = await run(null);

    const [{ rates }] = json.mock.calls[0] as [{ rates: { amount: number }[] }];
    expect(rates[0]?.amount).toBe(10);
  });

  it("refuses a variant that does not exist", async () => {
    const { res, json } = await run("10.00", []);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      error: "unknown_variant",
      variantIds: ["variant_1"],
    });
  });

  describe("digital items", () => {
    const pdf = { variantId: "variant_pdf", quantity: 1 };
    const mug = { variantId: "variant_mug", quantity: 2 };

    it("offers one free no-shipping option when every item is digital", async () => {
      const { json } = await run(
        "12.50",
        [
          { id: "variant_pdf", product: DIGITAL },
          { id: "variant_svg", product: DIGITAL },
        ],
        [pdf, { variantId: "variant_svg", quantity: 3 }],
      );

      const rates = ratesFrom(json);
      expect(rates).toHaveLength(1);
      expect(rates[0]).toMatchObject({
        amount: 0,
        serviceCode: DIGITAL_SHIPPING_SERVICE_CODE,
      });
      expect(rates[0]!.serviceName).toMatch(/no shipping needed/i);
      expect(
        signedFor(rates[0]!.quoteToken, [
          pdf,
          { variantId: "variant_svg", quantity: 3 },
        ]),
      ).toMatchObject({
        valid: true,
        payload: { amt: 0, svc: DIGITAL_SHIPPING_SERVICE_CODE },
      });
    });

    it("charges the flat rate once for a mixed cart", async () => {
      const { json } = await run(
        "12.50",
        [
          { id: "variant_pdf", product: DIGITAL },
          { id: "variant_mug", product: PHYSICAL },
        ],
        [pdf, mug],
      );

      const rates = ratesFrom(json);
      expect(rates).toHaveLength(1);
      expect(rates[0]).toMatchObject({
        amount: 12.5,
        serviceCode: "flat_rate",
      });
      expect(signedFor(rates[0]!.quoteToken, [pdf, mug])).toMatchObject({
        valid: true,
        payload: { amt: 12.5, svc: "flat_rate" },
      });
    });

    it("charges the flat rate for a physical item the request calls digital", async () => {
      const { json, graph } = await run(
        "10.00",
        [{ id: "variant_mug", product: PHYSICAL }],
        [
          {
            ...mug,
            digital: true,
            isDigital: true,
            metadata: { digital: "true" },
          },
        ],
      );

      const rates = ratesFrom(json);
      expect(rates).toHaveLength(1);
      expect(rates[0]).toMatchObject({ amount: 10, serviceCode: "flat_rate" });
      expect(graph).toHaveBeenCalledWith(
        expect.objectContaining({
          fields: expect.arrayContaining(["product.metadata"]),
        }),
      );
    });

    it("treats a variant whose product did not load as physical", async () => {
      const { json } = await run("10.00", [{ id: "variant_pdf" }], [pdf]);

      expect(ratesFrom(json)[0]).toMatchObject({
        amount: 10,
        serviceCode: "flat_rate",
      });
    });
  });
});
