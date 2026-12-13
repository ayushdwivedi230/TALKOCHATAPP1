import type { Request, Response } from "express";
import type { AttachmentKind } from "@shared/schema";
import { uploadsService } from "../services/uploads.service";
import { sendSuccess } from "../utils/api-response";
import { BadRequestError } from "../utils/errors";

export const uploadsController = {
  async uploadMedia(req: Request, res: Response): Promise<void> {
    const file = req.file;
    if (!file) {
      throw new BadRequestError("No file provided", "FILE_REQUIRED");
    }

    const rawKind = typeof req.body.kind === "string" ? req.body.kind : undefined;
    const kind =
      rawKind === "voice" ||
      rawKind === "image" ||
      rawKind === "video" ||
      rawKind === "audio" ||
      rawKind === "document"
        ? (rawKind as AttachmentKind)
        : undefined;

    const durationMs =
      req.body.durationMs !== undefined ? Number(req.body.durationMs) : undefined;

    let waveform: number[] | undefined;
    if (typeof req.body.waveform === "string" && req.body.waveform.trim()) {
      try {
        const parsed = JSON.parse(req.body.waveform);
        if (Array.isArray(parsed)) {
          waveform = parsed
            .filter((n) => typeof n === "number" && Number.isFinite(n))
            .map((n) => Math.max(0, Math.min(1, Number(n.toFixed(3)))));
        }
      } catch {
        // Ignore malformed waveform metadata
      }
    }

    const upload = await uploadsService.storeStagedUpload(req.auth!.userId, file, {
      kind,
      durationMs: Number.isFinite(durationMs) && durationMs! > 0 ? Math.round(durationMs!) : undefined,
      waveform,
    });

    sendSuccess(res, { upload }, 201);
  },

  async uploadAvatar(req: Request, res: Response): Promise<void> {
    const file = req.file;
    if (!file) {
      throw new BadRequestError("No avatar image provided", "FILE_REQUIRED");
    }
    const result = await uploadsService.storeAvatarUpload(file);
    sendSuccess(res, result, 201);
  },

  async uploadWallpaper(req: Request, res: Response): Promise<void> {
    const file = req.file;
    if (!file) {
      throw new BadRequestError("No wallpaper image provided", "FILE_REQUIRED");
    }
    const result = await uploadsService.storeWallpaperUpload(file);
    sendSuccess(res, result, 201);
  },

  async downloadAttachment(req: Request, res: Response): Promise<void> {
    const attachmentId = Number(req.params.attachmentId);
    const resolved = await uploadsService.resolveAuthorizedAttachment(
      req.auth!.userId,
      attachmentId,
    );

    const inline = resolved.kind === "image" || resolved.kind === "video" || resolved.kind === "voice" || resolved.kind === "audio";
    res.setHeader("Content-Type", resolved.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Disposition",
      `${inline ? "inline" : "attachment"}; filename="${encodeURIComponent(resolved.fileName)}"`,
    );
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.sendFile(resolved.filePath);
  },

  async serveAvatar(req: Request, res: Response): Promise<void> {
    const { filePath, mimeType } = await uploadsService.resolveAvatarPath(req.params.filename);
    res.setHeader("Content-Type", mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.sendFile(filePath);
  },

  async serveWallpaper(req: Request, res: Response): Promise<void> {
    const { filePath, mimeType } = await uploadsService.resolveWallpaperPath(req.params.filename);
    res.setHeader("Content-Type", mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.sendFile(filePath);
  },
};
