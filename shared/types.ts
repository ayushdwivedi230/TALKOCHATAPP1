import { z } from "zod";
import type {
  AttachmentKind,
  CallLogStatus,
  CallPrivacyOption,
  ConversationType,
  FriendRequestStatus,
  GroupInvitationStatus,
  MemberRole,
  MessageType,
  NotificationType,
  ReceiptStatus,
  ThemeMode,
} from "./schema";

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorDetail;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface UserPreferences {
  showOnlineStatus: boolean;
  showLastSeen: boolean;
  allowReadReceipts: boolean;
  allowCallsFrom: CallPrivacyOption;
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  desktopNotifications: boolean;
  themeMode: ThemeMode;
  wallpaperId: string;
  wallpaperCustomUrl: string | null;
  wallpaperOpacity: number;
}

export interface PublicProfile {
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  statusText: string | null;
  lastSeenAt: string | null;
  isOnline?: boolean;
  preferences?: UserPreferences;
}

export interface PublicUser {
  id: number;
  username: string;
  isActive: boolean;
  createdAt: string;
  profile?: PublicProfile | null;
  isBlockedByMe?: boolean;
}

export interface ConversationMemberDTO {
  id: number;
  conversationId: number;
  userId: number;
  role: MemberRole;
  joinedAt: string;
  lastReadMessageId: number | null;
  lastReadAt: string | null;
  isPinned: boolean;
  pinnedAt: string | null;
  isArchived: boolean;
  mutedUntil: string | null;
  user: PublicUser;
}

export interface ConversationLastMessagePreview {
  id: number;
  senderId: number;
  senderUsername: string;
  text: string;
  messageType: MessageType;
  deletedAt: string | null;
  createdAt: string;
}

export interface ConversationDTO {
  id: number;
  type: ConversationType;
  name: string | null;
  description: string | null;
  avatarUrl: string | null;
  isDefault: boolean;
  createdBy: number | null;
  lastMessageAt: string | null;
  createdAt: string;
  updatedAt: string;
  myRole: MemberRole;
  isPinned: boolean;
  pinnedAt: string | null;
  isArchived: boolean;
  mutedUntil: string | null;
  lastReadMessageId: number | null;
  unreadCount: number;
  canMessage?: boolean;
  relationshipStatus?: "friends" | "not_friends" | "blocked" | "saved" | "group";
  lastMessage: ConversationLastMessagePreview | null;
  members: ConversationMemberDTO[];
}

export type LookupRelationshipStatus =
  | "none"
  | "request_sent"
  | "request_received"
  | "friends"
  | "unavailable";

export interface ExactUserLookupDTO {
  found: boolean;
  user?: {
    id: number;
    username: string;
    displayName: string | null;
    avatarUrl: string | null;
    relationshipStatus: LookupRelationshipStatus;
    friendRequestId?: number | null;
  };
}

export interface FriendRequestDTO {
  id: number;
  senderId: number;
  receiverId: number;
  status: FriendRequestStatus;
  createdAt: string;
  respondedAt: string | null;
  peer: PublicUser;
}

export interface FriendshipDTO {
  id: number;
  friendId: number;
  createdAt: string;
  friend: PublicUser;
}

export interface GroupInvitationDTO {
  id: number;
  conversationId: number;
  inviterId: number;
  invitedUserId: number;
  status: GroupInvitationStatus;
  createdAt: string;
  respondedAt: string | null;
  groupName: string;
  groupDescription: string | null;
  groupAvatarUrl: string | null;
  memberCount: number;
  inviter: PublicUser;
}

export interface NotificationDTO {
  id: number;
  recipientId: number;
  actorId: number | null;
  notificationType: NotificationType;
  referenceId: number | null;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
  actor: PublicUser | null;
}

export interface AttachmentDTO {
  id: number;
  messageId: number;
  uploaderId: number;
  kind: AttachmentKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  durationMs: number | null;
  waveform: number[] | null;
  createdAt: string;
}

export interface StagedUploadDTO {
  uploadId: string;
  kind: AttachmentKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationMs: number | null;
  waveform: number[] | null;
}

export interface ReactionSummaryDTO {
  emoji: string;
  count: number;
  userIds: number[];
}

export interface ReceiptDTO {
  userId: number;
  status: ReceiptStatus;
  deliveredAt: string | null;
  readAt: string | null;
}

export interface ReplyPreviewDTO {
  id: number;
  senderId: number;
  senderUsername: string;
  text: string;
  messageType: MessageType;
  deletedAt: string | null;
}

export interface MessageDTO {
  id: number;
  conversationId: number;
  senderId: number;
  text: string;
  messageType: MessageType;
  clientMessageId: string | null;
  replyToMessageId: number | null;
  replyTo: ReplyPreviewDTO | null;
  forwardedFromMessageId: number | null;
  forwardedFromUsername: string | null;
  isPinned: boolean;
  pinnedAt: string | null;
  pinnedBy: number | null;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  sender: PublicUser;
  attachments: AttachmentDTO[];
  reactions: ReactionSummaryDTO[];
  receipts: ReceiptDTO[];
}

export interface PaginatedMessagesDTO {
  items: MessageDTO[];
  nextCursor: number | null;
  hasMore: boolean;
}

export interface SyncMessagesDTO {
  conversations: ConversationDTO[];
  missedMessages: Record<number, MessageDTO[]>;
  syncedAt: string;
}

export interface GlobalSearchResultsDTO {
  contacts: PublicUser[];
  conversations: ConversationDTO[];
  messages: MessageDTO[];
}

export interface SessionDTO {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  expiresAt: string;
  createdAt: string;
  isCurrent?: boolean;
}

export interface OnlineUserDTO {
  id: number;
  username: string;
}

export interface RtcIceServerDTO {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface RtcConfigDTO {
  iceServers: RtcIceServerDTO[];
  turnConfigured: boolean;
}

export type CallMediaKind = "audio" | "video";

export interface CallLogDTO {
  id: number;
  callId: string;
  conversationId: number;
  callerId: number;
  calleeId: number;
  mediaKind: CallMediaKind;
  status: CallLogStatus;
  startedAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  durationSeconds: number | null;
  peer: PublicUser;
  direction: "incoming" | "outgoing";
}

export type ServerWsEvent =
  | { type: "authenticated"; user: PublicUser; connectionId: string; serverTime: string }
  | { type: "pong"; serverTime: string }
  | { type: "online_users"; users: OnlineUserDTO[] }
  | { type: "presence:update"; userId: number; isOnline: boolean; lastSeenAt: string | null }
  | { type: "message:ack"; clientMessageId: string; message: MessageDTO; deduplicated: boolean }
  | { type: "message:created"; message: MessageDTO }
  | { type: "message:updated"; message: MessageDTO }
  | { type: "message:deleted"; conversationId: number; messageId: number }
  | { type: "message:hidden"; conversationId: number; messageId: number }
  | { type: "message:pinned"; conversationId: number; message: MessageDTO }
  | { type: "conversation:cleared"; conversationId: number; clearedBeforeMessageId: number }
  | { type: "conversation:removed"; conversationId: number }
  | { type: "reaction:updated"; conversationId: number; messageId: number; reactions: ReactionSummaryDTO[] }
  | { type: "receipt:updated"; conversationId: number; messageId: number; receipt: ReceiptDTO }
  | {
      type: "conversation:read";
      conversationId: number;
      userId: number;
      lastReadMessageId: number;
      readAt: string;
    }
  | { type: "conversation:created"; conversation: ConversationDTO }
  | { type: "conversation:updated"; conversation: ConversationDTO }
  | { type: "typing"; conversationId: number; userId: number; username: string; isTyping: boolean }
  | {
      type: "call:invite";
      callId: string;
      conversationId: number;
      fromUser: PublicUser;
      mediaKind: CallMediaKind;
      sdp: unknown;
    }
  | {
      type: "call:ringing";
      callId: string;
      conversationId: number;
      fromUserId: number;
    }
  | {
      type: "call:answer";
      callId: string;
      conversationId: number;
      fromUserId: number;
      sdp: unknown;
    }
  | {
      type: "call:ice-candidate";
      callId: string;
      conversationId: number;
      fromUserId: number;
      candidate: unknown;
    }
  | {
      type: "call:reject";
      callId: string;
      conversationId: number;
      fromUserId: number;
      reason?: string;
    }
  | { type: "call:hangup"; callId: string; conversationId: number; fromUserId: number; reason?: string }
  | { type: "friend.request.received"; request: FriendRequestDTO }
  | { type: "friend.request.accepted"; requestId: number; friendship: FriendshipDTO }
  | { type: "friend.request.declined"; requestId: number; receiverId: number }
  | { type: "friend.request.cancelled"; requestId: number; senderId: number }
  | { type: "friendship.removed"; peerUserId: number }
  | { type: "user.blocked"; userId: number }
  | { type: "user.unblocked"; userId: number }
  | { type: "group.invitation.received"; invitation: GroupInvitationDTO }
  | { type: "group.invitation.accepted"; conversationId: number; memberUserId: number }
  | { type: "group.member.joined"; conversationId: number; member: PublicUser }
  | { type: "group.member.removed"; conversationId: number; memberUserId: number }
  | { type: "group.updated"; conversation: ConversationDTO }
  | { type: "group.deleted"; conversationId: number }
  | { type: "notification.created"; notification: NotificationDTO }
  | { type: "error"; code: string; message: string; clientMessageId?: string };

// Shared validation schemas (reused on both client and server)
export const usernameSchema = z
  .string()
  .trim()
  .min(3, "Username must be at least 3 characters")
  .max(50, "Username must be at most 50 characters")
  .regex(/^[a-zA-Z0-9_.-]+$/, "Username may only contain letters, numbers, underscores, dots, and hyphens");

export const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[A-Z]/, "Password must include at least one uppercase letter")
  .regex(/[a-z]/, "Password must include at least one lowercase letter")
  .regex(/[0-9]/, "Password must include at least one number");

export const registerInputSchema = z.object({
  username: usernameSchema,
  password: strongPasswordSchema,
  displayName: z.string().trim().min(1).max(80).optional(),
});

export const loginInputSchema = z.object({
  username: z.string().trim().min(1, "Username is required").max(50),
  password: z.string().min(1, "Password is required").max(128),
});

export type RegisterInput = z.infer<typeof registerInputSchema>;
export type LoginInput = z.infer<typeof loginInputSchema>;
