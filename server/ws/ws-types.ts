import type { WebSocket } from "ws";
import { z } from "zod";

export interface AuthenticatedWsClient extends WebSocket {
  userId?: number;
  username?: string;
  sessionId?: string;
  connectionId?: string;
  isAlive?: boolean;
}

export const clientWsMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("ping"),
  }),
  z.object({
    type: z.literal("typing"),
    conversationId: z.number().int().positive(),
    isTyping: z.boolean(),
  }),
  z.object({
    type: z.literal("message:send"),
    conversationId: z.number().int().positive(),
    text: z.string().trim().min(1).max(4000),
    clientMessageId: z.string().trim().min(1).max(64),
    replyToMessageId: z.number().int().positive().optional(),
    uploadIds: z.array(z.string().uuid()).max(5).optional(),
  }),
  z.object({
    type: z.literal("message:delivered"),
    conversationId: z.number().int().positive(),
    messageId: z.number().int().positive(),
  }),
  z.object({
    type: z.literal("call:offer"),
    callId: z.string().trim().min(1).max(64),
    conversationId: z.number().int().positive(),
    mediaKind: z.enum(["audio", "video"]),
    sdp: z.unknown(),
  }),
  z.object({
    type: z.literal("call:ringing"),
    callId: z.string().trim().min(1).max(64),
    conversationId: z.number().int().positive(),
  }),
  z.object({
    type: z.literal("call:answer"),
    callId: z.string().trim().min(1).max(64),
    conversationId: z.number().int().positive(),
    sdp: z.unknown(),
  }),
  z.object({
    type: z.literal("call:ice-candidate"),
    callId: z.string().trim().min(1).max(64),
    conversationId: z.number().int().positive(),
    candidate: z.unknown(),
  }),
  z.object({
    type: z.literal("call:reject"),
    callId: z.string().trim().min(1).max(64),
    conversationId: z.number().int().positive(),
    reason: z.string().trim().max(120).optional(),
  }),
  z.object({
    type: z.literal("call:hangup"),
    callId: z.string().trim().min(1).max(64),
    conversationId: z.number().int().positive(),
    reason: z.string().trim().max(120).optional(),
  }),
]);

export type ClientWsMessage = z.infer<typeof clientWsMessageSchema>;
