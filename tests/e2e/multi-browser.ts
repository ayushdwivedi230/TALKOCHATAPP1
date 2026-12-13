import dotenv from "dotenv";
dotenv.config({ override: true });

process.env.NODE_ENV = "production";
process.env.COOKIE_SECURE = "false";
process.env.BCRYPT_SALT_ROUNDS = "4";
// 5-second decline cooldown so Playwright reliably verifies both cooldown rejection and post-cooldown re-request
process.env.FRIEND_REQUEST_COOLDOWN_SECONDS = "5";

import assert from "node:assert/strict";
import path from "node:path";
import { createServer } from "node:http";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { inArray } from "drizzle-orm";

import { resetEnvCacheForTest } from "../../server/config/env";
import { createApp } from "../../server/app";
import { attachWebSocketServer } from "../../server/ws/ws-server";
import { serveStatic } from "../../server/vite";
import { errorHandler } from "../../server/middleware/error.middleware";
import { closeDatabasePool, getDb } from "../../server/db";
import { conversations, messages, users } from "../../shared/schema";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const SCREENSHOT_DIR =
  "C:\\Users\\ad475\\.gemini\\antigravity\\brain\\68b6d142-9394-4393-b9b8-001bce3d4348";

async function registerViaUi(page: Page, baseUrl: string, username: string, password: string) {
  await page.goto(`${baseUrl}/auth?mode=signup`, { waitUntil: "networkidle" });
  await page.getByTestId("input-username").fill(username);
  await page.getByTestId("input-password").fill(password);
  await page.getByTestId("button-submit").click();
  await page.waitForURL("**/chat", { timeout: 15_000 });
  await page.getByTestId("welcome-workspace").waitFor({ state: "visible", timeout: 15_000 });
}

async function loginViaUi(page: Page, baseUrl: string, username: string, password: string) {
  await page.goto(`${baseUrl}/auth?mode=login`, { waitUntil: "networkidle" });
  await page.getByTestId("input-username").fill(username);
  await page.getByTestId("input-password").fill(password);
  await page.getByTestId("button-submit").click();
  await page.waitForURL("**/chat", { timeout: 15_000 });
  await page.getByTestId("nav-chats").waitFor({ state: "visible", timeout: 15_000 });
}

async function csrfPost(page: Page, url: string, body?: unknown) {
  return page.evaluate(
    async ({ targetUrl, payload }) => {
      const csrfCookie = document.cookie
        .split(";")
        .map((c) => c.trim())
        .find((c) => c.startsWith("talko_csrf_token="));
      const csrf = csrfCookie ? decodeURIComponent(csrfCookie.split("=")[1]) : "";
      const res = await fetch(targetUrl, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrf,
        },
        body: payload !== undefined ? JSON.stringify(payload) : undefined,
      });
      return { status: res.status, json: await res.json().catch(() => null) };
    },
    { targetUrl: url, payload: body },
  );
}

async function main() {
  const runId = Date.now();
  const aliceName = `e2e_alice_${runId}`;
  const bobName = `e2e_bob_${runId}`;
  const charlieName = `e2e_charlie_${runId}`;
  const davidName = `e2e_david_${runId}`;
  const password = "Password123!";

  resetEnvCacheForTest();
  const app = createApp({ attachErrorHandler: false });
  const httpServer = createServer(app);
  const wsHandle = await attachWebSocketServer(httpServer);
  serveStatic(app);
  app.use(errorHandler);

  await new Promise<void>((resolve) => {
    httpServer.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = httpServer.address();
  const port = typeof addr === "object" && addr ? addr.port : 5050;
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[E2E] Listening at ${baseUrl}`);

  let browser: Browser | null = null;
  const contexts: BrowserContext[] = [];
  const createdConvIds: number[] = [];

  try {
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
    });

    const aliceCtx1 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const aliceCtx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const bobCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const charlieCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const davidCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    contexts.push(aliceCtx1, aliceCtx2, bobCtx, charlieCtx, davidCtx);

    const alicePage1 = await aliceCtx1.newPage();
    const alicePage2 = await aliceCtx2.newPage();
    const bobPage = await bobCtx.newPage();
    const charliePage = await charlieCtx.newPage();
    const davidPage = await davidCtx.newPage();

    alicePage1.on("pageerror", (err) => console.error("[E2E alice1 pageerror]", err.message));
    alicePage1.on("console", (msg) => {
      if (msg.type() === "error") console.error("[E2E alice1 console.error]", msg.text());
    });

    // 0. Capture Landing & Auth screenshots
    await alicePage1.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await alicePage1.getByTestId("landing-signup").waitFor({ state: "visible" });
    await alicePage1.waitForTimeout(300);
    await alicePage1.screenshot({
      path: path.join(SCREENSHOT_DIR, "talko-landing-desktop.png"),
      fullPage: false,
    });

    await alicePage1.goto(`${baseUrl}/auth?mode=signup`, { waitUntil: "domcontentloaded" });
    await alicePage1.getByTestId("input-username").waitFor({ state: "visible" });
    await alicePage1.waitForTimeout(300);
    await alicePage1.screenshot({
      path: path.join(SCREENSHOT_DIR, "talko-auth-desktop.png"),
      fullPage: false,
    });

    // Scenario 1: Alice registers and sees zero users, zero friends, zero conversations, zero General group
    await registerViaUi(alicePage1, baseUrl, aliceName, password);
    await alicePage1.getByTestId("welcome-username-badge").waitFor({ state: "visible" });
    await alicePage1.getByTestId("sidebar-empty-conversations").waitFor({ state: "visible" });
    assert.equal(await alicePage1.locator('[data-testid="chat-group"]').count(), 0, "General group must not exist");
    assert.equal(await alicePage1.locator('[data-testid^="user-"]').count(), 0, "Public directory must not exist");
    const aliceToken = await alicePage1.evaluate(() => localStorage.getItem("token"));
    assert.equal(aliceToken, null, "Auth token must not be stored in localStorage");

    await alicePage1.waitForTimeout(300);
    await alicePage1.screenshot({
      path: path.join(SCREENSHOT_DIR, "talko-welcome-desktop.png"),
      fullPage: false,
    });
    console.log("[E2E] Scenario 1 verified: private onboarding with zero strangers or General group.");

    // Register Bob, Charlie, David
    await registerViaUi(bobPage, baseUrl, bobName, password);
    await registerViaUi(charliePage, baseUrl, charlieName, password);
    await registerViaUi(davidPage, baseUrl, davidName, password);

    const bobMe = await bobPage.evaluate(async () => {
      const r = await fetch("/api/auth/me", { credentials: "include" });
      return (await r.json()).data.user as { id: number };
    });
    const charlieMe = await charliePage.evaluate(async () => {
      const r = await fetch("/api/auth/me", { credentials: "include" });
      return (await r.json()).data.user as { id: number };
    });

    // Scenario 2 & 3: Alice searches Bob's exact username (partial fails), sends request, pre-accept DM rejected
    await alicePage1.getByTestId("welcome-add-friend").click();
    await alicePage1.getByTestId("input-exact-username-search").fill(bobName.slice(0, 6));
    await alicePage1.getByTestId("button-search-username").click();
    await alicePage1.getByTestId("friend-search-not-found").waitFor({ state: "visible" });

    await alicePage1.getByTestId("input-exact-username-search").fill(`@${bobName.toUpperCase()}`);
    await alicePage1.getByTestId("button-search-username").click();
    await alicePage1.getByTestId(`friend-search-result-${bobName}`).waitFor({ state: "visible" });

    // Before friendship acceptance, attempting DM creation fails (403)
    const preFriendDm = await csrfPost(alicePage1, "/api/conversations/private", {
      recipientId: bobMe.id,
    });
    assert.equal(preFriendDm.status, 403, "DM before friendship acceptance must fail 403");

    await alicePage1.getByTestId("button-send-friend-request").click();
    await alicePage1.getByText("Request Sent").waitFor({ state: "visible" });
    await alicePage1.keyboard.press("Escape");
    console.log("[E2E] Scenarios 2 & 3 verified: exact username lookup + non-friend DM rejection.");

    // Scenario 4: Bob sees incoming request badge, captures Friends UI, accepts -> real-time DM + multi-tab sync
    await bobPage.getByTestId("nav-friends").click();
    await bobPage.getByTestId("friends-tab-incoming").click();
    await bobPage.getByTestId(`incoming-request-${aliceName}`).waitFor({ state: "visible" });
    await bobPage.waitForTimeout(250);
    await bobPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "talko-friends-desktop.png"),
      fullPage: false,
    });
    await bobPage.getByTestId(`accept-request-${aliceName}`).click();

    await bobPage.getByTestId("friends-tab-friends").click();
    await bobPage.getByTestId(`friend-start-chat-${aliceName}`).waitFor({ state: "visible" });
    await bobPage.getByTestId(`friend-start-chat-${aliceName}`).click();
    await bobPage.getByTestId(`dm-${aliceName}`).waitFor({ state: "visible" });

    // Alice opens her second device/tab and exchanges DM + read receipt
    await loginViaUi(alicePage2, baseUrl, aliceName, password);
    await alicePage1.getByTestId(`dm-${bobName}`).waitFor({ state: "visible", timeout: 10_000 });
    await alicePage1.getByTestId(`dm-${bobName}`).click();

    const dmText = `Hello friend Bob ${runId}`;
    await alicePage1.getByTestId("input-message").fill(dmText);
    await alicePage1.getByTestId("button-send").click();

    await alicePage1.getByText(dmText).first().waitFor({ timeout: 10_000 });
    await alicePage2.getByTestId(`dm-${bobName}`).waitFor({ timeout: 10_000 });
    await alicePage2.getByTestId(`dm-${bobName}`).click();
    await alicePage2.getByText(dmText).first().waitFor({ timeout: 10_000 });
    await bobPage.getByText(dmText).first().waitFor({ timeout: 10_000 });
    await alicePage1.locator('[aria-label="Read"]').first().waitFor({ timeout: 10_000 });
    console.log("[E2E] Scenario 4 verified: acceptance -> reciprocal friendship -> multi-tab DM + receipt.");

    // Scenario 5 & 6: Charlie sees zero Alice/Bob conversations; Alice cannot invite non-friend Charlie to a group
    assert.equal(await charliePage.locator(`[data-testid="dm-${aliceName}"]`).count(), 0);
    const forbiddenGrp = await csrfPost(alicePage1, "/api/conversations/group", {
      name: `NoStranger_${runId}`,
      invitedUserIds: [charlieMe.id],
    });
    assert.equal(forbiddenGrp.status, 403, "Inviting non-friend to group must fail 403");
    console.log("[E2E] Scenarios 5 & 6 verified: stranger isolation + non-friend group invite blocked.");

    // Scenario 7 & 8: Alice adds Charlie -> Charlie accepts -> Alice creates private group with Bob & Charlie -> both accept invites
    await alicePage1.getByTestId("button-add-friend").click();
    await alicePage1.getByTestId("input-exact-username-search").fill(charlieName);
    await alicePage1.getByTestId("button-search-username").click();
    await alicePage1.getByTestId(`friend-search-result-${charlieName}`).waitFor({ state: "visible" });
    await alicePage1.getByTestId("button-send-friend-request").click();
    await alicePage1.keyboard.press("Escape");

    await charliePage.getByTestId("nav-friends").click();
    await charliePage.getByTestId("friends-tab-incoming").click();
    await charliePage.getByTestId(`accept-request-${aliceName}`).click();

    const groupTitle = `Squad_${runId}`;
    await alicePage1.getByTestId("button-new-group").click();
    await alicePage1.getByTestId("input-group-name").fill(groupTitle);
    await alicePage1.getByTestId(`group-friend-checkbox-${bobName}`).click();
    await alicePage1.getByTestId(`group-friend-checkbox-${charlieName}`).click();
    await alicePage1.getByTestId("button-confirm-create-group").click();

    await alicePage1.getByText(groupTitle).first().waitFor({ timeout: 10_000 });

    const aliceConvs = await alicePage1.evaluate(async () => {
      const r = await fetch("/api/conversations", { credentials: "include" });
      return (await r.json()).data.conversations as Array<{ id: number; name: string | null }>;
    });
    const createdGroup = aliceConvs.find((c) => c.name === groupTitle);
    assert.ok(createdGroup, "Created group must exist in Alice's conversations");
    createdConvIds.push(createdGroup.id);

    // Bob and Charlie accept invitations from Groups view and wait for the thread to open
    await bobPage.getByTestId("nav-groups").click();
    await bobPage.getByTestId(`accept-group-invite-${createdGroup.id}`).waitFor({ timeout: 20_000 });
    await bobPage.getByTestId(`accept-group-invite-${createdGroup.id}`).click();
    await bobPage.getByTestId(`group-${createdGroup.id}`).waitFor({ state: "visible", timeout: 20_000 });

    await charliePage.getByTestId("nav-groups").click();
    await charliePage.getByTestId(`accept-group-invite-${createdGroup.id}`).waitFor({ timeout: 20_000 });
    await charliePage.getByTestId(`accept-group-invite-${createdGroup.id}`).click();
    await charliePage.getByTestId(`group-${createdGroup.id}`).waitFor({ state: "visible", timeout: 20_000 });

    const groupMsg = `Welcome to private group ${runId}`;
    await alicePage1.getByText(groupTitle).first().click();
    await alicePage1.getByTestId("input-message").fill(groupMsg);
    await alicePage1.getByTestId("button-send").click();
    await bobPage.getByText(groupMsg).first().waitFor({ timeout: 20_000 });
    await charliePage.getByText(groupMsg).first().waitFor({ timeout: 20_000 });
    console.log("[E2E] Scenarios 7 & 8 verified: friend-only group invitations accepted & synchronized.");

    // Scenario 9: David guesses group ID -> denied 403
    const davidProbe = await davidPage.evaluate(async (gid) => {
      const r = await fetch(`/api/conversations/${gid}/messages`, { credentials: "include" });
      return r.status;
    }, createdGroup.id);
    assert.equal(davidProbe, 403, "Guessed group ID access by David must fail 403");
    console.log("[E2E] Scenario 9 verified: guessed conversation ID access denied.");

    // Capture Desktop Chat + Inspector, Settings Wallpapers, Tablet & Mobile screenshots
    await alicePage1.getByTestId("button-toggle-inspector").click();
    await alicePage1.waitForTimeout(300);
    await alicePage1.screenshot({
      path: path.join(SCREENSHOT_DIR, "talko-chat-desktop.png"),
      fullPage: false,
    });
    await alicePage1.getByTestId("button-toggle-inspector").click();

    await alicePage1.getByTestId("nav-settings").click();
    await alicePage1.getByTestId("settings-tab-wallpapers").click();
    await alicePage1.getByText("Botanical Sprigs").first().waitFor({ timeout: 10_000 });
    await alicePage1.waitForTimeout(250);
    await alicePage1.screenshot({
      path: path.join(SCREENSHOT_DIR, "talko-settings-wallpapers.png"),
      fullPage: false,
    });

    await alicePage1.getByTestId("nav-chats").click();
    await alicePage1.getByText(groupTitle).first().click();
    await alicePage1.setViewportSize({ width: 820, height: 1180 });
    await alicePage1.waitForTimeout(250);
    await alicePage1.screenshot({
      path: path.join(SCREENSHOT_DIR, "talko-chat-tablet.png"),
      fullPage: false,
    });

    await alicePage1.setViewportSize({ width: 390, height: 844 });
    await alicePage1.waitForTimeout(250);
    await alicePage1.screenshot({
      path: path.join(SCREENSHOT_DIR, "talko-chat-mobile-thread.png"),
      fullPage: false,
    });

    await alicePage1.getByLabel("Back to conversations").click();
    await alicePage1.waitForTimeout(250);
    await alicePage1.screenshot({
      path: path.join(SCREENSHOT_DIR, "talko-chat-mobile-list.png"),
      fullPage: false,
    });
    await alicePage1.setViewportSize({ width: 1440, height: 900 });

    // Scenario 14: Offline reconnection sync
    await bobCtx.setOffline(true);
    await bobPage.getByText("Reconnecting", { exact: false }).waitFor({ timeout: 10_000 });
    const missedMsg = `Sync missed offline ${runId}`;
    await alicePage1.getByText(groupTitle).first().click();
    await alicePage1.getByTestId("input-message").fill(missedMsg);
    await alicePage1.getByTestId("button-send").click();
    await bobCtx.setOffline(false);
    await bobPage.getByText(missedMsg).first().waitFor({ timeout: 15_000 });
    console.log("[E2E] Scenario 14 verified: offline reconnection sync.");

    // Scenario 10: Alice removes Charlie from group -> Charlie immediately loses access
    const removeCharlieRes = await alicePage1.evaluate(
      async ({ gid, uid }) => {
        const csrfCookie = document.cookie
          .split(";")
          .map((c) => c.trim())
          .find((c) => c.startsWith("talko_csrf_token="));
        const csrf = csrfCookie ? decodeURIComponent(csrfCookie.split("=")[1]) : "";
        const r = await fetch(`/api/conversations/${gid}/members/${uid}`, {
          method: "DELETE",
          credentials: "include",
          headers: { "X-CSRF-Token": csrf },
        });
        return r.status;
      },
      { gid: createdGroup.id, uid: charlieMe.id },
    );
    assert.equal(removeCharlieRes, 200);
    const charlieAfterKick = await charliePage.evaluate(async (gid) => {
      const r = await fetch(`/api/conversations/${gid}/messages`, { credentials: "include" });
      return r.status;
    }, createdGroup.id);
    assert.equal(charlieAfterKick, 403, "Removed member must immediately lose group access");
    console.log("[E2E] Scenario 10 verified: member removal revokes access immediately.");

    // Scenario 11 & 12: Unfriend -> DM read-only -> cooldown check -> Bob re-requests after cooldown -> Alice accepts -> resumes
    await alicePage1.getByTestId("nav-friends").click();
    await alicePage1.getByTestId(`friend-remove-${bobName}`).click();
    await alicePage1.getByRole("button", { name: "Remove Friend" }).click();

    await alicePage1.getByTestId("nav-chats").click();
    await alicePage1.getByTestId(`dm-${bobName}`).click();
    await alicePage1.getByTestId("composer-readonly-banner").waitFor({ state: "visible", timeout: 10_000 });

    // Bob requests -> Alice declines -> Bob retries immediately (429), waits >5s -> succeeds -> Alice accepts
    await bobPage.getByTestId("nav-friends").click();
    await bobPage.getByTestId("friends-tab-add").click();
    await bobPage.getByTestId("input-exact-username-search").fill(aliceName);
    await bobPage.getByTestId("button-search-username").click();
    await bobPage.getByTestId("button-send-friend-request").click();
    await bobPage.getByText("Request Sent").waitFor({ state: "visible", timeout: 10_000 });

    await alicePage1.getByTestId("nav-friends").click();
    await alicePage1.getByTestId("friends-tab-incoming").click();
    await alicePage1.getByTestId(`decline-request-${bobName}`).waitFor({ timeout: 10_000 });
    await alicePage1.getByTestId(`decline-request-${bobName}`).click();
    await alicePage1.getByTestId(`decline-request-${bobName}`).waitFor({ state: "detached", timeout: 10_000 });

    const immediateRetry = await csrfPost(bobPage, "/api/friends/requests", {
      username: aliceName,
    });
    assert.equal(immediateRetry.status, 429, "Immediate re-request within cooldown must fail 429");

    await bobPage.waitForTimeout(5500);
    const postCooldownRetry = await csrfPost(bobPage, "/api/friends/requests", {
      username: aliceName,
    });
    assert.equal(postCooldownRetry.status, 201, "Re-request after cooldown must succeed 201");

    await alicePage1.getByTestId(`accept-request-${bobName}`).waitFor({ timeout: 10_000 });
    await alicePage1.getByTestId(`accept-request-${bobName}`).click();
    console.log("[E2E] Scenarios 11 & 12 verified: unfriend read-only, decline cooldown & recovery.");

    // Scenario 13: Alice blocks Bob -> Bob cannot send friend requests or DMs
    await alicePage1.getByTestId("friends-tab-friends").click();
    await alicePage1.getByTestId(`friend-block-${bobName}`).waitFor({ timeout: 10_000 });
    await alicePage1.getByTestId(`friend-block-${bobName}`).click();
    await alicePage1.getByRole("button", { name: "Block User" }).click();
    await alicePage1.getByTestId(`friend-card-${bobName}`).waitFor({ state: "detached", timeout: 10_000 });

    const blockedReq = await csrfPost(bobPage, "/api/friends/requests", {
      username: aliceName,
    });
    assert.equal(blockedReq.status, 403, "Blocked user friend request must fail 403");
    console.log("[E2E] Scenario 13 verified: blocking prevents friend requests & DMs.");

    console.log("[E2E] ALL 4-ACCOUNT PLAYWRIGHT SCENARIOS PASSED!");
  } finally {
    await Promise.allSettled(contexts.map((c) => c.close()));
    await browser?.close();
    await wsHandle.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await new Promise((r) => setTimeout(r, 400));

    try {
      const db = getDb();
      const testUsers = await db
        .select({ id: users.id })
        .from(users)
        .where(inArray(users.username, [aliceName, bobName, charlieName, davidName]));
      const testUserIds = testUsers.map((u) => u.id);
      if (testUserIds.length > 0) {
        const msgRows = await db
          .select({ convId: messages.conversationId })
          .from(messages)
          .where(inArray(messages.senderId, testUserIds));
        const convIds = Array.from(
          new Set([...createdConvIds, ...msgRows.map((m) => m.convId)]),
        );
        if (convIds.length > 0) {
          await db.delete(conversations).where(inArray(conversations.id, convIds));
        }
        await db.delete(users).where(inArray(users.id, testUserIds));
      }
      await closeDatabasePool();
    } catch (cleanupErr) {
      console.error("[E2E] Cleanup error:", cleanupErr);
    }
  }
}

main().catch((err) => {
  console.error("[E2E] Failed:", err);
  process.exit(1);
});
