import type { NextFunction, Request, Response } from "express";
import { generateUuid } from "../utils/crypto";
import { logger } from "../config/logger";
import { appMetrics } from "../utils/metrics";

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  const requestId =
    typeof req.headers["x-request-id"] === "string" && req.headers["x-request-id"].length <= 64
      ? req.headers["x-request-id"]
      : generateUuid();

  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  res.on("finish", () => {
    if (!req.path.startsWith("/api")) return;
    const durationMs = Date.now() - start;
    appMetrics.recordHttpRequest(res.statusCode, durationMs);
    logger.info("http.request", {
      requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs,
      userId: req.auth?.userId ?? null,
    });
  });

  next();
}
