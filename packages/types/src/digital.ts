export const DIGITAL_METADATA_KEY = "digital";
export const DIGITAL_SHIPPING_SERVICE_CODE = "no_shipping";

type Metadata = Record<string, unknown> | null | undefined;

export function isDigitalProduct(metadata: Metadata): boolean {
  const value = metadata?.[DIGITAL_METADATA_KEY];
  return value === true || value === "true";
}

export function isAllDigital(
  products: readonly ({ metadata?: Metadata } | null | undefined)[],
): boolean {
  return (
    products.length > 0 &&
    products.every(
      (product) => product != null && isDigitalProduct(product.metadata),
    )
  );
}

export function isDigitalShippingMethod(data: unknown): boolean {
  if (data == null || typeof data !== "object") return false;
  return (
    (data as Record<string, unknown>).serviceCode ===
    DIGITAL_SHIPPING_SERVICE_CODE
  );
}
