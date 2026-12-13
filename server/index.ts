import { createServer } from "http";
import { getEnv } from "./config/env";
import { logger } from "./config/logger";
import { closeDatabasePool, checkDatabaseHealth } from "./db";
import { createApp } from "./app";
import { errorHandler } from "./middleware/error.middleware";
import { attachWebSocketServer } from "./ws/ws-server";
import { setupVite, serveStatic } from "./vite";

async function bootstrap(): Promise<void> {
  const env = getEnv();

  const dbOk = await checkDatabaseHealth();
  if (!dbOk) {
    logger.warn("server.startup_db_unavailable");
  }

  const app = createApp({ attachErrorHandler: false });
  const httpServer = createServer(app);
  const wsServer = await attachWebSocketServer(httpServer);

  if (env.NODE_ENV === "development") {
    await setupVite(app, httpServer);
  } else {
    serveStatic(app);
  }

  app.use(errorHandler);

  let isShuttingDown = false;
  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info("server.shutdown_started", { signal });

    const forceTimer = setTimeout(() => {
      logger.error("server.shutdown_forced_timeout");
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    try {
      await wsServer.close();
      await new Promise<void>((resolve, reject) => {
        httpServer.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
      await closeDatabasePool();
      clearTimeout(forceTimer);
      logger.info("server.shutdown_complete");
      process.exit(0);
    } catch (err) {
      logger.error("server.shutdown_error", { error: err });
      process.exit(1);
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => {
    logger.error("process.unhandled_rejection", { error: reason });
  });
  process.on("uncaughtException", (err) => {
    logger.error("process.uncaught_exception", { error: err });
    void shutdown("uncaughtException");
  });

  httpServer.listen(
    {
      port: env.PORT,
      host: "0.0.0.0",
    },
    () => {
      logger.info("server.listening", {
        port: env.PORT,
        environment: env.NODE_ENV,
      });
    },
  );
}

bootstrap().catch((err) => {
  logger.error("server.bootstrap_failed", { error: err });
  process.exit(1);
});
