import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

import {
  digitalFulfilmentRefusal,
  isDigitalOrder,
} from "../../lib/digital-shipping";
import { ORDER_STATUS_MODULE } from "../../modules/order-status";
import { OrderStatusTransitionError } from "../../modules/order-status/lib";
import type OrderStatusModuleService from "../../modules/order-status/service";

export const assertDigitalOrderFulfillableStep = createStep(
  "assert-digital-order-fulfillable",
  async (input: { orderId: string }, { container }) => {
    const service =
      container.resolve<OrderStatusModuleService>(ORDER_STATUS_MODULE);
    const query = container.resolve(ContainerRegistrationKeys.QUERY);

    const { data } = await query.graph({
      entity: "order",
      fields: ["id", "shipping_methods.data"],
      filters: { id: input.orderId },
    });

    const order = (data as { shipping_methods?: { data?: unknown }[] }[])[0];
    if (!order) {
      throw new OrderStatusTransitionError(
        "unknown_order",
        "We could not find this order.",
      );
    }

    const refusal = digitalFulfilmentRefusal({
      status: await service.currentStatus(input.orderId),
      hasShipment: (await service.activeShipment(input.orderId)) != null,
      isDigital: isDigitalOrder(order),
    });
    if (refusal) {
      throw new OrderStatusTransitionError("invalid_transition", refusal);
    }

    return new StepResponse(undefined);
  },
);
