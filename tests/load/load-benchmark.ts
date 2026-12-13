import dotenv from "dotenv";
dotenv.config({ override: true });

process.env.NODE_ENV = "test";
process.env.BCRYPT_SALT_ROUNDS = "4";

import { createServer } from "node:http";
import WebSocket from "ws";
import { inArray } from "drizzle-orm";
import { resetEnvCacheForTest } from "../../server/config/env";
import { createApp } from "../../server/app";
import { attachWebSocketServer } from "../../server/ws/ws-server";
import { closeDatabasePool, getDb } from "../../server/db";
import { conversations, messages, users } from "../../shared/schema";

interface MetricBucket {
  latenciesMs: number[];
  successes: number;
  failures: number;
}

function summarize(name: string, bucket: MetricBucket, elapsedMs: number) {
  const sorted = [...bucket.latenciesMs].sort((a, b) => a - b);
  const pct = (p: number) =>
    sorted.length === 0
      ? 0
      : Number(sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))].toFixed(2));
  const avg =
    sorted.length === 0
      ? 0
      : Number((sorted.reduce((a, b) => a + b, 0) / sorted.length).toFixed(2));
  const total = bucket.successes + bucket.failures;
  const rps = Number(((total / elapsedMs) * 1000).toFixed(2));
  const errorRate = total === 0 ? 0 : Number(((bucket.failures / total) * 100).toFixed(2));

  return {
    scenario: name,
    totalRequests: total,
    successes: bucket.successes,
    failures: bucket.failures,
    errorRatePercent: errorRate,
    throughputReqPerSec: rps,
    latencyMs: { avg, p50: pct(50), p95: pct(95), p99: pct(99), max: pct(100) },
  };
}

async function main() {
  const runId = Date.now();
  resetEnvCacheForTest();
  const app = createApp();
  const httpServer = createServer(app);
  const wsHandle = await attachWebSocketServer(httpServer);

  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
  const addr = httpServer.address();
  const port = typeof addr === "object" && addr ? addr.port : 5000;
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  const createdUserIds: number[] = [];
  const createdConvIds: number[] = [];

  try {
    const concurrency = 15;
    const usersInfo: { id: number; cookie: string; csrf: string }[] = [];

    // Provision 15 authenticated virtual users
    for (let i = 0; i < concurrency; i++) {
      const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`);
      const setCookies = csrfRes.headers.getSetCookie();
      const csrfJson = (await csrfRes.json()) as { data: { csrfToken: string } };
      const csrfToken = csrfJson.data.csrfToken;
      const csrfCookie = setCookies.map((c) => c.split(";")[0]).join("; ");

      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
          Cookie: csrfCookie,
        },
        body: JSON.stringify({
          username: `load_${runId}_${i}`,
          password: "Password123!",
        }),
      });
      const regCookies = regRes.headers.getSetCookie().map((c) => c.split(";")[0]);
      const mergedCookie = [csrfCookie.split(";")[0], ...regCookies].join("; ");
      const regJson = (await regRes.json()) as { data: { user: { id: number } } };
      createdUserIds.push(regJson.data.user.id);
      usersInfo.push({ id: regJson.data.user.id, cookie: mergedCookie, csrf: csrfToken });
    }

    // Establish friendships from VU 0 to VUs 1..N and accept private group invitations
    for (let i = 1; i < usersInfo.length; i++) {
      const reqRes = await fetch(`${baseUrl}/api/friends/requests`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": usersInfo[0].csrf,
          Cookie: usersInfo[0].cookie,
        },
        body: JSON.stringify({ targetUserId: usersInfo[i].id }),
      });
      const reqJson = (await reqRes.json()) as { data: { request: { id: number } } };
      await fetch(`${baseUrl}/api/friends/requests/${reqJson.data.request.id}/accept`, {
        method: "POST",
        headers: {
          "X-CSRF-Token": usersInfo[i].csrf,
          Cookie: usersInfo[i].cookie,
        },
      });
    }

    // Create shared load test group with friend invitations
    const groupRes = await fetch(`${baseUrl}/api/conversations/group`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": usersInfo[0].csrf,
        Cookie: usersInfo[0].cookie,
      },
      body: JSON.stringify({
        name: `LoadGroup_${runId}`,
        invitedUserIds: usersInfo.slice(1).map((u) => u.id),
      }),
    });
    const groupJson = (await groupRes.json()) as { data: { conversation: { id: number } } };
    const groupId = groupJson.data.conversation.id;
    createdConvIds.push(groupId);

    for (let i = 1; i < usersInfo.length; i++) {
      const invRes = await fetch(`${baseUrl}/api/groups/invitations`, {
        headers: { Cookie: usersInfo[i].cookie },
      });
      const invJson = (await invRes.json()) as {
        data: { invitations: Array<{ id: number; conversationId: number }> };
      };
      const match = invJson.data.invitations.find((inv) => inv.conversationId === groupId);
      if (match) {
        await fetch(`${baseUrl}/api/groups/invitations/${match.id}/accept`, {
          method: "POST",
          headers: {
            "X-CSRF-Token": usersInfo[i].csrf,
            Cookie: usersInfo[i].cookie,
          },
        });
      }
    }

    // Scenario 1: Concurrent HTTP Health + Conversation Reads (15 VUs x 10 requests = 150 requests)
    const httpBucket: MetricBucket = { latenciesMs: [], successes: 0, failures: 0 };
    const httpStart = performance.now();
    await Promise.all(
      usersInfo.map(async (u) => {
        for (let iter = 0; iter < 10; iter++) {
          const t0 = performance.now();
          try {
            const r = await fetch(`${baseUrl}/api/conversations/${groupId}/messages?limit=25`, {
              headers: { Cookie: u.cookie },
            });
            httpBucket.latenciesMs.push(performance.now() - t0);
            if (r.ok) httpBucket.successes += 1;
            else httpBucket.failures += 1;
          } catch {
            httpBucket.latenciesMs.push(performance.now() - t0);
            httpBucket.failures += 1;
          }
        }
      }),
    );
    const httpElapsed = performance.now() - httpStart;

    // Scenario 2: 15 concurrent WebSocket VUs each sending 3 ACK-awaited messages (45 persisted WS messages)
    const wsBucket: MetricBucket = { latenciesMs: [], successes: 0, failures: 0 };
    const wsStart = performance.now();

    await Promise.all(
      usersInfo.map(
        (u, idx) =>
          new Promise<void>((resolve) => {
            const ws = new WebSocket(wsUrl, {
              headers: {
                Cookie: u.cookie,
                Origin: baseUrl,
              },
            });
            const sentTimes = new Map<string, number>();
            let m = 0;
            const totalPerClient = 3;
            let settled = false;

            const finish = () => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
                ws.close();
              }
              resolve();
            };

            const sendNext = () => {
              if (m >= totalPerClient) {
                finish();
                return;
              }
              const cid = `load-${runId}-${idx}-${m}`;
              m += 1;
              sentTimes.set(cid, performance.now());
              ws.send(
                JSON.stringify({
                  type: "message:send",
                  conversationId: groupId,
                  text: `Load test message ${idx}-${m}`,
                  clientMessageId: cid,
                }),
              );
            };

            const timer = setTimeout(() => {
              const completed = wsBucket.successes;
              void completed;
              const remaining = sentTimes.size + (totalPerClient - m);
              wsBucket.failures += remaining;
              finish();
            }, 30_000);

            ws.on("message", (raw) => {
              const ev = JSON.parse(raw.toString()) as { type: string; clientMessageId?: string };
              if (ev.type === "authenticated") {
                sendNext();
              } else if (ev.type === "message:ack" && ev.clientMessageId) {
                const start = sentTimes.get(ev.clientMessageId);
                if (start !== undefined) {
                  sentTimes.delete(ev.clientMessageId);
                  wsBucket.latenciesMs.push(performance.now() - start);
                  wsBucket.successes += 1;
                  sendNext();
                }
              } else if (ev.type === "error" && ev.clientMessageId) {
                sentTimes.delete(ev.clientMessageId);
                wsBucket.failures += 1;
                sendNext();
              }
            });

            ws.on("error", () => {
              wsBucket.failures += totalPerClient - m + sentTimes.size;
              finish();
            });
          }),
      ),
    );
    const wsElapsed = performance.now() - wsStart;

    const results = {
      environment: {
        nodeVersion: process.version,
        platform: process.platform,
        concurrencyVUs: concurrency,
        database: "Neon Cloud PostgreSQL (remote TLS)",
      },
      httpReadLoad: summarize("HTTP GET /messages (15 VUs x 10)", httpBucket, httpElapsed),
      websocketMessageAckLoad: summarize(
        "WS message:send -> message:ack (15 concurrent clients x 3)",
        wsBucket,
        wsElapsed,
      ),
    };

    console.log(JSON.stringify(results, null, 2));
  } finally {
    await wsHandle.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));

    try {
      const db = getDb();
      if (createdUserIds.length > 0) {
        await db.delete(messages).where(inArray(messages.senderId, createdUserIds));
      }
      if (createdConvIds.length > 0) {
        await db.delete(conversations).where(inArray(conversations.id, createdConvIds));
      }
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
    } finally {
      await closeDatabasePool();
    }
  }
}

main().catch((err) => {
  console.error("Load test failed:", err);
  process.exit(1);
});
