import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import type { AttachmentKind } from "@shared/schema";
import type { StagedUploadDTO } from "@shared/types";
import { getEnv } from "../config/env";
import { messagesRepository } from "../repositories/messages.repository";
import { conversationsService } from "./conversations.service";
import { BadRequestError, NotFoundError } from "../utils/errors";

const MIME_TO_KIND_AND_EXT: Record<string, { kind: AttachmentKind; ext: string }> = {
  "image/jpeg": { kind: "image", ext: ".jpg" },
  "image/png": { kind: "image", ext: ".png" },
  "image/gif": { kind: "image", ext: ".gif" },
  "image/webp": { kind: "image", ext: ".webp" },
  "video/mp4": { kind: "video", ext: ".mp4" },
  "video/webm": { kind: "video", ext: ".webm" },
  "video/quicktime": { kind: "video", ext: ".mov" },
  "audio/webm": { kind: "voice", ext: ".webm" },
  "audio/ogg": { kind: "voice", ext: ".ogg" },
  "audio/mpeg": { kind: "audio", ext: ".mp3" },
  "audio/mp4": { kind: "voice", ext: ".m4a" },
  "audio/wav": { kind: "audio", ext: ".wav" },
  "audio/x-wav": { kind: "audio", ext: ".wav" },
  "application/pdf": { kind: "document", ext: ".pdf" },
  "text/plain": { kind: "document", ext: ".txt" },
  "text/csv": { kind: "document", ext: ".csv" },
  "application/zip": { kind: "document", ext: ".zip" },
  "application/msword": { kind: "document", ext: ".doc" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    kind: "document",
    ext: ".docx",
  },
  "application/vnd.ms-excel": { kind: "document", ext: ".xls" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
    kind: "document",
    ext: ".xlsx",
  },
};

const AVATAR_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
};

const SAFE_AVATAR_NAME_RE = /^[a-f0-9-]{36}\.(jpg|png|gif|webp)$/;

function sanitizeBaseName(name: string): string {
  const cleaned = path.basename(name).replace(/[^a-zA-Z0-9._ -]/g, "_").trim();
  return cleaned.slice(0, 200) || "file";
}

export function normalizeMimeType(rawMime: string): string {
  return rawMime.split(";")[0].trim().toLowerCase();
}

export class UploadsService {
  private getUploadRoot(): string {
    return path.resolve(process.cwd(), getEnv().UPLOAD_DIR);
  }

  private getAvatarRoot(): string {
    return path.join(this.getUploadRoot(), "avatars");
  }

  private getWallpaperRoot(): string {
    return path.join(this.getUploadRoot(), "wallpapers");
  }

  async ensureDirectories(): Promise<void> {
    await fs.mkdir(this.getUploadRoot(), { recursive: true });
    await fs.mkdir(this.getAvatarRoot(), { recursive: true });
    await fs.mkdir(this.getWallpaperRoot(), { recursive: true });
  }

  async storeStagedUpload(
    uploaderId: number,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
    options?: {
      kind?: AttachmentKind;
      durationMs?: number;
      waveform?: number[];
    },
  ): Promise<StagedUploadDTO> {
    const env = getEnv();
    const mimeType = normalizeMimeType(file.mimetype);
    const mapping = MIME_TO_KIND_AND_EXT[mimeType];
    if (!mapping) {
      throw new BadRequestError(
        `Unsupported file type: ${mimeType}`,
        "UNSUPPORTED_MEDIA_TYPE",
      );
    }

    if (file.size <= 0 || file.size > env.MAX_UPLOAD_BYTES) {
      throw new BadRequestError(
        `File size must be between 1 byte and ${env.MAX_UPLOAD_BYTES} bytes`,
        "FILE_TOO_LARGE",
      );
    }

    await this.ensureDirectories();
    const storageKey = `${crypto.randomUUID()}${mapping.ext}`;
    const fullPath = path.join(this.getUploadRoot(), storageKey);
    await fs.writeFile(fullPath, file.buffer);

    const effectiveKind: AttachmentKind =
      options?.kind === "voice" && (mapping.kind === "voice" || mapping.kind === "audio")
        ? "voice"
        : mapping.kind;

    const waveformJson =
      options?.waveform && options.waveform.length > 0
        ? JSON.stringify(options.waveform.slice(0, 128))
        : null;

    const row = await messagesRepository.createStagedUpload({
      uploaderId,
      kind: effectiveKind,
      fileName: sanitizeBaseName(file.originalname),
      mimeType,
      sizeBytes: file.size,
      storageKey,
      durationMs: options?.durationMs ?? null,
      waveformJson,
    });

    return {
      uploadId: row.id,
      kind: row.kind,
      fileName: row.fileName,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      durationMs: row.durationMs ?? null,
      waveform: options?.waveform ?? null,
    };
  }

  private async storePublicImage(
    subDir: "avatars" | "wallpapers",
    maxBytes: number,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
  ): Promise<string> {
    const mimeType = normalizeMimeType(file.mimetype);
    const ext = AVATAR_MIME_TO_EXT[mimeType];
    if (!ext) {
      throw new BadRequestError(
        "Image must be a JPEG, PNG, GIF, or WebP file",
        "UNSUPPORTED_MEDIA_TYPE",
      );
    }
    if (file.size <= 0 || file.size > maxBytes) {
      throw new BadRequestError(
        `Image must be under ${Math.round(maxBytes / (1024 * 1024))} MB`,
        "FILE_TOO_LARGE",
      );
    }

    await this.ensureDirectories();
    const filename = `${crypto.randomUUID()}${ext}`;
    const targetDir = subDir === "avatars" ? this.getAvatarRoot() : this.getWallpaperRoot();
    await fs.writeFile(path.join(targetDir, filename), file.buffer);
    return `/api/uploads/${subDir}/${filename}`;
  }

  private async resolvePublicImagePath(
    subDir: "avatars" | "wallpapers",
    filename: string,
  ): Promise<{ filePath: string; mimeType: string }> {
    if (!SAFE_AVATAR_NAME_RE.test(filename)) {
      throw new NotFoundError("Image not found", "IMAGE_NOT_FOUND");
    }
    const targetDir = subDir === "avatars" ? this.getAvatarRoot() : this.getWallpaperRoot();
    const filePath = path.join(targetDir, filename);
    try {
      await fs.access(filePath);
    } catch {
      throw new NotFoundError("Image not found", "IMAGE_NOT_FOUND");
    }
    const ext = path.extname(filename).toLowerCase();
    const mimeByExt: Record<string, string> = {
      ".jpg": "image/jpeg",
      ".png": "image/png",
      ".gif": "image/gif",
      ".webp": "image/webp",
    };
    return { filePath, mimeType: mimeByExt[ext] ?? "application/octet-stream" };
  }

  async storeAvatarUpload(file: {
    originalname: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
  }): Promise<{ avatarUrl: string }> {
    const avatarUrl = await this.storePublicImage("avatars", 5 * 1024 * 1024, file);
    return { avatarUrl };
  }

  async resolveAvatarPath(filename: string): Promise<{ filePath: string; mimeType: string }> {
    return this.resolvePublicImagePath("avatars", filename);
  }

  async storeWallpaperUpload(file: {
    originalname: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
  }): Promise<{ wallpaperUrl: string }> {
    const wallpaperUrl = await this.storePublicImage("wallpapers", 8 * 1024 * 1024, file);
    return { wallpaperUrl };
  }

  async resolveWallpaperPath(filename: string): Promise<{ filePath: string; mimeType: string }> {
    return this.resolvePublicImagePath("wallpapers", filename);
  }

  async resolveAuthorizedAttachment(
    actorUserId: number,
    attachmentId: number,
  ): Promise<{
    filePath: string;
    mimeType: string;
    fileName: string;
    kind: AttachmentKind;
  }> {
    const record = await messagesRepository.findAttachmentWithConversation(attachmentId);
    if (!record) {
      throw new NotFoundError("Attachment not found", "ATTACHMENT_NOT_FOUND");
    }

    await conversationsService.assertMembership(record.conversationId, actorUserId);

    const safeKey = path.basename(record.attachment.storageKey);
    const filePath = path.join(this.getUploadRoot(), safeKey);
    try {
      await fs.access(filePath);
    } catch {
      throw new NotFoundError("Attachment file missing from storage", "ATTACHMENT_FILE_MISSING");
    }

    return {
      filePath,
      mimeType: record.attachment.mimeType,
      fileName: record.attachment.fileName,
      kind: record.attachment.kind,
    };
  }
}

export const uploadsService = new UploadsService();
