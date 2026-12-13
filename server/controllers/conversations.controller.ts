import type { Request, Response } from "express";
import { conversationsService } from "../services/conversations.service";
import { messagesService } from "../services/messages.service";
import { sendSuccess } from "../utils/api-response";

function parseCursorsParam(raw: unknown): Record<number, number> {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<number, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const cid = Number(k);
      const mid = Number(v);
      if (Number.isInteger(cid) && cid > 0 && Number.isInteger(mid) && mid > 0) {
        out[cid] = mid;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export const conversationsController = {
  async list(req: Request, res: Response): Promise<void> {
    const conversations = await conversationsService.listConversations(req.auth!.userId);
    sendSuccess(res, { conversations });
  },

  async sync(req: Request, res: Response): Promise<void> {
    const cursors = parseCursorsParam(req.query.cursors);
    const data = await messagesService.syncMissedMessages(req.auth!.userId, cursors);
    sendSuccess(res, data);
  },

  async getOne(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const conversation = await conversationsService.getConversation(
      req.auth!.userId,
      conversationId,
    );
    sendSuccess(res, { conversation });
  },

  async createPrivate(req: Request, res: Response): Promise<void> {
    const recipientId = Number(req.body.recipientId);
    const result = await conversationsService.getOrCreatePrivateConversation(
      req.auth!.userId,
      recipientId,
    );
    sendSuccess(res, { conversation: result.conversation }, result.created ? 201 : 200);
  },

  async getOrCreateSaved(req: Request, res: Response): Promise<void> {
    const conversation = await conversationsService.getOrCreateSavedConversation(
      req.auth!.userId,
    );
    sendSuccess(res, { conversation }, 200);
  },

  async listMedia(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const media = await conversationsService.listSharedMedia(req.auth!.userId, conversationId);
    sendSuccess(res, { media });
  },

  async createGroup(req: Request, res: Response): Promise<void> {
    const conversation = await conversationsService.createGroupConversation(
      req.auth!.userId,
      req.body,
    );
    sendSuccess(res, { conversation }, 201);
  },

  async updateGroup(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const conversation = await conversationsService.updateGroupConversation(
      req.auth!.userId,
      conversationId,
      req.body,
    );
    sendSuccess(res, { conversation });
  },

  async updatePreferences(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const conversation = await conversationsService.updatePreferences(
      req.auth!.userId,
      conversationId,
      req.body,
    );
    sendSuccess(res, { conversation });
  },

  async markRead(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const lastReadMessageId =
      req.body.lastReadMessageId !== undefined ? Number(req.body.lastReadMessageId) : undefined;
    const result = await conversationsService.markRead(
      req.auth!.userId,
      conversationId,
      lastReadMessageId,
    );
    sendSuccess(res, result);
  },

  async addMember(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const conversation = await conversationsService.addGroupMember(
      req.auth!.userId,
      conversationId,
      Number(req.body.userId),
    );
    sendSuccess(res, { conversation, invited: true }, 201);
  },

  async inviteMembers(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const invitations = await conversationsService.inviteGroupMembers(
      req.auth!.userId,
      conversationId,
      req.body.userIds,
    );
    sendSuccess(res, { invitations }, 201);
  },

  async listGroupInvitations(req: Request, res: Response): Promise<void> {
    const invitations = await conversationsService.listMyGroupInvitations(req.auth!.userId);
    sendSuccess(res, { invitations });
  },

  async acceptGroupInvitation(req: Request, res: Response): Promise<void> {
    const conversation = await conversationsService.acceptGroupInvitation(
      req.auth!.userId,
      Number(req.params.invitationId),
    );
    sendSuccess(res, { conversation });
  },

  async declineGroupInvitation(req: Request, res: Response): Promise<void> {
    await conversationsService.declineGroupInvitation(
      req.auth!.userId,
      Number(req.params.invitationId),
    );
    sendSuccess(res, { declined: true });
  },

  async transferOwnership(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const conversation = await conversationsService.transferGroupOwnership(
      req.auth!.userId,
      conversationId,
      Number(req.body.targetUserId),
    );
    sendSuccess(res, { conversation });
  },

  async leaveGroup(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    await conversationsService.removeGroupMember(
      req.auth!.userId,
      conversationId,
      req.auth!.userId,
    );
    sendSuccess(res, { left: true });
  },

  async deleteGroup(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    await conversationsService.deleteGroupConversation(req.auth!.userId, conversationId);
    sendSuccess(res, { deleted: true });
  },

  async updateMemberRole(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const targetUserId = Number(req.params.userId);
    const conversation = await conversationsService.updateGroupMemberRole(
      req.auth!.userId,
      conversationId,
      targetUserId,
      req.body.role,
    );
    sendSuccess(res, { conversation });
  },

  async removeMember(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const targetUserId = Number(req.params.userId);
    await conversationsService.removeGroupMember(
      req.auth!.userId,
      conversationId,
      targetUserId,
    );
    sendSuccess(res, { removed: true });
  },

  async clearHistory(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const result = await conversationsService.clearHistory(req.auth!.userId, conversationId);
    sendSuccess(res, result);
  },

  async deleteForMe(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    await conversationsService.deleteConversationForUser(req.auth!.userId, conversationId);
    sendSuccess(res, { removed: true });
  },
};
