import { Router } from "express";
import { createHealthRouter } from "./health.routes";
import { createAuthRouter } from "./auth.routes";
import { createUsersRouter } from "./users.routes";
import { createFriendsRouter } from "./friends.routes";
import { createGroupsRouter } from "./groups.routes";
import { createNotificationsRouter } from "./notifications.routes";
import { createConversationsRouter } from "./conversations.routes";
import { createMessagesRouter } from "./messages.routes";
import { createAttachmentsRouter, createUploadsRouter } from "./uploads.routes";
import { createRtcRouter } from "./rtc.routes";
import { messagesController } from "../controllers/messages.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { validateOrigin } from "../middleware/origin.middleware";
import { requireCsrf } from "../middleware/csrf.middleware";
import { createApiRateLimiter } from "../middleware/rate-limit.middleware";
import { validateQuery } from "../middleware/validate.middleware";
import { asyncHandler } from "../utils/async-handler";
import { searchMessagesQuerySchema } from "../validators/messages.validator";
import { notFoundHandler } from "../middleware/error.middleware";

export function createApiRouter(): Router {
  const api = Router();

  // Health/readiness endpoints exempt from rate limit, origin, and CSRF gates
  api.use(createHealthRouter());

  api.use(validateOrigin);
  api.use(createApiRateLimiter());
  api.use(requireCsrf);

  api.use("/auth", createAuthRouter());
  api.use("/users", createUsersRouter());
  api.use("/friends", createFriendsRouter());
  api.use("/groups", createGroupsRouter());
  api.use("/notifications", createNotificationsRouter());
  api.use("/conversations", createConversationsRouter());
  api.use("/conversations/:conversationId/messages", createMessagesRouter());
  api.use("/uploads", createUploadsRouter());
  api.use("/attachments", createAttachmentsRouter());
  api.use("/rtc", createRtcRouter());
  api.get(
    "/search",
    requireAuth,
    validateQuery(searchMessagesQuerySchema),
    asyncHandler(messagesController.globalSearch),
  );

  api.use(notFoundHandler);

  return api;
}
