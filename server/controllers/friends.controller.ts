import type { Request, Response } from "express";
import { friendsService } from "../services/friends.service";
import { sendSuccess } from "../utils/api-response";

export const friendsController = {
  async lookupExact(req: Request, res: Response): Promise<void> {
    const result = await friendsService.lookupExactUsername(
      req.auth!.userId,
      String(req.query.username),
    );
    sendSuccess(res, result);
  },

  async listFriends(req: Request, res: Response): Promise<void> {
    const friends = await friendsService.listFriends(req.auth!.userId);
    sendSuccess(res, { friends });
  },

  async listIncoming(req: Request, res: Response): Promise<void> {
    const requests = await friendsService.listIncomingRequests(req.auth!.userId);
    sendSuccess(res, { requests });
  },

  async listOutgoing(req: Request, res: Response): Promise<void> {
    const requests = await friendsService.listOutgoingRequests(req.auth!.userId);
    sendSuccess(res, { requests });
  },

  async sendRequest(req: Request, res: Response): Promise<void> {
    const result = await friendsService.sendFriendRequest(req.auth!.userId, req.body);
    sendSuccess(res, result, result.autoAccepted ? 200 : 201);
  },

  async acceptRequest(req: Request, res: Response): Promise<void> {
    const friendship = await friendsService.acceptFriendRequest(
      req.auth!.userId,
      Number(req.params.requestId),
    );
    sendSuccess(res, { friendship });
  },

  async declineRequest(req: Request, res: Response): Promise<void> {
    await friendsService.declineFriendRequest(
      req.auth!.userId,
      Number(req.params.requestId),
    );
    sendSuccess(res, { declined: true });
  },

  async cancelRequest(req: Request, res: Response): Promise<void> {
    await friendsService.cancelFriendRequest(
      req.auth!.userId,
      Number(req.params.requestId),
    );
    sendSuccess(res, { cancelled: true });
  },

  async removeFriend(req: Request, res: Response): Promise<void> {
    await friendsService.removeFriend(req.auth!.userId, Number(req.params.friendId));
    sendSuccess(res, { removed: true });
  },
};
