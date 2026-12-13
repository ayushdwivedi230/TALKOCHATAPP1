import { Router } from "express";
import { notificationsController } from "../controllers/notifications.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { validateParams } from "../middleware/validate.middleware";
import { asyncHandler } from "../utils/async-handler";
import { notificationIdParamSchema } from "../validators/friends.validator";

export function createNotificationsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/", asyncHandler(notificationsController.list));
  router.post("/read-all", asyncHandler(notificationsController.markAllRead));
  router.post(
    "/:notificationId/read",
    validateParams(notificationIdParamSchema),
    asyncHandler(notificationsController.markRead),
  );

  return router;
}
