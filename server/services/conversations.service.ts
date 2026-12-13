import type { MemberRole } from "@shared/schema";
import type { ConversationDTO, GroupInvitationDTO } from "@shared/types";
import { getDb, type AppDatabase } from "../db";
import { conversationsRepository } from "../repositories/conversations.repository";
import { friendsRepository } from "../repositories/friends.repository";
import { messagesRepository } from "../repositories/messages.repository";
import { usersRepository } from "../repositories/users.repository";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../utils/errors";
import { notificationsService } from "./notifications.service";
import { getWsBroadcaster } from "./ws-broadcaster";

export function buildDmKey(userIdA: number, userIdB: number): string {
  return userIdA < userIdB ? `${userIdA}:${userIdB}` : `${userIdB}:${userIdA}`;
}

export function canManageGroupMetadata(role: MemberRole): boolean {
  return role === "owner" || role === "admin";
}

export function canAddGroupMembers(actorRole: MemberRole, assignedRole: MemberRole): boolean {
  if (actorRole === "owner") return assignedRole === "admin" || assignedRole === "member";
  if (actorRole === "admin") return assignedRole === "member";
  return false;
}

export function canRemoveGroupMember(
  actorUserId: number,
  actorRole: MemberRole,
  targetUserId: number,
  targetRole: MemberRole,
): boolean {
  if (actorUserId === targetUserId) {
    return true;
  }
  if (actorRole === "owner") {
    return targetRole !== "owner";
  }
  if (actorRole === "admin") {
    return targetRole === "member";
  }
  return false;
}

export class ConversationsService {
  async assertMembership(
    conversationId: number,
    userId: number,
    db: AppDatabase = getDb(),
  ) {
    const conv = await conversationsRepository.findById(conversationId, db);
    if (!conv || conv.isLegacyArchived) {
      throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    }

    const membership = await conversationsRepository.findMember(conversationId, userId, db);
    if (!membership) {
      throw new ForbiddenError(
        "You do not have access to this conversation",
        "NOT_CONVERSATION_MEMBER",
      );
    }

    return { conversation: conv, membership };
  }

  async assertCanWriteInConversation(
    conversationId: number,
    actorUserId: number,
    db: AppDatabase = getDb(),
  ) {
    const { conversation, membership } = await this.assertMembership(conversationId, actorUserId, db);

    if (conversation.type === "private") {
      const memberIds = await conversationsRepository.listMemberUserIds(conversationId, db);
      const peerId = memberIds.find((id) => id !== actorUserId);
      if (!peerId) {
        throw new ForbiddenError("Conversation recipient is unavailable", "INVALID_RECIPIENT");
      }

      const peer = await usersRepository.findById(peerId, db);
      if (!peer || !peer.isActive) {
        throw new ForbiddenError("Recipient account is unavailable", "USER_NOT_FOUND");
      }

      const blocked = await usersRepository.isEitherBlocked(actorUserId, peerId, db);
      if (blocked) {
        throw new ForbiddenError(
          "Cannot send messages in a blocked conversation",
          "USER_BLOCKED",
        );
      }

      const areFriends = await friendsRepository.areFriends(actorUserId, peerId, db);
      if (!areFriends) {
        throw new ForbiddenError(
          "You must be accepted friends to send private messages",
          "FRIENDSHIP_REQUIRED",
        );
      }
    }

    return { conversation, membership };
  }

  async listConversations(userId: number): Promise<ConversationDTO[]> {
    return conversationsRepository.listForUser(userId);
  }

  async getConversation(userId: number, conversationId: number): Promise<ConversationDTO> {
    await this.assertMembership(conversationId, userId);
    const dto = await conversationsRepository.getConversationDTO(conversationId, userId);
    if (!dto) {
      throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    }
    return dto;
  }

  async getOrCreatePrivateConversation(
    actorUserId: number,
    recipientUserId: number,
  ): Promise<{ conversation: ConversationDTO; created: boolean }> {
    if (actorUserId === recipientUserId) {
      throw new BadRequestError(
        "Cannot create a private conversation with yourself",
        "INVALID_RECIPIENT",
      );
    }

    const recipient = await usersRepository.findById(recipientUserId);
    if (!recipient || !recipient.isActive) {
      throw new NotFoundError("Recipient user not found", "USER_NOT_FOUND");
    }

    const blocked = await usersRepository.isEitherBlocked(actorUserId, recipientUserId);
    if (blocked) {
      throw new ForbiddenError(
        "Cannot start a conversation with a blocked user",
        "USER_BLOCKED",
      );
    }

    const areFriends = await friendsRepository.areFriends(actorUserId, recipientUserId);
    if (!areFriends) {
      throw new ForbiddenError(
        "You must be accepted friends before starting a private conversation",
        "FRIENDSHIP_REQUIRED",
      );
    }

    const dmKey = buildDmKey(actorUserId, recipientUserId);

    const { conversationId, created } = await getDb().transaction(async (tx) => {
      const existing = await conversationsRepository.findByDmKey(dmKey, tx);
      if (existing) {
        await conversationsRepository.addMembers(
          existing.id,
          [
            { userId: actorUserId, role: "member" },
            { userId: recipientUserId, role: "member" },
          ],
          tx,
        );
        await conversationsRepository.unhideMember(existing.id, actorUserId, tx);
        return { conversationId: existing.id, created: false };
      }

      const result = await conversationsRepository.createOrGetPrivate(dmKey, actorUserId, tx);
      await conversationsRepository.addMembers(
        result.conversation.id,
        [
          { userId: actorUserId, role: "member" },
          { userId: recipientUserId, role: "member" },
        ],
        tx,
      );

      return { conversationId: result.conversation.id, created: result.created };
    });

    const dto = await conversationsRepository.getConversationDTO(conversationId, actorUserId);
    if (!dto) {
      throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    }

    if (created) {
      getWsBroadcaster().emitToUsers([actorUserId], {
        type: "conversation:created",
        conversation: dto,
      });
      const recipientDto = await conversationsRepository.getConversationDTO(
        conversationId,
        recipientUserId,
      );
      if (recipientDto) {
        getWsBroadcaster().emitToUsers([recipientUserId], {
          type: "conversation:created",
          conversation: recipientDto,
        });
      }
    }

    return { conversation: dto, created };
  }

  async getOrCreateSavedConversation(actorUserId: number): Promise<ConversationDTO> {
    const convId = await getDb().transaction(async (tx) => {
      const conv = await conversationsRepository.createOrGetSaved(actorUserId, tx);
      await conversationsRepository.addMember(
        { conversationId: conv.id, userId: actorUserId, role: "owner" },
        tx,
      );
      await conversationsRepository.unhideMember(conv.id, actorUserId, tx);
      return conv.id;
    });

    const dto = await conversationsRepository.getConversationDTO(convId, actorUserId);
    if (!dto) {
      throw new NotFoundError("Saved conversation not found", "CONVERSATION_NOT_FOUND");
    }
    return dto;
  }

  async listSharedMedia(actorUserId: number, conversationId: number) {
    const { membership } = await this.assertMembership(conversationId, actorUserId);
    return messagesRepository.listMediaForConversation(
      conversationId,
      actorUserId,
      membership.clearedBeforeMessageId,
    );
  }

  async createGroupConversation(
    actorUserId: number,
    input: {
      name: string;
      description?: string | null;
      avatarUrl?: string | null;
      invitedUserIds?: number[];
      memberIds?: number[];
    },
  ): Promise<ConversationDTO> {
    const rawTargets = input.invitedUserIds ?? input.memberIds ?? [];
    const uniqueInvitees = Array.from(new Set(rawTargets.filter((id) => id !== actorUserId)));

    // Verify all invitees exist, are unblocked, and are accepted friends
    if (uniqueInvitees.length > 0) {
      const foundUsers = await usersRepository.findPublicByIds(uniqueInvitees);
      const missingIds = uniqueInvitees.filter((id) => !foundUsers.has(id));
      if (missingIds.length > 0) {
        throw new BadRequestError(
          `Unknown user IDs: ${missingIds.join(", ")}`,
          "UNKNOWN_MEMBER_IDS",
        );
      }

      const friendSet = await friendsRepository.findFriendUserIdSet(actorUserId, uniqueInvitees);
      for (const uid of uniqueInvitees) {
        if (await usersRepository.isEitherBlocked(actorUserId, uid)) {
          throw new ForbiddenError("Cannot invite a blocked user to a group", "USER_BLOCKED");
        }
        if (!friendSet.has(uid)) {
          throw new ForbiddenError(
            "You can only invite accepted friends to join a group",
            "FRIENDS_ONLY_GROUP_INVITE",
          );
        }
      }
    }

    const actorPublic = await usersRepository.findPublicById(actorUserId, {
      includePrivatePreferences: false,
    });

    const { created, createdInvites } = await getDb().transaction(async (tx) => {
      const conv = await conversationsRepository.create(
        {
          type: "group",
          name: input.name,
          description: input.description ?? null,
          avatarUrl: input.avatarUrl ?? null,
          isDefault: false,
          createdBy: actorUserId,
        },
        tx,
      );

      await conversationsRepository.addMember(
        { conversationId: conv.id, userId: actorUserId, role: "owner" },
        tx,
      );

      const invites = await conversationsRepository.createGroupInvitations(
        conv.id,
        actorUserId,
        uniqueInvitees,
        tx,
      );

      return { created: conv, createdInvites: invites };
    });

    const actorDto = await conversationsRepository.getConversationDTO(created.id, actorUserId);
    if (!actorDto) {
      throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    }

    getWsBroadcaster().emitToUsers([actorUserId], {
      type: "conversation:created",
      conversation: actorDto,
    });

    if (actorPublic) {
      for (const inv of createdInvites) {
        const invDto: GroupInvitationDTO = {
          id: inv.id,
          conversationId: created.id,
          inviterId: actorUserId,
          invitedUserId: inv.invitedUserId,
          status: inv.status,
          createdAt: inv.createdAt.toISOString(),
          respondedAt: null,
          groupName: created.name || "Private Group",
          groupDescription: created.description ?? null,
          groupAvatarUrl: created.avatarUrl ?? null,
          memberCount: 1,
          inviter: actorPublic,
        };
        getWsBroadcaster().emitToUsers([inv.invitedUserId], {
          type: "group.invitation.received",
          invitation: invDto,
        });
        await notificationsService.createAndEmit({
          recipientId: inv.invitedUserId,
          actorId: actorUserId,
          notificationType: "group_invitation",
          referenceId: inv.id,
          title: "Group invitation",
          body: `${actorPublic.profile?.displayName || actorPublic.username} invited you to "${created.name || "Private Group"}".`,
        });
      }
    }

    return actorDto;
  }

  async inviteGroupMembers(
    actorUserId: number,
    conversationId: number,
    userIds: number[],
  ): Promise<GroupInvitationDTO[]> {
    const { conversation, membership } = await this.assertMembership(conversationId, actorUserId);
    if (conversation.type !== "group") {
      throw new BadRequestError("Invitations only apply to groups", "INVALID_CONVERSATION_TYPE");
    }
    if (!canManageGroupMetadata(membership.role)) {
      throw new ForbiddenError(
        "Only group owners or admins can invite members",
        "INSUFFICIENT_ROLE",
      );
    }

    const existingMemberIds = new Set(
      await conversationsRepository.listMemberUserIds(conversationId),
    );
    const targets = Array.from(new Set(userIds)).filter(
      (id) => id !== actorUserId && !existingMemberIds.has(id),
    );

    if (targets.length === 0) {
      throw new BadRequestError(
        "Selected users are already members or invalid",
        "NO_VALID_INVITEES",
      );
    }

    const foundUsers = await usersRepository.findPublicByIds(targets);
    const missing = targets.filter((id) => !foundUsers.has(id));
    if (missing.length > 0) {
      throw new NotFoundError("One or more invited users not found", "USER_NOT_FOUND");
    }

    const friendSet = await friendsRepository.findFriendUserIdSet(actorUserId, targets);
    for (const uid of targets) {
      if (await usersRepository.isEitherBlocked(actorUserId, uid)) {
        throw new ForbiddenError("Cannot invite a blocked user", "USER_BLOCKED");
      }
      if (!friendSet.has(uid)) {
        throw new ForbiddenError(
          "You can only invite accepted friends to this group",
          "FRIENDS_ONLY_GROUP_INVITE",
        );
      }
    }

    const actorPublic = await usersRepository.findPublicById(actorUserId, {
      includePrivatePreferences: false,
    });
    const createdInvites = await conversationsRepository.createGroupInvitations(
      conversationId,
      actorUserId,
      targets,
    );

    const memberCount = existingMemberIds.size;
    const out: GroupInvitationDTO[] = [];

    if (actorPublic) {
      for (const inv of createdInvites) {
        const dto: GroupInvitationDTO = {
          id: inv.id,
          conversationId,
          inviterId: actorUserId,
          invitedUserId: inv.invitedUserId,
          status: inv.status,
          createdAt: inv.createdAt.toISOString(),
          respondedAt: null,
          groupName: conversation.name || "Private Group",
          groupDescription: conversation.description ?? null,
          groupAvatarUrl: conversation.avatarUrl ?? null,
          memberCount,
          inviter: actorPublic,
        };
        out.push(dto);
        getWsBroadcaster().emitToUsers([inv.invitedUserId], {
          type: "group.invitation.received",
          invitation: dto,
        });
        await notificationsService.createAndEmit({
          recipientId: inv.invitedUserId,
          actorId: actorUserId,
          notificationType: "group_invitation",
          referenceId: inv.id,
          title: "Group invitation",
          body: `${actorPublic.profile?.displayName || actorPublic.username} invited you to "${conversation.name || "Private Group"}".`,
        });
      }
    }

    return out;
  }

  async listMyGroupInvitations(actorUserId: number): Promise<GroupInvitationDTO[]> {
    return conversationsRepository.listPendingGroupInvitationsForUser(actorUserId);
  }

  async acceptGroupInvitation(
    actorUserId: number,
    invitationId: number,
  ): Promise<ConversationDTO> {
    const inv = await conversationsRepository.findGroupInvitationById(invitationId);
    if (!inv) {
      throw new NotFoundError("Group invitation not found", "INVITATION_NOT_FOUND");
    }
    if (inv.invitedUserId !== actorUserId) {
      throw new ForbiddenError(
        "You can only accept invitations addressed to you",
        "FORBIDDEN",
      );
    }
    if (inv.status !== "pending") {
      throw new ConflictError(`Invitation is already ${inv.status}`, "INVITATION_NOT_PENDING");
    }

    const conv = await conversationsRepository.findById(inv.conversationId);
    if (!conv || conv.type !== "group" || conv.isLegacyArchived) {
      throw new NotFoundError("Group no longer exists", "CONVERSATION_NOT_FOUND");
    }

    if (await usersRepository.isEitherBlocked(actorUserId, inv.inviterId)) {
      throw new ForbiddenError("Invitation is unavailable due to a block", "USER_BLOCKED");
    }

    await getDb().transaction(async (tx) => {
      await conversationsRepository.updateGroupInvitationStatus(invitationId, "accepted", tx);
      await conversationsRepository.addMember(
        { conversationId: conv.id, userId: actorUserId, role: "member" },
        tx,
      );
      await conversationsRepository.unhideMember(conv.id, actorUserId, tx);
    });

    const dto = await conversationsRepository.getConversationDTO(conv.id, actorUserId);
    if (!dto) {
      throw new NotFoundError("Group not found", "CONVERSATION_NOT_FOUND");
    }

    const actorPublic = await usersRepository.findPublicById(actorUserId, {
      includePrivatePreferences: false,
    });
    const memberIds = await conversationsRepository.listMemberUserIds(conv.id);
    const broadcaster = getWsBroadcaster();

    broadcaster.emitToUsers([actorUserId], {
      type: "conversation:created",
      conversation: dto,
    });

    const otherMemberIds = memberIds.filter((uid) => uid !== actorUserId);
    if (otherMemberIds.length > 0 && actorPublic) {
      broadcaster.emitToUsers(otherMemberIds, {
        type: "group.member.joined",
        conversationId: conv.id,
        member: actorPublic,
      });
    }

    broadcaster.emitToUsers([inv.inviterId, actorUserId], {
      type: "group.invitation.accepted",
      conversationId: conv.id,
      memberUserId: actorUserId,
    });

    if (actorPublic) {
      await notificationsService.createAndEmit({
        recipientId: inv.inviterId,
        actorId: actorUserId,
        notificationType: "group_joined",
        referenceId: conv.id,
        title: "Group invitation accepted",
        body: `${actorPublic.profile?.displayName || actorPublic.username} joined "${conv.name || "Private Group"}".`,
      });
    }

    return dto;
  }

  async declineGroupInvitation(actorUserId: number, invitationId: number): Promise<void> {
    const inv = await conversationsRepository.findGroupInvitationById(invitationId);
    if (!inv) {
      throw new NotFoundError("Group invitation not found", "INVITATION_NOT_FOUND");
    }
    if (inv.invitedUserId !== actorUserId) {
      throw new ForbiddenError(
        "You can only decline invitations addressed to you",
        "FORBIDDEN",
      );
    }
    if (inv.status !== "pending") {
      throw new ConflictError(`Invitation is already ${inv.status}`, "INVITATION_NOT_PENDING");
    }

    await conversationsRepository.updateGroupInvitationStatus(invitationId, "declined");
  }

  async updateGroupConversation(
    actorUserId: number,
    conversationId: number,
    data: { name?: string; description?: string | null; avatarUrl?: string | null },
  ): Promise<ConversationDTO> {
    const { conversation, membership } = await this.assertMembership(conversationId, actorUserId);

    if (conversation.type !== "group") {
      throw new BadRequestError(
        "Only group conversations can be updated",
        "INVALID_CONVERSATION_TYPE",
      );
    }

    if (!canManageGroupMetadata(membership.role)) {
      throw new ForbiddenError(
        "Only group owners or admins can update group settings",
        "INSUFFICIENT_ROLE",
      );
    }

    await conversationsRepository.updateMetadata(conversationId, data);
    const memberIds = await conversationsRepository.listMemberUserIds(conversationId);
    const actorDto = await conversationsRepository.getConversationDTO(conversationId, actorUserId);
    if (!actorDto) {
      throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    }

    for (const uid of memberIds) {
      const dto =
        uid === actorUserId
          ? actorDto
          : await conversationsRepository.getConversationDTO(conversationId, uid);
      if (dto) {
        getWsBroadcaster().emitToUsers([uid], {
          type: "conversation:updated",
          conversation: dto,
        });
        getWsBroadcaster().emitToUsers([uid], {
          type: "group.updated",
          conversation: dto,
        });
      }
    }

    return actorDto;
  }

  async updatePreferences(
    actorUserId: number,
    conversationId: number,
    prefs: {
      isPinned?: boolean;
      isArchived?: boolean;
      mutedUntil?: string | null;
    },
  ): Promise<ConversationDTO> {
    await this.assertMembership(conversationId, actorUserId);

    const mutedDate =
      prefs.mutedUntil === undefined
        ? undefined
        : prefs.mutedUntil === null
          ? null
          : new Date(prefs.mutedUntil);

    await conversationsRepository.updateMemberPreferences(conversationId, actorUserId, {
      isPinned: prefs.isPinned,
      isArchived: prefs.isArchived,
      mutedUntil: mutedDate,
    });

    const dto = await conversationsRepository.getConversationDTO(conversationId, actorUserId);
    if (!dto) {
      throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    }

    getWsBroadcaster().emitToUsers([actorUserId], {
      type: "conversation:updated",
      conversation: dto,
    });

    return dto;
  }

  async markRead(
    actorUserId: number,
    conversationId: number,
    requestedMessageId?: number,
  ): Promise<{ lastReadMessageId: number | null; readAt: string }> {
    await this.assertMembership(conversationId, actorUserId);

    const targetMessageId =
      requestedMessageId ?? (await messagesRepository.findLatestMessageId(conversationId));

    const now = new Date();
    if (!targetMessageId) {
      return { lastReadMessageId: null, readAt: now.toISOString() };
    }

    const viewer = await usersRepository.findPublicById(actorUserId, {
      includePrivatePreferences: true,
    });
    const allowReadReceipts = viewer?.profile?.preferences?.allowReadReceipts ?? true;

    const updatedMsgIds = await getDb().transaction(async (tx) => {
      await conversationsRepository.updateLastRead(conversationId, actorUserId, targetMessageId, tx);
      if (!allowReadReceipts) return [];
      return messagesRepository.markReadUpToMessage(conversationId, actorUserId, targetMessageId, tx);
    });

    const readAtIso = now.toISOString();

    getWsBroadcaster().emitToUsers([actorUserId], {
      type: "conversation:read",
      conversationId,
      userId: actorUserId,
      lastReadMessageId: targetMessageId,
      readAt: readAtIso,
    });

    if (allowReadReceipts && updatedMsgIds.length > 0) {
      const memberIds = await conversationsRepository.listMemberUserIds(conversationId);
      for (const msgId of updatedMsgIds) {
        getWsBroadcaster().emitToUsers(memberIds, {
          type: "receipt:updated",
          conversationId,
          messageId: msgId,
          receipt: {
            userId: actorUserId,
            status: "read",
            deliveredAt: readAtIso,
            readAt: readAtIso,
          },
        });
      }
    }

    return { lastReadMessageId: targetMessageId, readAt: readAtIso };
  }

  async addGroupMember(
    actorUserId: number,
    conversationId: number,
    targetUserId: number,
  ): Promise<ConversationDTO> {
    await this.inviteGroupMembers(actorUserId, conversationId, [targetUserId]);
    const dto = await conversationsRepository.getConversationDTO(conversationId, actorUserId);
    if (!dto) {
      throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    }
    return dto;
  }

  async updateGroupMemberRole(
    actorUserId: number,
    conversationId: number,
    targetUserId: number,
    role: "admin" | "member",
  ): Promise<ConversationDTO> {
    const { conversation, membership } = await this.assertMembership(conversationId, actorUserId);

    if (conversation.type !== "group") {
      throw new BadRequestError(
        "Roles only apply to group conversations",
        "INVALID_CONVERSATION_TYPE",
      );
    }

    if (membership.role !== "owner") {
      throw new ForbiddenError("Only the group owner can change member roles", "INSUFFICIENT_ROLE");
    }

    const targetMembership = await conversationsRepository.findMember(conversationId, targetUserId);
    if (!targetMembership) {
      throw new NotFoundError("Member not found in conversation", "MEMBER_NOT_FOUND");
    }

    if (targetMembership.role === "owner") {
      throw new BadRequestError("Cannot demote the group owner", "CANNOT_DEMOTE_OWNER");
    }

    await conversationsRepository.updateMemberRole(conversationId, targetUserId, role);

    const dto = await conversationsRepository.getConversationDTO(conversationId, actorUserId);
    if (!dto) {
      throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    }

    const memberIds = await conversationsRepository.listMemberUserIds(conversationId);
    for (const uid of memberIds) {
      const memberDto = await conversationsRepository.getConversationDTO(conversationId, uid);
      if (memberDto) {
        getWsBroadcaster().emitToUsers([uid], {
          type: "conversation:updated",
          conversation: memberDto,
        });
        getWsBroadcaster().emitToUsers([uid], {
          type: "group.updated",
          conversation: memberDto,
        });
      }
    }

    return dto;
  }

  async transferGroupOwnership(
    actorUserId: number,
    conversationId: number,
    targetUserId: number,
  ): Promise<ConversationDTO> {
    const { conversation, membership } = await this.assertMembership(conversationId, actorUserId);
    if (conversation.type !== "group") {
      throw new BadRequestError("Ownership transfer only applies to groups", "INVALID_CONVERSATION_TYPE");
    }
    if (membership.role !== "owner") {
      throw new ForbiddenError("Only the group owner can transfer ownership", "INSUFFICIENT_ROLE");
    }
    if (actorUserId === targetUserId) {
      throw new BadRequestError("You are already the group owner", "INVALID_TARGET");
    }

    const targetMembership = await conversationsRepository.findMember(conversationId, targetUserId);
    if (!targetMembership) {
      throw new NotFoundError("Target user is not a member of this group", "MEMBER_NOT_FOUND");
    }

    await getDb().transaction(async (tx) => {
      await conversationsRepository.updateMemberRole(conversationId, targetUserId, "owner", tx);
      await conversationsRepository.updateMemberRole(conversationId, actorUserId, "admin", tx);
    });

    const dto = await conversationsRepository.getConversationDTO(conversationId, actorUserId);
    if (!dto) {
      throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    }

    const memberIds = await conversationsRepository.listMemberUserIds(conversationId);
    for (const uid of memberIds) {
      const memberDto = await conversationsRepository.getConversationDTO(conversationId, uid);
      if (memberDto) {
        getWsBroadcaster().emitToUsers([uid], {
          type: "conversation:updated",
          conversation: memberDto,
        });
        getWsBroadcaster().emitToUsers([uid], {
          type: "group.updated",
          conversation: memberDto,
        });
      }
    }

    return dto;
  }

  async removeGroupMember(
    actorUserId: number,
    conversationId: number,
    targetUserId: number,
  ): Promise<void> {
    const { conversation, membership } = await this.assertMembership(conversationId, actorUserId);

    if (conversation.type !== "group") {
      throw new BadRequestError(
        "Cannot remove members from a private conversation",
        "INVALID_CONVERSATION_TYPE",
      );
    }

    const targetMembership = await conversationsRepository.findMember(conversationId, targetUserId);
    if (!targetMembership) {
      throw new NotFoundError("Member not found in conversation", "MEMBER_NOT_FOUND");
    }

    if (
      !canRemoveGroupMember(
        actorUserId,
        membership.role,
        targetUserId,
        targetMembership.role,
      )
    ) {
      throw new ForbiddenError(
        "You do not have permission to remove this member",
        "INSUFFICIENT_ROLE",
      );
    }

    const allMembers = await conversationsRepository.listMemberUserIds(conversationId);
    if (targetMembership.role === "owner" && allMembers.length > 1) {
      throw new BadRequestError(
        "Group owner must transfer ownership or delete the group before leaving",
        "OWNER_MUST_TRANSFER_OR_DELETE",
      );
    }

    await conversationsRepository.removeMember(conversationId, targetUserId);

    const remainingIds = await conversationsRepository.listMemberUserIds(conversationId);
    const broadcaster = getWsBroadcaster();

    broadcaster.emitToUsers([targetUserId], {
      type: "conversation:removed",
      conversationId,
    });
    broadcaster.emitToUsers([targetUserId, ...remainingIds], {
      type: "group.member.removed",
      conversationId,
      memberUserId: targetUserId,
    });

    if (actorUserId !== targetUserId) {
      await notificationsService.createAndEmit({
        recipientId: targetUserId,
        actorId: actorUserId,
        notificationType: "group_removed",
        referenceId: conversationId,
        title: "Removed from group",
        body: `You were removed from "${conversation.name || "Private Group"}".`,
      });
    }

    for (const uid of remainingIds) {
      const dto = await conversationsRepository.getConversationDTO(conversationId, uid);
      if (dto) {
        broadcaster.emitToUsers([uid], {
          type: "conversation:updated",
          conversation: dto,
        });
        broadcaster.emitToUsers([uid], {
          type: "group.updated",
          conversation: dto,
        });
      }
    }
  }

  async deleteGroupConversation(actorUserId: number, conversationId: number): Promise<void> {
    const { conversation, membership } = await this.assertMembership(conversationId, actorUserId);
    if (conversation.type !== "group") {
      throw new BadRequestError(
        "Only group conversations can be deleted permanently by an owner",
        "INVALID_CONVERSATION_TYPE",
      );
    }
    if (membership.role !== "owner") {
      throw new ForbiddenError("Only the group owner can delete the group", "INSUFFICIENT_ROLE");
    }

    const memberIds = await conversationsRepository.listMemberUserIds(conversationId);
    await conversationsRepository.deleteConversation(conversationId);

    const broadcaster = getWsBroadcaster();
    broadcaster.emitToUsers(memberIds, {
      type: "group.deleted",
      conversationId,
    });
    broadcaster.emitToUsers(memberIds, {
      type: "conversation:removed",
      conversationId,
    });

    for (const uid of memberIds) {
      if (uid === actorUserId) continue;
      await notificationsService.createAndEmit({
        recipientId: uid,
        actorId: actorUserId,
        notificationType: "group_deleted",
        referenceId: conversationId,
        title: "Group deleted",
        body: `"${conversation.name || "Private Group"}" was deleted by its owner.`,
      });
    }
  }

  async clearHistory(
    actorUserId: number,
    conversationId: number,
  ): Promise<{ clearedBeforeMessageId: number | null }> {
    await this.assertMembership(conversationId, actorUserId);
    const latestId = await messagesRepository.findLatestMessageId(conversationId);
    if (latestId) {
      await conversationsRepository.clearHistoryForMember(conversationId, actorUserId, latestId);
      getWsBroadcaster().emitToUsers([actorUserId], {
        type: "conversation:cleared",
        conversationId,
        clearedBeforeMessageId: latestId,
      });
    }
    return { clearedBeforeMessageId: latestId };
  }

  async deleteConversationForUser(actorUserId: number, conversationId: number): Promise<void> {
    const { conversation, membership } = await this.assertMembership(conversationId, actorUserId);

    if (conversation.type === "group") {
      if (membership.role === "owner") {
        const members = await conversationsRepository.listMemberUserIds(conversationId);
        if (members.length <= 1) {
          await this.deleteGroupConversation(actorUserId, conversationId);
          return;
        }
        throw new BadRequestError(
          "Transfer group ownership or delete the group explicitly",
          "OWNER_MUST_TRANSFER_OR_DELETE",
        );
      }
      await this.removeGroupMember(actorUserId, conversationId, actorUserId);
      return;
    }

    const latestId = await messagesRepository.findLatestMessageId(conversationId);
    await conversationsRepository.hideMemberConversation(conversationId, actorUserId, latestId);
    getWsBroadcaster().emitToUsers([actorUserId], {
      type: "conversation:removed",
      conversationId,
    });
  }
}

export const conversationsService = new ConversationsService();
