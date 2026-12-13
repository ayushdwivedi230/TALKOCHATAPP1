import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer, type Server } from "http";
import request from "supertest";
import WebSocket from "ws";
import type { Express } from "express";
import { inArray } from "drizzle-orm";

import dotenv from "dotenv";
dotenv.config({ override: true });

process.env.NODE_ENV = "test";
process.env.BCRYPT_SALT_ROUNDS = "4";

import { resetEnvCacheForTest } from "../../server/config/env";
import { createApp } from "../../server/app";
import { attachWebSocketServer, type WsServerHandle } from "../../server/ws/ws-server";
import { closeDatabasePool, getDb } from "../../server/db";
import { conversations, users } from "../../shared/schema";

const hasDatabaseUrl = Boolean(process.env.DATABASE_URL);

function extractCookieValue(setCookies: string[] | undefined, name: string): string | null {
  if (!setCookies) return null;
  for (const header of setCookies) {
    const [pair] = header.split(";");
    const eqIdx = pair.indexOf("=");
    if (eqIdx === -1) continue;
    const k = pair.slice(0, eqIdx).trim();
    if (k === name) {
      return decodeURIComponent(pair.slice(eqIdx + 1).trim());
    }
  }
  return null;
}

function formatCookieHeader(setCookies: string[] | undefined): string {
  if (!setCookies) return "";
  return setCookies
    .map((h) => h.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
}

describe.skipIf(!hasDatabaseUrl)("Talko API & Realtime integration tests", () => {
  let app: Express;
  let httpServer: Server;
  let wsHandle: WsServerHandle;
  let serverPort: number;

  const runId = Date.now();
  const createdUserIds: number[] = [];
  const createdConversationIds: number[] = [];

  beforeAll(async () => {
    resetEnvCacheForTest();
    app = createApp();
    httpServer = createServer(app);
    wsHandle = await attachWebSocketServer(httpServer);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => {
        const addr = httpServer.address();
        serverPort = typeof addr === "object" && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await wsHandle?.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));

    const db = getDb();
    if (createdConversationIds.length > 0) {
      await db.delete(conversations).where(inArray(conversations.id, createdConversationIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await closeDatabasePool();
  });

  async function createAuthenticatedAgent(username: string, password = "Password123!") {
    const agent = request.agent(app);
    const csrfRes = await agent.get("/api/auth/csrf").expect(200);
    const csrfToken = csrfRes.body.data.csrfToken as string;

    const regRes = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", csrfToken)
      .send({ username, password })
      .expect(201);

    const user = regRes.body.data.user;
    createdUserIds.push(user.id);
    return {
      agent,
      csrfToken,
      user,
      registerHeaders: regRes.headers,
      cookieHeader: formatCookieHeader(regRes.headers["set-cookie"] as string[] | undefined),
    };
  }

  async function makeFriends(
    sender: Awaited<ReturnType<typeof createAuthenticatedAgent>>,
    receiver: Awaited<ReturnType<typeof createAuthenticatedAgent>>,
  ) {
    const reqRes = await sender.agent
      .post("/api/friends/requests")
      .set("X-CSRF-Token", sender.csrfToken)
      .send({ targetUserId: receiver.user.id })
      .expect(201);
    const requestId = reqRes.body.data.request.id as number;
    await receiver.agent
      .post(`/api/friends/requests/${requestId}/accept`)
      .set("X-CSRF-Token", receiver.csrfToken)
      .expect(200);
  }

  async function acceptGroupInvite(
    invitee: Awaited<ReturnType<typeof createAuthenticatedAgent>>,
    conversationId: number,
  ) {
    const listRes = await invitee.agent.get("/api/groups/invitations").expect(200);
    const match = (listRes.body.data.invitations as Array<{ id: number; conversationId: number }>).find(
      (i) => i.conversationId === conversationId,
    );
    expect(match).toBeDefined();
    await invitee.agent
      .post(`/api/groups/invitations/${match!.id}/accept`)
      .set("X-CSRF-Token", invitee.csrfToken)
      .expect(200);
  }

  it("reports liveness, database readiness, and RTC STUN/TURN configuration", async () => {
    const health = await request(app).get("/api/health").expect(200);
    expect(health.body.success).toBe(true);
    expect(health.body.data.status).toBe("ok");

    const ready = await request(app).get("/api/ready").expect(200);
    expect(ready.body.success).toBe(true);
    expect(ready.body.data.ready).toBe(true);
    expect(ready.body.data.checks.database).toBe("up");

    const u = await createAuthenticatedAgent(`test_rtc_${runId}`);
    const rtc = await u.agent.get("/api/rtc/config").expect(200);
    expect(Array.isArray(rtc.body.data.iceServers)).toBe(true);
  });

  it("enforces CSRF protection, origin validation, and auth gates", async () => {
    const noCsrf = await request(app)
      .post("/api/auth/login")
      .send({ username: "x", password: "y" })
      .expect(403);
    expect(noCsrf.body.error.code).toBe("INVALID_CSRF_TOKEN");

    const badOrigin = await request(app)
      .get("/api/conversations")
      .set("Origin", "https://evil.example.com")
      .expect(403);
    expect(badOrigin.body.error.code).toBe("INVALID_ORIGIN");

    const unauth = await request(app).get("/api/conversations").expect(401);
    expect(unauth.body.error.code).toBe("UNAUTHORIZED");
  });

  it("supports HttpOnly cookie auth, refresh rotation, reuse detection, and logout revocation", async () => {
    const { agent, csrfToken, registerHeaders } = await createAuthenticatedAgent(
      `test_auth_${runId}`,
    );

    const setCookies = registerHeaders["set-cookie"] as string[] | undefined;
    const accessCookieHeader = setCookies?.find((c) => c.startsWith("talko_access_token="));
    const refresh1 = extractCookieValue(setCookies, "talko_refresh_token");
    expect(accessCookieHeader).toContain("HttpOnly");
    expect(refresh1).toBeTruthy();

    const meRes = await agent.get("/api/auth/me").expect(200);
    expect(meRes.body.data.user.username).toBe(`test_auth_${runId}`);
    expect(meRes.body.data.user.password).toBeUndefined();

    const refreshRes = await agent
      .post("/api/auth/refresh")
      .set("X-CSRF-Token", csrfToken)
      .expect(200);
    const refresh2 = extractCookieValue(
      refreshRes.headers["set-cookie"] as string[] | undefined,
      "talko_refresh_token",
    );
    expect(refresh2).toBeTruthy();
    expect(refresh2).not.toBe(refresh1);

    const reuseRes = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", [
        `talko_csrf_token=${csrfToken}`,
        `talko_refresh_token=${encodeURIComponent(refresh1!)}`,
      ])
      .set("X-CSRF-Token", csrfToken)
      .expect(401);
    expect(reuseRes.body.error.code).toBe("TOKEN_REUSE_DETECTED");

    await agent.post("/api/auth/refresh").set("X-CSRF-Token", csrfToken).expect(401);

    const loginRes = await agent
      .post("/api/auth/login")
      .set("X-CSRF-Token", csrfToken)
      .send({ username: `test_auth_${runId}`, password: "Password123!" })
      .expect(200);
    expect(loginRes.body.data.user.username).toBe(`test_auth_${runId}`);

    const sessionsRes = await agent.get("/api/auth/sessions").expect(200);
    expect(sessionsRes.body.data.sessions.length).toBeGreaterThanOrEqual(1);

    await agent.post("/api/auth/logout").set("X-CSRF-Token", csrfToken).expect(200);
    await agent.get("/api/auth/me").expect(401);
  });

  it("deduplicates private conversations and enforces group roles & conversation isolation", async () => {
    const alice = await createAuthenticatedAgent(`test_alice_${runId}`);
    const bob = await createAuthenticatedAgent(`test_bob_${runId}`);
    const charlie = await createAuthenticatedAgent(`test_charlie_${runId}`);

    await makeFriends(alice, bob);
    await makeFriends(bob, charlie);

    const [dm1, dm2] = await Promise.all([
      alice.agent
        .post("/api/conversations/private")
        .set("X-CSRF-Token", alice.csrfToken)
        .send({ recipientId: bob.user.id }),
      bob.agent
        .post("/api/conversations/private")
        .set("X-CSRF-Token", bob.csrfToken)
        .send({ recipientId: alice.user.id }),
    ]);

    expect([200, 201]).toContain(dm1.status);
    expect([200, 201]).toContain(dm2.status);
    const dmId = dm1.body.data.conversation.id as number;
    expect(dm2.body.data.conversation.id).toBe(dmId);
    createdConversationIds.push(dmId);

    await charlie.agent.get(`/api/conversations/${dmId}`).expect(403);
    await charlie.agent.get(`/api/conversations/${dmId}/messages`).expect(403);
    await charlie.agent
      .post(`/api/conversations/${dmId}/messages`)
      .set("X-CSRF-Token", charlie.csrfToken)
      .send({ text: "Sneaky message" })
      .expect(403);

    const groupRes = await alice.agent
      .post("/api/conversations/group")
      .set("X-CSRF-Token", alice.csrfToken)
      .send({
        name: `Test Group ${runId}`,
        description: "Architecture validation",
        invitedUserIds: [bob.user.id],
      })
      .expect(201);
    const groupId = groupRes.body.data.conversation.id as number;
    createdConversationIds.push(groupId);
    expect(groupRes.body.data.conversation.myRole).toBe("owner");

    await acceptGroupInvite(bob, groupId);

    await bob.agent
      .patch(`/api/conversations/${groupId}`)
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ name: "Hijacked" })
      .expect(403);

    await alice.agent
      .patch(`/api/conversations/${groupId}/members/${bob.user.id}`)
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ role: "admin" })
      .expect(200);

    await bob.agent
      .post(`/api/conversations/${groupId}/invitations`)
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ userIds: [charlie.user.id] })
      .expect(201);
    await acceptGroupInvite(charlie, groupId);

    const updatedGroup = await bob.agent
      .patch(`/api/conversations/${groupId}`)
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ name: `Renamed Group ${runId}` })
      .expect(200);
    expect(updatedGroup.body.data.conversation.name).toBe(`Renamed Group ${runId}`);

    await bob.agent
      .delete(`/api/conversations/${groupId}/members/${alice.user.id}`)
      .set("X-CSRF-Token", bob.csrfToken)
      .expect(403);
  });

  it("supports Phase 2 replies, forwarding, pinning, search, unread sync, attachments, and blocking", async () => {
    const alice = await createAuthenticatedAgent(`test_p2_a_${runId}`);
    const bob = await createAuthenticatedAgent(`test_p2_b_${runId}`);
    const charlie = await createAuthenticatedAgent(`test_p2_c_${runId}`);

    await makeFriends(alice, bob);
    await makeFriends(alice, charlie);

    const dmRes = await alice.agent
      .post("/api/conversations/private")
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ recipientId: bob.user.id })
      .expect(201);
    const convId = dmRes.body.data.conversation.id as number;
    createdConversationIds.push(convId);

    const otherGroup = await alice.agent
      .post("/api/conversations/group")
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ name: `Forward Target ${runId}`, invitedUserIds: [charlie.user.id] })
      .expect(201);
    const groupId = otherGroup.body.data.conversation.id as number;
    createdConversationIds.push(groupId);
    await acceptGroupInvite(charlie, groupId);

    // Media upload validation: reject HTML, accept PNG
    await alice.agent
      .post("/api/uploads")
      .set("X-CSRF-Token", alice.csrfToken)
      .attach("file", Buffer.from("<script>alert(1)</script>"), {
        filename: "evil.html",
        contentType: "text/html",
      })
      .expect(400);

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const uploadRes = await alice.agent
      .post("/api/uploads")
      .set("X-CSRF-Token", alice.csrfToken)
      .attach("file", pngHeader, { filename: "sample.png", contentType: "image/png" })
      .expect(201);
    const uploadId = uploadRes.body.data.upload.uploadId as string;

    // Send message with attachment + idempotency
    const msg1Res = await alice.agent
      .post(`/api/conversations/${convId}/messages`)
      .set("X-CSRF-Token", alice.csrfToken)
      .send({
        text: `Quarterly report keyword_${runId}`,
        clientMessageId: `p2-idem-${runId}`,
        uploadIds: [uploadId],
      })
      .expect(201);
    const msg1 = msg1Res.body.data.message;
    expect(msg1.attachments).toHaveLength(1);
    expect(msg1.messageType).toBe("media");

    // Attachment download authorized for Bob (member), forbidden for Charlie (non-member)
    const attUrl = msg1.attachments[0].url as string;
    await bob.agent.get(attUrl).expect(200);
    await charlie.agent.get(attUrl).expect(403);

    // Reply + Pin + Search
    const replyRes = await alice.agent
      .post(`/api/conversations/${convId}/messages`)
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ text: "Please review this", replyToMessageId: msg1.id })
      .expect(201);
    expect(replyRes.body.data.message.replyTo.id).toBe(msg1.id);

    await alice.agent
      .post(`/api/conversations/${convId}/messages/${msg1.id}/pin`)
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ pinned: true })
      .expect(200);

    const pinnedList = await bob.agent
      .get(`/api/conversations/${convId}/messages/pinned`)
      .expect(200);
    expect(pinnedList.body.data.messages).toHaveLength(1);

    const convSearch = await bob.agent
      .get(`/api/conversations/${convId}/messages/search?q=keyword_${runId}`)
      .expect(200);
    expect(convSearch.body.data.messages).toHaveLength(1);

    const globalSearch = await bob.agent
      .get(`/api/search?q=keyword_${runId}`)
      .expect(200);
    expect(globalSearch.body.data.messages.length).toBeGreaterThanOrEqual(1);

    // Unread count before read -> 2; after markRead -> 0
    const bobConvsBefore = await bob.agent.get("/api/conversations").expect(200);
    const bobDmBefore = bobConvsBefore.body.data.conversations.find(
      (c: { id: number }) => c.id === convId,
    );
    expect(bobDmBefore.unreadCount).toBe(2);

    await bob.agent
      .post(`/api/conversations/${convId}/read`)
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ lastReadMessageId: replyRes.body.data.message.id })
      .expect(200);

    const bobConvsAfter = await bob.agent.get("/api/conversations").expect(200);
    const bobDmAfter = bobConvsAfter.body.data.conversations.find(
      (c: { id: number }) => c.id === convId,
    );
    expect(bobDmAfter.unreadCount).toBe(0);

    // Missed message sync after msg1.id returns replyRes
    const syncRes = await bob.agent
      .get(`/api/conversations/sync?cursors=${encodeURIComponent(JSON.stringify({ [convId]: msg1.id }))}`)
      .expect(200);
    expect(syncRes.body.data.missedMessages[convId]).toHaveLength(1);
    expect(syncRes.body.data.missedMessages[convId][0].id).toBe(replyRes.body.data.message.id);

    // Forward message to groupId
    const fwdRes = await alice.agent
      .post(`/api/conversations/${groupId}/messages/forward`)
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ sourceMessageId: msg1.id })
      .expect(201);
    expect(fwdRes.body.data.message.forwardedFromMessageId).toBe(msg1.id);

    // Conversation preferences: pin, archive, mute
    const prefRes = await bob.agent
      .patch(`/api/conversations/${convId}/preferences`)
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ isPinned: true, isArchived: true })
      .expect(200);
    expect(prefRes.body.data.conversation.isPinned).toBe(true);
    expect(prefRes.body.data.conversation.isArchived).toBe(true);

    // Blocking prevents message delivery
    await bob.agent
      .post(`/api/users/${alice.user.id}/block`)
      .set("X-CSRF-Token", bob.csrfToken)
      .expect(200);

    await alice.agent
      .post(`/api/conversations/${convId}/messages`)
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ text: "Blocked test" })
      .expect(403);

    await bob.agent
      .delete(`/api/users/${alice.user.id}/block`)
      .set("X-CSRF-Token", bob.csrfToken)
      .expect(200);
  });

  it("delivers authenticated WebSocket messages, acks, multi-device events, and privacy-aware calls", async () => {
    const alice = await createAuthenticatedAgent(`test_ws_a_${runId}`);
    const bob = await createAuthenticatedAgent(`test_ws_b_${runId}`);

    await makeFriends(alice, bob);

    const dmRes = await alice.agent
      .post("/api/conversations/private")
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ recipientId: bob.user.id })
      .expect(201);
    const convId = dmRes.body.data.conversation.id as number;
    createdConversationIds.push(convId);

    // Bob sets allowCallsFrom = 'nobody'
    await bob.agent
      .patch("/api/users/me/preferences")
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ allowCallsFrom: "nobody" })
      .expect(200);

    const connectWs = (cookieHeader: string) =>
      new Promise<{ ws: WebSocket; events: Record<string, unknown>[] }>((resolve, reject) => {
        const events: Record<string, unknown>[] = [];
        const ws = new WebSocket(`ws://127.0.0.1:${serverPort}/ws`, {
          headers: {
            Cookie: cookieHeader,
            Origin: `http://127.0.0.1:${serverPort}`,
          },
        });
        ws.on("message", (raw) => {
          const ev = JSON.parse(raw.toString()) as Record<string, unknown>;
          events.push(ev);
          if (ev.type === "authenticated") {
            resolve({ ws, events });
          }
        });
        ws.on("error", reject);
      });

    const aliceWs1 = await connectWs(alice.cookieHeader);
    const aliceWs2 = await connectWs(alice.cookieHeader); // multi-tab
    const bobWs = await connectWs(bob.cookieHeader);

    // Send via WS with clientMessageId and expect ack + multi-tab & cross-user delivery
    const cid = `ws-ack-${runId}`;
    aliceWs1.ws.send(
      JSON.stringify({
        type: "message:send",
        conversationId: convId,
        text: "Realtime hello!",
        clientMessageId: cid,
      }),
    );

    await new Promise<void>((resolve, reject) => {
      const deadline = Date.now() + 20000;
      const timer = setInterval(() => {
        const ack = aliceWs1.events.find(
          (e) => e.type === "message:ack" && e.clientMessageId === cid,
        );
        const tab2Created = aliceWs2.events.find(
          (e) =>
            e.type === "message:created" &&
            (e.message as { text?: string })?.text === "Realtime hello!",
        );
        const bobCreated = bobWs.events.find(
          (e) =>
            e.type === "message:created" &&
            (e.message as { text?: string })?.text === "Realtime hello!",
        );
        if (ack && tab2Created && bobCreated) {
          clearInterval(timer);
          resolve();
        } else if (Date.now() > deadline) {
          clearInterval(timer);
          reject(new Error("Timed out waiting for WS ack and multi-device delivery"));
        }
      }, 50);
    });

    // Call offer must be rejected due to Bob's allowCallsFrom = 'nobody'
    aliceWs1.ws.send(
      JSON.stringify({
        type: "call:offer",
        callId: `call-${runId}`,
        conversationId: convId,
        mediaKind: "audio",
        sdp: { type: "offer", sdp: "v=0" },
      }),
    );

    await new Promise<void>((resolve, reject) => {
      const deadline = Date.now() + 15000;
      const timer = setInterval(() => {
        const rejected = aliceWs1.events.find(
          (e) => e.type === "call:reject" && e.callId === `call-${runId}`,
        );
        if (rejected) {
          clearInterval(timer);
          resolve();
        } else if (Date.now() > deadline) {
          clearInterval(timer);
          reject(new Error("Timed out waiting for privacy call rejection"));
        }
      }, 50);
    });

    aliceWs1.ws.close();
    aliceWs2.ws.close();
    bobWs.ws.close();
  });

  it("supports per-user message deletion, clear history, delete conversation, unfriend, persistent wallpapers, and account deletion", async () => {
    const u1 = await createAuthenticatedAgent(`test_ux1_${runId}`);
    const u2 = await createAuthenticatedAgent(`test_ux2_${runId}`);

    await makeFriends(u1, u2);

    // Persistent theme & wallpaper preferences
    const prefRes = await u1.agent
      .patch("/api/users/me/preferences")
      .set("X-CSRF-Token", u1.csrfToken)
      .send({ themeMode: "dark", wallpaperId: "mountain-forest", wallpaperOpacity: 70 })
      .expect(200);
    expect(prefRes.body.data.user.profile.preferences.themeMode).toBe("dark");
    expect(prefRes.body.data.user.profile.preferences.wallpaperId).toBe("mountain-forest");
    expect(prefRes.body.data.user.profile.preferences.wallpaperOpacity).toBe(70);

    // Start private DM & send 2 messages
    const dm = await u1.agent
      .post("/api/conversations/private")
      .set("X-CSRF-Token", u1.csrfToken)
      .send({ recipientId: u2.user.id })
      .expect(201);
    const convId = dm.body.data.conversation.id as number;
    createdConversationIds.push(convId);

    const m1 = await u1.agent
      .post(`/api/conversations/${convId}/messages`)
      .set("X-CSRF-Token", u1.csrfToken)
      .send({ text: "Message A", clientMessageId: `ux-m1-${runId}` })
      .expect(201);
    const m2 = await u2.agent
      .post(`/api/conversations/${convId}/messages`)
      .set("X-CSRF-Token", u2.csrfToken)
      .send({ text: "Message B", clientMessageId: `ux-m2-${runId}` })
      .expect(201);

    const m1Id = m1.body.data.message.id as number;
    const m2Id = m2.body.data.message.id as number;

    // u1 cannot delete u2's message for everyone, but CAN delete it for self
    await u1.agent
      .delete(`/api/conversations/${convId}/messages/${m2Id}?scope=everyone`)
      .set("X-CSRF-Token", u1.csrfToken)
      .expect(403);

    await u1.agent
      .delete(`/api/conversations/${convId}/messages/${m2Id}?scope=me`)
      .set("X-CSRF-Token", u1.csrfToken)
      .expect(200);

    const u1List = await u1.agent.get(`/api/conversations/${convId}/messages`).expect(200);
    expect(u1List.body.data.items.some((x: { id: number }) => x.id === m2Id)).toBe(false);
    expect(u1List.body.data.items.some((x: { id: number }) => x.id === m1Id)).toBe(true);

    const u2List = await u2.agent.get(`/api/conversations/${convId}/messages`).expect(200);
    expect(u2List.body.data.items.some((x: { id: number }) => x.id === m2Id)).toBe(true);

    // u1 can delete own message for everyone
    await u1.agent
      .delete(`/api/conversations/${convId}/messages/${m1Id}?scope=everyone`)
      .set("X-CSRF-Token", u1.csrfToken)
      .expect(200);

    const u2AfterGlobal = await u2.agent.get(`/api/conversations/${convId}/messages`).expect(200);
    const deletedM1 = u2AfterGlobal.body.data.items.find((x: { id: number }) => x.id === m1Id);
    expect(deletedM1.deletedAt).toBeTruthy();

    // Clear history for u2 only
    await u2.agent
      .post(`/api/conversations/${convId}/clear`)
      .set("X-CSRF-Token", u2.csrfToken)
      .expect(200);
    const u2Cleared = await u2.agent.get(`/api/conversations/${convId}/messages`).expect(200);
    expect(u2Cleared.body.data.items.length).toBe(0);

    // u1 deletes conversation from chat list, then u2 sends new message -> DM reappears cleanly
    await u1.agent
      .delete(`/api/conversations/${convId}`)
      .set("X-CSRF-Token", u1.csrfToken)
      .expect(200);
    const u1ConvsAfterDel = await u1.agent.get("/api/conversations").expect(200);
    expect(u1ConvsAfterDel.body.data.conversations.some((c: { id: number }) => c.id === convId)).toBe(false);

    await u2.agent
      .post(`/api/conversations/${convId}/messages`)
      .set("X-CSRF-Token", u2.csrfToken)
      .send({ text: "New message after hide", clientMessageId: `ux-m3-${runId}` })
      .expect(201);

    const u1AfterNew = await u1.agent.get(`/api/conversations/${convId}/messages`).expect(200);
    expect(u1AfterNew.body.data.items.length).toBe(1);
    expect(u1AfterNew.body.data.items[0].text).toBe("New message after hide");

    // Removing friend removes friendship cleanly without deleting u2's account
    await u1.agent
      .delete(`/api/friends/${u2.user.id}`)
      .set("X-CSRF-Token", u1.csrfToken)
      .expect(200);
    const u1Friends = await u1.agent.get("/api/friends").expect(200);
    expect(
      (u1Friends.body.data.friends as Array<{ friendId: number }>).some((x) => x.friendId === u2.user.id),
    ).toBe(false);
    // Past history stays readable read-only, while new messaging is rejected until re-friended
    await u1.agent.get(`/api/conversations/${convId}/messages`).expect(200);
    await u1.agent
      .post(`/api/conversations/${convId}/messages`)
      .set("X-CSRF-Token", u1.csrfToken)
      .send({ text: "Blocked after unfriend" })
      .expect(403);
    // u2's account still authenticates normally
    await u2.agent.get("/api/auth/me").expect(200);

    // Account deletion requires valid password + DELETE confirmation
    await u2.agent
      .post("/api/auth/delete-account")
      .set("X-CSRF-Token", u2.csrfToken)
      .send({ password: "WrongPassword!", confirmation: "DELETE" })
      .expect(401);

    await u2.agent
      .post("/api/auth/delete-account")
      .set("X-CSRF-Token", u2.csrfToken)
      .send({ password: "Password123!", confirmation: "DELETE" })
      .expect(200);

    await u2.agent.get("/api/auth/me").expect(401);
  });

  it("enforces complete friendship-based privacy graph, group consent, cooldowns, blocking, and scoped WebSockets (Scenarios 1-15)", async () => {
    // Scenario 1: Alice registers with zero users, friends, conversations, and zero General groups
    const alice = await createAuthenticatedAgent(`soc_alice_${runId}`);
    const bob = await createAuthenticatedAgent(`soc_bob_${runId}`);
    const charlie = await createAuthenticatedAgent(`soc_charlie_${runId}`);
    const david = await createAuthenticatedAgent(`soc_david_${runId}`);

    await alice.agent.get("/api/users").expect(404);
    const removedSearchRes = await alice.agent.get("/api/users/search?q=bob");
    expect([400, 404]).toContain(removedSearchRes.status);

    const aliceInitConvs = await alice.agent.get("/api/conversations").expect(200);
    expect(aliceInitConvs.body.data.conversations).toHaveLength(0);
    const aliceInitFriends = await alice.agent.get("/api/friends").expect(200);
    expect(aliceInitFriends.body.data.friends).toHaveLength(0);

    // Scenario 2: Exact username lookup only (with @ & case-insensitive), rejects self & unauthenticated callers
    const exactLookup = await alice.agent
      .get(`/api/friends/search?username=${encodeURIComponent(`@${bob.user.username.toUpperCase()}`)}`)
      .expect(200);
    expect(exactLookup.body.data.found).toBe(true);
    expect(exactLookup.body.data.user.id).toBe(bob.user.id);
    expect(exactLookup.body.data.user.relationshipStatus).toBe("none");

    // Partial match returns found: false
    const partialLookup = await alice.agent
      .get(`/api/friends/search?username=${encodeURIComponent(bob.user.username.slice(0, 6))}`)
      .expect(200);
    expect(partialLookup.body.data.found).toBe(false);

    // Unauthenticated lookup rejected
    await request(app).get(`/api/friends/search?username=${bob.user.username}`).expect(401);

    // Self search rejected
    await alice.agent.get(`/api/friends/search?username=${alice.user.username}`).expect(400);

    // Scenario 3: Alice tries to DM Bob before sending/accepting request -> rejected 403
    await alice.agent
      .post("/api/conversations/private")
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ recipientId: bob.user.id })
      .expect(403);

    const sendReqRes = await alice.agent
      .post("/api/friends/requests")
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ targetUserId: bob.user.id })
      .expect(201);
    const req1Id = sendReqRes.body.data.request.id as number;

    // Duplicate outgoing request rejected (409)
    await alice.agent
      .post("/api/friends/requests")
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ targetUserId: bob.user.id })
      .expect(409);

    // Stranger Charlie cannot accept Alice -> Bob request
    await charlie.agent
      .post(`/api/friends/requests/${req1Id}/accept`)
      .set("X-CSRF-Token", charlie.csrfToken)
      .expect(403);

    // Still not accepted -> DM still rejected
    await alice.agent
      .post("/api/conversations/private")
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ recipientId: bob.user.id })
      .expect(403);

    // Scenario 4 & 14: Bob accepts request -> reciprocal friendship; simultaneous mutual request test with Charlie & David
    const acceptRes = await bob.agent
      .post(`/api/friends/requests/${req1Id}/accept`)
      .set("X-CSRF-Token", bob.csrfToken)
      .expect(200);
    expect(acceptRes.body.data.friendship.friendId).toBe(alice.user.id);

    const aliceFriendsAfter = await alice.agent.get("/api/friends").expect(200);
    expect(aliceFriendsAfter.body.data.friends.map((f: { friendId: number }) => f.friendId)).toContain(
      bob.user.id,
    );

    const aliceBobDm = await alice.agent
      .post("/api/conversations/private")
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ recipientId: bob.user.id })
      .expect(201);
    const dmId = aliceBobDm.body.data.conversation.id as number;
    createdConversationIds.push(dmId);

    // Simultaneous mutual friend requests (Charlie requests David, then David requests Charlie -> auto-accepts cleanly)
    await charlie.agent
      .post("/api/friends/requests")
      .set("X-CSRF-Token", charlie.csrfToken)
      .send({ targetUserId: david.user.id })
      .expect(201);
    const autoAcceptRes = await david.agent
      .post("/api/friends/requests")
      .set("X-CSRF-Token", david.csrfToken)
      .send({ targetUserId: charlie.user.id })
      .expect(200);
    expect(autoAcceptRes.body.data.autoAccepted).toBe(true);

    // Scenario 5: Charlie has zero visibility of Alice<->Bob DM or profile metadata
    const charlieConvs = await charlie.agent.get("/api/conversations").expect(200);
    expect(charlieConvs.body.data.conversations).toHaveLength(0);
    await charlie.agent.get(`/api/conversations/${dmId}`).expect(403);
    await charlie.agent.get(`/api/users/${alice.user.id}`).expect(403);

    // Scenario 6: Alice cannot create a group inviting non-friend Charlie
    await alice.agent
      .post("/api/conversations/group")
      .set("X-CSRF-Token", alice.csrfToken)
      .send({
        name: `Forbidden Group ${runId}`,
        invitedUserIds: [charlie.user.id],
      })
      .expect(403);

    // Scenario 7 & 8: Alice becomes friends with Charlie, creates private group inviting Bob & Charlie
    await makeFriends(alice, charlie);
    const grpRes = await alice.agent
      .post("/api/conversations/group")
      .set("X-CSRF-Token", alice.csrfToken)
      .send({
        name: `Private Circle ${runId}`,
        description: "Accepted friends only",
        invitedUserIds: [bob.user.id, charlie.user.id],
      })
      .expect(201);
    const grpId = grpRes.body.data.conversation.id as number;
    createdConversationIds.push(grpId);

    // Before accepting invite, Bob cannot read or post in the group
    await bob.agent.get(`/api/conversations/${grpId}/messages`).expect(403);
    await acceptGroupInvite(bob, grpId);
    await acceptGroupInvite(charlie, grpId);

    await charlie.agent
      .post(`/api/conversations/${grpId}/messages`)
      .set("X-CSRF-Token", charlie.csrfToken)
      .send({ text: "Hello private group!", clientMessageId: `grp-hello-${runId}` })
      .expect(201);

    // Scenario 9: David guesses group ID -> access denied (403)
    await david.agent.get(`/api/conversations/${grpId}`).expect(403);
    await david.agent.get(`/api/conversations/${grpId}/messages`).expect(403);
    await david.agent
      .post(`/api/conversations/${grpId}/messages`)
      .set("X-CSRF-Token", david.csrfToken)
      .send({ text: "Intrusion" })
      .expect(403);

    // Scenario 10: Alice removes Charlie from group -> Charlie immediately loses access
    await alice.agent
      .delete(`/api/conversations/${grpId}/members/${charlie.user.id}`)
      .set("X-CSRF-Token", alice.csrfToken)
      .expect(200);
    await charlie.agent.get(`/api/conversations/${grpId}`).expect(403);
    await charlie.agent
      .post(`/api/conversations/${grpId}/messages`)
      .set("X-CSRF-Token", charlie.csrfToken)
      .send({ text: "Post-removal attempt" })
      .expect(403);

    // Scenario 11 & 12: Alice unfriends Bob -> DM becomes read-only; decline cooldown enforced -> Bob re-requests after cooldown -> accepted -> DM resumes
    await alice.agent
      .delete(`/api/friends/${bob.user.id}`)
      .set("X-CSRF-Token", alice.csrfToken)
      .expect(200);

    await alice.agent
      .post(`/api/conversations/${dmId}/messages`)
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ text: "Should fail after unfriend" })
      .expect(403);

    // Bob requests -> Alice declines -> immediate retry hits cooldown (429)
    process.env.FRIEND_REQUEST_COOLDOWN_SECONDS = "60";
    resetEnvCacheForTest();
    const retryReqRes = await bob.agent
      .post("/api/friends/requests")
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ targetUserId: alice.user.id })
      .expect(201);
    await alice.agent
      .post(`/api/friends/requests/${retryReqRes.body.data.request.id}/decline`)
      .set("X-CSRF-Token", alice.csrfToken)
      .expect(200);
    await bob.agent
      .post("/api/friends/requests")
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ targetUserId: alice.user.id })
      .expect(429);

    // Reset cooldown to 0 so request can succeed immediately
    process.env.FRIEND_REQUEST_COOLDOWN_SECONDS = "0";
    resetEnvCacheForTest();
    const reReqRes = await bob.agent
      .post("/api/friends/requests")
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ targetUserId: alice.user.id })
      .expect(201);
    await alice.agent
      .post(`/api/friends/requests/${reReqRes.body.data.request.id}/accept`)
      .set("X-CSRF-Token", alice.csrfToken)
      .expect(200);

    await bob.agent
      .post(`/api/conversations/${dmId}/messages`)
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ text: "Friends again!", clientMessageId: `re-friend-${runId}` })
      .expect(201);

    // Scenario 13: Alice blocks Bob -> removes friendship, prevents friend requests, DMs, and hides Bob's shared group messages locally for Alice
    await bob.agent
      .post(`/api/conversations/${grpId}/messages`)
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ text: "Bob message in shared group", clientMessageId: `bob-grp-${runId}` })
      .expect(201);

    await alice.agent
      .post(`/api/users/${bob.user.id}/block`)
      .set("X-CSRF-Token", alice.csrfToken)
      .expect(200);

    await bob.agent
      .post("/api/friends/requests")
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ targetUserId: alice.user.id })
      .expect(403);
    await bob.agent
      .post(`/api/conversations/${dmId}/messages`)
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ text: "Should be blocked" })
      .expect(403);

    // Alice's view of shared group hides Bob's messages without deleting them from Bob/others
    const aliceGrpMsgs = await alice.agent.get(`/api/conversations/${grpId}/messages`).expect(200);
    expect(
      (aliceGrpMsgs.body.data.items as Array<{ senderId: number }>).some((m) => m.senderId === bob.user.id),
    ).toBe(false);
    const bobGrpMsgs = await bob.agent.get(`/api/conversations/${grpId}/messages`).expect(200);
    expect(
      (bobGrpMsgs.body.data.items as Array<{ senderId: number }>).some((m) => m.senderId === bob.user.id),
    ).toBe(true);

    // Unblocking does NOT auto-restore friendship
    await alice.agent
      .delete(`/api/users/${bob.user.id}/block`)
      .set("X-CSRF-Token", alice.csrfToken)
      .expect(200);
    const friendsAfterUnblock = await alice.agent.get("/api/friends").expect(200);
    expect(
      (friendsAfterUnblock.body.data.friends as Array<{ friendId: number }>).some(
        (f) => f.friendId === bob.user.id,
      ),
    ).toBe(false);

    // Restore default env cooldown cache
    delete process.env.FRIEND_REQUEST_COOLDOWN_SECONDS;
    resetEnvCacheForTest();
  });
});
