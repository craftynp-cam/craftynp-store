import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import {
  acquireLockStep,
  createOrderFulfillmentWorkflow,
  createOrderShipmentWorkflow,
  releaseLockStep,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows";

import { assertDigitalOrderFulfillableStep } from "./steps/assert-digital-order-fulfillable";
import { transitionOrderStatusStep } from "./steps/transition-order-status";

export type FulfilDigitalOrderWorkflowInput = {
  orderId: string;
  actorId?: string | null;
};

const DIGITAL_FULFILMENT_REASON = "Digital order, sent by email";

const fulfilDigitalOrderWorkflow = createWorkflow(
  "fulfil-digital-order",
  function (input: FulfilDigitalOrderWorkflowInput) {
    const lockKey = transform(
      { input },
      ({ input }) => `order-fulfilment:${input.orderId}`,
    );

    acquireLockStep({ key: lockKey, timeout: 30, ttl: 120 });

    assertDigitalOrderFulfillableStep(
      transform({ input }, ({ input }) => ({ orderId: input.orderId })),
    );

    const { data: order } = useQueryGraphStep({
      entity: "order",
      fields: ["id", "items.*"],
      filters: { id: input.orderId },
      options: { throwIfKeyNotFound: true, isList: false },
    });

    const items = transform({ order }, ({ order }) =>
      (
        (order as { items?: { id: string; quantity: number }[] }).items ?? []
      ).map((item) => ({ id: item.id, quantity: item.quantity })),
    );

    const fulfillment = createOrderFulfillmentWorkflow.runAsStep({
      input: transform({ input, items }, ({ input, items }) => ({
        order_id: input.orderId,
        items,
      })),
    });

    createOrderShipmentWorkflow.runAsStep({
      input: transform(
        { input, items, fulfillment },
        ({ input, items, fulfillment }) => ({
          order_id: input.orderId,
          fulfillment_id: fulfillment.id,
          items,
          labels: [],
        }),
      ),
    });

    const shipped = transitionOrderStatusStep(
      transform({ input }, ({ input }) => ({
        orderId: input.orderId,
        to: "shipped" as const,
        reason: DIGITAL_FULFILMENT_REASON,
        actorType: "user" as const,
        actorId: input.actorId ?? null,
      })),
    ).config({ name: "transition-digital-order-shipped" });

    transitionOrderStatusStep(
      transform({ input, shipped }, ({ input }) => ({
        orderId: input.orderId,
        to: "delivered" as const,
        reason: DIGITAL_FULFILMENT_REASON,
        actorType: "user" as const,
        actorId: input.actorId ?? null,
      })),
    ).config({ name: "transition-digital-order-delivered" });

    releaseLockStep({ key: lockKey });

    return new WorkflowResponse({ fulfillmentId: fulfillment.id });
  },
);

export default fulfilDigitalOrderWorkflow;
