import { Router } from "express";
import { conversationsController } from "../controllers/conversations.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { validateParams } from "../middleware/validate.middleware";
import { asyncHandler } from "../utils/async-handler";
import { groupInvitationIdParamSchema } from "../validators/conversations.validator";

export function createGroupsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/invitations", asyncHandler(conversationsController.listGroupInvitations));
  router.post(
    "/invitations/:invitationId/accept",
    validateParams(groupInvitationIdParamSchema),
    asyncHandler(conversationsController.acceptGroupInvitation),
  );
  router.post(
    "/invitations/:invitationId/decline",
    validateParams(groupInvitationIdParamSchema),
    asyncHandler(conversationsController.declineGroupInvitation),
  );

  return router;
}
