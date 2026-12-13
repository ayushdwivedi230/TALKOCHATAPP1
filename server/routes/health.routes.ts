import { Router } from "express";
import { healthController } from "../controllers/health.controller";
import { asyncHandler } from "../utils/async-handler";

export function createHealthRouter(): Router {
  const router = Router();
  router.get("/health", healthController.liveness);
  router.get("/ready", asyncHandler(healthController.readiness));
  router.get("/metrics", healthController.metrics);
  return router;
}
