import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { WebSocket } from "ws";
import { loadEnv, resetEnvCacheForTest } from "../../server/config/env";
import { sanitizeLogMeta } from "../../server/config/logger";
import { signAccessToken, verifyAccessToken } from "../../server/utils/crypto";
import { mapDatabaseError, isUniqueViolation } from "../../server/utils/db-errors";
import {
  buildDmKey,
  canAddGroupMembers,
  canManageGroupMetadata,
  canRemoveGroupMember,
} from "../../server/services/conversations.service";
import { normalizeMimeType } from "../../server/services/uploads.service";
import { canonicalPair } from "../../server/repositories/friends.repository";
import { rtcService } from "../../server/services/rtc.service";
import { normalizeDatabaseConnectionString } from "../../server/db";
import { WsPresenceRegistry } from "../../server/ws/ws-presence";
import { parseCookieHeader } from "../../server/ws/ws-auth";
import type { AuthenticatedWsClient } from "../../server/ws/ws-types";
import { registerInputSchema } from "../../shared/types";

describe("Environment validation", () => {
  const validEnv = {
    NODE_ENV: "test",
    PORT: "5000",
    DATABASE_URL: "postgresql://user:pass@localhost:5432/talko",
    JWT_ACCESS_SECRET: "a".repeat(32),
    JWT_REFRESH_SECRET: "b".repeat(32),
  };

  beforeEach(() => {
    resetEnvCacheForTest();
  });

  afterEach(() => {
    resetEnvCacheForTest();
  });

  it("parses valid environment variables", () => {
    const env = loadEnv(validEnv);
    expect(env.PORT).toBe(5000);
    expect(env.ALLOWED_ORIGINS).toContain("http://localhost:5000");
    expect(env.COOKIE_SECURE).toBe(false);
    expect(env.STUN_SERVER_LIST.length).toBeGreaterThan(0);
  });

  it("fails fast when JWT_ACCESS_SECRET is missing or too short", () => {
    expect(() => loadEnv({ ...validEnv, JWT_ACCESS_SECRET: "short" })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });

  it("fails fast when access and refresh secrets are identical", () => {
    expect(() =>
      loadEnv({ ...validEnv, JWT_REFRESH_SECRET: validEnv.JWT_ACCESS_SECRET }),
    ).toThrow(/distinct/);
  });

  it("fails fast when DATABASE_URL is missing", () => {
    expect(() => loadEnv({ ...validEnv, DATABASE_URL: "" })).toThrow(/DATABASE_URL/);
  });
});

describe("Structured log redaction", () => {
  it("redacts sensitive credentials, tokens, cookies, and message content", () => {
    const sanitized = sanitizeLogMeta({
      userId: 42,
      password: "SuperSecretPassword1!",
      refreshToken: "raw-refresh-token",
      authorization: "Bearer abc",
      cookie: "talko_access_token=xyz",
      text: "Private message body",
      nested: {
        accessToken: "jwt-token",
        safeField: "ok",
      },
    }) as Record<string, unknown>;

    expect(sanitized.userId).toBe(42);
    expect(sanitized.password).toBe("[REDACTED]");
    expect(sanitized.refreshToken).toBe("[REDACTED]");
    expect(sanitized.authorization).toBe("[REDACTED]");
    expect(sanitized.cookie).toBe("[REDACTED]");
    expect(sanitized.text).toBe("[REDACTED]");
    expect((sanitized.nested as Record<string, unknown>).accessToken).toBe("[REDACTED]");
    expect((sanitized.nested as Record<string, unknown>).safeField).toBe("ok");
  });
});

describe("Access token signing and verification", () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    resetEnvCacheForTest();
    process.env.NODE_ENV = "test";
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/talko";
    process.env.JWT_ACCESS_SECRET = "x".repeat(48);
    process.env.JWT_REFRESH_SECRET = "y".repeat(48);
  });

  afterEach(() => {
    process.env = { ...prevEnv };
    resetEnvCacheForTest();
  });

  it("signs and verifies valid access token claims", () => {
    const token = signAccessToken(7, "550e8400-e29b-41d4-a716-446655440000", "alice");
    const claims = verifyAccessToken(token);
    expect(claims.sub).toBe(7);
    expect(claims.sid).toBe("550e8400-e29b-41d4-a716-446655440000");
    expect(claims.username).toBe("alice");
    expect(claims.type).toBe("access");
  });

  it("rejects tampered tokens", () => {
    const token = signAccessToken(7, "550e8400-e29b-41d4-a716-446655440000", "alice");
    const tampered = token.slice(0, -4) + "zzzz";
    expect(() => verifyAccessToken(tampered)).toThrow(/Invalid or expired access token/);
  });
});

describe("Database error mapper", () => {
  it("maps Postgres unique constraint violations", () => {
    const usernameErr = mapDatabaseError({ code: "23505", constraint: "users_username_unique" });
    expect(usernameErr?.statusCode).toBe(409);
    expect(usernameErr?.code).toBe("USERNAME_TAKEN");

    const dmErr = mapDatabaseError({ code: "23505", constraint: "conversations_dm_key_key" });
    expect(dmErr?.statusCode).toBe(409);
    expect(dmErr?.code).toBe("DUPLICATE_CONVERSATION");

    expect(isUniqueViolation({ code: "23505", constraint: "uq_messages_idempotency" }, "idempotency")).toBe(
      true,
    );
  });

  it("maps foreign key and connectivity errors", () => {
    expect(mapDatabaseError({ code: "23503" })?.statusCode).toBe(400);
    expect(mapDatabaseError({ code: "57P01" })?.statusCode).toBe(503);
    expect(mapDatabaseError(new Error("generic"))).toBeNull();
  });
});

describe("Conversation domain policies and password validation", () => {
  it("computes symmetric dmKey regardless of argument order", () => {
    expect(buildDmKey(10, 3)).toBe("3:10");
    expect(buildDmKey(3, 10)).toBe("3:10");
  });

  it("enforces group role permissions accurately", () => {
    expect(canManageGroupMetadata("owner")).toBe(true);
    expect(canManageGroupMetadata("admin")).toBe(true);
    expect(canManageGroupMetadata("member")).toBe(false);

    expect(canAddGroupMembers("owner", "admin")).toBe(true);
    expect(canAddGroupMembers("admin", "admin")).toBe(false);
    expect(canAddGroupMembers("admin", "member")).toBe(true);
    expect(canAddGroupMembers("member", "member")).toBe(false);

    expect(canRemoveGroupMember(1, "admin", 2, "member")).toBe(true);
    expect(canRemoveGroupMember(1, "admin", 2, "admin")).toBe(false);
    expect(canRemoveGroupMember(1, "admin", 2, "owner")).toBe(false);
    expect(canRemoveGroupMember(1, "owner", 2, "admin")).toBe(true);
    expect(canRemoveGroupMember(2, "member", 2, "member")).toBe(true);
  });

  it("enforces password complexity policy on registration", () => {
    expect(registerInputSchema.safeParse({ username: "alice", password: "weak" }).success).toBe(
      false,
    );
    expect(
      registerInputSchema.safeParse({ username: "alice", password: "alllowercase1" }).success,
    ).toBe(false);
    expect(
      registerInputSchema.safeParse({ username: "alice", password: "NoNumbersHere" }).success,
    ).toBe(false);
    expect(
      registerInputSchema.safeParse({ username: "alice", password: "StrongPass123" }).success,
    ).toBe(true);
  });
});

describe("Phase 2 WebSocket presence, cookie parsing, uploads, and RTC config", () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    resetEnvCacheForTest();
    process.env.NODE_ENV = "test";
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/talko";
    process.env.JWT_ACCESS_SECRET = "x".repeat(48);
    process.env.JWT_REFRESH_SECRET = "y".repeat(48);
  });

  afterEach(() => {
    process.env = { ...prevEnv };
    resetEnvCacheForTest();
  });

  it("tracks multi-tab connections per user and respects online privacy visibility", () => {
    const registry = new WsPresenceRegistry();
    const sentPayloads: string[] = [];
    const makeMockWs = (userId: number, username: string) =>
      ({
        userId,
        username,
        readyState: 1 as WebSocket["readyState"], // WebSocket.OPEN
        send: (data: string) => sentPayloads.push(data),
      }) as unknown as AuthenticatedWsClient;

    const tab1 = makeMockWs(1, "alice");
    const tab2 = makeMockWs(1, "alice");
    const bob = makeMockWs(2, "bob");

    expect(registry.addClient(1, tab1, true)).toBe(true);
    expect(registry.addClient(1, tab2, true)).toBe(false);
    expect(registry.addClient(2, bob, false)).toBe(true);

    // Bob has showOnlineStatus = false, so only Alice appears in visible online list
    expect(registry.getOnlineUsers()).toEqual([{ id: 1, username: "alice" }]);
    expect(registry.isUserVisiblyOnline(2)).toBe(false);
    expect(registry.isUserOnline(2)).toBe(true);

    // Closing 1 of Alice's 2 tabs keeps Alice online
    expect(registry.removeClient(1, tab1)).toBe(false);
    expect(registry.isUserOnline(1)).toBe(true);

    // Emit delivers to remaining open tab of Alice
    registry.emitToUsers([1], { type: "pong", serverTime: "2026-01-01T00:00:00Z" });
    expect(sentPayloads).toHaveLength(1);

    // Closing second tab brings Alice offline
    expect(registry.removeClient(1, tab2)).toBe(true);
    expect(registry.isUserOnline(1)).toBe(false);
  });

  it("parses cookie headers and normalizes MIME types safely", () => {
    const parsed = parseCookieHeader("talko_csrf_token=abc%3D123; talko_access_token=jwt.token");
    expect(parsed.talko_csrf_token).toBe("abc=123");
    expect(parsed.talko_access_token).toBe("jwt.token");
    expect(normalizeMimeType("Audio/WebM; codecs=opus")).toBe("audio/webm");
  });

  it("builds ICE server configuration with optional TURN credentials", () => {
    process.env.STUN_URLS = "stun:stun.l.google.com:19302";
    process.env.TURN_URL = "";
    resetEnvCacheForTest();
    const stunOnly = rtcService.getConfig();
    expect(stunOnly.turnConfigured).toBe(false);
    expect(stunOnly.iceServers).toHaveLength(1);

    process.env.TURN_URL = "turn:turn.example.com:3478";
    process.env.TURN_USERNAME = "user";
    process.env.TURN_CREDENTIAL = "pass";
    resetEnvCacheForTest();
    const withTurn = rtcService.getConfig();
    expect(withTurn.turnConfigured).toBe(true);
    expect(withTurn.iceServers).toHaveLength(2);
  });

  it("canonicalizes friendship user pairs symmetrically and enforces username policy", () => {
    expect(canonicalPair(12, 5)).toEqual([5, 12]);
    expect(canonicalPair(5, 12)).toEqual([5, 12]);
    expect(buildDmKey(12, 5)).toBe("5:12");
    expect(buildDmKey(5, 12)).toBe("5:12");

    expect(canAddGroupMembers("owner", "admin")).toBe(true);
    expect(canAddGroupMembers("admin", "member")).toBe(true);
    expect(canAddGroupMembers("admin", "admin")).toBe(false);
    expect(canAddGroupMembers("member", "member")).toBe(false);
    expect(canManageGroupMetadata("owner")).toBe(true);
    expect(canRemoveGroupMember(1, "admin", 2, "member")).toBe(true);
    expect(canRemoveGroupMember(1, "admin", 2, "owner")).toBe(false);

    expect(
      registerInputSchema.safeParse({ username: "valid_user-1", password: "StrongPass123" }).success,
    ).toBe(true);
    expect(
      registerInputSchema.safeParse({ username: "bad user!", password: "StrongPass123" }).success,
    ).toBe(false);
  });

  it("normalizes legacy sslmode aliases to verify-full when SSL is enabled", () => {
    expect(
      normalizeDatabaseConnectionString(
        "postgresql://user:pass@ep-demo.neon.tech/neondb?sslmode=require",
        true,
      ),
    ).toBe("postgresql://user:pass@ep-demo.neon.tech/neondb?sslmode=verify-full");

    expect(
      normalizeDatabaseConnectionString(
        "postgresql://user:pass@ep-demo.neon.tech/neondb?uselibpqcompat=true&sslmode=require",
        true,
      ),
    ).toBe("postgresql://user:pass@ep-demo.neon.tech/neondb?uselibpqcompat=true&sslmode=require");

    expect(
      normalizeDatabaseConnectionString("postgresql://user:pass@localhost:5432/talko", false),
    ).toBe("postgresql://user:pass@localhost:5432/talko");
  });
});
