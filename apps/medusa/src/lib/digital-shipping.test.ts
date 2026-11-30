import { DIGITAL_SHIPPING_SERVICE_CODE } from "@craftynp/types";

import {
  assertDigitalShippingHonoured,
  digitalFulfilmentRefusal,
  isDigitalOrder,
} from "./digital-shipping";

const NO_SHIPPING = {
  data: { serviceCode: DIGITAL_SHIPPING_SERVICE_CODE, amount: 0 },
};
const FLAT = { data: { serviceCode: "flat_rate", amount: 10 } };

function queryFor(products: { id: string; metadata: unknown }[]) {
  const graph = jest.fn(async () => ({ data: products }));
  return { graph };
}

const pdf = { id: "prod_pdf", metadata: { digital: "true" } };
const svg = { id: "prod_svg", metadata: { digital: "true" } };
const mug = { id: "prod_mug", metadata: {} };

describe("assertDigitalShippingHonoured", () => {
  it("places an all-digital order with the no-shipping method", async () => {
    const query = queryFor([pdf, svg]);

    await expect(
      assertDigitalShippingHonoured(
        {
          items: [{ product_id: "prod_pdf" }, { product_id: "prod_svg" }],
          shipping_methods: [NO_SHIPPING],
        },
        query,
      ),
    ).resolves.toBeUndefined();
    expect(query.graph).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: "product",
        filters: { id: ["prod_pdf", "prod_svg"] },
      }),
    );
  });

  it("refuses a mixed order that carries the no-shipping method", async () => {
    await expect(
      assertDigitalShippingHonoured(
        {
          items: [{ product_id: "prod_pdf" }, { product_id: "prod_mug" }],
          shipping_methods: [NO_SHIPPING],
        },
        queryFor([pdf, mug]),
      ),
    ).rejects.toThrow(/not every item is digital/);
  });

  it("refuses a physical order forged onto the no-shipping method", async () => {
    await expect(
      assertDigitalShippingHonoured(
        {
          items: [{ variant: { product: { id: "prod_mug" } } }],
          shipping_methods: [NO_SHIPPING],
        },
        queryFor([mug]),
      ),
    ).rejects.toThrow(/not every item is digital/);
  });

  it("refuses a line whose product cannot be found", async () => {
    await expect(
      assertDigitalShippingHonoured(
        {
          items: [{ product_id: "prod_pdf" }, { product_id: null }],
          shipping_methods: [NO_SHIPPING],
        },
        queryFor([pdf]),
      ),
    ).rejects.toThrow(/not every item is digital/);
  });

  it("leaves a flat-rate order alone without reading any product", async () => {
    const query = queryFor([]);

    await expect(
      assertDigitalShippingHonoured(
        {
          items: [{ product_id: "prod_mug" }],
          shipping_methods: [FLAT],
        },
        query,
      ),
    ).resolves.toBeUndefined();
    expect(query.graph).not.toHaveBeenCalled();
  });
});

describe("isDigitalOrder", () => {
  it("reads an order placed on the no-shipping method as digital", () => {
    expect(isDigitalOrder({ shipping_methods: [NO_SHIPPING] })).toBe(true);
  });

  it("reads a flat-rate order, or one with no method, as physical", () => {
    expect(isDigitalOrder({ shipping_methods: [FLAT] })).toBe(false);
    expect(isDigitalOrder({ shipping_methods: [] })).toBe(false);
    expect(isDigitalOrder({})).toBe(false);
  });
});

describe("digitalFulfilmentRefusal", () => {
  const ready = {
    status: "packing" as const,
    hasShipment: false,
    isDigital: true,
  };

  it("lets a packing digital order be fulfilled without a label", () => {
    expect(digitalFulfilmentRefusal(ready)).toBeNull();
  });

  it("refuses an order that has to ship", () => {
    expect(digitalFulfilmentRefusal({ ...ready, isDigital: false })).toMatch(
      /needs a shipping label/,
    );
  });

  it.each([["received"], ["cancelled"], ["in_production"]] as const)(
    "refuses an order that is %p",
    (status) => {
      expect(digitalFulfilmentRefusal({ ...ready, status })).toMatch(/packing/);
    },
  );

  it.each([["shipped"], ["delivered"]] as const)(
    "refuses an order that is already %p",
    (status) => {
      expect(digitalFulfilmentRefusal({ ...ready, status })).toMatch(
        /already been fulfilled/,
      );
    },
  );

  it("refuses an order that already has a shipment", () => {
    expect(digitalFulfilmentRefusal({ ...ready, hasShipment: true })).toMatch(
      /already/,
    );
  });
});
