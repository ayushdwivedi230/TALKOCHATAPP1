import rateLimit from "express-rate-limit";
import { getEnv } from "../config/env";
import { sendError } from "../utils/api-response";

export function createAuthRateLimiter() {
  const env = getEnv();
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === "test" ? 1000 : 25,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: (req) => env.NODE_ENV === "test" && req.headers["x-enforce-rate-limit"] !== "true",
    handler: (_req, res) => {
      sendError(
        res,
        429,
        "RATE_LIMIT_EXCEEDED",
        "Too many authentication attempts. Please try again later.",
      );
    },
  });
}

export function createApiRateLimiter() {
  const env = getEnv();
  return rateLimit({
    windowMs: 60 * 1000,
    max: env.NODE_ENV === "test" ? 5000 : 1200,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: (req) => env.NODE_ENV === "test" && req.headers["x-enforce-rate-limit"] !== "true",
    handler: (_req, res) => {
      sendError(
        res,
        429,
        "RATE_LIMIT_EXCEEDED",
        "Too many requests. Please slow down.",
      );
    },
  });
}

export function createLookupRateLimiter() {
  const env = getEnv();
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === "test" ? 1000 : 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: (req) => env.NODE_ENV === "test" && req.headers["x-enforce-rate-limit"] !== "true",
    handler: (_req, res) => {
      sendError(
        res,
        429,
        "LOOKUP_RATE_LIMIT_EXCEEDED",
        "Too many username lookups. Please try again later.",
      );
    },
  });
}
