import { z } from "zod";

export const messageIdParamSchema = z.object({
  messageId: z.coerce.number().int().positive("Invalid message ID"),
});

export const conversationMessagesParamSchema = z.object({
  conversationId: z.coerce.number().int().positive("Invalid conversation ID"),
});

export const attachmentIdParamSchema = z.object({
  attachmentId: z.coerce.number().int().positive("Invalid attachment ID"),
});

export const listMessagesQuerySchema = z.object({
  cursor: z.coerce.number().int().positive().optional(),
  afterId: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const searchMessagesQuerySchema = z.object({
  q: z.string().trim().min(1, "Search query is required").max(120),
});

export const attachmentInputSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(127),
  sizeBytes: z.coerce.number().int().min(1).max(50 * 1024 * 1024),
  storageKey: z.string().trim().min(1).max(512),
  url: z.string().trim().url().max(1024),
});

export const sendMessageBodySchema = z.object({
  text: z.string().trim().min(1, "Message text cannot be empty").max(4000),
  clientMessageId: z.string().trim().min(1).max(64).optional(),
  replyToMessageId: z.coerce.number().int().positive().optional(),
  uploadIds: z.array(z.string().uuid()).max(5).optional(),
  attachments: z.array(attachmentInputSchema).max(5).optional(),
});

export const forwardMessageBodySchema = z.object({
  sourceMessageId: z.coerce.number().int().positive("Source message ID is required"),
  clientMessageId: z.string().trim().min(1).max(64).optional(),
});

export const editMessageBodySchema = z.object({
  text: z.string().trim().min(1, "Message text cannot be empty").max(4000),
});

export const togglePinBodySchema = z.object({
  pinned: z.boolean().default(true),
});

export const toggleReactionBodySchema = z.object({
  emoji: z.string().trim().min(1, "Emoji is required").max(32),
});

export const updateReceiptBodySchema = z.object({
  status: z.enum(["sent", "delivered", "read"]),
});

export const deleteMessageQuerySchema = z.object({
  scope: z.enum(["me", "everyone"]).default("everyone"),
});
