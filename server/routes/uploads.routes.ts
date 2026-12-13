import { Router } from "express";
import multer from "multer";
import { getEnv } from "../config/env";
import { uploadsController } from "../controllers/uploads.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { validateParams } from "../middleware/validate.middleware";
import { asyncHandler } from "../utils/async-handler";
import { attachmentIdParamSchema } from "../validators/messages.validator";

export function createUploadsRouter(): Router {
  const router = Router();
  const env = getEnv();

  const mediaUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: env.MAX_UPLOAD_BYTES,
      files: 1,
    },
  });

  const avatarUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 5 * 1024 * 1024,
      files: 1,
    },
  });

  const wallpaperUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 8 * 1024 * 1024,
      files: 1,
    },
  });

  router.get("/avatars/:filename", asyncHandler(uploadsController.serveAvatar));
  router.get("/wallpapers/:filename", asyncHandler(uploadsController.serveWallpaper));

  router.post(
    "/",
    requireAuth,
    mediaUpload.single("file"),
    asyncHandler(uploadsController.uploadMedia),
  );

  router.post(
    "/avatar",
    requireAuth,
    avatarUpload.single("file"),
    asyncHandler(uploadsController.uploadAvatar),
  );

  router.post(
    "/wallpaper",
    requireAuth,
    wallpaperUpload.single("file"),
    asyncHandler(uploadsController.uploadWallpaper),
  );

  return router;
}

export function createAttachmentsRouter(): Router {
  const router = Router();
  router.use(requireAuth);
  router.get(
    "/:attachmentId",
    validateParams(attachmentIdParamSchema),
    asyncHandler(uploadsController.downloadAttachment),
  );
  return router;
}
