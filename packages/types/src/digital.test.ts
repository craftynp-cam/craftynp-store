import {
  DIGITAL_METADATA_KEY,
  DIGITAL_SHIPPING_SERVICE_CODE,
  isAllDigital,
  isDigitalProduct,
  isDigitalShippingMethod,
} from "./digital.js";

const digital = { metadata: { [DIGITAL_METADATA_KEY]: "true" } };
const physical = { metadata: { [DIGITAL_METADATA_KEY]: "false" } };

describe("isDigitalProduct", () => {
  it.each([["true"], [true]])("reads %p as digital", (value) => {
    expect(isDigitalProduct({ [DIGITAL_METADATA_KEY]: value })).toBe(true);
  });

  it.each([["false"], [false], ["yes"], ["TRUE"], [1], [""], [null]])(
    "reads %p as physical",
    (value) => {
      expect(isDigitalProduct({ [DIGITAL_METADATA_KEY]: value })).toBe(false);
    },
  );

  it("treats a product that never set the flag as physical", () => {
    expect(isDigitalProduct({ customizable: "true" })).toBe(false);
    expect(isDigitalProduct(null)).toBe(false);
    expect(isDigitalProduct(undefined)).toBe(false);
  });
});

describe("isAllDigital", () => {
  it("is true when every product is digital", () => {
    expect(isAllDigital([digital, digital])).toBe(true);
  });

  it("is false when any product is physical", () => {
    expect(isAllDigital([digital, physical])).toBe(false);
    expect(isAllDigital([digital, { metadata: null }])).toBe(false);
  });

  it("is false for a product that did not load", () => {
    expect(isAllDigital([digital, null])).toBe(false);
    expect(isAllDigital([digital, undefined])).toBe(false);
  });

  it("is false for no products at all", () => {
    expect(isAllDigital([])).toBe(false);
  });
});

describe("isDigitalShippingMethod", () => {
  it("recognises the no-shipping service code", () => {
    expect(
      isDigitalShippingMethod({ serviceCode: DIGITAL_SHIPPING_SERVICE_CODE }),
    ).toBe(true);
  });

  it.each([[{ serviceCode: "flat_rate" }], [{}], [null], ["no_shipping"]])(
    "does not read %p as the no-shipping method",
    (data) => {
      expect(isDigitalShippingMethod(data)).toBe(false);
    },
  );
});
