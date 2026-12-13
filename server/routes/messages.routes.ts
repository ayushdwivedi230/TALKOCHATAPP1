import { Router } from "express";
import { messagesController } from "../controllers/messages.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { validateBody, validateParams, validateQuery } from "../middleware/validate.middleware";
import { asyncHandler } from "../utils/async-handler";
import {
  conversationMessagesParamSchema,
  deleteMessageQuerySchema,
  editMessageBodySchema,
  forwardMessageBodySchema,
  listMessagesQuerySchema,
  messageIdParamSchema,
  searchMessagesQuerySchema,
  sendMessageBodySchema,
  togglePinBodySchema,
  toggleReactionBodySchema,
  updateReceiptBodySchema,
} from "../validators/messages.validator";

export function createMessagesRouter(): Router {
  const router = Router({ mergeParams: true });

  router.use(requireAuth);
  router.use(validateParams(conversationMessagesParamSchema));

  router.get(
    "/",
    validateQuery(listMessagesQuerySchema),
    asyncHandler(messagesController.list),
  );
  router.get(
    "/search",
    validateQuery(searchMessagesQuerySchema),
    asyncHandler(messagesController.search),
  );
  router.get(
    "/pinned",
    asyncHandler(messagesController.listPinned),
  );
  router.post(
    "/",
    validateBody(sendMessageBodySchema),
    asyncHandler(messagesController.send),
  );
  router.post(
    "/forward",
    validateBody(forwardMessageBodySchema),
    asyncHandler(messagesController.forward),
  );
  router.patch(
    "/:messageId",
    validateParams(conversationMessagesParamSchema.merge(messageIdParamSchema)),
    validateBody(editMessageBodySchema),
    asyncHandler(messagesController.edit),
  );
  router.delete(
    "/:messageId",
    validateParams(conversationMessagesParamSchema.merge(messageIdParamSchema)),
    validateQuery(deleteMessageQuerySchema),
    asyncHandler(messagesController.remove),
  );
  router.post(
    "/:messageId/pin",
    validateParams(conversationMessagesParamSchema.merge(messageIdParamSchema)),
    validateBody(togglePinBodySchema),
    asyncHandler(messagesController.togglePin),
  );
  router.post(
    "/:messageId/reactions",
    validateParams(conversationMessagesParamSchema.merge(messageIdParamSchema)),
    validateBody(toggleReactionBodySchema),
    asyncHandler(messagesController.toggleReaction),
  );
  router.post(
    "/:messageId/receipts",
    validateParams(conversationMessagesParamSchema.merge(messageIdParamSchema)),
    validateBody(updateReceiptBodySchema),
    asyncHandler(messagesController.updateReceipt),
  );

  return router;
}
