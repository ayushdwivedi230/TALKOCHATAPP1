import { Router } from "express";
import { usersController } from "../controllers/users.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { validateBody, validateParams } from "../middleware/validate.middleware";
import { asyncHandler } from "../utils/async-handler";
import {
  updatePreferencesBodySchema,
  updateProfileBodySchema,
  userIdParamSchema,
} from "../validators/users.validator";

export function createUsersRouter(): Router {
  const router = Router();

  router.use(requireAuth);

  // Public directory routes (/api/users and /api/users/search) intentionally removed for privacy.
  router.get("/blocks", asyncHandler(usersController.listBlocks));
  router.patch(
    "/me/profile",
    validateBody(updateProfileBodySchema),
    asyncHandler(usersController.updateMyProfile),
  );
  router.patch(
    "/me/preferences",
    validateBody(updatePreferencesBodySchema),
    asyncHandler(usersController.updateMyPreferences),
  );
  router.get(
    "/:userId",
    validateParams(userIdParamSchema),
    asyncHandler(usersController.getUser),
  );
  router.post(
    "/:userId/block",
    validateParams(userIdParamSchema),
    asyncHandler(usersController.blockUser),
  );
  router.delete(
    "/:userId/block",
    validateParams(userIdParamSchema),
    asyncHandler(usersController.unblockUser),
  );

  return router;
}
