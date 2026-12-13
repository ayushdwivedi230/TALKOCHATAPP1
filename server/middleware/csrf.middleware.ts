import type { NextFunction, Request, Response } from "express";
import { COOKIE_NAMES } from "../config/security";
import { timingSafeEqualStrings } from "../utils/crypto";
import { ForbiddenError } from "../utils/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const cookieToken = req.cookies?.[COOKIE_NAMES.CSRF_TOKEN];
  const headerToken = req.headers["x-csrf-token"];

  if (
    typeof cookieToken !== "string" ||
    typeof headerToken !== "string" ||
    cookieToken.length < 16 ||
    !timingSafeEqualStrings(cookieToken, headerToken)
  ) {
    next(new ForbiddenError("Invalid or missing CSRF token", "INVALID_CSRF_TOKEN"));
    return;
  }

  next();
}
