import express, { type Express } from "express";
import { getEnv } from "./config/env";
import { createSecurityMiddleware } from "./middleware/security.middleware";
import { requestLogger } from "./middleware/request-logger.middleware";
import { errorHandler } from "./middleware/error.middleware";
import { createApiRouter } from "./routes";

export function createApp(options?: { attachErrorHandler?: boolean }): Express {
  const env = getEnv();
  const app = express();

  app.disable("x-powered-by");
  if (env.TRUST_PROXY > 0) {
    app.set("trust proxy", env.TRUST_PROXY);
  }

  app.use(createSecurityMiddleware());
  app.use(express.json({ limit: "100kb" }));
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));
  app.use(requestLogger);

  app.use("/api", createApiRouter());

  if (options?.attachErrorHandler !== false) {
    app.use(errorHandler);
  }

  return app;
}
