import { Router } from "express";
import { rtcController } from "../controllers/rtc.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { asyncHandler } from "../utils/async-handler";

export function createRtcRouter(): Router {
  const router = Router();
  router.use(requireAuth);
  router.get("/config", rtcController.getConfig);
  router.get("/calls", asyncHandler(rtcController.listCallHistory));
  return router;
}
