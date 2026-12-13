import { sql, relations } from "drizzle-orm";
import {
  pgTable,
  serial,
  varchar,
  text,
  timestamp,
  integer,
  boolean,
  uuid,
  uniqueIndex,
  index,
  check,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const CONVERSATION_TYPES = ["private", "group", "saved"] as const;
export type ConversationType = (typeof CONVERSATION_TYPES)[number];

export const CALL_STATUSES = ["ringing", "answered", "missed", "rejected", "ended"] as const;
export type CallLogStatus = (typeof CALL_STATUSES)[number];

export const MEMBER_ROLES = ["owner", "admin", "member"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const RECEIPT_STATUSES = ["sent", "delivered", "read"] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

export const MESSAGE_TYPES = ["text", "media", "voice", "system"] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const ATTACHMENT_KINDS = ["image", "video", "audio", "voice", "document"] as const;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];

export const CALL_PRIVACY_OPTIONS = ["everyone", "contacts", "nobody"] as const;
export type CallPrivacyOption = (typeof CALL_PRIVACY_OPTIONS)[number];

export const THEME_MODES = ["light", "dark"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const FRIEND_REQUEST_STATUSES = ["pending", "accepted", "declined", "cancelled"] as const;
export type FriendRequestStatus = (typeof FRIEND_REQUEST_STATUSES)[number];

export const GROUP_INVITATION_STATUSES = ["pending", "accepted", "declined", "cancelled"] as const;
export type GroupInvitationStatus = (typeof GROUP_INVITATION_STATUSES)[number];

export const NOTIFICATION_TYPES = [
  "friend_request",
  "friend_accepted",
  "group_invitation",
  "group_joined",
  "group_removed",
  "group_deleted",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: varchar("username", { length: 50 }).notNull().unique(),
  usernameNormalized: varchar("username_normalized", { length: 50 }).notNull().unique(),
  password: text("password").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const userProfiles = pgTable("user_profiles", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  displayName: varchar("display_name", { length: 80 }),
  bio: varchar("bio", { length: 300 }),
  avatarUrl: text("avatar_url"),
  statusText: varchar("status_text", { length: 100 }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  showOnlineStatus: boolean("show_online_status").default(true).notNull(),
  showLastSeen: boolean("show_last_seen").default(true).notNull(),
  allowReadReceipts: boolean("allow_read_receipts").default(true).notNull(),
  allowCallsFrom: varchar("allow_calls_from", { length: 16 })
    .default("everyone")
    .notNull()
    .$type<CallPrivacyOption>(),
  notificationsEnabled: boolean("notifications_enabled").default(true).notNull(),
  soundEnabled: boolean("sound_enabled").default(true).notNull(),
  desktopNotifications: boolean("desktop_notifications").default(true).notNull(),
  themeMode: varchar("theme_mode", { length: 16 })
    .default("light")
    .notNull()
    .$type<ThemeMode>(),
  wallpaperId: varchar("wallpaper_id", { length: 64 }).default("botanical-ivory").notNull(),
  wallpaperCustomUrl: text("wallpaper_custom_url"),
  wallpaperOpacity: integer("wallpaper_opacity").default(85).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const userBlocks = pgTable(
  "user_blocks",
  {
    id: serial("id").primaryKey(),
    blockerId: integer("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: integer("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_user_blocks_pair").on(table.blockerId, table.blockedId),
    index("idx_user_blocks_blocker").on(table.blockerId),
    index("idx_user_blocks_blocked").on(table.blockedId),
    check("chk_user_blocks_no_self", sql`${table.blockerId} <> ${table.blockedId}`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    refreshTokenHash: text("refresh_token_hash").notNull().unique(),
    tokenFamily: uuid("token_family").notNull(),
    userAgent: varchar("user_agent", { length: 512 }),
    ipAddress: varchar("ip_address", { length: 64 }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    replacedBySessionId: uuid("replaced_by_session_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_sessions_user_id").on(table.userId),
    index("idx_sessions_token_family").on(table.tokenFamily),
    index("idx_sessions_expires_at").on(table.expiresAt),
  ],
);

export const conversations = pgTable(
  "conversations",
  {
    id: serial("id").primaryKey(),
    type: varchar("type", { length: 16 }).notNull().$type<ConversationType>(),
    name: varchar("name", { length: 120 }),
    description: text("description"),
    avatarUrl: text("avatar_url"),
    dmKey: varchar("dm_key", { length: 64 }).unique(),
    isDefault: boolean("is_default").default(false).notNull(),
    isLegacyArchived: boolean("is_legacy_archived").default(false).notNull(),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_conversations_type").on(table.type),
    index("idx_conversations_last_message_at").on(table.lastMessageAt),
    check("chk_conversations_type", sql`${table.type} IN ('private', 'group', 'saved')`),
    check(
      "chk_conversations_dm_key",
      sql`((${table.type} IN ('private', 'saved')) AND ${table.dmKey} IS NOT NULL) OR (${table.type} = 'group' AND ${table.dmKey} IS NULL)`,
    ),
  ],
);

export const conversationMembers = pgTable(
  "conversation_members",
  {
    id: serial("id").primaryKey(),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 16 }).default("member").notNull().$type<MemberRole>(),
    joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull(),
    lastReadMessageId: integer("last_read_message_id"),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }),
    mutedUntil: timestamp("muted_until", { withTimezone: true }),
    isPinned: boolean("is_pinned").default(false).notNull(),
    pinnedAt: timestamp("pinned_at", { withTimezone: true }),
    isArchived: boolean("is_archived").default(false).notNull(),
    clearedBeforeMessageId: integer("cleared_before_message_id"),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("uq_conversation_members_conv_user").on(table.conversationId, table.userId),
    index("idx_conversation_members_user_id").on(table.userId),
    index("idx_conversation_members_conv_id").on(table.conversationId),
    check("chk_conversation_members_role", sql`${table.role} IN ('owner', 'admin', 'member')`),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: serial("id").primaryKey(),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderId: integer("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    messageType: varchar("message_type", { length: 16 })
      .default("text")
      .notNull()
      .$type<MessageType>(),
    clientMessageId: varchar("client_message_id", { length: 64 }),
    replyToMessageId: integer("reply_to_message_id").references(
      (): AnyPgColumn => messages.id,
      { onDelete: "set null" },
    ),
    forwardedFromMessageId: integer("forwarded_from_message_id").references(
      (): AnyPgColumn => messages.id,
      { onDelete: "set null" },
    ),
    forwardedFromUsername: varchar("forwarded_from_username", { length: 50 }),
    isPinned: boolean("is_pinned").default(false).notNull(),
    pinnedAt: timestamp("pinned_at", { withTimezone: true }),
    pinnedBy: integer("pinned_by").references(() => users.id, { onDelete: "set null" }),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_messages_conversation_id_id").on(table.conversationId, table.id),
    index("idx_messages_conversation_pinned").on(table.conversationId, table.isPinned),
    index("idx_messages_sender_id").on(table.senderId),
    uniqueIndex("uq_messages_idempotency")
      .on(table.conversationId, table.senderId, table.clientMessageId)
      .where(sql`${table.clientMessageId} IS NOT NULL`),
  ],
);

export const stagedUploads = pgTable(
  "staged_uploads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    uploaderId: integer("uploader_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 16 }).notNull().$type<AttachmentKind>(),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    mimeType: varchar("mime_type", { length: 127 }).notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    durationMs: integer("duration_ms"),
    waveformJson: text("waveform_json"),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("idx_staged_uploads_uploader").on(table.uploaderId)],
);

export const attachments = pgTable(
  "attachments",
  {
    id: serial("id").primaryKey(),
    messageId: integer("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    uploaderId: integer("uploader_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 16 }).default("document").notNull().$type<AttachmentKind>(),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    mimeType: varchar("mime_type", { length: 127 }).notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull(),
    url: text("url").notNull(),
    durationMs: integer("duration_ms"),
    waveformJson: text("waveform_json"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("idx_attachments_message_id").on(table.messageId)],
);

export const reactions = pgTable(
  "reactions",
  {
    id: serial("id").primaryKey(),
    messageId: integer("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emoji: varchar("emoji", { length: 32 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_reactions_msg_user_emoji").on(table.messageId, table.userId, table.emoji),
    index("idx_reactions_message_id").on(table.messageId),
  ],
);

export const messageReceipts = pgTable(
  "message_receipts",
  {
    id: serial("id").primaryKey(),
    messageId: integer("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 16 }).notNull().$type<ReceiptStatus>(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_message_receipts_msg_user").on(table.messageId, table.userId),
    index("idx_message_receipts_message_id").on(table.messageId),
    index("idx_message_receipts_user_id").on(table.userId),
    check("chk_message_receipts_status", sql`${table.status} IN ('sent', 'delivered', 'read')`),
  ],
);

export const messageHiddenForUsers = pgTable(
  "message_hidden_for_users",
  {
    id: serial("id").primaryKey(),
    messageId: integer("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_message_hidden_msg_user").on(table.messageId, table.userId),
    index("idx_message_hidden_user_id").on(table.userId),
  ],
);

export const hiddenContacts = pgTable(
  "hidden_contacts",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    contactUserId: integer("contact_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_hidden_contacts_pair").on(table.userId, table.contactUserId),
    index("idx_hidden_contacts_user_id").on(table.userId),
    check("chk_hidden_contacts_no_self", sql`${table.userId} <> ${table.contactUserId}`),
  ],
);

export const friendRequests = pgTable(
  "friend_requests",
  {
    id: serial("id").primaryKey(),
    senderId: integer("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    receiverId: integer("receiver_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 16 })
      .default("pending")
      .notNull()
      .$type<FriendRequestStatus>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("uq_friend_requests_pending_pair")
      .on(
        sql`LEAST(${table.senderId}, ${table.receiverId})`,
        sql`GREATEST(${table.senderId}, ${table.receiverId})`,
      )
      .where(sql`${table.status} = 'pending'`),
    index("idx_friend_requests_receiver_status").on(table.receiverId, table.status),
    index("idx_friend_requests_sender_status").on(table.senderId, table.status),
    check("chk_friend_requests_no_self", sql`${table.senderId} <> ${table.receiverId}`),
    check(
      "chk_friend_requests_status",
      sql`${table.status} IN ('pending', 'accepted', 'declined', 'cancelled')`,
    ),
  ],
);

export const friendships = pgTable(
  "friendships",
  {
    id: serial("id").primaryKey(),
    userAId: integer("user_a_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    userBId: integer("user_b_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_friendships_pair").on(table.userAId, table.userBId),
    index("idx_friendships_user_a").on(table.userAId),
    index("idx_friendships_user_b").on(table.userBId),
    check("chk_friendships_canonical_order", sql`${table.userAId} < ${table.userBId}`),
  ],
);

export const groupInvitations = pgTable(
  "group_invitations",
  {
    id: serial("id").primaryKey(),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    inviterId: integer("inviter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    invitedUserId: integer("invited_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 16 })
      .default("pending")
      .notNull()
      .$type<GroupInvitationStatus>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("uq_group_invitations_pending")
      .on(table.conversationId, table.invitedUserId)
      .where(sql`${table.status} = 'pending'`),
    index("idx_group_invitations_invited_status").on(table.invitedUserId, table.status),
    index("idx_group_invitations_conv_status").on(table.conversationId, table.status),
    check("chk_group_invitations_no_self", sql`${table.inviterId} <> ${table.invitedUserId}`),
    check(
      "chk_group_invitations_status",
      sql`${table.status} IN ('pending', 'accepted', 'declined', 'cancelled')`,
    ),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    recipientId: integer("recipient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorId: integer("actor_id").references(() => users.id, { onDelete: "set null" }),
    notificationType: varchar("notification_type", { length: 48 })
      .notNull()
      .$type<NotificationType>(),
    referenceId: integer("reference_id"),
    title: varchar("title", { length: 160 }).notNull(),
    body: varchar("body", { length: 300 }).notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_notifications_recipient_created").on(table.recipientId, table.readAt, table.createdAt),
  ],
);

export const callLogs = pgTable(
  "call_logs",
  {
    id: serial("id").primaryKey(),
    callId: varchar("call_id", { length: 64 }).notNull().unique(),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    callerId: integer("caller_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    calleeId: integer("callee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mediaKind: varchar("media_kind", { length: 16 }).notNull(),
    status: varchar("status", { length: 16 }).default("ringing").notNull().$type<CallLogStatus>(),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    durationSeconds: integer("duration_seconds"),
  },
  (table) => [
    index("idx_call_logs_caller_id").on(table.callerId, table.startedAt),
    index("idx_call_logs_callee_id").on(table.calleeId, table.startedAt),
  ],
);

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(userProfiles, {
    fields: [users.id],
    references: [userProfiles.userId],
  }),
  sessions: many(sessions),
  memberships: many(conversationMembers),
  sentMessages: many(messages),
  reactions: many(reactions),
  receipts: many(messageReceipts),
}));

export const userProfilesRelations = relations(userProfiles, ({ one }) => ({
  user: one(users, {
    fields: [userProfiles.userId],
    references: [users.id],
  }),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

export const conversationsRelations = relations(conversations, ({ one, many }) => ({
  creator: one(users, {
    fields: [conversations.createdBy],
    references: [users.id],
  }),
  members: many(conversationMembers),
  messages: many(messages),
}));

export const conversationMembersRelations = relations(conversationMembers, ({ one }) => ({
  conversation: one(conversations, {
    fields: [conversationMembers.conversationId],
    references: [conversations.id],
  }),
  user: one(users, {
    fields: [conversationMembers.userId],
    references: [users.id],
  }),
}));

export const messagesRelations = relations(messages, ({ one, many }) => ({
  conversation: one(conversations, {
    fields: [messages.conversationId],
    references: [conversations.id],
  }),
  sender: one(users, {
    fields: [messages.senderId],
    references: [users.id],
  }),
  attachments: many(attachments),
  reactions: many(reactions),
  receipts: many(messageReceipts),
}));

export const attachmentsRelations = relations(attachments, ({ one }) => ({
  message: one(messages, {
    fields: [attachments.messageId],
    references: [messages.id],
  }),
  uploader: one(users, {
    fields: [attachments.uploaderId],
    references: [users.id],
  }),
}));

export const reactionsRelations = relations(reactions, ({ one }) => ({
  message: one(messages, {
    fields: [reactions.messageId],
    references: [messages.id],
  }),
  user: one(users, {
    fields: [reactions.userId],
    references: [users.id],
  }),
}));

export const messageReceiptsRelations = relations(messageReceipts, ({ one }) => ({
  message: one(messages, {
    fields: [messageReceipts.messageId],
    references: [messages.id],
  }),
  user: one(users, {
    fields: [messageReceipts.userId],
    references: [users.id],
  }),
}));

export type UserRow = typeof users.$inferSelect;
export type UserProfileRow = typeof userProfiles.$inferSelect;
export type UserBlockRow = typeof userBlocks.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type ConversationRow = typeof conversations.$inferSelect;
export type ConversationMemberRow = typeof conversationMembers.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;
export type StagedUploadRow = typeof stagedUploads.$inferSelect;
export type AttachmentRow = typeof attachments.$inferSelect;
export type ReactionRow = typeof reactions.$inferSelect;
export type MessageReceiptRow = typeof messageReceipts.$inferSelect;
export type CallLogRow = typeof callLogs.$inferSelect;
export type MessageHiddenForUserRow = typeof messageHiddenForUsers.$inferSelect;
export type HiddenContactRow = typeof hiddenContacts.$inferSelect;
export type FriendRequestRow = typeof friendRequests.$inferSelect;
export type FriendshipRow = typeof friendships.$inferSelect;
export type GroupInvitationRow = typeof groupInvitations.$inferSelect;
export type NotificationRow = typeof notifications.$inferSelect;
