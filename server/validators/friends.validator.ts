import { z } from "zod";
import { usernameSchema } from "@shared/types";

export const exactUsernameLookupQuerySchema = z.object({
  username: z.string().trim().min(1, "Username is required").max(60),
});

export const sendFriendRequestBodySchema = z
  .object({
    targetUserId: z.coerce.number().int().positive().optional(),
    username: usernameSchema.optional(),
  })
  .refine((data) => data.targetUserId !== undefined || data.username !== undefined, {
    message: "targetUserId or username is required",
  });

export const friendRequestIdParamSchema = z.object({
  requestId: z.coerce.number().int().positive("Invalid friend request ID"),
});

export const friendIdParamSchema = z.object({
  friendId: z.coerce.number().int().positive("Invalid friend user ID"),
});

export const notificationIdParamSchema = z.object({
  notificationId: z.coerce.number().int().positive("Invalid notification ID"),
});
