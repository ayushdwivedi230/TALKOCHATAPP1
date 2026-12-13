import type { Request, Response } from "express";
import { callsRepository } from "../repositories/calls.repository";
import { rtcService } from "../services/rtc.service";
import { sendSuccess } from "../utils/api-response";

export const rtcController = {
  getConfig(_req: Request, res: Response): void {
    sendSuccess(res, rtcService.getConfig());
  },

  async listCallHistory(req: Request, res: Response): Promise<void> {
    const calls = await callsRepository.listForUser(req.auth!.userId);
    sendSuccess(res, { calls });
  },
};
