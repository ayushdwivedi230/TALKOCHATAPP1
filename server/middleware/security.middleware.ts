import helmet from "helmet";
import cookieParser from "cookie-parser";
import type { RequestHandler } from "express";
import { getEnv } from "../config/env";

export function createSecurityMiddleware(): RequestHandler[] {
  const env = getEnv();
  const isDev = env.NODE_ENV === "development";

  const helmetMiddleware = helmet({
    contentSecurityPolicy: isDev
      ? false
      : {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
            fontSrc: ["'self'", "https://fonts.gstatic.com"],
            imgSrc: ["'self'", "data:", "https:"],
            connectSrc: ["'self'", "ws:", "wss:"],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
            baseUri: ["'self'"],
          },
        },
    crossOriginEmbedderPolicy: false,
  });

  return [helmetMiddleware, cookieParser()];
}
