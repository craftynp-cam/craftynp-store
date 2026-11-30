import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Spinner } from "@medusajs/icons";
import { Button, Text, toast } from "@medusajs/ui";

import {
  describeFailure,
  fulfilDigitalOrder,
  orderStatusQueryKey,
  queueQueryKey,
  type OrderStatusResponse,
} from "../../lib/fulfilment-api";

type Props = {
  orderId: string;
  onFulfilled?: () => void;
};

export const DigitalFulfilPanel = ({ orderId, onFulfilled }: Props) => {
  const queryClient = useQueryClient();

  const fulfil = useMutation({
    mutationFn: () => fulfilDigitalOrder(orderId),
    onSuccess: (response: OrderStatusResponse) => {
      queryClient.setQueryData(orderStatusQueryKey(orderId), response);
      void queryClient.invalidateQueries({ queryKey: queueQueryKey });
      toast.success("Order marked fulfilled.");
      onFulfilled?.();
    },
    onError: (error: unknown) => toast.error(describeFailure(error)),
  });

  return (
    <div className="flex flex-col gap-3">
      <Text size="small" weight="plus">
        Digital order — no label needed
      </Text>
      <Text size="small" className="text-ui-fg-subtle">
        Every item in this order is digital, so the shopper paid no shipping.
        Email them their files, then mark the order fulfilled. They get an email
        saying their order is complete, with nothing about tracking.
      </Text>
      <div>
        <Button
          size="small"
          disabled={fulfil.isPending}
          onClick={() => fulfil.mutate()}
        >
          {fulfil.isPending ? (
            <Spinner className="animate-spin" />
          ) : (
            "Mark fulfilled"
          )}
        </Button>
      </div>
    </div>
  );
};
