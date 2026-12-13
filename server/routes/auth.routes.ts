import { Router } from "express";
import { authController } from "../controllers/auth.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { createAuthRateLimiter } from "../middleware/rate-limit.middleware";
import { validateBody, validateParams } from "../middleware/validate.middleware";
import { asyncHandler } from "../utils/async-handler";
import {
  changePasswordBodySchema,
  deleteAccountBodySchema,
  loginBodySchema,
  registerBodySchema,
  sessionIdParamSchema,
} from "../validators/auth.validator";

export function createAuthRouter(): Router {
  const router = Router();
  const authRateLimiter = createAuthRateLimiter();

  router.get("/csrf", authController.getCsrf);
  router.get("/session", asyncHandler(authController.session));
  router.post(
    "/register",
    authRateLimiter,
    validateBody(registerBodySchema),
    asyncHandler(authController.register),
  );
  router.post(
    "/login",
    authRateLimiter,
    validateBody(loginBodySchema),
    asyncHandler(authController.login),
  );
  router.post("/refresh", authRateLimiter, asyncHandler(authController.refresh));
  router.post("/logout", asyncHandler(authController.logout));

  router.get("/me", requireAuth, asyncHandler(authController.me));
  router.post("/logout-all", requireAuth, asyncHandler(authController.logoutAll));
  router.get("/sessions", requireAuth, asyncHandler(authController.listSessions));
  router.delete(
    "/sessions/:sessionId",
    requireAuth,
    validateParams(sessionIdParamSchema),
    asyncHandler(authController.revokeSession),
  );
  router.post(
    "/change-password",
    requireAuth,
    validateBody(changePasswordBodySchema),
    asyncHandler(authController.changePassword),
  );
  router.post(
    "/delete-account",
    requireAuth,
    validateBody(deleteAccountBodySchema),
    asyncHandler(authController.deleteAccount),
  );

  return router;
}
