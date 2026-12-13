class AppMetrics {
  private httpRequestsTotal = 0;
  private httpErrorsTotal = 0;
  private readonly latencySamplesMs: number[] = [];
  private wsConnectionsActive = 0;
  private wsMessagesReceived = 0;
  private messagesPersisted = 0;

  recordHttpRequest(statusCode: number, durationMs: number): void {
    this.httpRequestsTotal += 1;
    if (statusCode >= 500) {
      this.httpErrorsTotal += 1;
    }
    this.latencySamplesMs.push(durationMs);
    if (this.latencySamplesMs.length > 1000) {
      this.latencySamplesMs.shift();
    }
  }

  incrementWsConnections(): void {
    this.wsConnectionsActive += 1;
  }

  decrementWsConnections(): void {
    this.wsConnectionsActive = Math.max(0, this.wsConnectionsActive - 1);
  }

  recordWsInbound(): void {
    this.wsMessagesReceived += 1;
  }

  recordMessagePersisted(): void {
    this.messagesPersisted += 1;
  }

  snapshot() {
    const sorted = [...this.latencySamplesMs].sort((a, b) => a - b);
    const percentile = (p: number) => {
      if (sorted.length === 0) return 0;
      const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
      return Number(sorted[idx].toFixed(2));
    };

    const avgMs =
      sorted.length > 0
        ? Number((sorted.reduce((a, b) => a + b, 0) / sorted.length).toFixed(2))
        : 0;

    return {
      uptimeSeconds: Math.floor(process.uptime()),
      http: {
        requestsTotal: this.httpRequestsTotal,
        serverErrorsTotal: this.httpErrorsTotal,
        latencyMs: {
          avg: avgMs,
          p50: percentile(50),
          p95: percentile(95),
          p99: percentile(99),
        },
      },
      websocket: {
        activeConnections: this.wsConnectionsActive,
        inboundFramesTotal: this.wsMessagesReceived,
      },
      messaging: {
        persistedMessagesTotal: this.messagesPersisted,
      },
      memoryMb: {
        rss: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        heapUsed: Math.round(process.memoryUsage().heapUsed / (1024 * 1024)),
      },
      timestamp: new Date().toISOString(),
    };
  }
}

export const appMetrics = new AppMetrics();
