import crypto from "crypto";
import type { Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { logger } from "../config/logger";
import { setWsBroadcaster } from "../services/ws-broadcaster";
import { friendsRepository } from "../repositories/friends.repository";
import { usersRepository } from "../repositories/users.repository";
import { authenticateWsUpgrade } from "./ws-auth";
import { handleWsClientMessage } from "./ws-handlers";
import { WsPresenceRegistry } from "./ws-presence";
import { createRealtimeAdapter } from "./ws-pubsub";
import { appMetrics } from "../utils/metrics";
import type { AuthenticatedWsClient } from "./ws-types";

export interface WsServerHandle {
  close: () => Promise<void>;
}

export async function attachWebSocketServer(httpServer: Server): Promise<WsServerHandle> {
  const wss = new WebSocketServer({
    server: httpServer,
    path: "/ws",
    maxPayload: 256 * 1024,
  });

  const presence = new WsPresenceRegistry();
  const adapter = await createRealtimeAdapter(presence);

  const getAuthorizedFriendIds = async (userId: number): Promise<number[]> => {
    const [friendIds, blockedByMe] = await Promise.all([
      friendsRepository.listFriendIds(userId),
      usersRepository.listBlockedUserIds(userId),
    ]);
    const blockedSet = new Set(blockedByMe);
    const candidates = friendIds.filter((fid) => !blockedSet.has(fid));
    const finalIds: number[] = [];
    for (const fid of candidates) {
      if (!(await usersRepository.isEitherBlocked(userId, fid))) {
        finalIds.push(fid);
      }
    }
    return finalIds;
  };

  const sendScopedOnlineFriendsToUser = async (userId: number) => {
    const [authorizedFriendIds, allOnline] = await Promise.all([
      getAuthorizedFriendIds(userId),
      adapter.getVisibleOnlineUsers(),
    ]);
    const allowedSet = new Set(authorizedFriendIds);
    const scopedOnline = allOnline.filter((u) => allowedSet.has(u.id));
    await adapter.publishToUsers([userId], {
      type: "online_users",
      users: scopedOnline,
    });
  };

  const notifyFriendsPresence = async (
    userId: number,
    isOnline: boolean,
    lastSeenAt: string | null,
  ) => {
    const friendIds = await getAuthorizedFriendIds(userId);
    if (friendIds.length === 0) return;
    await adapter.publishToUsers(friendIds, {
      type: "presence:update",
      userId,
      isOnline,
      lastSeenAt,
    });
  };

  setWsBroadcaster({
    emitToUsers: (userIds, event) => {
      void adapter.publishToUsers(userIds, event);
    },
    isUserVisiblyOnline: (userId) => presence.isUserVisiblyOnline(userId),
    updateUserVisibility: async (userId, showOnline) => {
      presence.setVisibility(userId, showOnline);
      if (presence.isUserOnline(userId)) {
        const user = await usersRepository.findPublicById(userId);
        if (user) {
          await adapter.registerPresence(userId, user.username, "visibility-sync", showOnline);
        }
        await notifyFriendsPresence(userId, showOnline, showOnline ? null : new Date().toISOString());
      }
    },
    syncPresenceForPair: async (userA, userB) => {
      const [aVis, bVis] = await Promise.all([
        adapter.isUserVisiblyOnline(userA),
        adapter.isUserVisiblyOnline(userB),
      ]);
      if (aVis) {
        await adapter.publishToUsers([userB], {
          type: "presence:update",
          userId: userA,
          isOnline: true,
          lastSeenAt: null,
        });
      }
      if (bVis) {
        await adapter.publishToUsers([userA], {
          type: "presence:update",
          userId: userB,
          isOnline: true,
          lastSeenAt: null,
        });
      }
    },
  });

  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients as Set<AuthenticatedWsClient>) {
      if (client.isAlive === false) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, 25_000);

  wss.on("connection", async (ws: AuthenticatedWsClient, req) => {
    ws.isAlive = true;
    ws.connectionId = crypto.randomUUID();

    ws.on("pong", () => {
      ws.isAlive = true;
    });

    try {
      const { user, sessionId } = await authenticateWsUpgrade(req);
      ws.userId = user.id;
      ws.username = user.username;
      ws.sessionId = sessionId;

      const showOnline = user.profile?.preferences?.showOnlineStatus ?? true;
      presence.addClient(user.id, ws, showOnline);
      appMetrics.incrementWsConnections();
      await adapter.registerPresence(user.id, user.username, ws.connectionId, showOnline);

      logger.info("ws.connected", {
        userId: user.id,
        sessionId,
        connectionId: ws.connectionId,
      });

      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: "authenticated",
            user,
            connectionId: ws.connectionId,
            serverTime: new Date().toISOString(),
          }),
        );
      }

      await sendScopedOnlineFriendsToUser(user.id);
      if (showOnline) {
        await notifyFriendsPresence(user.id, true, null);
      }
    } catch (err) {
      logger.warn("ws.auth_rejected", { error: err });
      ws.close(1008, "Authentication failed");
      return;
    }

    ws.on("message", (data) => {
      appMetrics.recordWsInbound();
      void handleWsClientMessage(ws, data, presence, adapter);
    });

    ws.on("close", async () => {
      if (ws.userId && ws.connectionId) {
        appMetrics.decrementWsConnections();
        const wentOffline = presence.removeClient(ws.userId, ws);
        await adapter.unregisterPresence(ws.userId, ws.connectionId);

        if (wentOffline) {
          const now = new Date();
          await usersRepository.createOrUpdateProfile(ws.userId, { lastSeenAt: now }).catch(() => {});
          await notifyFriendsPresence(ws.userId, false, now.toISOString());
        }

        logger.info("ws.disconnected", {
          userId: ws.userId,
          sessionId: ws.sessionId,
          connectionId: ws.connectionId,
        });
      }
    });

    ws.on("error", (err) => {
      logger.error("ws.client_error", { userId: ws.userId ?? null, error: err });
    });
  });

  return {
    close: async () => {
      clearInterval(heartbeatInterval);
      for (const client of wss.clients) {
        client.close(1001, "Server shutting down");
      }
      await new Promise<void>((resolve) => {
        wss.close(() => {
          logger.info("ws.server_closed");
          resolve();
        });
      });
      await adapter.close();
    },
  };
}
