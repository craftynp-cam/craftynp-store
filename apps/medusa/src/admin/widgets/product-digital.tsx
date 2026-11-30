import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { Spinner } from "@medusajs/icons";
import { Container, Heading, Hint, Label, Switch, toast } from "@medusajs/ui";
import type {
  AdminProduct,
  DetailWidgetProps,
} from "@medusajs/framework/types";
import { DIGITAL_METADATA_KEY, isDigitalProduct } from "@craftynp/types";

import { sdk } from "../lib/client";

const ProductDigitalWidget = ({ data }: DetailWidgetProps<AdminProduct>) => {
  const queryClient = useQueryClient();
  const queryKey = ["product_digital", data.id];

  const { data: product, isLoading } = useQuery({
    queryKey,
    queryFn: () =>
      sdk.admin.product.retrieve(data.id, {
        fields: "id,metadata,*shipping_profile",
      }),
  });

  const save = useMutation({
    mutationFn: async (digital: boolean) => {
      const fresh = await sdk.admin.product.retrieve(data.id, {
        fields: "id,metadata",
      });

      return sdk.admin.product.update(data.id, {
        metadata: {
          ...(fresh.product.metadata ?? {}),
          [DIGITAL_METADATA_KEY]: digital ? "true" : "false",
        },
      });
    },
    onSuccess: (_response, digital) => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["product", data.id] });
      toast.success(
        digital ? "Marked as a digital item" : "Marked as a physical item",
      );
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to save the digital setting");
    },
  });

  if (isLoading || !product) {
    return (
      <Container className="flex items-center justify-center p-6">
        <Spinner className="animate-spin" />
      </Container>
    );
  }

  const digital = save.isPending
    ? (save.variables ?? false)
    : isDigitalProduct(product.product.metadata);

  const hasShippingProfile =
    (product.product as { shipping_profile?: { id?: string } | null })
      .shipping_profile?.id != null;

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">Shipping</Heading>
      </div>
      <div className="flex items-start justify-between gap-x-4 px-6 py-4">
        <div className="flex flex-col gap-y-1">
          <Label htmlFor="product_digital">Digital item</Label>
          <Hint>
            On, nothing is posted for this product. A cart of only digital items
            pays no shipping; a cart that also has a physical item pays the
            normal flat rate once.
          </Hint>
        </div>
        <Switch
          id="product_digital"
          checked={digital}
          disabled={save.isPending}
          onCheckedChange={(checked) => save.mutate(checked)}
        />
      </div>
      {digital && !hasShippingProfile ? (
        <div className="px-6 py-4">
          <Hint variant="error">
            This product has no shipping profile, so a cart of digital items
            that includes it cannot check out. Set one under Shipping
            configuration — the same profile as your other products.
          </Hint>
        </div>
      ) : null}
    </Container>
  );
};

export const config = defineWidgetConfig({
  zone: "product.details.side.after",
});

export default ProductDigitalWidget;
