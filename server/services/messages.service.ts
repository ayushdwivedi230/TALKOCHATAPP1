import type { MessageType, ReceiptStatus } from "@shared/schema";
import type {
  GlobalSearchResultsDTO,
  MessageDTO,
  PaginatedMessagesDTO,
  ReactionSummaryDTO,
  ReceiptDTO,
  SyncMessagesDTO,
} from "@shared/types";
import { getDb } from "../db";
import { conversationsRepository } from "../repositories/conversations.repository";
import { friendsRepository } from "../repositories/friends.repository";
import { messagesRepository } from "../repositories/messages.repository";
import { usersRepository } from "../repositories/users.repository";
import { isUniqueViolation } from "../utils/db-errors";
import { BadRequestError, ForbiddenError, NotFoundError } from "../utils/errors";
import { conversationsService } from "./conversations.service";
import { getWsBroadcaster } from "./ws-broadcaster";
import { appMetrics } from "../utils/metrics";

export interface SendMessageInput {
  text: string;
  clientMessageId?: string;
  replyToMessageId?: number;
  uploadIds?: string[];
  attachments?: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    storageKey: string;
    url: string;
  }[];
}

export class MessagesService {
  async listMessages(
    actorUserId: number,
    conversationId: number,
    query: { cursor?: number; afterId?: number; limit: number },
  ): Promise<PaginatedMessagesDTO> {
    const { conversation, membership } = await conversationsService.assertMembership(
      conversationId,
      actorUserId,
    );
    return messagesRepository.listByConversationCursor(conversationId, {
      ...query,
      viewerUserId: actorUserId,
      clearedBeforeMessageId: membership.clearedBeforeMessageId,
      excludeBlockedSenders: conversation.type === "group",
    });
  }

  async searchConversationMessages(
    actorUserId: number,
    conversationId: number,
    query: string,
  ): Promise<MessageDTO[]> {
    const { membership } = await conversationsService.assertMembership(conversationId, actorUserId);
    return messagesRepository.searchInConversation(
      conversationId,
      query,
      actorUserId,
      membership.clearedBeforeMessageId,
    );
  }

  async globalSearch(actorUserId: number, query: string): Promise<GlobalSearchResultsDTO> {
    const [contacts, conversationsList] = await Promise.all([
      friendsRepository.searchAcceptedFriends(actorUserId, query, 15),
      conversationsRepository.searchForUser(actorUserId, query, 15),
    ]);

    const userConversations = await conversationsRepository.listForUser(actorUserId);
    const convIds = userConversations.map((c) => c.id);
    const matchedMessages = await messagesRepository.searchAcrossConversations(
      convIds,
      query,
      actorUserId,
      25,
    );

    return {
      contacts,
      conversations: conversationsList,
      messages: matchedMessages,
    };
  }

  async syncMissedMessages(
    actorUserId: number,
    cursors: Record<number, number>,
  ): Promise<SyncMessagesDTO> {
    const convList = await conversationsRepository.listForUser(actorUserId);
    const missedMessages: Record<number, MessageDTO[]> = {};

    for (const conv of convList) {
      const afterId = cursors[conv.id];
      if (typeof afterId === "number" && afterId > 0) {
        const page = await messagesRepository.listByConversationCursor(conv.id, {
          afterId,
          limit: 100,
          viewerUserId: actorUserId,
        });
        if (page.items.length > 0) {
          missedMessages[conv.id] = page.items;
        }
      }
    }

    return {
      conversations: convList,
      missedMessages,
      syncedAt: new Date().toISOString(),
    };
  }

  async sendMessage(
    actorUserId: number,
    conversationId: number,
    input: SendMessageInput,
  ): Promise<{ message: MessageDTO; deduplicated: boolean }> {
    await conversationsService.assertCanWriteInConversation(conversationId, actorUserId);

    const memberIds = await conversationsRepository.listMemberUserIds(conversationId);

    if (input.replyToMessageId) {
      const parent = await messagesRepository.findById(input.replyToMessageId);
      if (!parent || parent.conversationId !== conversationId) {
        throw new BadRequestError(
          "Reply target message does not belong to this conversation",
          "INVALID_REPLY_TARGET",
        );
      }
    }

    if (input.clientMessageId) {
      const existing = await messagesRepository.findByIdempotencyKey(
        conversationId,
        actorUserId,
        input.clientMessageId,
      );
      if (existing) {
        return {
          message: await messagesRepository.hydrateMessage(existing),
          deduplicated: true,
        };
      }
    }

    const staged =
      input.uploadIds && input.uploadIds.length > 0
        ? await messagesRepository.findUnconsumedUploads(input.uploadIds, actorUserId)
        : [];

    if (input.uploadIds && staged.length !== input.uploadIds.length) {
      throw new BadRequestError(
        "One or more uploaded files are invalid or already attached",
        "INVALID_UPLOAD_IDS",
      );
    }

    let messageType: MessageType = "text";
    if (staged.some((s) => s.kind === "voice")) {
      messageType = "voice";
    } else if (staged.length > 0 || (input.attachments && input.attachments.length > 0)) {
      messageType = "media";
    }

    let createdResult: {
      msg: NonNullable<Awaited<ReturnType<typeof messagesRepository.findById>>>;
      createdAttachments: Awaited<ReturnType<typeof messagesRepository.createAttachments>>;
    };

    try {
      createdResult = await getDb().transaction(async (tx) => {
        const msg = await messagesRepository.create(
          {
            conversationId,
            senderId: actorUserId,
            text: input.text,
            messageType,
            clientMessageId: input.clientMessageId ?? null,
            replyToMessageId: input.replyToMessageId ?? null,
          },
          tx,
        );

        const createdAttachments: Awaited<
          ReturnType<typeof messagesRepository.createAttachments>
        > = [];

        if (staged.length > 0) {
          const inserted = await messagesRepository.createAttachments(
            msg.id,
            actorUserId,
            staged.map((s) => ({
              kind: s.kind,
              fileName: s.fileName,
              mimeType: s.mimeType,
              sizeBytes: s.sizeBytes,
              storageKey: s.storageKey,
              durationMs: s.durationMs,
              waveformJson: s.waveformJson,
            })),
            tx,
          );
          createdAttachments.push(...inserted);
          await messagesRepository.markUploadsConsumed(
            staged.map((s) => s.id),
            tx,
          );
        }

        if (input.attachments && input.attachments.length > 0) {
          const inserted = await messagesRepository.createAttachments(
            msg.id,
            actorUserId,
            input.attachments,
            tx,
          );
          createdAttachments.push(...inserted);
        }

        await conversationsRepository.touchLastMessageAt(conversationId, msg.createdAt, tx);
        await conversationsRepository.unhideAllMembers(conversationId, tx);
        await conversationsRepository.updateLastRead(conversationId, actorUserId, msg.id, tx);

        return { msg, createdAttachments };
      });
    } catch (err) {
      if (input.clientMessageId && isUniqueViolation(err, "idempotency")) {
        const existing = await messagesRepository.findByIdempotencyKey(
          conversationId,
          actorUserId,
          input.clientMessageId,
        );
        if (existing) {
          return {
            message: await messagesRepository.hydrateMessage(existing),
            deduplicated: true,
          };
        }
      }
      throw err;
    }

    const dto = await messagesRepository.buildCreatedMessageDto(
      createdResult.msg,
      createdResult.createdAttachments,
    );
    appMetrics.recordMessagePersisted();

    getWsBroadcaster().emitToUsers(memberIds, {
      type: "message:created",
      message: dto,
    });

    return { message: dto, deduplicated: false };
  }

  async forwardMessage(
    actorUserId: number,
    targetConversationId: number,
    input: { sourceMessageId: number; clientMessageId?: string },
  ): Promise<{ message: MessageDTO; deduplicated: boolean }> {
    const sourceMessage = await messagesRepository.findById(input.sourceMessageId);
    if (!sourceMessage || sourceMessage.deletedAt) {
      throw new NotFoundError("Source message not found", "MESSAGE_NOT_FOUND");
    }

    // Must be a member of source and authorized writer in target conversation
    await conversationsService.assertMembership(sourceMessage.conversationId, actorUserId);
    await conversationsService.assertCanWriteInConversation(targetConversationId, actorUserId);

    const targetMemberIds = await conversationsRepository.listMemberUserIds(targetConversationId);

    if (input.clientMessageId) {
      const existing = await messagesRepository.findByIdempotencyKey(
        targetConversationId,
        actorUserId,
        input.clientMessageId,
      );
      if (existing) {
        return {
          message: await messagesRepository.hydrateMessage(existing),
          deduplicated: true,
        };
      }
    }

    const originalSender = await usersRepository.findById(sourceMessage.senderId);
    const sourceAttachments = await messagesRepository.listAttachmentsForMessage(sourceMessage.id);

    const createdMessageId = await getDb().transaction(async (tx) => {
      const msg = await messagesRepository.create(
        {
          conversationId: targetConversationId,
          senderId: actorUserId,
          text: sourceMessage.text,
          messageType: sourceMessage.messageType,
          clientMessageId: input.clientMessageId ?? null,
          forwardedFromMessageId: sourceMessage.id,
          forwardedFromUsername: originalSender?.username ?? "unknown",
        },
        tx,
      );

      if (sourceAttachments.length > 0) {
        await messagesRepository.createAttachments(
          msg.id,
          actorUserId,
          sourceAttachments.map((a) => ({
            kind: a.kind,
            fileName: a.fileName,
            mimeType: a.mimeType,
            sizeBytes: a.sizeBytes,
            storageKey: a.storageKey,
            durationMs: a.durationMs,
            waveformJson: a.waveformJson,
          })),
          tx,
        );
      }

      await conversationsRepository.touchLastMessageAt(targetConversationId, msg.createdAt, tx);
      await conversationsRepository.unhideAllMembers(targetConversationId, tx);
      await conversationsRepository.updateLastRead(targetConversationId, actorUserId, msg.id, tx);
      return msg.id;
    });

    const row = await messagesRepository.findById(createdMessageId);
    if (!row) {
      throw new NotFoundError("Forwarded message not found", "MESSAGE_NOT_FOUND");
    }

    const dto = await messagesRepository.hydrateMessage(row);
    getWsBroadcaster().emitToUsers(targetMemberIds, {
      type: "message:created",
      message: dto,
    });

    return { message: dto, deduplicated: false };
  }

  async editMessage(
    actorUserId: number,
    conversationId: number,
    messageId: number,
    text: string,
  ): Promise<MessageDTO> {
    await conversationsService.assertMembership(conversationId, actorUserId);

    const existing = await messagesRepository.findById(messageId);
    if (!existing || existing.conversationId !== conversationId) {
      throw new NotFoundError("Message not found in this conversation", "MESSAGE_NOT_FOUND");
    }

    if (existing.senderId !== actorUserId) {
      throw new ForbiddenError("You can only edit your own messages", "FORBIDDEN");
    }

    if (existing.deletedAt) {
      throw new BadRequestError("Deleted messages cannot be edited", "MESSAGE_DELETED");
    }

    const updated = await messagesRepository.updateText(messageId, text);
    if (!updated) {
      throw new NotFoundError("Message not found", "MESSAGE_NOT_FOUND");
    }

    const dto = await messagesRepository.hydrateMessage(updated);
    const memberIds = await conversationsRepository.listMemberUserIds(conversationId);
    getWsBroadcaster().emitToUsers(memberIds, {
      type: "message:updated",
      message: dto,
    });

    return dto;
  }

  async deleteMessage(
    actorUserId: number,
    conversationId: number,
    messageId: number,
    scope: "me" | "everyone" = "everyone",
  ): Promise<MessageDTO> {
    const { conversation, membership } = await conversationsService.assertMembership(
      conversationId,
      actorUserId,
    );

    const existing = await messagesRepository.findById(messageId);
    if (!existing || existing.conversationId !== conversationId) {
      throw new NotFoundError("Message not found in this conversation", "MESSAGE_NOT_FOUND");
    }

    if (scope === "me") {
      await messagesRepository.hideForUser(messageId, actorUserId);
      const dto = await messagesRepository.hydrateMessage(existing);
      getWsBroadcaster().emitToUsers([actorUserId], {
        type: "message:hidden",
        conversationId,
        messageId,
      });
      return dto;
    }

    const canModerate =
      conversation.type === "group" &&
      (membership.role === "owner" || membership.role === "admin");

    if (existing.senderId !== actorUserId && !canModerate) {
      throw new ForbiddenError(
        "You do not have permission to delete this message",
        "FORBIDDEN",
      );
    }

    const deleted = await messagesRepository.softDelete(messageId);
    if (!deleted) {
      throw new NotFoundError("Message not found", "MESSAGE_NOT_FOUND");
    }

    const dto = await messagesRepository.hydrateMessage(deleted);
    const memberIds = await conversationsRepository.listMemberUserIds(conversationId);
    getWsBroadcaster().emitToUsers(memberIds, {
      type: "message:deleted",
      conversationId,
      messageId,
    });

    return dto;
  }

  async togglePinMessage(
    actorUserId: number,
    conversationId: number,
    messageId: number,
    pinned: boolean,
  ): Promise<MessageDTO> {
    const { conversation, membership } = await conversationsService.assertMembership(
      conversationId,
      actorUserId,
    );

    if (conversation.type === "group" && membership.role === "member") {
      throw new ForbiddenError(
        "Only group owners or admins can pin messages",
        "INSUFFICIENT_ROLE",
      );
    }

    const existing = await messagesRepository.findById(messageId);
    if (!existing || existing.conversationId !== conversationId) {
      throw new NotFoundError("Message not found in this conversation", "MESSAGE_NOT_FOUND");
    }

    if (existing.deletedAt) {
      throw new BadRequestError("Deleted messages cannot be pinned", "MESSAGE_DELETED");
    }

    const updated = await messagesRepository.setPinned(messageId, pinned ? actorUserId : null);
    if (!updated) {
      throw new NotFoundError("Message not found", "MESSAGE_NOT_FOUND");
    }

    const dto = await messagesRepository.hydrateMessage(updated);
    const memberIds = await conversationsRepository.listMemberUserIds(conversationId);
    getWsBroadcaster().emitToUsers(memberIds, {
      type: "message:pinned",
      conversationId,
      message: dto,
    });

    return dto;
  }

  async listPinnedMessages(actorUserId: number, conversationId: number): Promise<MessageDTO[]> {
    const { membership } = await conversationsService.assertMembership(conversationId, actorUserId);
    return messagesRepository.listPinnedMessages(
      conversationId,
      actorUserId,
      membership.clearedBeforeMessageId,
    );
  }

  async toggleReaction(
    actorUserId: number,
    conversationId: number,
    messageId: number,
    emoji: string,
  ): Promise<ReactionSummaryDTO[]> {
    await conversationsService.assertCanWriteInConversation(conversationId, actorUserId);

    const existing = await messagesRepository.findById(messageId);
    if (!existing || existing.conversationId !== conversationId) {
      throw new NotFoundError("Message not found in this conversation", "MESSAGE_NOT_FOUND");
    }

    if (existing.deletedAt) {
      throw new BadRequestError("Cannot react to a deleted message", "MESSAGE_DELETED");
    }

    const reactions = await messagesRepository.toggleReaction(messageId, actorUserId, emoji);
    const memberIds = await conversationsRepository.listMemberUserIds(conversationId);
    getWsBroadcaster().emitToUsers(memberIds, {
      type: "reaction:updated",
      conversationId,
      messageId,
      reactions,
    });

    return reactions;
  }

  async updateReceipt(
    actorUserId: number,
    conversationId: number,
    messageId: number,
    status: ReceiptStatus,
  ): Promise<ReceiptDTO> {
    await conversationsService.assertMembership(conversationId, actorUserId);

    const existing = await messagesRepository.findById(messageId);
    if (!existing || existing.conversationId !== conversationId) {
      throw new NotFoundError("Message not found in this conversation", "MESSAGE_NOT_FOUND");
    }

    if (status === "read") {
      const viewer = await usersRepository.findPublicById(actorUserId, {
        includePrivatePreferences: true,
      });
      if (viewer?.profile?.preferences?.allowReadReceipts === false) {
        await conversationsRepository.updateLastRead(conversationId, actorUserId, messageId);
        return {
          userId: actorUserId,
          status: "delivered",
          deliveredAt: new Date().toISOString(),
          readAt: null,
        };
      }
    }

    const receipt = await getDb().transaction(async (tx) => {
      const updatedReceipt = await messagesRepository.upsertReceipt(
        messageId,
        actorUserId,
        status,
        tx,
      );
      if (status === "read") {
        await conversationsRepository.updateLastRead(conversationId, actorUserId, messageId, tx);
      }
      return updatedReceipt;
    });

    const memberIds = await conversationsRepository.listMemberUserIds(conversationId);
    getWsBroadcaster().emitToUsers(memberIds, {
      type: "receipt:updated",
      conversationId,
      messageId,
      receipt,
    });

    return receipt;
  }
}

export const messagesService = new MessagesService();
