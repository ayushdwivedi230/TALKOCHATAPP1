import { z } from "zod";

export const conversationIdParamSchema = z.object({
  conversationId: z.coerce.number().int().positive("Invalid conversation ID"),
});

export const conversationMemberParamSchema = z.object({
  conversationId: z.coerce.number().int().positive("Invalid conversation ID"),
  userId: z.coerce.number().int().positive("Invalid user ID"),
});

export const createPrivateConversationBodySchema = z.object({
  recipientId: z.coerce.number().int().positive("Recipient user ID must be a positive integer"),
});

const avatarUrlSchema = z
  .string()
  .trim()
  .max(512)
  .refine(
    (val) =>
      val.startsWith("/api/uploads/avatars/") ||
      val.startsWith("https://") ||
      val.startsWith("http://"),
    "Avatar URL must be a valid HTTP(S) or uploaded avatar path",
  );

export const createGroupConversationBodySchema = z.object({
  name: z.string().trim().min(1, "Group name is required").max(120),
  description: z.string().trim().max(500).nullable().optional(),
  avatarUrl: avatarUrlSchema.nullable().optional(),
  invitedUserIds: z.array(z.coerce.number().int().positive()).max(100).optional(),
  memberIds: z.array(z.coerce.number().int().positive()).max(100).optional(),
});

export const groupInvitationIdParamSchema = z.object({
  invitationId: z.coerce.number().int().positive("Invalid invitation ID"),
});

export const inviteGroupMembersBodySchema = z.object({
  userIds: z.array(z.coerce.number().int().positive()).min(1).max(50),
});

export const transferOwnershipBodySchema = z.object({
  targetUserId: z.coerce.number().int().positive("Invalid target user ID"),
});

export const updateConversationBodySchema = z
  .object({
    name: z.string().trim().min(1, "Group name cannot be empty").max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    avatarUrl: avatarUrlSchema.nullable().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.description !== undefined ||
      data.avatarUrl !== undefined,
    {
      message: "At least one field (name, description, or avatarUrl) must be provided",
    },
  );

export const updateConversationPreferencesBodySchema = z
  .object({
    isPinned: z.boolean().optional(),
    isArchived: z.boolean().optional(),
    mutedUntil: z.string().datetime().nullable().optional(),
  })
  .refine(
    (data) =>
      data.isPinned !== undefined ||
      data.isArchived !== undefined ||
      data.mutedUntil !== undefined,
    {
      message: "At least one preference field must be provided",
    },
  );

export const markConversationReadBodySchema = z.object({
  lastReadMessageId: z.coerce.number().int().positive().optional(),
});

export const addMemberBodySchema = z.object({
  userId: z.coerce.number().int().positive("Invalid user ID"),
  role: z.enum(["admin", "member"]).default("member"),
});

export const updateMemberRoleBodySchema = z.object({
  role: z.enum(["admin", "member"]),
});

export const syncConversationsQuerySchema = z.object({
  cursors: z.string().max(4096).optional(),
});
