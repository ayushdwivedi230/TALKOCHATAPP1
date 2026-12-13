import type { Request, Response } from "express";
import { messagesService } from "../services/messages.service";
import { sendSuccess } from "../utils/api-response";

export const messagesController = {
  async list(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const cursor = req.query.cursor !== undefined ? Number(req.query.cursor) : undefined;
    const afterId = req.query.afterId !== undefined ? Number(req.query.afterId) : undefined;
    const limit = Number(req.query.limit ?? 50);

    const page = await messagesService.listMessages(req.auth!.userId, conversationId, {
      cursor,
      afterId,
      limit,
    });
    sendSuccess(res, page);
  },

  async search(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const messages = await messagesService.searchConversationMessages(
      req.auth!.userId,
      conversationId,
      String(req.query.q),
    );
    sendSuccess(res, { messages });
  },

  async globalSearch(req: Request, res: Response): Promise<void> {
    const results = await messagesService.globalSearch(req.auth!.userId, String(req.query.q));
    sendSuccess(res, results);
  },

  async listPinned(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const messages = await messagesService.listPinnedMessages(req.auth!.userId, conversationId);
    sendSuccess(res, { messages });
  },

  async send(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const result = await messagesService.sendMessage(
      req.auth!.userId,
      conversationId,
      req.body,
    );
    sendSuccess(
      res,
      { message: result.message },
      result.deduplicated ? 200 : 201,
      { deduplicated: result.deduplicated },
    );
  },

  async forward(req: Request, res: Response): Promise<void> {
    const targetConversationId = Number(req.params.conversationId);
    const result = await messagesService.forwardMessage(
      req.auth!.userId,
      targetConversationId,
      req.body,
    );
    sendSuccess(
      res,
      { message: result.message },
      result.deduplicated ? 200 : 201,
      { deduplicated: result.deduplicated },
    );
  },

  async edit(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const messageId = Number(req.params.messageId);
    const message = await messagesService.editMessage(
      req.auth!.userId,
      conversationId,
      messageId,
      req.body.text,
    );
    sendSuccess(res, { message });
  },

  async remove(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const messageId = Number(req.params.messageId);
    const scope = req.query.scope === "me" ? "me" : "everyone";
    const message = await messagesService.deleteMessage(
      req.auth!.userId,
      conversationId,
      messageId,
      scope,
    );
    sendSuccess(res, { message, scope });
  },

  async togglePin(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const messageId = Number(req.params.messageId);
    const message = await messagesService.togglePinMessage(
      req.auth!.userId,
      conversationId,
      messageId,
      Boolean(req.body.pinned),
    );
    sendSuccess(res, { message });
  },

  async toggleReaction(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const messageId = Number(req.params.messageId);
    const reactions = await messagesService.toggleReaction(
      req.auth!.userId,
      conversationId,
      messageId,
      req.body.emoji,
    );
    sendSuccess(res, { reactions });
  },

  async updateReceipt(req: Request, res: Response): Promise<void> {
    const conversationId = Number(req.params.conversationId);
    const messageId = Number(req.params.messageId);
    const receipt = await messagesService.updateReceipt(
      req.auth!.userId,
      conversationId,
      messageId,
      req.body.status,
    );
    sendSuccess(res, { receipt });
  },
};
