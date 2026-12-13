import { Router } from "express";
import { conversationsController } from "../controllers/conversations.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { validateBody, validateParams, validateQuery } from "../middleware/validate.middleware";
import { asyncHandler } from "../utils/async-handler";
import {
  addMemberBodySchema,
  conversationIdParamSchema,
  conversationMemberParamSchema,
  createGroupConversationBodySchema,
  createPrivateConversationBodySchema,
  inviteGroupMembersBodySchema,
  markConversationReadBodySchema,
  syncConversationsQuerySchema,
  transferOwnershipBodySchema,
  updateConversationBodySchema,
  updateConversationPreferencesBodySchema,
  updateMemberRoleBodySchema,
} from "../validators/conversations.validator";

export function createConversationsRouter(): Router {
  const router = Router();

  router.use(requireAuth);

  router.get("/", asyncHandler(conversationsController.list));
  router.get(
    "/sync",
    validateQuery(syncConversationsQuerySchema),
    asyncHandler(conversationsController.sync),
  );
  router.post(
    "/private",
    validateBody(createPrivateConversationBodySchema),
    asyncHandler(conversationsController.createPrivate),
  );
  router.post("/saved", asyncHandler(conversationsController.getOrCreateSaved));
  router.post(
    "/group",
    validateBody(createGroupConversationBodySchema),
    asyncHandler(conversationsController.createGroup),
  );
  router.get(
    "/:conversationId",
    validateParams(conversationIdParamSchema),
    asyncHandler(conversationsController.getOne),
  );
  router.get(
    "/:conversationId/media",
    validateParams(conversationIdParamSchema),
    asyncHandler(conversationsController.listMedia),
  );
  router.patch(
    "/:conversationId",
    validateParams(conversationIdParamSchema),
    validateBody(updateConversationBodySchema),
    asyncHandler(conversationsController.updateGroup),
  );
  router.patch(
    "/:conversationId/preferences",
    validateParams(conversationIdParamSchema),
    validateBody(updateConversationPreferencesBodySchema),
    asyncHandler(conversationsController.updatePreferences),
  );
  router.post(
    "/:conversationId/read",
    validateParams(conversationIdParamSchema),
    validateBody(markConversationReadBodySchema),
    asyncHandler(conversationsController.markRead),
  );
  router.post(
    "/:conversationId/members",
    validateParams(conversationIdParamSchema),
    validateBody(addMemberBodySchema),
    asyncHandler(conversationsController.addMember),
  );
  router.post(
    "/:conversationId/invitations",
    validateParams(conversationIdParamSchema),
    validateBody(inviteGroupMembersBodySchema),
    asyncHandler(conversationsController.inviteMembers),
  );
  router.post(
    "/:conversationId/transfer-ownership",
    validateParams(conversationIdParamSchema),
    validateBody(transferOwnershipBodySchema),
    asyncHandler(conversationsController.transferOwnership),
  );
  router.post(
    "/:conversationId/leave",
    validateParams(conversationIdParamSchema),
    asyncHandler(conversationsController.leaveGroup),
  );
  router.delete(
    "/:conversationId/group",
    validateParams(conversationIdParamSchema),
    asyncHandler(conversationsController.deleteGroup),
  );
  router.patch(
    "/:conversationId/members/:userId",
    validateParams(conversationMemberParamSchema),
    validateBody(updateMemberRoleBodySchema),
    asyncHandler(conversationsController.updateMemberRole),
  );
  router.delete(
    "/:conversationId/members/:userId",
    validateParams(conversationMemberParamSchema),
    asyncHandler(conversationsController.removeMember),
  );
  router.post(
    "/:conversationId/clear",
    validateParams(conversationIdParamSchema),
    asyncHandler(conversationsController.clearHistory),
  );
  router.delete(
    "/:conversationId",
    validateParams(conversationIdParamSchema),
    asyncHandler(conversationsController.deleteForMe),
  );

  return router;
}
