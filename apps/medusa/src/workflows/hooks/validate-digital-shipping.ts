import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { completeCartWorkflow } from "@medusajs/medusa/core-flows";

import {
  assertDigitalShippingHonoured,
  type CartForDigitalShipping,
} from "../../lib/digital-shipping";

completeCartWorkflow.hooks.validate(async ({ cart }, { container }) => {
  await assertDigitalShippingHonoured(
    cart as CartForDigitalShipping,
    container.resolve(ContainerRegistrationKeys.QUERY),
  );
});
