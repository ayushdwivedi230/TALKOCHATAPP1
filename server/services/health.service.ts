import { checkDatabaseHealth } from "../db";
import { getEnv } from "../config/env";

export class HealthService {
  getLiveness() {
    const env = getEnv();
    return {
      status: "ok" as const,
      service: env.APP_NAME,
      environment: env.NODE_ENV,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  async getReadiness() {
    const dbHealthy = await checkDatabaseHealth();
    return {
      ready: dbHealthy,
      checks: {
        database: dbHealthy ? ("up" as const) : ("down" as const),
      },
      timestamp: new Date().toISOString(),
    };
  }
}

export const healthService = new HealthService();
