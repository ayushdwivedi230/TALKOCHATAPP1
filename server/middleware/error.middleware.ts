import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { logger } from "../config/logger";
import { sendError } from "../utils/api-response";
import { mapDatabaseError } from "../utils/db-errors";
import { AppError } from "../utils/errors";

export function notFoundHandler(req: Request, res: Response): void {
  sendError(res, 404, "NOT_FOUND", `Route ${req.method} ${req.path} not found`);
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) {
    return;
  }

  if (err instanceof multer.MulterError) {
    const code = err.code === "LIMIT_FILE_SIZE" ? "FILE_TOO_LARGE" : "UPLOAD_ERROR";
    sendError(res, 400, code, err.message);
    return;
  }

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error("http.server_error", {
        requestId: req.requestId,
        code: err.code,
        error: err,
      });
    }
    sendError(res, err.statusCode, err.code, err.message, err.details);
    return;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({
      field: i.path.join(".") || "root",
      message: i.message,
    }));
    sendError(res, 400, "VALIDATION_ERROR", details[0]?.message ?? "Validation failed", details);
    return;
  }

  if (err instanceof SyntaxError && "body" in err) {
    sendError(res, 400, "MALFORMED_JSON", "Malformed JSON request body");
    return;
  }

  const dbMapped = mapDatabaseError(err);
  if (dbMapped) {
    if (dbMapped.statusCode >= 500) {
      logger.error("http.db_unavailable", {
        requestId: req.requestId,
        code: dbMapped.code,
        error: err,
      });
    }
    sendError(res, dbMapped.statusCode, dbMapped.code, dbMapped.message, dbMapped.details);
    return;
  }

  logger.error("http.unhandled_error", {
    requestId: req.requestId,
    method: req.method,
    path: req.path,
    error: err,
  });

  sendError(res, 500, "INTERNAL_SERVER_ERROR", "An unexpected internal error occurred");
}
