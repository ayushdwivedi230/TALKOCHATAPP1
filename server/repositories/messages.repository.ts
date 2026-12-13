import { and, asc, desc, eq, gt, ilike, inArray, isNull, lte, lt, ne, notExists, sql } from "drizzle-orm";
import {
  messages,
  attachments,
  stagedUploads,
  reactions,
  messageReceipts,
  messageHiddenForUsers,
  conversationMembers,
  userBlocks,
  users,
  type MessageRow,
  type AttachmentRow,
  type MessageReceiptRow,
  type MessageType,
  type AttachmentKind,
  type ReceiptStatus,
  type StagedUploadRow,
} from "@shared/schema";
import type {
  AttachmentDTO,
  MessageDTO,
  PaginatedMessagesDTO,
  ReactionSummaryDTO,
  ReceiptDTO,
  ReplyPreviewDTO,
} from "@shared/types";
import { getDb, type AppDatabase } from "../db";
import { usersRepository } from "./users.repository";

function safeParseWaveform(raw: string | null): number[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((n) => typeof n === "number") : null;
  } catch {
    return null;
  }
}

function toAttachmentDTO(row: AttachmentRow): AttachmentDTO {
  return {
    id: row.id,
    messageId: row.messageId,
    uploaderId: row.uploaderId,
    kind: row.kind,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    url: row.url,
    durationMs: row.durationMs ?? null,
    waveform: safeParseWaveform(row.waveformJson),
    createdAt: row.createdAt.toISOString(),
  };
}

function toReceiptDTO(row: MessageReceiptRow): ReceiptDTO {
  return {
    userId: row.userId,
    status: row.status,
    deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
    readAt: row.readAt ? row.readAt.toISOString() : null,
  };
}

export class MessagesRepository {
  async findById(id: number, db: AppDatabase = getDb()): Promise<MessageRow | undefined> {
    const [row] = await db.select().from(messages).where(eq(messages.id, id));
    return row;
  }

  async findByIdempotencyKey(
    conversationId: number,
    senderId: number,
    clientMessageId: string,
    db: AppDatabase = getDb(),
  ): Promise<MessageRow | undefined> {
    const [row] = await db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.senderId, senderId),
          eq(messages.clientMessageId, clientMessageId),
        ),
      );
    return row;
  }

  async create(
    data: {
      conversationId: number;
      senderId: number;
      text: string;
      messageType?: MessageType;
      clientMessageId?: string | null;
      replyToMessageId?: number | null;
      forwardedFromMessageId?: number | null;
      forwardedFromUsername?: string | null;
    },
    db: AppDatabase = getDb(),
  ): Promise<MessageRow> {
    const [row] = await db
      .insert(messages)
      .values({
        conversationId: data.conversationId,
        senderId: data.senderId,
        text: data.text,
        messageType: data.messageType ?? "text",
        clientMessageId: data.clientMessageId ?? null,
        replyToMessageId: data.replyToMessageId ?? null,
        forwardedFromMessageId: data.forwardedFromMessageId ?? null,
        forwardedFromUsername: data.forwardedFromUsername ?? null,
      })
      .returning();
    return row;
  }

  async createStagedUpload(
    data: {
      uploaderId: number;
      kind: AttachmentKind;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      storageKey: string;
      durationMs?: number | null;
      waveformJson?: string | null;
    },
    db: AppDatabase = getDb(),
  ): Promise<StagedUploadRow> {
    const [row] = await db
      .insert(stagedUploads)
      .values({
        uploaderId: data.uploaderId,
        kind: data.kind,
        fileName: data.fileName,
        mimeType: data.mimeType,
        sizeBytes: data.sizeBytes,
        storageKey: data.storageKey,
        durationMs: data.durationMs ?? null,
        waveformJson: data.waveformJson ?? null,
      })
      .returning();
    return row;
  }

  async findUnconsumedUploads(
    uploadIds: string[],
    uploaderId: number,
    db: AppDatabase = getDb(),
  ): Promise<StagedUploadRow[]> {
    if (uploadIds.length === 0) return [];
    return db
      .select()
      .from(stagedUploads)
      .where(
        and(
          inArray(stagedUploads.id, uploadIds),
          eq(stagedUploads.uploaderId, uploaderId),
          isNull(stagedUploads.consumedAt),
        ),
      );
  }

  async markUploadsConsumed(uploadIds: string[], db: AppDatabase = getDb()): Promise<void> {
    if (uploadIds.length === 0) return;
    await db
      .update(stagedUploads)
      .set({ consumedAt: new Date() })
      .where(inArray(stagedUploads.id, uploadIds));
  }

  async createAttachments(
    messageId: number,
    uploaderId: number,
    items: {
      kind?: AttachmentKind;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      storageKey: string;
      url?: string;
      durationMs?: number | null;
      waveformJson?: string | null;
    }[],
    db: AppDatabase = getDb(),
  ): Promise<AttachmentRow[]> {
    if (items.length === 0) return [];
    const inserted = await db
      .insert(attachments)
      .values(
        items.map((a) => ({
          messageId,
          uploaderId,
          kind: a.kind ?? "document",
          fileName: a.fileName,
          mimeType: a.mimeType,
          sizeBytes: a.sizeBytes,
          storageKey: a.storageKey,
          url: a.url ?? "",
          durationMs: a.durationMs ?? null,
          waveformJson: a.waveformJson ?? null,
        })),
      )
      .returning();

    // Ensure attachment URL points to the authorized attachment endpoint when omitted
    const updated: AttachmentRow[] = [];
    for (const row of inserted) {
      if (!row.url) {
        const [u] = await db
          .update(attachments)
          .set({ url: `/api/attachments/${row.id}` })
          .where(eq(attachments.id, row.id))
          .returning();
        updated.push(u);
      } else {
        updated.push(row);
      }
    }
    return updated;
  }

  async findAttachmentWithConversation(
    attachmentId: number,
    db: AppDatabase = getDb(),
  ): Promise<{ attachment: AttachmentRow; conversationId: number } | undefined> {
    const [row] = await db
      .select({
        attachment: attachments,
        conversationId: messages.conversationId,
      })
      .from(attachments)
      .innerJoin(messages, eq(attachments.messageId, messages.id))
      .where(eq(attachments.id, attachmentId));
    return row;
  }

  async listAttachmentsForMessage(
    messageId: number,
    db: AppDatabase = getDb(),
  ): Promise<AttachmentRow[]> {
    return db.select().from(attachments).where(eq(attachments.messageId, messageId));
  }

  async listMediaForConversation(
    conversationId: number,
    viewerUserId?: number,
    clearedBeforeMessageId?: number | null,
    limit = 100,
    db: AppDatabase = getDb(),
  ): Promise<AttachmentDTO[]> {
    const conditions = [eq(messages.conversationId, conversationId), isNull(messages.deletedAt)];
    if (clearedBeforeMessageId && clearedBeforeMessageId > 0) {
      conditions.push(gt(messages.id, clearedBeforeMessageId));
    }
    if (viewerUserId) {
      conditions.push(this.notHiddenForUserCondition(viewerUserId, db));
    }

    const rows = await db
      .select({ attachment: attachments })
      .from(attachments)
      .innerJoin(messages, eq(attachments.messageId, messages.id))
      .where(and(...conditions))
      .orderBy(desc(attachments.createdAt))
      .limit(limit);
    return rows.map((r) => toAttachmentDTO(r.attachment));
  }

  async updateText(
    messageId: number,
    text: string,
    db: AppDatabase = getDb(),
  ): Promise<MessageRow | undefined> {
    const [row] = await db
      .update(messages)
      .set({ text, editedAt: new Date() })
      .where(eq(messages.id, messageId))
      .returning();
    return row;
  }

  async softDelete(messageId: number, db: AppDatabase = getDb()): Promise<MessageRow | undefined> {
    const [row] = await db
      .update(messages)
      .set({
        text: "[Message deleted]",
        deletedAt: new Date(),
        isPinned: false,
        pinnedAt: null,
        pinnedBy: null,
      })
      .where(eq(messages.id, messageId))
      .returning();
    return row;
  }

  async setPinned(
    messageId: number,
    pinnedBy: number | null,
    db: AppDatabase = getDb(),
  ): Promise<MessageRow | undefined> {
    const [row] = await db
      .update(messages)
      .set({
        isPinned: pinnedBy !== null,
        pinnedAt: pinnedBy !== null ? new Date() : null,
        pinnedBy,
      })
      .where(eq(messages.id, messageId))
      .returning();
    return row;
  }

  async hideForUser(
    messageId: number,
    userId: number,
    db: AppDatabase = getDb(),
  ): Promise<void> {
    await db
      .insert(messageHiddenForUsers)
      .values({ messageId, userId })
      .onConflictDoNothing({
        target: [messageHiddenForUsers.messageId, messageHiddenForUsers.userId],
      });
  }

  private notHiddenForUserCondition(viewerUserId: number, db: AppDatabase = getDb()) {
    return notExists(
      db
        .select({ id: messageHiddenForUsers.id })
        .from(messageHiddenForUsers)
        .where(
          and(
            eq(messageHiddenForUsers.messageId, messages.id),
            eq(messageHiddenForUsers.userId, viewerUserId),
          ),
        ),
    );
  }

  async listPinnedMessages(
    conversationId: number,
    viewerUserId?: number,
    clearedBeforeMessageId?: number | null,
    db: AppDatabase = getDb(),
  ): Promise<MessageDTO[]> {
    const conditions = [
      eq(messages.conversationId, conversationId),
      eq(messages.isPinned, true),
      isNull(messages.deletedAt),
    ];
    if (clearedBeforeMessageId && clearedBeforeMessageId > 0) {
      conditions.push(gt(messages.id, clearedBeforeMessageId));
    }
    if (viewerUserId) {
      conditions.push(this.notHiddenForUserCondition(viewerUserId, db));
    }

    const rows = await db
      .select()
      .from(messages)
      .where(and(...conditions))
      .orderBy(desc(messages.pinnedAt));
    return this.hydrateMessages(rows, db);
  }

  async toggleReaction(
    messageId: number,
    userId: number,
    emoji: string,
    db: AppDatabase = getDb(),
  ): Promise<ReactionSummaryDTO[]> {
    const [existing] = await db
      .select()
      .from(reactions)
      .where(
        and(
          eq(reactions.messageId, messageId),
          eq(reactions.userId, userId),
          eq(reactions.emoji, emoji),
        ),
      );

    if (existing) {
      await db.delete(reactions).where(eq(reactions.id, existing.id));
    } else {
      await db.insert(reactions).values({ messageId, userId, emoji });
    }

    const byMessage = await this.getReactionsByMessageIds([messageId], db);
    return byMessage.get(messageId) ?? [];
  }

  async upsertReceipt(
    messageId: number,
    userId: number,
    status: ReceiptStatus,
    db: AppDatabase = getDb(),
  ): Promise<ReceiptDTO> {
    const now = new Date();
    const [existing] = await db
      .select()
      .from(messageReceipts)
      .where(and(eq(messageReceipts.messageId, messageId), eq(messageReceipts.userId, userId)));

    const rank: Record<ReceiptStatus, number> = { sent: 1, delivered: 2, read: 3 };

    if (!existing) {
      const [inserted] = await db
        .insert(messageReceipts)
        .values({
          messageId,
          userId,
          status,
          deliveredAt: status === "delivered" || status === "read" ? now : null,
          readAt: status === "read" ? now : null,
          updatedAt: now,
        })
        .returning();
      return toReceiptDTO(inserted);
    }

    const effectiveStatus: ReceiptStatus =
      rank[existing.status] >= rank[status] ? existing.status : status;

    const [updated] = await db
      .update(messageReceipts)
      .set({
        status: effectiveStatus,
        deliveredAt:
          effectiveStatus === "delivered" || effectiveStatus === "read"
            ? existing.deliveredAt ?? now
            : existing.deliveredAt,
        readAt: effectiveStatus === "read" ? existing.readAt ?? now : existing.readAt,
        updatedAt: now,
      })
      .where(eq(messageReceipts.id, existing.id))
      .returning();

    return toReceiptDTO(updated);
  }

  async markReadUpToMessage(
    conversationId: number,
    userId: number,
    upToMessageId: number,
    db: AppDatabase = getDb(),
  ): Promise<number[]> {
    const unreadRows = await db
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          lte(messages.id, upToMessageId),
          ne(messages.senderId, userId),
          isNull(messages.deletedAt),
        ),
      )
      .orderBy(desc(messages.id))
      .limit(100);

    const updatedIds: number[] = [];
    for (const row of unreadRows) {
      await this.upsertReceipt(row.id, userId, "read", db);
      updatedIds.push(row.id);
    }
    return updatedIds;
  }

  async findLatestMessageId(
    conversationId: number,
    db: AppDatabase = getDb(),
  ): Promise<number | null> {
    const [row] = await db
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(desc(messages.id))
      .limit(1);
    return row?.id ?? null;
  }

  async listByConversationCursor(
    conversationId: number,
    options: {
      cursor?: number;
      afterId?: number;
      limit: number;
      viewerUserId?: number;
      clearedBeforeMessageId?: number | null;
      excludeBlockedSenders?: boolean;
    },
    db: AppDatabase = getDb(),
  ): Promise<PaginatedMessagesDTO> {
    const {
      cursor,
      afterId,
      limit,
      viewerUserId,
      clearedBeforeMessageId,
      excludeBlockedSenders,
    } = options;

    const baseConditions = [eq(messages.conversationId, conversationId)];
    if (clearedBeforeMessageId && clearedBeforeMessageId > 0) {
      baseConditions.push(gt(messages.id, clearedBeforeMessageId));
    }
    if (viewerUserId) {
      baseConditions.push(this.notHiddenForUserCondition(viewerUserId, db));
      if (excludeBlockedSenders) {
        baseConditions.push(
          notExists(
            db
              .select({ id: userBlocks.id })
              .from(userBlocks)
              .where(
                and(
                  eq(userBlocks.blockerId, viewerUserId),
                  eq(userBlocks.blockedId, messages.senderId),
                ),
              ),
          ),
        );
      }
    }

    if (afterId !== undefined) {
      const rowsAsc = await db
        .select()
        .from(messages)
        .where(and(...baseConditions, gt(messages.id, afterId)))
        .orderBy(asc(messages.id))
        .limit(limit + 1);

      const hasMore = rowsAsc.length > limit;
      const pageRows = hasMore ? rowsAsc.slice(0, limit) : rowsAsc;
      const items = await this.hydrateMessages(pageRows, db);
      return {
        items,
        nextCursor: hasMore && pageRows.length > 0 ? pageRows[pageRows.length - 1].id : null,
        hasMore,
      };
    }

    if (cursor) {
      baseConditions.push(lt(messages.id, cursor));
    }

    const rowsDesc = await db
      .select()
      .from(messages)
      .where(and(...baseConditions))
      .orderBy(desc(messages.id))
      .limit(limit + 1);

    const hasMore = rowsDesc.length > limit;
    const pageRowsDesc = hasMore ? rowsDesc.slice(0, limit) : rowsDesc;
    const pageRowsAsc = [...pageRowsDesc].reverse();
    const nextCursor = hasMore && pageRowsAsc.length > 0 ? pageRowsAsc[0].id : null;

    const items = await this.hydrateMessages(pageRowsAsc, db);
    return {
      items,
      nextCursor,
      hasMore,
    };
  }

  async searchInConversation(
    conversationId: number,
    query: string,
    viewerUserId?: number,
    clearedBeforeMessageId?: number | null,
    limit = 30,
    db: AppDatabase = getDb(),
  ): Promise<MessageDTO[]> {
    const pattern = `%${query}%`;
    const conditions = [
      eq(messages.conversationId, conversationId),
      isNull(messages.deletedAt),
      ilike(messages.text, pattern),
    ];
    if (clearedBeforeMessageId && clearedBeforeMessageId > 0) {
      conditions.push(gt(messages.id, clearedBeforeMessageId));
    }
    if (viewerUserId) {
      conditions.push(this.notHiddenForUserCondition(viewerUserId, db));
    }

    const rows = await db
      .select()
      .from(messages)
      .where(and(...conditions))
      .orderBy(desc(messages.id))
      .limit(limit);
    return this.hydrateMessages([...rows].reverse(), db);
  }

  async searchAcrossConversations(
    conversationIds: number[],
    query: string,
    viewerUserId?: number,
    limit = 30,
    db: AppDatabase = getDb(),
  ): Promise<MessageDTO[]> {
    if (conversationIds.length === 0) return [];
    const pattern = `%${query}%`;
    if (!viewerUserId) {
      const rows = await db
        .select()
        .from(messages)
        .where(
          and(
            inArray(messages.conversationId, conversationIds),
            isNull(messages.deletedAt),
            ilike(messages.text, pattern),
          ),
        )
        .orderBy(desc(messages.id))
        .limit(limit);
      return this.hydrateMessages(rows, db);
    }

    const rows = await db
      .select({ message: messages })
      .from(messages)
      .innerJoin(
        conversationMembers,
        and(
          eq(conversationMembers.conversationId, messages.conversationId),
          eq(conversationMembers.userId, viewerUserId),
        ),
      )
      .where(
        and(
          inArray(messages.conversationId, conversationIds),
          isNull(messages.deletedAt),
          ilike(messages.text, pattern),
          isNull(conversationMembers.hiddenAt),
          sql`(${conversationMembers.clearedBeforeMessageId} IS NULL OR ${messages.id} > ${conversationMembers.clearedBeforeMessageId})`,
          this.notHiddenForUserCondition(viewerUserId, db),
        ),
      )
      .orderBy(desc(messages.id))
      .limit(limit);
    return this.hydrateMessages(
      rows.map((r) => r.message),
      db,
    );
  }

  /**
   * Assemble a newly created MessageDTO without querying empty reactions/receipts tables.
   */
  async buildCreatedMessageDto(
    row: MessageRow,
    createdAttachments: AttachmentRow[],
    db: AppDatabase = getDb(),
  ): Promise<MessageDTO> {
    const [sender, replyRows] = await Promise.all([
      usersRepository.findPublicById(row.senderId, {}, db),
      row.replyToMessageId
        ? db
            .select({
              id: messages.id,
              senderId: messages.senderId,
              senderUsername: users.username,
              text: messages.text,
              messageType: messages.messageType,
              deletedAt: messages.deletedAt,
            })
            .from(messages)
            .innerJoin(users, eq(messages.senderId, users.id))
            .where(eq(messages.id, row.replyToMessageId))
        : Promise.resolve([]),
    ]);

    const replyRow = replyRows[0];
    const replyTo: ReplyPreviewDTO | null = replyRow
      ? {
          id: replyRow.id,
          senderId: replyRow.senderId,
          senderUsername: replyRow.senderUsername,
          text: replyRow.text,
          messageType: replyRow.messageType,
          deletedAt: replyRow.deletedAt ? replyRow.deletedAt.toISOString() : null,
        }
      : null;

    return this.assembleMessageDto(
      row,
      sender ?? null,
      replyTo,
      createdAttachments.map(toAttachmentDTO),
      [],
      [],
    );
  }

  async hydrateMessage(row: MessageRow, db: AppDatabase = getDb()): Promise<MessageDTO> {
    const [hydrated] = await this.hydrateMessages([row], db);
    return hydrated;
  }

  async hydrateMessages(rows: MessageRow[], db: AppDatabase = getDb()): Promise<MessageDTO[]> {
    if (rows.length === 0) return [];

    const messageIds = rows.map((r) => r.id);
    const senderIds = Array.from(new Set(rows.map((r) => r.senderId)));
    const replyIds = Array.from(
      new Set(
        rows
          .map((r) => r.replyToMessageId)
          .filter((id): id is number => id !== null && id !== undefined),
      ),
    );

    const [senderMap, attachmentRows, reactionMap, receiptRows, replyRows] = await Promise.all([
      usersRepository.findPublicByIds(senderIds, db),
      db
        .select()
        .from(attachments)
        .where(inArray(attachments.messageId, messageIds)),
      this.getReactionsByMessageIds(messageIds, db),
      db
        .select()
        .from(messageReceipts)
        .where(inArray(messageReceipts.messageId, messageIds)),
      replyIds.length > 0
        ? db
            .select({
              id: messages.id,
              senderId: messages.senderId,
              senderUsername: users.username,
              text: messages.text,
              messageType: messages.messageType,
              deletedAt: messages.deletedAt,
            })
            .from(messages)
            .innerJoin(users, eq(messages.senderId, users.id))
            .where(inArray(messages.id, replyIds))
        : Promise.resolve([]),
    ]);

    const replyMap = new Map<number, ReplyPreviewDTO>();
    for (const r of replyRows) {
      replyMap.set(r.id, {
        id: r.id,
        senderId: r.senderId,
        senderUsername: r.senderUsername,
        text: r.text,
        messageType: r.messageType,
        deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null,
      });
    }

    const attachmentsByMsg = new Map<number, AttachmentDTO[]>();
    for (const att of attachmentRows) {
      const list = attachmentsByMsg.get(att.messageId) ?? [];
      list.push(toAttachmentDTO(att));
      attachmentsByMsg.set(att.messageId, list);
    }

    const receiptsByMsg = new Map<number, ReceiptDTO[]>();
    for (const rcpt of receiptRows) {
      const list = receiptsByMsg.get(rcpt.messageId) ?? [];
      list.push(toReceiptDTO(rcpt));
      receiptsByMsg.set(rcpt.messageId, list);
    }

    return rows.map((row) =>
      this.assembleMessageDto(
        row,
        senderMap.get(row.senderId) ?? null,
        row.replyToMessageId ? (replyMap.get(row.replyToMessageId) ?? null) : null,
        attachmentsByMsg.get(row.id) ?? [],
        reactionMap.get(row.id) ?? [],
        receiptsByMsg.get(row.id) ?? [],
      ),
    );
  }

  private assembleMessageDto(
    row: MessageRow,
    resolvedSender: Awaited<ReturnType<typeof usersRepository.findPublicById>> | null,
    replyTo: ReplyPreviewDTO | null,
    messageAttachments: AttachmentDTO[],
    messageReactions: ReactionSummaryDTO[],
    messageReceiptsList: ReceiptDTO[],
  ): MessageDTO {
    const sender = resolvedSender ?? {
      id: row.senderId,
      username: "unknown",
      isActive: false,
      createdAt: row.createdAt.toISOString(),
      profile: null,
    };

    return {
      id: row.id,
      conversationId: row.conversationId,
      senderId: row.senderId,
      text: row.text,
      messageType: row.messageType,
      clientMessageId: row.clientMessageId ?? null,
      replyToMessageId: row.replyToMessageId ?? null,
      replyTo,
      forwardedFromMessageId: row.forwardedFromMessageId ?? null,
      forwardedFromUsername: row.forwardedFromUsername ?? null,
      isPinned: row.isPinned,
      pinnedAt: row.pinnedAt ? row.pinnedAt.toISOString() : null,
      pinnedBy: row.pinnedBy ?? null,
      editedAt: row.editedAt ? row.editedAt.toISOString() : null,
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      sender,
      attachments: messageAttachments,
      reactions: messageReactions,
      receipts: messageReceiptsList,
    };
  }

  private async getReactionsByMessageIds(
    messageIds: number[],
    db: AppDatabase = getDb(),
  ): Promise<Map<number, ReactionSummaryDTO[]>> {
    const map = new Map<number, ReactionSummaryDTO[]>();
    if (messageIds.length === 0) return map;

    const rows = await db
      .select()
      .from(reactions)
      .where(inArray(reactions.messageId, messageIds))
      .orderBy(sql`${reactions.createdAt} ASC`);

    const grouped = new Map<number, Map<string, number[]>>();
    for (const row of rows) {
      let emojiMap = grouped.get(row.messageId);
      if (!emojiMap) {
        emojiMap = new Map<string, number[]>();
        grouped.set(row.messageId, emojiMap);
      }
      const userIds = emojiMap.get(row.emoji) ?? [];
      userIds.push(row.userId);
      emojiMap.set(row.emoji, userIds);
    }

    for (const [msgId, emojiMap] of grouped.entries()) {
      const summaries: ReactionSummaryDTO[] = [];
      for (const [emoji, userIds] of emojiMap.entries()) {
        summaries.push({ emoji, count: userIds.length, userIds });
      }
      map.set(msgId, summaries);
    }

    return map;
  }
}

export const messagesRepository = new MessagesRepository();
