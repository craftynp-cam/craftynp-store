import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import type { Logger } from "@medusajs/framework/types";

import { describeError } from "../../../../../lib/describe-error";
import { loadOrderStatusDetail } from "../../../../../lib/order-status-detail";
import { ORDER_STATUS_LOG_TAG } from "../../../../../modules/order-status/lib";
import fulfilDigitalOrderWorkflow from "../../../../../workflows/fulfil-digital-order";

export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const logger = req.scope.resolve<Logger>(ContainerRegistrationKeys.LOGGER);
  const orderId = req.params.id ?? "";

  try {
    await fulfilDigitalOrderWorkflow(req.scope).run({
      input: { orderId, actorId: req.auth_context?.actor_id ?? null },
    });
  } catch (error) {
    const detail = describeError(error);
    logger.warn(
      `${ORDER_STATUS_LOG_TAG} reason=fulfil_digital_failed order=${orderId} error=${detail}`,
    );

    return res.status(409).json({
      error: "fulfil_digital_failed",
      reason: "fulfil_digital_failed",
      message: detail,
    });
  }

  return res.json({
    orderStatus: await loadOrderStatusDetail(req.scope, orderId),
  });
}
