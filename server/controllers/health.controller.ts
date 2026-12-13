import type { Request, Response } from "express";
import { healthService } from "../services/health.service";
import { sendSuccess } from "../utils/api-response";
import { appMetrics } from "../utils/metrics";

export const healthController = {
  liveness(_req: Request, res: Response): void {
    sendSuccess(res, healthService.getLiveness(), 200);
  },

  metrics(_req: Request, res: Response): void {
    sendSuccess(res, appMetrics.snapshot(), 200);
  },

  async readiness(_req: Request, res: Response): Promise<void> {
    const status = await healthService.getReadiness();
    if (!status.ready) {
      res.status(503).json({
        success: false,
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "Database readiness check failed",
          details: status,
        },
      });
      return;
    }
    sendSuccess(res, status, 200);
  },
};
