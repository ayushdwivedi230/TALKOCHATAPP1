import { and, asc, desc, eq, gt, ilike, inArray, isNull, ne, notExists, or, sql } from "drizzle-orm";
import {
  conversations,
  conversationMembers,
  groupInvitations,
  messages,
  messageHiddenForUsers,
  users,
  userProfiles,
  type ConversationRow,
  type ConversationMemberRow,
  type ConversationType,
  type GroupInvitationRow,
  type GroupInvitationStatus,
  type MemberRole,
} from "@shared/schema";
import type {
  ConversationDTO,
  ConversationLastMessagePreview,
  ConversationMemberDTO,
  GroupInvitationDTO,
} from "@shared/types";
import { getDb, type AppDatabase } from "../db";
import { friendsRepository } from "./friends.repository";
import { toPublicUser, usersRepository } from "./users.repository";

export class ConversationsRepository {
  async findById(id: number, db: AppDatabase = getDb()): Promise<ConversationRow | undefined> {
    const [row] = await db.select().from(conversations).where(eq(conversations.id, id));
    return row;
  }

  async findByDmKey(dmKey: string, db: AppDatabase = getDb()): Promise<ConversationRow | undefined> {
    const [row] = await db.select().from(conversations).where(eq(conversations.dmKey, dmKey));
    return row;
  }

  async findDefaultGroup(db: AppDatabase = getDb()): Promise<ConversationRow | undefined> {
    const [row] = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.isDefault, true), eq(conversations.type, "group")))
      .orderBy(asc(conversations.id))
      .limit(1);
    return row;
  }

  async create(
    data: {
      type: ConversationType;
      name?: string | null;
      description?: string | null;
      avatarUrl?: string | null;
      dmKey?: string | null;
      isDefault?: boolean;
      createdBy?: number | null;
    },
    db: AppDatabase = getDb(),
  ): Promise<ConversationRow> {
    const [row] = await db
      .insert(conversations)
      .values({
        type: data.type,
        name: data.name ?? null,
        description: data.description ?? null,
        avatarUrl: data.avatarUrl ?? null,
        dmKey: data.dmKey ?? null,
        isDefault: data.isDefault ?? false,
        createdBy: data.createdBy ?? null,
      })
      .returning();
    return row;
  }

  async createOrGetPrivate(
    dmKey: string,
    createdBy: number,
    db: AppDatabase = getDb(),
  ): Promise<{ conversation: ConversationRow; created: boolean }> {
    const [inserted] = await db
      .insert(conversations)
      .values({
        type: "private",
        dmKey,
        createdBy,
      })
      .onConflictDoNothing({ target: conversations.dmKey })
      .returning();

    if (inserted) {
      return { conversation: inserted, created: true };
    }

    const existing = await this.findByDmKey(dmKey, db);
    if (!existing) {
      throw new Error("Failed to create or retrieve private conversation");
    }
    return { conversation: existing, created: false };
  }

  async createOrGetSaved(
    userId: number,
    db: AppDatabase = getDb(),
  ): Promise<ConversationRow> {
    const dmKey = `saved:${userId}`;
    const [inserted] = await db
      .insert(conversations)
      .values({
        type: "saved",
        name: "Saved Messages",
        description: "Personal notes, links, and forwarded messages",
        dmKey,
        createdBy: userId,
      })
      .onConflictDoNothing({ target: conversations.dmKey })
      .returning();

    if (inserted) return inserted;

    const existing = await this.findByDmKey(dmKey, db);
    if (!existing) {
      throw new Error("Failed to create or retrieve saved conversation");
    }
    return existing;
  }

  async updateMetadata(
    conversationId: number,
    data: { name?: string | null; description?: string | null; avatarUrl?: string | null },
    db: AppDatabase = getDb(),
  ): Promise<ConversationRow | undefined> {
    const [row] = await db
      .update(conversations)
      .set({
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl } : {}),
        updatedAt: new Date(),
      })
      .where(eq(conversations.id, conversationId))
      .returning();
    return row;
  }

  async touchLastMessageAt(
    conversationId: number,
    timestamp: Date,
    db: AppDatabase = getDb(),
  ): Promise<void> {
    await db
      .update(conversations)
      .set({ lastMessageAt: timestamp, updatedAt: timestamp })
      .where(eq(conversations.id, conversationId));
  }

  async findMember(
    conversationId: number,
    userId: number,
    db: AppDatabase = getDb(),
  ): Promise<ConversationMemberRow | undefined> {
    const [row] = await db
      .select()
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ),
      );
    return row;
  }

  async addMember(
    data: { conversationId: number; userId: number; role: MemberRole },
    db: AppDatabase = getDb(),
  ): Promise<ConversationMemberRow> {
    const [row] = await db
      .insert(conversationMembers)
      .values({
        conversationId: data.conversationId,
        userId: data.userId,
        role: data.role,
      })
      .onConflictDoNothing({
        target: [conversationMembers.conversationId, conversationMembers.userId],
      })
      .returning();

    if (row) return row;
    const existing = await this.findMember(data.conversationId, data.userId, db);
    if (!existing) {
      throw new Error("Failed to add or retrieve conversation member");
    }
    return existing;
  }

  async addMembers(
    conversationId: number,
    members: { userId: number; role: MemberRole }[],
    db: AppDatabase = getDb(),
  ): Promise<void> {
    if (members.length === 0) return;
    await db
      .insert(conversationMembers)
      .values(
        members.map((m) => ({
          conversationId,
          userId: m.userId,
          role: m.role,
        })),
      )
      .onConflictDoNothing({
        target: [conversationMembers.conversationId, conversationMembers.userId],
      });
  }

  async updateMemberRole(
    conversationId: number,
    userId: number,
    role: MemberRole,
    db: AppDatabase = getDb(),
  ): Promise<ConversationMemberRow | undefined> {
    const [row] = await db
      .update(conversationMembers)
      .set({ role })
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ),
      )
      .returning();
    return row;
  }

  async updateMemberPreferences(
    conversationId: number,
    userId: number,
    prefs: {
      isPinned?: boolean;
      isArchived?: boolean;
      mutedUntil?: Date | null;
    },
    db: AppDatabase = getDb(),
  ): Promise<ConversationMemberRow | undefined> {
    const [row] = await db
      .update(conversationMembers)
      .set({
        ...(prefs.isPinned !== undefined
          ? { isPinned: prefs.isPinned, pinnedAt: prefs.isPinned ? new Date() : null }
          : {}),
        ...(prefs.isArchived !== undefined ? { isArchived: prefs.isArchived } : {}),
        ...(prefs.mutedUntil !== undefined ? { mutedUntil: prefs.mutedUntil } : {}),
      })
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ),
      )
      .returning();
    return row;
  }

  async removeMember(
    conversationId: number,
    userId: number,
    db: AppDatabase = getDb(),
  ): Promise<boolean> {
    const deleted = await db
      .delete(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ),
      )
      .returning({ id: conversationMembers.id });
    return deleted.length > 0;
  }

  async clearHistoryForMember(
    conversationId: number,
    userId: number,
    clearedBeforeMessageId: number | null,
    db: AppDatabase = getDb(),
  ): Promise<void> {
    if (!clearedBeforeMessageId) return;
    await db
      .update(conversationMembers)
      .set({
        clearedBeforeMessageId: sql`GREATEST(COALESCE(${conversationMembers.clearedBeforeMessageId}, 0), ${clearedBeforeMessageId})`,
        lastReadMessageId: sql`GREATEST(COALESCE(${conversationMembers.lastReadMessageId}, 0), ${clearedBeforeMessageId})`,
        lastReadAt: new Date(),
      })
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ),
      );
  }

  async hideMemberConversation(
    conversationId: number,
    userId: number,
    clearedBeforeMessageId: number | null,
    db: AppDatabase = getDb(),
  ): Promise<void> {
    const now = new Date();
    await db
      .update(conversationMembers)
      .set({
        hiddenAt: now,
        ...(clearedBeforeMessageId
          ? {
              clearedBeforeMessageId: sql`GREATEST(COALESCE(${conversationMembers.clearedBeforeMessageId}, 0), ${clearedBeforeMessageId})`,
              lastReadMessageId: sql`GREATEST(COALESCE(${conversationMembers.lastReadMessageId}, 0), ${clearedBeforeMessageId})`,
              lastReadAt: now,
            }
          : {}),
      })
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ),
      );
  }

  async unhideMember(
    conversationId: number,
    userId: number,
    db: AppDatabase = getDb(),
  ): Promise<void> {
    await db
      .update(conversationMembers)
      .set({ hiddenAt: null })
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ),
      );
  }

  async unhideAllMembers(conversationId: number, db: AppDatabase = getDb()): Promise<void> {
    await db
      .update(conversationMembers)
      .set({ hiddenAt: null })
      .where(eq(conversationMembers.conversationId, conversationId));
  }

  async updateLastRead(
    conversationId: number,
    userId: number,
    messageId: number,
    db: AppDatabase = getDb(),
  ): Promise<void> {
    await db
      .update(conversationMembers)
      .set({
        lastReadMessageId: sql`GREATEST(COALESCE(${conversationMembers.lastReadMessageId}, 0), ${messageId})`,
        lastReadAt: new Date(),
      })
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ),
      );
  }

  async listMemberUserIds(conversationId: number, db: AppDatabase = getDb()): Promise<number[]> {
    const rows = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, conversationId));
    return rows.map((r) => r.userId);
  }

  async getConversationDTO(
    conversationId: number,
    viewerUserId: number,
    db: AppDatabase = getDb(),
  ): Promise<ConversationDTO | undefined> {
    const conv = await this.findById(conversationId, db);
    if (!conv || conv.isLegacyArchived) return undefined;

    const list = await this.hydrateConversations([conv], viewerUserId, db);
    return list[0];
  }

  async listForUser(userId: number, db: AppDatabase = getDb()): Promise<ConversationDTO[]> {
    const myMemberships = await db
      .select()
      .from(conversationMembers)
      .where(and(eq(conversationMembers.userId, userId), isNull(conversationMembers.hiddenAt)));

    if (myMemberships.length === 0) return [];

    const convIds = myMemberships.map((m) => m.conversationId);
    const convRows = await db
      .select()
      .from(conversations)
      .where(and(inArray(conversations.id, convIds), eq(conversations.isLegacyArchived, false)))
      .orderBy(desc(sql`COALESCE(${conversations.lastMessageAt}, ${conversations.createdAt})`));

    const hydrated = await this.hydrateConversations(convRows, userId, db, myMemberships);
    return hydrated.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      const tA = new Date(a.lastMessageAt ?? a.createdAt).getTime();
      const tB = new Date(b.lastMessageAt ?? b.createdAt).getTime();
      return tB - tA;
    });
  }

  async shareActiveGroup(
    userA: number,
    userB: number,
    db: AppDatabase = getDb(),
  ): Promise<boolean> {
    const aRows = await db
      .select({ conversationId: conversationMembers.conversationId })
      .from(conversationMembers)
      .innerJoin(conversations, eq(conversationMembers.conversationId, conversations.id))
      .where(
        and(
          eq(conversationMembers.userId, userA),
          eq(conversations.type, "group"),
          eq(conversations.isLegacyArchived, false),
        ),
      );
    if (aRows.length === 0) return false;

    const convIds = aRows.map((r) => r.conversationId);
    const [match] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .where(
        and(
          inArray(conversationMembers.conversationId, convIds),
          eq(conversationMembers.userId, userB),
        ),
      )
      .limit(1);
    return Boolean(match);
  }

  async deleteConversation(conversationId: number, db: AppDatabase = getDb()): Promise<boolean> {
    const deleted = await db
      .delete(conversations)
      .where(eq(conversations.id, conversationId))
      .returning({ id: conversations.id });
    return deleted.length > 0;
  }

  async findGroupInvitationById(
    invitationId: number,
    db: AppDatabase = getDb(),
  ): Promise<GroupInvitationRow | undefined> {
    const [row] = await db
      .select()
      .from(groupInvitations)
      .where(eq(groupInvitations.id, invitationId));
    return row;
  }

  async findPendingGroupInvitation(
    conversationId: number,
    invitedUserId: number,
    db: AppDatabase = getDb(),
  ): Promise<GroupInvitationRow | undefined> {
    const [row] = await db
      .select()
      .from(groupInvitations)
      .where(
        and(
          eq(groupInvitations.conversationId, conversationId),
          eq(groupInvitations.invitedUserId, invitedUserId),
          eq(groupInvitations.status, "pending"),
        ),
      )
      .limit(1);
    return row;
  }

  async createGroupInvitations(
    conversationId: number,
    inviterId: number,
    invitedUserIds: number[],
    db: AppDatabase = getDb(),
  ): Promise<GroupInvitationRow[]> {
    if (invitedUserIds.length === 0) return [];
    const created: GroupInvitationRow[] = [];
    for (const invitedUserId of invitedUserIds) {
      const [row] = await db
        .insert(groupInvitations)
        .values({
          conversationId,
          inviterId,
          invitedUserId,
          status: "pending",
        })
        .onConflictDoNothing()
        .returning();
      if (row) created.push(row);
    }
    return created;
  }

  async updateGroupInvitationStatus(
    invitationId: number,
    status: GroupInvitationStatus,
    db: AppDatabase = getDb(),
  ): Promise<GroupInvitationRow | undefined> {
    const [row] = await db
      .update(groupInvitations)
      .set({ status, respondedAt: new Date() })
      .where(eq(groupInvitations.id, invitationId))
      .returning();
    return row;
  }

  async cancelPendingGroupInvitationsBetween(
    userA: number,
    userB: number,
    db: AppDatabase = getDb(),
  ): Promise<void> {
    await db
      .update(groupInvitations)
      .set({ status: "cancelled", respondedAt: new Date() })
      .where(
        and(
          eq(groupInvitations.status, "pending"),
          or(
            and(eq(groupInvitations.inviterId, userA), eq(groupInvitations.invitedUserId, userB)),
            and(eq(groupInvitations.inviterId, userB), eq(groupInvitations.invitedUserId, userA)),
          ),
        ),
      );
  }

  async listPendingGroupInvitationsForUser(
    userId: number,
    db: AppDatabase = getDb(),
  ): Promise<GroupInvitationDTO[]> {
    const rows = await db
      .select({
        inv: groupInvitations,
        conv: conversations,
        inviter: users,
        inviterProfile: userProfiles,
      })
      .from(groupInvitations)
      .innerJoin(conversations, eq(groupInvitations.conversationId, conversations.id))
      .innerJoin(users, eq(groupInvitations.inviterId, users.id))
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(
        and(
          eq(groupInvitations.invitedUserId, userId),
          eq(groupInvitations.status, "pending"),
          eq(conversations.isLegacyArchived, false),
        ),
      )
      .orderBy(desc(groupInvitations.createdAt));

    if (rows.length === 0) return [];

    const convIds = Array.from(new Set(rows.map((r) => r.conv.id)));
    const countRows = await db
      .select({
        conversationId: conversationMembers.conversationId,
        count: sql<number>`count(*)::int`,
      })
      .from(conversationMembers)
      .where(inArray(conversationMembers.conversationId, convIds))
      .groupBy(conversationMembers.conversationId);
    const countMap = new Map(countRows.map((c) => [c.conversationId, c.count]));

    return rows.map((r) => ({
      id: r.inv.id,
      conversationId: r.inv.conversationId,
      inviterId: r.inv.inviterId,
      invitedUserId: r.inv.invitedUserId,
      status: r.inv.status,
      createdAt: r.inv.createdAt.toISOString(),
      respondedAt: r.inv.respondedAt ? r.inv.respondedAt.toISOString() : null,
      groupName: r.conv.name || "Private Group",
      groupDescription: r.conv.description ?? null,
      groupAvatarUrl: r.conv.avatarUrl ?? null,
      memberCount: countMap.get(r.conv.id) ?? 1,
      inviter: toPublicUser(r.inviter, r.inviterProfile, { includePrivatePreferences: false }),
    }));
  }

  async searchForUser(
    userId: number,
    query: string,
    limit = 20,
    db: AppDatabase = getDb(),
  ): Promise<ConversationDTO[]> {
    const all = await this.listForUser(userId, db);
    const q = query.trim().toLowerCase();
    return all
      .filter((c) => {
        if (c.name && c.name.toLowerCase().includes(q)) return true;
        if (c.description && c.description.toLowerCase().includes(q)) return true;
        if (
          c.type === "private" &&
          c.members.some(
            (m) =>
              m.userId !== userId &&
              (m.user.username.toLowerCase().includes(q) ||
                m.user.profile?.displayName?.toLowerCase().includes(q)),
          )
        ) {
          return true;
        }
        return false;
      })
      .slice(0, limit);
  }

  private async hydrateConversations(
    convRows: ConversationRow[],
    viewerUserId: number,
    db: AppDatabase,
    preloadedMyMemberships?: ConversationMemberRow[],
  ): Promise<ConversationDTO[]> {
    if (convRows.length === 0) return [];
    const convIds = convRows.map((c) => c.id);

    const allMemberRows = await db
      .select({
        member: conversationMembers,
        user: users,
        profile: userProfiles,
      })
      .from(conversationMembers)
      .innerJoin(users, eq(conversationMembers.userId, users.id))
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(inArray(conversationMembers.conversationId, convIds))
      .orderBy(asc(conversationMembers.joinedAt));

    const membersByConvId = new Map<number, ConversationMemberDTO[]>();
    const myMembershipByConvId = new Map<number, ConversationMemberRow>();

    if (preloadedMyMemberships) {
      for (const m of preloadedMyMemberships) {
        myMembershipByConvId.set(m.conversationId, m);
      }
    }

    for (const r of allMemberRows) {
      if (r.member.userId === viewerUserId) {
        myMembershipByConvId.set(r.member.conversationId, r.member);
      }
      const list = membersByConvId.get(r.member.conversationId) ?? [];
      list.push({
        id: r.member.id,
        conversationId: r.member.conversationId,
        userId: r.member.userId,
        role: r.member.role,
        joinedAt: r.member.joinedAt.toISOString(),
        lastReadMessageId: r.member.lastReadMessageId ?? null,
        lastReadAt: r.member.lastReadAt ? r.member.lastReadAt.toISOString() : null,
        isPinned: r.member.isPinned,
        pinnedAt: r.member.pinnedAt ? r.member.pinnedAt.toISOString() : null,
        isArchived: r.member.isArchived,
        mutedUntil: r.member.mutedUntil ? r.member.mutedUntil.toISOString() : null,
        user: toPublicUser(r.user, r.profile, {
          includePrivatePreferences: r.member.userId === viewerUserId,
        }),
      });
      membersByConvId.set(r.member.conversationId, list);
    }

    // Fetch latest message visible to viewerUserId per conversation
    const notHiddenByViewer = notExists(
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

    const latestMsgRows = await db
      .select({
        id: messages.id,
        conversationId: messages.conversationId,
        senderId: messages.senderId,
        senderUsername: users.username,
        text: messages.text,
        messageType: messages.messageType,
        deletedAt: messages.deletedAt,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .innerJoin(users, eq(messages.senderId, users.id))
      .innerJoin(
        conversationMembers,
        and(
          eq(conversationMembers.conversationId, messages.conversationId),
          eq(conversationMembers.userId, viewerUserId),
        ),
      )
      .where(
        and(
          inArray(messages.conversationId, convIds),
          sql`(${conversationMembers.clearedBeforeMessageId} IS NULL OR ${messages.id} > ${conversationMembers.clearedBeforeMessageId})`,
          notHiddenByViewer,
        ),
      )
      .orderBy(desc(messages.id));

    const lastMessageByConvId = new Map<number, ConversationLastMessagePreview>();
    for (const m of latestMsgRows) {
      if (!lastMessageByConvId.has(m.conversationId)) {
        lastMessageByConvId.set(m.conversationId, {
          id: m.id,
          senderId: m.senderId,
          senderUsername: m.senderUsername,
          text: m.text,
          messageType: m.messageType,
          deletedAt: m.deletedAt ? m.deletedAt.toISOString() : null,
          createdAt: m.createdAt.toISOString(),
        });
      }
    }

    // Compute unread counts for all conversations in a single SQL query (eliminates N+1)
    const unreadMap = new Map<number, number>();
    const unreadRows = await db
      .select({
        conversationId: messages.conversationId,
        count: sql<number>`count(*)::int`,
      })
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
          inArray(messages.conversationId, convIds),
          gt(messages.id, sql`COALESCE(${conversationMembers.lastReadMessageId}, 0)`),
          sql`(${conversationMembers.clearedBeforeMessageId} IS NULL OR ${messages.id} > ${conversationMembers.clearedBeforeMessageId})`,
          ne(messages.senderId, viewerUserId),
          isNull(messages.deletedAt),
          notHiddenByViewer,
        ),
      )
      .groupBy(messages.conversationId);

    for (const row of unreadRows) {
      unreadMap.set(row.conversationId, row.count);
    }

    const peerUserIds = Array.from(
      new Set(allMemberRows.map((r) => r.user.id).filter((id) => id !== viewerUserId)),
    );
    const [friendSet, blockedByMeSet] = await Promise.all([
      friendsRepository.findFriendUserIdSet(viewerUserId, peerUserIds, db),
      usersRepository.listBlockedUserIds(viewerUserId, db).then((ids) => new Set(ids)),
    ]);

    const result: ConversationDTO[] = [];
    for (const conv of convRows) {
      const myMem = myMembershipByConvId.get(conv.id);
      if (!myMem) continue;

      let canMessage = true;
      let relationshipStatus: ConversationDTO["relationshipStatus"] =
        conv.type === "saved" ? "saved" : "group";

      const members = (membersByConvId.get(conv.id) ?? []).map((m) => {
        if (m.userId === viewerUserId) return m;
        const isFriend = friendSet.has(m.userId);
        if (!isFriend && m.user.profile) {
          return {
            ...m,
            user: {
              ...m.user,
              profile: {
                ...m.user.profile,
                lastSeenAt: null,
                isOnline: false,
              },
            },
          };
        }
        return m;
      });

      if (conv.type === "private") {
        const peer = members.find((m) => m.userId !== viewerUserId);
        if (!peer) {
          canMessage = false;
          relationshipStatus = "not_friends";
        } else {
          const isBlocked =
            blockedByMeSet.has(peer.userId) ||
            (await usersRepository.isEitherBlocked(viewerUserId, peer.userId, db));
          if (isBlocked) {
            canMessage = false;
            relationshipStatus = "blocked";
          } else if (friendSet.has(peer.userId)) {
            canMessage = true;
            relationshipStatus = "friends";
          } else {
            canMessage = false;
            relationshipStatus = "not_friends";
          }
        }
      }

      result.push({
        id: conv.id,
        type: conv.type,
        name: conv.name,
        description: conv.description,
        avatarUrl: conv.avatarUrl ?? null,
        isDefault: conv.isDefault,
        createdBy: conv.createdBy,
        lastMessageAt: conv.lastMessageAt ? conv.lastMessageAt.toISOString() : null,
        createdAt: conv.createdAt.toISOString(),
        updatedAt: conv.updatedAt.toISOString(),
        myRole: myMem.role,
        isPinned: myMem.isPinned,
        pinnedAt: myMem.pinnedAt ? myMem.pinnedAt.toISOString() : null,
        isArchived: myMem.isArchived,
        mutedUntil: myMem.mutedUntil ? myMem.mutedUntil.toISOString() : null,
        lastReadMessageId: myMem.lastReadMessageId ?? null,
        unreadCount: unreadMap.get(conv.id) ?? 0,
        canMessage,
        relationshipStatus,
        lastMessage: lastMessageByConvId.get(conv.id) ?? null,
        members,
      });
    }

    return result;
  }
}

export const conversationsRepository = new ConversationsRepository();
