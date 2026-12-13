import { WebSocket } from "ws";
import { conversationsRepository } from "../repositories/conversations.repository";
import { friendsRepository } from "../repositories/friends.repository";
import { callsRepository } from "../repositories/calls.repository";
import { usersRepository } from "../repositories/users.repository";
import { conversationsService } from "../services/conversations.service";
import { messagesService } from "../services/messages.service";
import { logger } from "../config/logger";
import { clientWsMessageSchema, type AuthenticatedWsClient } from "./ws-types";
import type { RealtimeAdapter } from "./ws-pubsub";
import type { WsPresenceRegistry } from "./ws-presence";

function sendWsError(
  ws: AuthenticatedWsClient,
  code: string,
  message: string,
  clientMessageId?: string,
) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "error", code, message, clientMessageId }));
  }
}

export async function handleWsClientMessage(
  ws: AuthenticatedWsClient,
  rawData: unknown,
  presence: WsPresenceRegistry,
  adapter: RealtimeAdapter,
): Promise<void> {
  if (!ws.userId || !ws.username) return;

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(String(rawData));
  } catch {
    sendWsError(ws, "INVALID_JSON", "Malformed JSON");
    return;
  }

  const parsed = clientWsMessageSchema.safeParse(parsedJson);
  if (!parsed.success) {
    sendWsError(ws, "INVALID_WS_EVENT", "Unsupported or invalid WebSocket event payload");
    return;
  }

  const msg = parsed.data;
  if (msg.type === "ping") {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "pong", serverTime: new Date().toISOString() }));
    }
    return;
  }

  if (msg.type === "typing") {
    try {
      await conversationsService.assertCanWriteInConversation(msg.conversationId, ws.userId);
      const memberIds = await conversationsRepository.listMemberUserIds(msg.conversationId);
      const recipients = memberIds.filter((id) => id !== ws.userId);
      await adapter.publishToUsers(recipients, {
        type: "typing",
        conversationId: msg.conversationId,
        userId: ws.userId,
        username: ws.username,
        isTyping: msg.isTyping,
      });
    } catch {
      // Unauthorized or unfriended typing ignored silently
    }
    return;
  }

  if (msg.type === "message:send") {
    try {
      const result = await messagesService.sendMessage(ws.userId, msg.conversationId, {
        text: msg.text,
        clientMessageId: msg.clientMessageId,
        replyToMessageId: msg.replyToMessageId,
        uploadIds: msg.uploadIds,
      });
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: "message:ack",
            clientMessageId: msg.clientMessageId,
            message: result.message,
            deduplicated: result.deduplicated,
          }),
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to send message";
      sendWsError(ws, "MESSAGE_SEND_FAILED", message, msg.clientMessageId);
    }
    return;
  }

  if (msg.type === "message:delivered") {
    try {
      await messagesService.updateReceipt(ws.userId, msg.conversationId, msg.messageId, "delivered");
    } catch (err) {
      logger.warn("ws.receipt_delivered_error", { userId: ws.userId, error: err });
    }
    return;
  }

  // WebRTC 1:1 authenticated signaling
  if (msg.type.startsWith("call:")) {
    try {
      const conv = await conversationsRepository.findById(msg.conversationId);
      if (!conv || conv.isLegacyArchived || conv.type !== "private") {
        sendWsError(ws, "CALL_UNSUPPORTED", "Calling is only supported in 1:1 conversations");
        return;
      }

      const memberIds = await conversationsRepository.listMemberUserIds(msg.conversationId);
      if (!memberIds.includes(ws.userId)) {
        sendWsError(ws, "FORBIDDEN", "You are not a member of this conversation");
        return;
      }

      const peerId = memberIds.find((id) => id !== ws.userId);
      if (!peerId) return;

      const isBlocked = await usersRepository.isEitherBlocked(ws.userId, peerId);
      if (isBlocked) {
        sendWsError(ws, "USER_BLOCKED", "Cannot place a call in a blocked conversation");
        return;
      }

      const areFriends = await friendsRepository.areFriends(ws.userId, peerId);
      if (!areFriends) {
        sendWsError(ws, "FRIENDSHIP_REQUIRED", "Only accepted friends can call each other");
        return;
      }

      if (msg.type === "call:offer") {
        await callsRepository.createLog({
          callId: msg.callId,
          conversationId: msg.conversationId,
          callerId: ws.userId,
          calleeId: peerId,
          mediaKind: msg.mediaKind,
          status: "ringing",
        });

        const peerUser = await usersRepository.findPublicById(peerId);
        const allowCallsFrom = peerUser?.profile?.preferences?.allowCallsFrom ?? "everyone";
        if (allowCallsFrom === "nobody") {
          await callsRepository.markEnded(msg.callId, "rejected");
          await adapter.publishToUsers([ws.userId], {
            type: "call:reject",
            callId: msg.callId,
            conversationId: msg.conversationId,
            fromUserId: peerId,
            reason: "User does not accept incoming calls",
          });
          return;
        }

        const peerOnline = await adapter.isUserVisiblyOnline(peerId) || presence.isUserOnline(peerId);
        if (!peerOnline) {
          await callsRepository.markEnded(msg.callId, "missed");
          await adapter.publishToUsers([ws.userId], {
            type: "call:reject",
            callId: msg.callId,
            conversationId: msg.conversationId,
            fromUserId: peerId,
            reason: "User is offline",
          });
          return;
        }

        const caller = await usersRepository.findPublicById(ws.userId);
        if (!caller) return;

        await adapter.publishToUsers([peerId], {
          type: "call:invite",
          callId: msg.callId,
          conversationId: msg.conversationId,
          fromUser: caller,
          mediaKind: msg.mediaKind,
          sdp: msg.sdp,
        });
      } else if (msg.type === "call:ringing") {
        await adapter.publishToUsers([peerId], {
          type: "call:ringing",
          callId: msg.callId,
          conversationId: msg.conversationId,
          fromUserId: ws.userId,
        });
      } else if (msg.type === "call:answer") {
        await callsRepository.markAnswered(msg.callId);
        await adapter.publishToUsers([peerId], {
          type: "call:answer",
          callId: msg.callId,
          conversationId: msg.conversationId,
          fromUserId: ws.userId,
          sdp: msg.sdp,
        });
      } else if (msg.type === "call:ice-candidate") {
        await adapter.publishToUsers([peerId], {
          type: "call:ice-candidate",
          callId: msg.callId,
          conversationId: msg.conversationId,
          fromUserId: ws.userId,
          candidate: msg.candidate,
        });
      } else if (msg.type === "call:reject") {
        await callsRepository.markEnded(msg.callId, "rejected");
        await adapter.publishToUsers([peerId], {
          type: "call:reject",
          callId: msg.callId,
          conversationId: msg.conversationId,
          fromUserId: ws.userId,
          reason: msg.reason,
        });
      } else if (msg.type === "call:hangup") {
        await callsRepository.markEnded(msg.callId, "ended");
        await adapter.publishToUsers([peerId], {
          type: "call:hangup",
          callId: msg.callId,
          conversationId: msg.conversationId,
          fromUserId: ws.userId,
          reason: msg.reason,
        });
      }
    } catch (err) {
      logger.error("ws.call_signaling_error", { userId: ws.userId, error: err });
      sendWsError(ws, "CALL_SIGNALING_ERROR", "Call signaling failed");
    }
  }
}
