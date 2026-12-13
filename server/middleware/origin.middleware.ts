import type { NextFunction, Request, Response } from "express";
import { isAllowedOrigin } from "../config/security";
import { ForbiddenError } from "../utils/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function validateOrigin(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  const host = req.headers.host;

  if (origin) {
    if (!isAllowedOrigin(origin, host)) {
      next(new ForbiddenError("Origin not allowed", "INVALID_ORIGIN"));
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-CSRF-Token, X-Request-Id");
    res.setHeader("Vary", "Origin");
  }

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (!SAFE_METHODS.has(req.method) && !origin && req.headers.referer) {
    try {
      const refOrigin = new URL(req.headers.referer).origin;
      if (!isAllowedOrigin(refOrigin, host)) {
        next(new ForbiddenError("Referer origin not allowed", "INVALID_ORIGIN"));
        return;
      }
    } catch {
      next(new ForbiddenError("Malformed referer header", "INVALID_ORIGIN"));
      return;
    }
  }

  next();
}
