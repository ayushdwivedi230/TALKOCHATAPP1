import { z } from "zod";
import { usernameSchema } from "@shared/types";

export const updateProfileBodySchema = z.object({
  username: usernameSchema.optional(),
  displayName: z.string().trim().min(1).max(80).nullable().optional(),
  bio: z.string().trim().max(300).nullable().optional(),
  avatarUrl: z
    .string()
    .trim()
    .max(512)
    .refine(
      (val) =>
        val.startsWith("/api/uploads/avatars/") ||
        val.startsWith("https://") ||
        val.startsWith("http://"),
      "Avatar URL must be a valid HTTP(S) or uploaded avatar path",
    )
    .nullable()
    .optional(),
  statusText: z.string().trim().max(100).nullable().optional(),
});

export const updatePreferencesBodySchema = z
  .object({
    showOnlineStatus: z.boolean().optional(),
    showLastSeen: z.boolean().optional(),
    allowReadReceipts: z.boolean().optional(),
    allowCallsFrom: z.enum(["everyone", "contacts", "nobody"]).optional(),
    notificationsEnabled: z.boolean().optional(),
    soundEnabled: z.boolean().optional(),
    desktopNotifications: z.boolean().optional(),
    themeMode: z.enum(["light", "dark"]).optional(),
    wallpaperId: z.string().trim().min(1).max(64).optional(),
    wallpaperCustomUrl: z
      .string()
      .trim()
      .max(512)
      .refine(
        (val) =>
          val.startsWith("/api/uploads/wallpapers/") ||
          val.startsWith("https://") ||
          val.startsWith("http://"),
        "Wallpaper URL must be a valid HTTP(S) or uploaded wallpaper path",
      )
      .nullable()
      .optional(),
    wallpaperOpacity: z.coerce.number().int().min(10).max(100).optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "At least one preference field must be provided",
  });

export const searchUsersQuerySchema = z.object({
  q: z.string().trim().min(1, "Search query is required").max(100),
});

export const userIdParamSchema = z.object({
  userId: z.coerce.number().int().positive("Invalid user ID"),
});
