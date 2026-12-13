import type { Request, Response } from "express";
import { notificationsService } from "../services/notifications.service";
import { sendSuccess } from "../utils/api-response";

export const notificationsController = {
  async list(req: Request, res: Response): Promise<void> {
    const result = await notificationsService.list(req.auth!.userId);
    sendSuccess(res, result);
  },

  async markRead(req: Request, res: Response): Promise<void> {
    await notificationsService.markRead(
      req.auth!.userId,
      Number(req.params.notificationId),
    );
    sendSuccess(res, { read: true });
  },

  async markAllRead(req: Request, res: Response): Promise<void> {
    await notificationsService.markAllRead(req.auth!.userId);
    sendSuccess(res, { readAll: true });
  },
};
