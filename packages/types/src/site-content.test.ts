import {
  SITE_CONTENT_FIELDS,
  resolveSiteContent,
  siteContentKeySchema,
  siteContentUpdateSchema,
  validateSiteContentValue,
  flatShippingAmount,
} from "./site-content.js";

describe("resolveSiteContent", () => {
  it("fills registry defaults when no entries are stored", () => {
    const result = resolveSiteContent([]);
    expect(result.banner_enabled).toBe(false);
    expect(result.banner_text).toBe("");
  });

  it("coerces a boolean field from its stored text value", () => {
    const result = resolveSiteContent([
      { key: "banner_enabled", value: "true" },
    ]);
    expect(result.banner_enabled).toBe(true);
  });

  it("passes text fields through unchanged", () => {
    const result = resolveSiteContent([
      { key: "banner_text", value: "Now Selling: GLITTER!" },
    ]);
    expect(result.banner_text).toBe("Now Selling: GLITTER!");
  });

  it("ignores stored entries for unknown keys", () => {
    const result = resolveSiteContent([
      { key: "not_a_real_field", value: "whatever" },
    ]);
    expect(Object.keys(result)).toEqual(
      SITE_CONTENT_FIELDS.map((field) => field.key),
    );
  });
});

describe("validateSiteContentValue", () => {
  it.each(["true", "false"])("accepts %s for a boolean field", (value) => {
    const result = validateSiteContentValue("banner_enabled", value);
    expect(result.success).toBe(true);
  });

  it("rejects a non-boolean value for a boolean field", () => {
    const result = validateSiteContentValue("banner_enabled", "yes");
    expect(result.success).toBe(false);
  });

  it("trims a text field's value", () => {
    const result = validateSiteContentValue("banner_text", "  hello  ");
    expect(result).toEqual({ success: true, value: "hello" });
  });

  it("rejects text longer than the field's maxLength", () => {
    const result = validateSiteContentValue("banner_text", "a".repeat(201));
    expect(result.success).toBe(false);
  });

  it("accepts text at exactly maxLength", () => {
    const result = validateSiteContentValue("banner_text", "a".repeat(200));
    expect(result.success).toBe(true);
  });
});

describe("validateSiteContentValue for image fields", () => {
  it("accepts an empty value", () => {
    const result = validateSiteContentValue("maker_image", "");
    expect(result).toEqual({ success: true, value: "" });
  });

  it("accepts an absolute https URL", () => {
    const result = validateSiteContentValue(
      "maker_image",
      "https://example.com/photo.png",
    );
    expect(result).toEqual({
      success: true,
      value: "https://example.com/photo.png",
    });
  });

  it("accepts a root-relative URL", () => {
    const result = validateSiteContentValue("maker_image", "/static/photo.png");
    expect(result).toEqual({ success: true, value: "/static/photo.png" });
  });

  it("trims a stored image URL", () => {
    const result = validateSiteContentValue(
      "maker_image",
      "  https://example.com/photo.png  ",
    );
    expect(result).toEqual({
      success: true,
      value: "https://example.com/photo.png",
    });
  });

  it("rejects a javascript: URL", () => {
    const result = validateSiteContentValue(
      "maker_image",
      "javascript:alert(1)",
    );
    expect(result.success).toBe(false);
  });

  it("rejects an unparseable value", () => {
    const result = validateSiteContentValue("maker_image", "not a url");
    expect(result.success).toBe(false);
  });

  it("rejects an image URL longer than maxLength", () => {
    const result = validateSiteContentValue(
      "maker_image",
      `https://example.com/${"a".repeat(512)}.png`,
    );
    expect(result.success).toBe(false);
  });
});

describe("siteContentKeySchema", () => {
  it("rejects an unregistered key", () => {
    expect(siteContentKeySchema.safeParse("not_a_real_field").success).toBe(
      false,
    );
  });
});

describe("siteContentUpdateSchema", () => {
  it("accepts a well-formed update", () => {
    const result = siteContentUpdateSchema.safeParse({
      entries: [{ key: "banner_enabled", value: "true" }],
    });
    expect(result.success).toBe(true);
  });

  it("rejects an empty entries array", () => {
    const result = siteContentUpdateSchema.safeParse({ entries: [] });
    expect(result.success).toBe(false);
  });

  it("rejects an entry with an unknown key", () => {
    const result = siteContentUpdateSchema.safeParse({
      entries: [{ key: "not_a_real_field", value: "x" }],
    });
    expect(result.success).toBe(false);
  });
});

describe("shipping_flat_rate", () => {
  it.each(["10", "10.5", "10.00", "0", "0.00"])(
    "accepts %s as a dollar amount",
    (value) => {
      expect(validateSiteContentValue("shipping_flat_rate", value)).toEqual({
        success: true,
        value,
      });
    },
  );

  it.each(["", "$10", "-1", "10.001", "ten", "1e3", "10,00"])(
    "rejects %j",
    (value) => {
      expect(
        validateSiteContentValue("shipping_flat_rate", value).success,
      ).toBe(false);
    },
  );

  it("reads a stored amount as a number", () => {
    expect(flatShippingAmount(" 12.50 ")).toBe(12.5);
  });

  it("falls back to the default for a value that was never validated", () => {
    expect(flatShippingAmount("abc")).toBe(10);
  });
});

describe("custom_quote_email", () => {
  it("accepts an email address", () => {
    expect(
      validateSiteContentValue("custom_quote_email", " info@thecraftynp.org "),
    ).toEqual({ success: true, value: "info@thecraftynp.org" });
  });

  it.each(["", "info", "info@"])("rejects %j", (value) => {
    expect(validateSiteContentValue("custom_quote_email", value).success).toBe(
      false,
    );
  });
});

describe("policy pages", () => {
  const policy = Array.from(
    { length: 6 },
    (_, index) =>
      `Paragraph ${index + 1}. ${"Items can be returned within thirty days. ".repeat(10).trim()}`,
  ).join("\n\n");

  it.each([
    "return_policy_body",
    "return_policy_custom_items",
    "order_policy_body",
  ] as const)(
    "accepts a full-length policy in %s and keeps its paragraph breaks",
    (key) => {
      expect(policy.length).toBeGreaterThan(1200);
      expect(validateSiteContentValue(key, `  ${policy}\n`)).toEqual({
        success: true,
        value: policy,
      });
    },
  );

  it("leaves both policy bodies empty until the owner writes them", () => {
    const content = resolveSiteContent([]);
    expect(content.return_policy_body).toBe("");
    expect(content.order_policy_body).toBe("");
  });
});
