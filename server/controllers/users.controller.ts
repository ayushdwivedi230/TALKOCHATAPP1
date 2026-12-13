import type { Request, Response } from "express";
import { usersService } from "../services/users.service";
import { sendSuccess } from "../utils/api-response";

export const usersController = {
  async getUser(req: Request, res: Response): Promise<void> {
    const userId = Number(req.params.userId);
    const user = await usersService.getUserById(req.auth!.userId, userId);
    sendSuccess(res, { user });
  },

  async updateMyProfile(req: Request, res: Response): Promise<void> {
    const user = await usersService.updateProfile(req.auth!.userId, req.body);
    sendSuccess(res, { user });
  },

  async updateMyPreferences(req: Request, res: Response): Promise<void> {
    const user = await usersService.updatePreferences(req.auth!.userId, req.body);
    sendSuccess(res, { user });
  },

  async listBlocks(req: Request, res: Response): Promise<void> {
    const users = await usersService.listBlockedUsers(req.auth!.userId);
    sendSuccess(res, { users });
  },

  async blockUser(req: Request, res: Response): Promise<void> {
    await usersService.blockUser(req.auth!.userId, Number(req.params.userId));
    sendSuccess(res, { blocked: true });
  },

  async unblockUser(req: Request, res: Response): Promise<void> {
    await usersService.unblockUser(req.auth!.userId, Number(req.params.userId));
    sendSuccess(res, { blocked: false });
  },
};
