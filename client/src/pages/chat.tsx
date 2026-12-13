import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Search, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar } from "@/components/Avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { TalkoWsClient, type WsConnectionState } from "@/lib/ws-client";
import { uploadAvatarFile, uploadMediaWithProgress } from "@/lib/upload";
import { getLocalDateKey } from "@/lib/daily-thoughts";
import { DEFAULT_WALLPAPER_ID } from "@/lib/wallpapers";
import { useWebRtcCall } from "@/hooks/use-webrtc";
import {
  NavigationRail,
  MobileBottomNav,
  type NavSection,
} from "@/components/layout/NavigationRail";
import {
  ConversationListPanel,
  type ChatFilter,
} from "@/components/sidebar/ConversationListPanel";
import { FriendsView, type FriendsTab } from "@/components/friends/FriendsView";
import { FindFriendModal } from "@/components/friends/FindFriendModal";
import { NotificationsView } from "@/components/notifications/NotificationsView";
import { GroupsView } from "@/components/groups/GroupsView";
import { CallsView } from "@/components/sidebar/CallsView";
import { SettingsView, type SettingsTab } from "@/components/settings/SettingsView";
import { ChatHeader } from "@/components/chat/ChatHeader";
import { MessageTimeline } from "@/components/chat/MessageTimeline";
import { MessageComposer } from "@/components/chat/MessageComposer";
import { MediaLightbox } from "@/components/chat/MediaLightbox";
import { WelcomeWorkspace } from "@/components/chat/WelcomeWorkspace";
import {
  ConfirmActionDialog,
  DeleteMessageDialog,
} from "@/components/chat/ConfirmActionDialog";
import { ContextInspectorPanel } from "@/components/inspector/ContextInspectorPanel";
import { GroupManageDialog } from "@/components/GroupManageDialog";
import { CallModal } from "@/components/CallModal";
import type {
  AttachmentDTO,
  ConversationDTO,
  FriendRequestDTO,
  FriendshipDTO,
  GlobalSearchResultsDTO,
  GroupInvitationDTO,
  MessageDTO,
  NotificationDTO,
  OnlineUserDTO,
  PaginatedMessagesDTO,
  PublicUser,
  ServerWsEvent,
  StagedUploadDTO,
  SyncMessagesDTO,
} from "@shared/types";

export default function ChatPage() {
  const [, setLocation] = useLocation();
  const { user, updateUser, logout } = useAuth();
  const { toast } = useToast();

  const [activeSection, setActiveSection] = useState<NavSection>("chats");
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("profile");
  const [sidebarFilter, setSidebarFilter] = useState<ChatFilter>("all");
  const [darkMode, setDarkMode] = useState(
    user?.profile?.preferences?.themeMode === "dark",
  );
  const [wsState, setWsState] = useState<WsConnectionState>("offline");
  const [onlineUsers, setOnlineUsers] = useState<OnlineUserDTO[]>([]);

  const [selectedConversationId, setSelectedConversationId] = useState<number | null>(null);
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(324);

  const [thoughtDismissed, setThoughtDismissed] = useState(() => {
    try {
      return localStorage.getItem(`talko_thought_dismissed_${getLocalDateKey()}`) === "1";
    } catch {
      return false;
    }
  });

  // Message state & pagination
  const [messageText, setMessageText] = useState("");
  const [olderMessages, setOlderMessages] = useState<MessageDTO[]>([]);
  const [olderNextCursor, setOlderNextCursor] = useState<number | null>(null);
  const [olderHasMore, setOlderHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  // Search & rich messaging state
  const [globalSearchQuery, setGlobalSearchQuery] = useState("");
  const [convSearchOpen, setConvSearchOpen] = useState(false);
  const [convSearchQuery, setConvSearchQuery] = useState("");
  const [replyingTo, setReplyingTo] = useState<MessageDTO | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<MessageDTO | null>(null);
  const [lightboxAttachment, setLightboxAttachment] = useState<AttachmentDTO | null>(null);

  // Uploads & drag-drop
  const [stagedUploads, setStagedUploads] = useState<StagedUploadDTO[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Modals & Confirmations
  const [findFriendOpen, setFindFriendOpen] = useState(false);
  const [friendsInitialTab, setFriendsInitialTab] = useState<FriendsTab>("friends");
  const [groupDialogOpen, setGroupDialogOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [groupAvatarUrl, setGroupAvatarUrl] = useState("");
  const [groupMemberSearch, setGroupMemberSearch] = useState("");
  const [selectedMemberIds, setSelectedMemberIds] = useState<number[]>([]);
  const [groupManageOpen, setGroupManageOpen] = useState(false);
  const [pendingDeleteMsg, setPendingDeleteMsg] = useState<MessageDTO | null>(null);
  const [confirmClearConv, setConfirmClearConv] = useState<ConversationDTO | null>(null);
  const [confirmDeleteConv, setConfirmDeleteConv] = useState<ConversationDTO | null>(null);
  const [confirmRemoveFriend, setConfirmRemoveFriend] = useState<PublicUser | null>(null);
  const [confirmBlockUser, setConfirmBlockUser] = useState<PublicUser | null>(null);
  const [viewingProfileUser, setViewingProfileUser] = useState<PublicUser | null>(null);

  // Typing, unread divider & WS refs
  const [typingByConv, setTypingByConv] = useState<Record<number, Record<number, string>>>({});
  const [unreadDividerMessageId, setUnreadDividerMessageId] = useState<number | null>(null);
  const unreadSeededForConvRef = useRef<number | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const lastCursorsRef = useRef<Record<number, number>>({});
  const lastMarkedReadRef = useRef<Record<number, number>>({});
  const selectedConvRef = useRef<number | null>(null);
  selectedConvRef.current = selectedConversationId;

  useEffect(() => {
    const serverTheme = user?.profile?.preferences?.themeMode;
    if (serverTheme) {
      setDarkMode(serverTheme === "dark");
    }
  }, [user?.profile?.preferences?.themeMode]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  useEffect(() => {
    if (!user) setLocation("/auth");
  }, [user, setLocation]);

  const { data: friendsResponse } = useQuery<{ friends: FriendshipDTO[] }>({
    queryKey: ["/api/friends"],
    enabled: !!user,
  });
  const friends = friendsResponse?.friends ?? [];
  const acceptedFriendUsers = useMemo(() => friends.map((f) => f.friend), [friends]);

  const { data: incomingRequestsResponse } = useQuery<{ requests: FriendRequestDTO[] }>({
    queryKey: ["/api/friends/requests/incoming"],
    enabled: !!user,
  });
  const incomingRequests = incomingRequestsResponse?.requests ?? [];

  const { data: outgoingRequestsResponse } = useQuery<{ requests: FriendRequestDTO[] }>({
    queryKey: ["/api/friends/requests/outgoing"],
    enabled: !!user,
  });
  const outgoingRequests = outgoingRequestsResponse?.requests ?? [];

  const { data: blockedResponse } = useQuery<{ users: PublicUser[] }>({
    queryKey: ["/api/users/blocks"],
    enabled: !!user,
  });
  const blockedUsers = blockedResponse?.users ?? [];
  const blockedUserIds = useMemo(
    () => new Set(blockedUsers.map((u) => u.id)),
    [blockedUsers],
  );

  const { data: groupInvitesResponse } = useQuery<{ invitations: GroupInvitationDTO[] }>({
    queryKey: ["/api/groups/invitations"],
    enabled: !!user,
  });
  const groupInvitations = groupInvitesResponse?.invitations ?? [];

  const { data: notificationsResponse } = useQuery<{
    notifications: NotificationDTO[];
    unreadCount: number;
  }>({
    queryKey: ["/api/notifications"],
    enabled: !!user,
  });
  const notifications = notificationsResponse?.notifications ?? [];
  const unreadNotificationsCount = notificationsResponse?.unreadCount ?? 0;

  const { data: convsResponse, isLoading: isConvsLoading } = useQuery<{
    conversations: ConversationDTO[];
  }>({
    queryKey: ["/api/conversations"],
    enabled: !!user,
  });
  const conversations = convsResponse?.conversations ?? [];

  const invalidateSocialState = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["/api/friends"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/friends/requests/incoming"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/friends/requests/outgoing"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/groups/invitations"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/users/blocks"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
  }, []);

  const hasAutoSelectedRef = useRef(false);
  useEffect(() => {
    if (hasAutoSelectedRef.current || selectedConversationId !== null || conversations.length === 0) {
      return;
    }
    hasAutoSelectedRef.current = true;
    const defaultConv =
      conversations.find((c) => !c.isArchived && c.isDefault) ??
      conversations.find((c) => !c.isArchived) ??
      conversations[0];
    if (defaultConv) setSelectedConversationId(defaultConv.id);
  }, [conversations, selectedConversationId]);

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConversationId) ?? null,
    [conversations, selectedConversationId],
  );

  useEffect(() => {
    for (const c of conversations) {
      if (c.lastMessage?.id) {
        const prev = lastCursorsRef.current[c.id] ?? 0;
        if (c.lastMessage.id > prev) lastCursorsRef.current[c.id] = c.lastMessage.id;
      }
    }
  }, [conversations]);

  useEffect(() => {
    setOlderMessages([]);
    setOlderNextCursor(null);
    setOlderHasMore(false);
    setReplyingTo(null);
    setConvSearchOpen(false);
    setConvSearchQuery("");
    setUnreadDividerMessageId(null);
    unreadSeededForConvRef.current = null;
  }, [selectedConversationId]);

  const { data: latestPage, isLoading: isMessagesLoading } = useQuery<PaginatedMessagesDTO>({
    queryKey: ["/api/conversations", String(selectedConversationId), "messages"],
    enabled: !!user && selectedConversationId !== null,
  });

  const { data: convSearchData } = useQuery<{ messages: MessageDTO[] }>({
    queryKey: [
      `/api/conversations/${selectedConversationId}/messages/search?q=${encodeURIComponent(convSearchQuery.trim())}`,
    ],
    enabled:
      !!user &&
      selectedConversationId !== null &&
      convSearchOpen &&
      convSearchQuery.trim().length > 0,
  });

  const { data: globalSearchData } = useQuery<GlobalSearchResultsDTO>({
    queryKey: [`/api/search?q=${encodeURIComponent(globalSearchQuery.trim())}`],
    enabled: !!user && globalSearchQuery.trim().length > 0,
  });

  const messages = useMemo(() => {
    const latest = latestPage?.items ?? [];
    if (olderMessages.length === 0) return latest;
    const seen = new Set(olderMessages.map((m) => m.id));
    return [...olderMessages, ...latest.filter((m) => !seen.has(m.id))];
  }, [olderMessages, latestPage]);

  useEffect(() => {
    if (!selectedConversationId || !user || messages.length === 0) return;

    if (unreadSeededForConvRef.current !== selectedConversationId && selectedConversation) {
      unreadSeededForConvRef.current = selectedConversationId;
      const lastRead = selectedConversation.lastReadMessageId ?? 0;
      const firstUnread = messages.find(
        (m) => m.senderId !== user.id && !m.deletedAt && m.id > lastRead,
      );
      if (firstUnread) {
        setUnreadDividerMessageId(firstUnread.id);
      }
    }

    const maxId = messages[messages.length - 1].id;
    lastCursorsRef.current[selectedConversationId] = Math.max(
      lastCursorsRef.current[selectedConversationId] ?? 0,
      maxId,
    );

    const hasUnreadFromOthers = messages.some(
      (m) =>
        m.senderId !== user.id &&
        !m.deletedAt &&
        (!selectedConversation?.lastReadMessageId || m.id > selectedConversation.lastReadMessageId),
    );
    if (
      (hasUnreadFromOthers || (selectedConversation?.unreadCount ?? 0) > 0) &&
      lastMarkedReadRef.current[selectedConversationId] !== maxId
    ) {
      lastMarkedReadRef.current[selectedConversationId] = maxId;
      void apiRequest("POST", `/api/conversations/${selectedConversationId}/read`, {
        lastReadMessageId: maxId,
      }).then(() => {
        queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      });
    }
  }, [
    messages,
    selectedConversationId,
    selectedConversation?.lastReadMessageId,
    selectedConversation?.unreadCount,
    user,
  ]);

  const wsClient = useMemo(() => (user ? new TalkoWsClient() : null), [user?.id]);
  const webrtc = useWebRtcCall(wsClient);
  const handleSignalEventRef = useRef(webrtc.handleSignalEvent);
  handleSignalEventRef.current = webrtc.handleSignalEvent;

  const maybeNotifyBrowser = useCallback(
    (msg: MessageDTO) => {
      if (!user || msg.senderId === user.id) return;
      const prefs = user.profile?.preferences;
      if (prefs && (!prefs.notificationsEnabled || !prefs.desktopNotifications)) return;

      const conv = conversations.find((c) => c.id === msg.conversationId);
      if (conv?.mutedUntil && new Date(conv.mutedUntil).getTime() > Date.now()) return;

      const isActiveVisible =
        document.visibilityState === "visible" &&
        selectedConvRef.current === msg.conversationId;
      if (isActiveVisible) return;

      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification(`Talko • ${msg.sender.username}`, {
          body: msg.text.slice(0, 120),
          tag: `talko-conv-${msg.conversationId}`,
        });
      }
    },
    [user, conversations],
  );

  const maybeNotifyRef = useRef(maybeNotifyBrowser);
  maybeNotifyRef.current = maybeNotifyBrowser;
  const currentUserId = user?.id ?? null;

  const upsertMessageInCache = useCallback((incoming: MessageDTO) => {
    const key = ["/api/conversations", String(incoming.conversationId), "messages"];
    queryClient.setQueryData<PaginatedMessagesDTO>(key, (prev) => {
      if (!prev) {
        return { items: [incoming], nextCursor: null, hasMore: false };
      }
      const idx = prev.items.findIndex((m) => m.id === incoming.id);
      if (idx !== -1) {
        const nextItems = [...prev.items];
        nextItems[idx] = incoming;
        return { ...prev, items: nextItems };
      }
      return { ...prev, items: [...prev.items, incoming] };
    });
  }, []);

  useEffect(() => {
    if (!wsClient || !currentUserId) return;
    let isReconnect = false;

    const unsubState = wsClient.onStateChange((state) => {
      setWsState(state);
    });

    const unsubEvent = wsClient.onEvent((data: ServerWsEvent) => {
      if (data.type === "authenticated") {
        if (isReconnect) {
          invalidateSocialState();
          const cursorsParam = encodeURIComponent(JSON.stringify(lastCursorsRef.current));
          void apiRequest<SyncMessagesDTO>("GET", `/api/conversations/sync?cursors=${cursorsParam}`)
            .then((sync) => {
              queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
              for (const [convId, missed] of Object.entries(sync.missedMessages)) {
                for (const m of missed) {
                  upsertMessageInCache(m);
                }
                queryClient.invalidateQueries({
                  queryKey: ["/api/conversations", convId, "messages"],
                });
              }
            })
            .catch(() => {});
        }
        isReconnect = true;
      } else if (data.type === "online_users") {
        setOnlineUsers(data.users);
      } else if (data.type === "presence:update") {
        setOnlineUsers((prev) => {
          if (data.isOnline) {
            if (prev.some((u) => u.id === data.userId)) return prev;
            const matchingFriend = friendsResponse?.friends?.find((f) => f.friendId === data.userId);
            return [...prev, { id: data.userId, username: matchingFriend?.friend.username ?? `user_${data.userId}` }];
          }
          return prev.filter((u) => u.id !== data.userId);
        });
      } else if (data.type === "friend.request.received") {
        void queryClient.invalidateQueries({ queryKey: ["/api/friends/requests/incoming"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
        toast({
          title: "New friend request",
          description: `@${data.request.peer.username} wants to connect with you.`,
        });
      } else if (data.type === "friend.request.accepted") {
        void queryClient.invalidateQueries({ queryKey: ["/api/friends"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/friends/requests/incoming"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/friends/requests/outgoing"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
        toast({
          title: "Friend request accepted",
          description: `You and @${data.friendship.friend.username} are now friends.`,
        });
      } else if (
        data.type === "friend.request.declined" ||
        data.type === "friend.request.cancelled"
      ) {
        void queryClient.invalidateQueries({ queryKey: ["/api/friends/requests/incoming"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/friends/requests/outgoing"] });
      } else if (data.type === "friendship.removed") {
        void queryClient.invalidateQueries({ queryKey: ["/api/friends"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
        setOnlineUsers((prev) => prev.filter((u) => u.id !== data.peerUserId));
      } else if (data.type === "user.blocked" || data.type === "user.unblocked") {
        invalidateSocialState();
        if (data.type === "user.blocked") {
          setOnlineUsers((prev) => prev.filter((u) => u.id !== data.userId));
        }
      } else if (data.type === "group.invitation.received") {
        void queryClient.invalidateQueries({ queryKey: ["/api/groups/invitations"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
        toast({
          title: "Group invitation",
          description: `@${data.invitation.inviter.username} invited you to "${data.invitation.groupName}".`,
        });
      } else if (
        data.type === "group.invitation.accepted" ||
        data.type === "group.member.joined" ||
        data.type === "group.member.removed" ||
        data.type === "group.updated" ||
        data.type === "group.deleted"
      ) {
        void queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/groups/invitations"] });
        if (
          data.type === "group.deleted" ||
          (data.type === "group.member.removed" && data.memberUserId === currentUserId)
        ) {
          if (selectedConvRef.current === data.conversationId) {
            setSelectedConversationId(null);
            setInspectorOpen(false);
            setMobileThreadOpen(false);
            setGroupManageOpen(false);
          }
        }
      } else if (data.type === "notification.created") {
        void queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
      } else if (
        data.type === "message:created" ||
        data.type === "message:updated" ||
        data.type === "message:pinned"
      ) {
        const convId = data.message.conversationId;
        upsertMessageInCache(data.message);
        queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
        if (data.type === "message:created") {
          queryClient.invalidateQueries({
            queryKey: ["/api/conversations", String(convId), "media"],
          });
          if (data.message.senderId !== currentUserId) {
            wsClient.send({
              type: "message:delivered",
              conversationId: convId,
              messageId: data.message.id,
            });
            maybeNotifyRef.current(data.message);
          }
        }
      } else if (data.type === "message:deleted") {
        queryClient.setQueryData<PaginatedMessagesDTO>(
          ["/api/conversations", String(data.conversationId), "messages"],
          (prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              items: prev.items.map((m) =>
                m.id === data.messageId
                  ? { ...m, text: "[Message deleted]", deletedAt: new Date().toISOString() }
                  : m,
              ),
            };
          },
        );
      } else if (data.type === "message:hidden") {
        queryClient.setQueryData<PaginatedMessagesDTO>(
          ["/api/conversations", String(data.conversationId), "messages"],
          (prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              items: prev.items.filter((m) => m.id !== data.messageId),
            };
          },
        );
        queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      } else if (data.type === "conversation:cleared") {
        queryClient.setQueryData<PaginatedMessagesDTO>(
          ["/api/conversations", String(data.conversationId), "messages"],
          { items: [], nextCursor: null, hasMore: false },
        );
        if (selectedConvRef.current === data.conversationId) {
          setOlderMessages([]);
          setOlderHasMore(false);
        }
        queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      } else if (data.type === "conversation:removed") {
        if (selectedConvRef.current === data.conversationId) {
          setSelectedConversationId(null);
          setInspectorOpen(false);
          setMobileThreadOpen(false);
        }
        queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      } else if (data.type === "reaction:updated") {
        queryClient.setQueryData<PaginatedMessagesDTO>(
          ["/api/conversations", String(data.conversationId), "messages"],
          (prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              items: prev.items.map((m) =>
                m.id === data.messageId ? { ...m, reactions: data.reactions } : m,
              ),
            };
          },
        );
      } else if (data.type === "receipt:updated") {
        queryClient.setQueryData<PaginatedMessagesDTO>(
          ["/api/conversations", String(data.conversationId), "messages"],
          (prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              items: prev.items.map((m) => {
                if (m.id !== data.messageId) return m;
                const filtered = m.receipts.filter((r) => r.userId !== data.receipt.userId);
                return { ...m, receipts: [...filtered, data.receipt] };
              }),
            };
          },
        );
      } else if (
        data.type === "conversation:created" ||
        data.type === "conversation:updated" ||
        data.type === "conversation:read"
      ) {
        queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      } else if (data.type === "typing") {
        setTypingByConv((prev) => {
          const convTyping = { ...(prev[data.conversationId] ?? {}) };
          if (data.isTyping) convTyping[data.userId] = data.username;
          else delete convTyping[data.userId];
          return { ...prev, [data.conversationId]: convTyping };
        });
      } else if (data.type.startsWith("call:")) {
        void handleSignalEventRef.current(data);
      }
    });

    wsClient.connect();
    return () => {
      unsubState();
      unsubEvent();
      wsClient.disconnect();
    };
  }, [wsClient, currentUserId, upsertMessageInCache]);

  useEffect(() => {
    if (!loadingOlder) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, selectedConversationId, loadingOlder]);

  const effectiveHasMore = olderMessages.length > 0 ? olderHasMore : (latestPage?.hasMore ?? false);
  const effectiveNextCursor =
    olderMessages.length > 0 ? olderNextCursor : (latestPage?.nextCursor ?? null);

  const handleLoadOlder = async () => {
    if (!selectedConversationId || !effectiveNextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await apiRequest<PaginatedMessagesDTO>(
        "GET",
        `/api/conversations/${selectedConversationId}/messages?cursor=${effectiveNextCursor}&limit=50`,
      );
      setOlderMessages((prev) => {
        const base = prev.length > 0 ? prev : (latestPage?.items ?? []);
        const seen = new Set(page.items.map((m) => m.id));
        return [...page.items, ...base.filter((m) => !seen.has(m.id))];
      });
      setOlderNextCursor(page.nextCursor);
      setOlderHasMore(page.hasMore);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load older messages",
        description: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleFilesSelected = async (files: FileList) => {
    const fileList = Array.from(files);
    for (const file of fileList.slice(0, 5)) {
      setUploadProgress(0);
      try {
        const uploaded = await uploadMediaWithProgress(file, file.name, {
          onProgress: (pct) => setUploadProgress(pct),
        });
        setStagedUploads((prev) => [...prev, uploaded].slice(0, 5));
      } catch (err) {
        toast({
          variant: "destructive",
          title: `Upload failed (${file.name})`,
          description: err instanceof Error ? err.message : "Could not upload file.",
        });
      } finally {
        setUploadProgress(null);
      }
    }
  };

  // Mutations
  const openPrivateConversationMutation = useMutation({
    mutationFn: async (recipientId: number) =>
      apiRequest<{ conversation: ConversationDTO }>("POST", "/api/conversations/private", {
        recipientId,
      }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      setActiveSection("chats");
      setSelectedConversationId(data.conversation.id);
      setMobileThreadOpen(true);
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Could not open chat", description: err.message });
    },
  });

  const openSavedMessagesMutation = useMutation({
    mutationFn: async () =>
      apiRequest<{ conversation: ConversationDTO }>("POST", "/api/conversations/saved"),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      setSelectedConversationId(data.conversation.id);
      setMobileThreadOpen(true);
    },
  });

  const createGroupMutation = useMutation({
    mutationFn: async () =>
      apiRequest<{ conversation: ConversationDTO }>("POST", "/api/conversations/group", {
        name: groupName.trim(),
        description: groupDescription.trim() || undefined,
        avatarUrl: groupAvatarUrl.trim() || null,
        invitedUserIds: selectedMemberIds,
      }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      setActiveSection("chats");
      setSelectedConversationId(data.conversation.id);
      setMobileThreadOpen(true);
      setGroupDialogOpen(false);
      setGroupName("");
      setGroupDescription("");
      setGroupAvatarUrl("");
      setGroupMemberSearch("");
      setSelectedMemberIds([]);
      toast({
        title: "Private group created",
        description:
          selectedMemberIds.length > 0
            ? `Created "${data.conversation.name}" and sent friend invitations.`
            : `Created "${data.conversation.name}"`,
      });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Group creation failed", description: err.message });
    },
  });

  const sendMessageMutation = useMutation({
    mutationFn: async (payload: {
      conversationId: number;
      text: string;
      replyToMessageId?: number;
      uploadIds?: string[];
    }) =>
      apiRequest<{ message: MessageDTO }>(
        "POST",
        `/api/conversations/${payload.conversationId}/messages`,
        {
          text: payload.text,
          clientMessageId: crypto.randomUUID(),
          replyToMessageId: payload.replyToMessageId,
          uploadIds: payload.uploadIds,
        },
      ),
    onSuccess: (data, variables) => {
      setMessageText("");
      setReplyingTo(null);
      setStagedUploads([]);
      upsertMessageInCache(data.message);
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      void variables;
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Send failed", description: err.message });
    },
  });

  const editMessageMutation = useMutation({
    mutationFn: async ({
      conversationId,
      messageId,
      text,
    }: {
      conversationId: number;
      messageId: number;
      text: string;
    }) =>
      apiRequest("PATCH", `/api/conversations/${conversationId}/messages/${messageId}`, { text }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["/api/conversations", String(variables.conversationId), "messages"],
      });
    },
  });

  const deleteMessageMutation = useMutation({
    mutationFn: async ({
      conversationId,
      messageId,
      scope,
    }: {
      conversationId: number;
      messageId: number;
      scope: "me" | "everyone";
    }) =>
      apiRequest(
        "DELETE",
        `/api/conversations/${conversationId}/messages/${messageId}?scope=${scope}`,
      ),
    onSuccess: (_data, variables) => {
      setPendingDeleteMsg(null);
      if (variables.scope === "me") {
        queryClient.setQueryData<PaginatedMessagesDTO>(
          ["/api/conversations", String(variables.conversationId), "messages"],
          (prev) =>
            prev
              ? { ...prev, items: prev.items.filter((m) => m.id !== variables.messageId) }
              : prev,
        );
      } else {
        queryClient.invalidateQueries({
          queryKey: ["/api/conversations", String(variables.conversationId), "messages"],
        });
      }
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      toast({
        title: variables.scope === "everyone" ? "Deleted for everyone" : "Deleted for you",
      });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Could not delete message", description: err.message });
    },
  });

  const clearHistoryMutation = useMutation({
    mutationFn: async (conversationId: number) =>
      apiRequest("POST", `/api/conversations/${conversationId}/clear`),
    onSuccess: (_data, conversationId) => {
      setConfirmClearConv(null);
      setOlderMessages([]);
      setOlderHasMore(false);
      queryClient.setQueryData<PaginatedMessagesDTO>(
        ["/api/conversations", String(conversationId), "messages"],
        { items: [], nextCursor: null, hasMore: false },
      );
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      toast({ title: "Chat history cleared for you" });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Could not clear history", description: err.message });
    },
  });

  const deleteConversationMutation = useMutation({
    mutationFn: async (conversationId: number) =>
      apiRequest("DELETE", `/api/conversations/${conversationId}`),
    onSuccess: (_data, conversationId) => {
      setConfirmDeleteConv(null);
      queryClient.setQueryData<{ conversations: ConversationDTO[] }>(
        ["/api/conversations"],
        (prev) =>
          prev
            ? { conversations: prev.conversations.filter((c) => c.id !== conversationId) }
            : prev,
      );
      if (selectedConversationId === conversationId) {
        setSelectedConversationId(null);
        setInspectorOpen(false);
        setMobileThreadOpen(false);
      }
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      toast({ title: "Conversation removed from your list" });
    },
    onError: (err: Error) => {
      toast({
        variant: "destructive",
        title: "Could not delete conversation",
        description: err.message,
      });
    },
  });

  const removeFriendMutation = useMutation({
    mutationFn: async (targetUserId: number) =>
      apiRequest("DELETE", `/api/friends/${targetUserId}`),
    onSuccess: () => {
      setConfirmRemoveFriend(null);
      invalidateSocialState();
      toast({
        title: "Friend removed",
        description: "They were removed from your friends list. Existing history stays read-only unless you clear it.",
      });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Failed to remove friend", description: err.message });
    },
  });

  const acceptFriendRequestMutation = useMutation({
    mutationFn: async (requestId: number) =>
      apiRequest("POST", `/api/friends/requests/${requestId}/accept`),
    onSuccess: () => {
      invalidateSocialState();
      toast({ title: "Friend request accepted" });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Could not accept request", description: err.message });
    },
  });

  const declineFriendRequestMutation = useMutation({
    mutationFn: async (requestId: number) =>
      apiRequest("POST", `/api/friends/requests/${requestId}/decline`),
    onSuccess: () => {
      invalidateSocialState();
      toast({ title: "Friend request declined" });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Could not decline request", description: err.message });
    },
  });

  const cancelFriendRequestMutation = useMutation({
    mutationFn: async (requestId: number) =>
      apiRequest("DELETE", `/api/friends/requests/${requestId}`),
    onSuccess: () => {
      invalidateSocialState();
      toast({ title: "Friend request cancelled" });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Could not cancel request", description: err.message });
    },
  });

  const acceptGroupInviteMutation = useMutation({
    mutationFn: async (invitationId: number) =>
      apiRequest<{ conversation: ConversationDTO }>(
        "POST",
        `/api/groups/invitations/${invitationId}/accept`,
      ),
    onSuccess: (data) => {
      invalidateSocialState();
      setActiveSection("chats");
      setSelectedConversationId(data.conversation.id);
      setMobileThreadOpen(true);
      toast({ title: `Joined "${data.conversation.name}"` });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Could not join group", description: err.message });
    },
  });

  const declineGroupInviteMutation = useMutation({
    mutationFn: async (invitationId: number) =>
      apiRequest("POST", `/api/groups/invitations/${invitationId}/decline`),
    onSuccess: () => {
      invalidateSocialState();
      toast({ title: "Group invitation declined" });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Could not decline invitation", description: err.message });
    },
  });

  const markNotificationReadMutation = useMutation({
    mutationFn: async (notificationId: number) =>
      apiRequest("POST", `/api/notifications/${notificationId}/read`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
    },
  });

  const markAllNotificationsReadMutation = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/notifications/read-all"),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
    },
  });

  const togglePinMessageMutation = useMutation({
    mutationFn: async ({
      conversationId,
      messageId,
      pinned,
    }: {
      conversationId: number;
      messageId: number;
      pinned: boolean;
    }) =>
      apiRequest("POST", `/api/conversations/${conversationId}/messages/${messageId}/pin`, {
        pinned,
      }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["/api/conversations", String(variables.conversationId), "messages"],
      });
      queryClient.invalidateQueries({
        queryKey: ["/api/conversations", String(variables.conversationId), "messages", "pinned"],
      });
    },
  });

  const toggleReactionMutation = useMutation({
    mutationFn: async ({
      conversationId,
      messageId,
      emoji,
    }: {
      conversationId: number;
      messageId: number;
      emoji: string;
    }) =>
      apiRequest("POST", `/api/conversations/${conversationId}/messages/${messageId}/reactions`, {
        emoji,
      }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["/api/conversations", String(variables.conversationId), "messages"],
      });
    },
  });

  const forwardMessageMutation = useMutation({
    mutationFn: async ({
      targetConversationId,
      sourceMessageId,
    }: {
      targetConversationId: number;
      sourceMessageId: number;
    }) =>
      apiRequest("POST", `/api/conversations/${targetConversationId}/messages/forward`, {
        sourceMessageId,
        clientMessageId: crypto.randomUUID(),
      }),
    onSuccess: (_data, variables) => {
      setForwardingMsg(null);
      queryClient.invalidateQueries({
        queryKey: ["/api/conversations", String(variables.targetConversationId), "messages"],
      });
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      toast({ title: "Message forwarded" });
    },
  });

  const updateConvPrefsMutation = useMutation({
    mutationFn: async ({
      conversationId,
      prefs,
    }: {
      conversationId: number;
      prefs: { isPinned?: boolean; isArchived?: boolean; mutedUntil?: string | null };
    }) => apiRequest("PATCH", `/api/conversations/${conversationId}/preferences`, prefs),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
    },
  });

  const toggleBlockMutation = useMutation({
    mutationFn: async ({ targetId, block }: { targetId: number; block: boolean }) =>
      apiRequest(block ? "POST" : "DELETE", `/api/users/${targetId}/block`),
    onSuccess: (_data, vars) => {
      setConfirmBlockUser(null);
      invalidateSocialState();
      if (vars.block) {
        setOnlineUsers((prev) => prev.filter((u) => u.id !== vars.targetId));
      }
      toast({ title: vars.block ? "User blocked" : "User unblocked" });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Action failed", description: err.message });
    },
  });

  const handleSelectNavSection = (section: NavSection) => {
    setActiveSection(section);
    if (section === "friends") {
      setFriendsInitialTab(incomingRequests.length > 0 ? "incoming" : "friends");
    }
    if (section === "saved") {
      openSavedMessagesMutation.mutate();
    } else if (section === "chats" || section === "archived") {
      setMobileThreadOpen(false);
    }
    if (section === "settings") {
      setSettingsTab("profile");
    }
  };

  const handleToggleTheme = () => {
    const nextDark = !darkMode;
    setDarkMode(nextDark);
    void apiRequest<{ user: PublicUser }>("PATCH", "/api/users/me/preferences", {
      themeMode: nextDark ? "dark" : "light",
    })
      .then((res) => updateUser(res.user))
      .catch(() => {});
  };

  const handleShareThought = async (quote: string) => {
    try {
      const savedRes = await apiRequest<{ conversation: ConversationDTO }>(
        "POST",
        "/api/conversations/saved",
      );
      await apiRequest("POST", `/api/conversations/${savedRes.conversation.id}/messages`, {
        text: quote,
        clientMessageId: crypto.randomUUID(),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      setActiveSection("saved");
      setSelectedConversationId(savedRes.conversation.id);
      setMobileThreadOpen(true);
      toast({ title: "Shared to Saved Messages" });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not share thought",
        description: err instanceof Error ? err.message : "Try again later.",
      });
    }
  };

  const emitTyping = (isTyping: boolean) => {
    if (!selectedConversationId || !wsClient) return;
    wsClient.send({
      type: "typing",
      conversationId: selectedConversationId,
      isTyping,
    });
  };

  const handleComposerChange = (val: string) => {
    setMessageText(val);
    emitTyping(val.trim().length > 0);
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => emitTyping(false), 2000);
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConversationId) return;
    const trimmed = messageText.trim();
    if (!trimmed && stagedUploads.length === 0) return;

    emitTyping(false);
    const fallbackText =
      trimmed ||
      (stagedUploads[0]?.kind === "voice"
        ? "Voice message"
        : `Sent ${stagedUploads.length} attachment${stagedUploads.length > 1 ? "s" : ""}`);

    sendMessageMutation.mutate({
      conversationId: selectedConversationId,
      text: fallbackText,
      replyToMessageId: replyingTo?.id,
      uploadIds: stagedUploads.map((u) => u.uploadId),
    });
  };

  const handleVoiceReady = (upload: StagedUploadDTO) => {
    if (!selectedConversationId) return;
    sendMessageMutation.mutate({
      conversationId: selectedConversationId,
      text: "Voice message",
      replyToMessageId: replyingTo?.id,
      uploadIds: [upload.uploadId],
    });
  };

  const handleLogout = async () => {
    wsClient?.disconnect();
    await logout();
    setLocation("/auth");
  };

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const initial = sidebarWidth;
    const onMove = (moveEv: MouseEvent) => {
      const next = Math.min(420, Math.max(260, initial + (moveEv.clientX - startX)));
      setSidebarWidth(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  if (!user) return null;

  const totalUnread = conversations
    .filter((c) => !c.isArchived)
    .reduce((acc, c) => acc + c.unreadCount, 0);

  const selectedPeer =
    selectedConversation?.type === "private"
      ? selectedConversation.members.find((m) => m.userId !== user.id)?.user ?? null
      : null;
  const selectedPeerOnline =
    selectedPeer && selectedConversation?.relationshipStatus === "friends"
      ? onlineUsers.some((u) => u.id === selectedPeer.id)
      : false;
  const isPeerBlocked = selectedPeer
    ? blockedUserIds.has(selectedPeer.id) || (selectedPeer.isBlockedByMe ?? false)
    : false;
  const canSendInSelected =
    Boolean(selectedConversationId) && (selectedConversation?.canMessage ?? true);
  const selectedReadOnlyReason =
    selectedConversation && selectedConversation.canMessage === false
      ? selectedConversation.relationshipStatus === "blocked" || isPeerBlocked
        ? "Messaging is disabled while blocked."
        : "You must be accepted friends to send private messages."
      : null;

  const activeTypingUsers = selectedConversationId
    ? Object.values(typingByConv[selectedConversationId] ?? {})
    : [];

  const displayedMessages =
    convSearchOpen && convSearchQuery.trim()
      ? (convSearchData?.messages ?? [])
      : messages;

  const showChatWorkspace =
    activeSection === "chats" ||
    activeSection === "archived" ||
    activeSection === "saved";

  const handleCopyUsername = () => {
    if (!user?.username) return;
    navigator.clipboard?.writeText(`@${user.username}`).catch(() => {});
    toast({ title: "Username copied", description: `@${user.username}` });
  };

  const groupConversations = useMemo(
    () => conversations.filter((c) => c.type === "group"),
    [conversations],
  );

  const filteredFriendsForGroup = useMemo(() => {
    const q = groupMemberSearch.trim().toLowerCase();
    return acceptedFriendUsers.filter((u) => {
      if (!q) return true;
      const label = (u.profile?.displayName || u.username).toLowerCase();
      return label.includes(q) || u.username.toLowerCase().includes(q);
    });
  }, [acceptedFriendUsers, groupMemberSearch]);

  const wallpaperId = user.profile?.preferences?.wallpaperId ?? DEFAULT_WALLPAPER_ID;
  const wallpaperCustomUrl = user.profile?.preferences?.wallpaperCustomUrl ?? null;
  const wallpaperOpacity = user.profile?.preferences?.wallpaperOpacity ?? 85;

  const canDeleteSelectedMsgForEveryone = Boolean(
    pendingDeleteMsg &&
      (pendingDeleteMsg.senderId === user.id ||
        (selectedConversation?.type === "group" &&
          (selectedConversation.myRole === "owner" || selectedConversation.myRole === "admin"))),
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
      <NavigationRail
        activeSection={activeSection}
        onSelectSection={handleSelectNavSection}
        totalUnread={totalUnread}
        incomingFriendRequestsCount={incomingRequests.length}
        pendingGroupInvitesCount={groupInvitations.length}
        unreadNotificationsCount={unreadNotificationsCount}
        darkMode={darkMode}
        onToggleTheme={handleToggleTheme}
        wsState={wsState}
        user={user}
        onLogout={() => void handleLogout()}
      />

      <div className="flex-1 flex flex-col md:flex-row min-w-0 h-full overflow-hidden">
        {activeSection === "friends" ? (
          <div className="flex-1 flex flex-col min-w-0 h-full">
            <FriendsView
              currentUser={user}
              friends={friends}
              incomingRequests={incomingRequests}
              outgoingRequests={outgoingRequests}
              blockedUsers={blockedUsers}
              onlineUserIds={new Set(onlineUsers.map((u) => u.id))}
              initialTab={friendsInitialTab}
              onStartChat={(id) => openPrivateConversationMutation.mutate(id)}
              onViewProfile={(u) => setViewingProfileUser(u)}
              onAcceptRequest={(reqId) => acceptFriendRequestMutation.mutate(reqId)}
              onDeclineRequest={(reqId) => declineFriendRequestMutation.mutate(reqId)}
              onBlockFromRequest={(uid) => toggleBlockMutation.mutate({ targetId: uid, block: true })}
              onCancelRequest={(reqId) => cancelFriendRequestMutation.mutate(reqId)}
              onRequestRemoveFriend={(u) => setConfirmRemoveFriend(u)}
              onRequestBlockUser={(u) => setConfirmBlockUser(u)}
              onUnblockUser={(uid) => toggleBlockMutation.mutate({ targetId: uid, block: false })}
              onSocialUpdated={invalidateSocialState}
              onCopyUsername={handleCopyUsername}
            />
            <MobileBottomNav
              activeSection={activeSection}
              onSelectSection={handleSelectNavSection}
              totalUnread={totalUnread}
              incomingFriendRequestsCount={incomingRequests.length}
              pendingGroupInvitesCount={groupInvitations.length}
              unreadNotificationsCount={unreadNotificationsCount}
            />
          </div>
        ) : activeSection === "groups" ? (
          <div className="flex-1 flex flex-col min-w-0 h-full">
            <GroupsView
              groups={groupConversations}
              invitations={groupInvitations}
              onCreateGroup={() => setGroupDialogOpen(true)}
              onOpenGroup={(convId) => {
                setActiveSection("chats");
                setSelectedConversationId(convId);
                setMobileThreadOpen(true);
              }}
              onAcceptInvitation={(invId) => acceptGroupInviteMutation.mutate(invId)}
              onDeclineInvitation={(invId) => declineGroupInviteMutation.mutate(invId)}
            />
            <MobileBottomNav
              activeSection={activeSection}
              onSelectSection={handleSelectNavSection}
              totalUnread={totalUnread}
              incomingFriendRequestsCount={incomingRequests.length}
              pendingGroupInvitesCount={groupInvitations.length}
              unreadNotificationsCount={unreadNotificationsCount}
            />
          </div>
        ) : activeSection === "notifications" ? (
          <div className="flex-1 flex flex-col min-w-0 h-full">
            <NotificationsView
              notifications={notifications}
              unreadCount={unreadNotificationsCount}
              onMarkRead={(id) => markNotificationReadMutation.mutate(id)}
              onMarkAllRead={() => markAllNotificationsReadMutation.mutate()}
              onNavigateFromNotification={(n) => {
                if (n.notificationType === "friend_request") {
                  setFriendsInitialTab("incoming");
                  setActiveSection("friends");
                } else if (n.notificationType === "friend_accepted") {
                  setFriendsInitialTab("friends");
                  setActiveSection("friends");
                } else if (n.notificationType === "group_invitation") {
                  setActiveSection("groups");
                } else {
                  setActiveSection("chats");
                }
              }}
            />
            <MobileBottomNav
              activeSection={activeSection}
              onSelectSection={handleSelectNavSection}
              totalUnread={totalUnread}
              incomingFriendRequestsCount={incomingRequests.length}
              pendingGroupInvitesCount={groupInvitations.length}
              unreadNotificationsCount={unreadNotificationsCount}
            />
          </div>
        ) : activeSection === "calls" ? (
          <div className="flex-1 flex flex-col min-w-0 h-full">
            <CallsView
              onCallUser={(convId, peer, kind) =>
                void webrtc.startCall(convId, peer, kind)
              }
            />
            <MobileBottomNav
              activeSection={activeSection}
              onSelectSection={handleSelectNavSection}
              totalUnread={totalUnread}
              incomingFriendRequestsCount={incomingRequests.length}
              pendingGroupInvitesCount={groupInvitations.length}
              unreadNotificationsCount={unreadNotificationsCount}
            />
          </div>
        ) : activeSection === "settings" ? (
          <div className="flex-1 flex flex-col min-w-0 h-full">
            <SettingsView
              user={user}
              initialSection={settingsTab}
              darkMode={darkMode}
              onDarkModeChange={setDarkMode}
              onUserUpdated={updateUser}
              onLoggedOutAll={() => void handleLogout()}
              onAccountDeleted={() => {
                wsClient?.disconnect();
                void logout();
                setLocation("/auth");
              }}
            />
            <MobileBottomNav
              activeSection={activeSection}
              onSelectSection={handleSelectNavSection}
              totalUnread={totalUnread}
              incomingFriendRequestsCount={incomingRequests.length}
              pendingGroupInvitesCount={groupInvitations.length}
              unreadNotificationsCount={unreadNotificationsCount}
            />
          </div>
        ) : showChatWorkspace ? (
          <>
            {/* Left Conversation Panel */}
            {activeSection !== "saved" && (
              <div
                className={`${
                  mobileThreadOpen ? "hidden md:flex" : "flex"
                } flex-col flex-shrink-0 w-full md:w-[var(--conv-width)] h-full relative`}
                style={{ "--conv-width": `${sidebarWidth}px` } as React.CSSProperties}
              >
                <div className="flex-1 min-h-0">
                  <ConversationListPanel
                    title={activeSection === "archived" ? "Archived" : "Messages"}
                    conversations={conversations}
                    isLoading={isConvsLoading}
                    blockedUserIds={blockedUserIds}
                    onlineUsers={onlineUsers}
                    currentUserId={user.id}
                    selectedConversationId={selectedConversationId}
                    typingByConv={typingByConv}
                    isArchivedView={activeSection === "archived"}
                    isGroupsOnlyView={false}
                    filter={sidebarFilter}
                    onFilterChange={setSidebarFilter}
                    globalSearchQuery={globalSearchQuery}
                    onGlobalSearchChange={setGlobalSearchQuery}
                    globalSearchResults={globalSearchData}
                    thoughtDismissed={thoughtDismissed}
                    onDismissThought={() => {
                      setThoughtDismissed(true);
                      try {
                        localStorage.setItem(`talko_thought_dismissed_${getLocalDateKey()}`, "1");
                      } catch {
                        // ignore storage quota errors
                      }
                    }}
                    onShareThought={(q) => void handleShareThought(q)}
                    onSelectConversation={(id) => {
                      setSelectedConversationId(id);
                      setMobileThreadOpen(true);
                    }}
                    onStartPrivateChat={(uid) => openPrivateConversationMutation.mutate(uid)}
                    onOpenAddFriend={() => setFindFriendOpen(true)}
                    onOpenNewGroup={() => setGroupDialogOpen(true)}
                    onToggleArchiveView={() =>
                      setActiveSection((prev) => (prev === "archived" ? "chats" : "archived"))
                    }
                    onUpdateConvPrefs={(conversationId, prefs) =>
                      updateConvPrefsMutation.mutate({ conversationId, prefs })
                    }
                    onViewProfile={(conv, peer) => {
                      if (conv.type === "private" && peer) {
                        setViewingProfileUser(peer);
                      } else {
                        setSelectedConversationId(conv.id);
                        setInspectorOpen(true);
                      }
                    }}
                    onRequestClearHistory={(conv) => setConfirmClearConv(conv)}
                    onRequestDeleteConversation={(conv) => setConfirmDeleteConv(conv)}
                    onRequestRemoveFriend={(u) => setConfirmRemoveFriend(u)}
                    onToggleBlock={(targetId, block) => {
                      if (block) {
                        const peer = conversations
                          .flatMap((c) => c.members.map((m) => m.user))
                          .find((u) => u.id === targetId);
                        if (peer) setConfirmBlockUser(peer);
                        else toggleBlockMutation.mutate({ targetId, block: true });
                      } else {
                        toggleBlockMutation.mutate({ targetId, block: false });
                      }
                    }}
                  />
                </div>
                <MobileBottomNav
                  activeSection={activeSection}
                  onSelectSection={handleSelectNavSection}
                  totalUnread={totalUnread}
                  incomingFriendRequestsCount={incomingRequests.length}
                  pendingGroupInvitesCount={groupInvitations.length}
                  unreadNotificationsCount={unreadNotificationsCount}
                />
                {/* Desktop Resizer */}
                <div
                  role="separator"
                  aria-orientation="vertical"
                  onMouseDown={startResize}
                  className="hidden md:block absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-primary/40 transition-colors"
                />
              </div>
            )}

            {/* Central Messaging Workspace */}
            <main
              className={`${
                mobileThreadOpen || activeSection === "saved" ? "flex" : "hidden md:flex"
              } flex-1 flex-col min-w-0 h-full relative`}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files.length > 0 && selectedConversationId) {
                  void handleFilesSelected(e.dataTransfer.files);
                }
              }}
            >
              {isDragging && (
                <div className="absolute inset-0 z-40 bg-primary/15 border-2 border-dashed border-primary flex items-center justify-center pointer-events-none">
                  <div className="bg-card px-6 py-4 rounded-xl shadow-lg border border-border">
                    <p className="font-display font-semibold text-sm">
                      Drop files here to attach
                    </p>
                  </div>
                </div>
              )}

              {wsState !== "connected" && (
                <div className="px-4 py-1.5 bg-chart-3/15 border-b border-chart-3/30 text-xs flex items-center justify-center gap-2 text-foreground flex-shrink-0">
                  <WifiOff className="w-3.5 h-3.5 text-chart-3" />
                  <span>
                    {wsState === "reconnecting" || wsState === "connecting"
                      ? "Reconnecting to real-time sync..."
                      : "Realtime offline — messages will sync upon reconnection"}
                  </span>
                </div>
              )}

              {!selectedConversation ? (
                <WelcomeWorkspace
                  user={user}
                  hasFriends={friends.length > 0}
                  hasConversations={conversations.length > 0}
                  darkMode={darkMode}
                  wallpaperId={wallpaperId}
                  wallpaperCustomUrl={wallpaperCustomUrl}
                  wallpaperOpacity={wallpaperOpacity}
                  onAddFriend={() => setFindFriendOpen(true)}
                  onCopyUsername={handleCopyUsername}
                  onNewGroup={() => setGroupDialogOpen(true)}
                  onOpenWallpapers={() => {
                    setSettingsTab("wallpapers");
                    setActiveSection("settings");
                  }}
                  onShareThought={(q) => void handleShareThought(q)}
                />
              ) : (
                <>
                  <ChatHeader
                    conversation={selectedConversation}
                    peer={selectedPeer}
                    peerOnline={selectedPeerOnline}
                    isPeerBlocked={isPeerBlocked}
                    onlineCount={onlineUsers.length}
                    typingUsers={activeTypingUsers}
                    searchOpen={convSearchOpen}
                    inspectorOpen={inspectorOpen}
                    onBackMobile={() => {
                      setInspectorOpen(false);
                      setMobileThreadOpen(false);
                    }}
                    onToggleSearch={() => setConvSearchOpen((v) => !v)}
                    onToggleInspector={() => setInspectorOpen((v) => !v)}
                    onStartCall={(kind) => {
                      if (selectedConversation && selectedPeer) {
                        void webrtc.startCall(selectedConversation.id, selectedPeer, kind);
                      }
                    }}
                    onUpdatePrefs={(prefs) =>
                      updateConvPrefsMutation.mutate({
                        conversationId: selectedConversation.id,
                        prefs,
                      })
                    }
                    onViewProfile={() => {
                      if (selectedConversation.type === "private" && selectedPeer) {
                        setViewingProfileUser(selectedPeer);
                      } else {
                        setInspectorOpen(true);
                      }
                    }}
                    onRequestClearHistory={() => setConfirmClearConv(selectedConversation)}
                    onRequestDeleteConversation={() => setConfirmDeleteConv(selectedConversation)}
                    onRequestRemoveContact={() => {
                      if (selectedPeer) setConfirmRemoveFriend(selectedPeer);
                    }}
                    onToggleBlock={(targetId, block) => {
                      if (block && selectedPeer) {
                        setConfirmBlockUser(selectedPeer);
                      } else {
                        toggleBlockMutation.mutate({ targetId, block });
                      }
                    }}
                  />

                  {convSearchOpen && (
                    <div className="border-b border-border px-4 sm:px-6 py-2 bg-muted/40 flex items-center gap-2 flex-shrink-0">
                      <Search className="w-4 h-4 text-muted-foreground" />
                      <Input
                        value={convSearchQuery}
                        onChange={(e) => setConvSearchQuery(e.target.value)}
                        placeholder="Search messages in this conversation..."
                        className="h-8 text-xs flex-1"
                        autoFocus
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setConvSearchOpen(false);
                          setConvSearchQuery("");
                        }}
                      >
                        Close
                      </Button>
                    </div>
                  )}

                  <MessageTimeline
                    conversation={selectedConversation}
                    messages={displayedMessages}
                    currentUserId={user.id}
                    unreadDividerMessageId={unreadDividerMessageId}
                    darkMode={darkMode}
                    wallpaperId={wallpaperId}
                    wallpaperCustomUrl={wallpaperCustomUrl}
                    wallpaperOpacity={wallpaperOpacity}
                    isLoading={isMessagesLoading}
                    isSearchMode={convSearchOpen && convSearchQuery.trim().length > 0}
                    hasMoreOlder={effectiveHasMore}
                    loadingOlder={loadingOlder}
                    typingUsers={activeTypingUsers}
                    messagesEndRef={messagesEndRef}
                    onLoadOlder={() => void handleLoadOlder()}
                    onReply={(msg) => setReplyingTo(msg)}
                    onForward={(msg) => setForwardingMsg(msg)}
                    onEdit={(messageId, text) =>
                      selectedConversationId &&
                      editMessageMutation.mutate({
                        conversationId: selectedConversationId,
                        messageId,
                        text,
                      })
                    }
                    onRequestDelete={(msg) => setPendingDeleteMsg(msg)}
                    onTogglePin={(messageId, pinned) =>
                      selectedConversationId &&
                      togglePinMessageMutation.mutate({
                        conversationId: selectedConversationId,
                        messageId,
                        pinned,
                      })
                    }
                    onToggleReaction={(messageId, emoji) =>
                      selectedConversationId &&
                      toggleReactionMutation.mutate({
                        conversationId: selectedConversationId,
                        messageId,
                        emoji,
                      })
                    }
                    onOpenLightbox={(att) => setLightboxAttachment(att)}
                  />

                  <MessageComposer
                    disabled={!canSendInSelected}
                    isBlocked={isPeerBlocked}
                    readOnlyReason={selectedReadOnlyReason}
                    isSending={sendMessageMutation.isPending}
                    value={messageText}
                    replyingTo={replyingTo}
                    stagedUploads={stagedUploads}
                    uploadProgress={uploadProgress}
                    onChangeValue={handleComposerChange}
                    onCancelReply={() => setReplyingTo(null)}
                    onRemoveUpload={(uid) =>
                      setStagedUploads((prev) => prev.filter((x) => x.uploadId !== uid))
                    }
                    onFilesSelected={(files) => void handleFilesSelected(files)}
                    onVoiceReady={handleVoiceReady}
                    onSubmit={handleSendMessage}
                  />
                </>
              )}
            </main>

            {/* Right Contextual Inspector */}
            {inspectorOpen && (
              <div
                className="fixed inset-0 z-20 bg-black/50 lg:hidden"
                onClick={() => setInspectorOpen(false)}
                aria-hidden="true"
              />
            )}
            <ContextInspectorPanel
              open={inspectorOpen}
              conversation={selectedConversation}
              peer={selectedPeer}
              peerOnline={selectedPeerOnline}
              isPeerBlocked={isPeerBlocked}
              onClose={() => setInspectorOpen(false)}
              onUpdatePrefs={(prefs) =>
                selectedConversation &&
                updateConvPrefsMutation.mutate({
                  conversationId: selectedConversation.id,
                  prefs,
                })
              }
              onToggleBlock={(targetId, block) => {
                if (block && selectedPeer) {
                  setConfirmBlockUser(selectedPeer);
                } else {
                  toggleBlockMutation.mutate({ targetId, block });
                }
              }}
              onOpenGroupManage={() => setGroupManageOpen(true)}
              onUnpinMessage={(messageId) =>
                selectedConversation &&
                togglePinMessageMutation.mutate({
                  conversationId: selectedConversation.id,
                  messageId,
                  pinned: false,
                })
              }
              onOpenLightbox={(att) => setLightboxAttachment(att)}
              onRequestClearHistory={() => {
                if (selectedConversation) setConfirmClearConv(selectedConversation);
              }}
              onRequestDeleteConversation={() => {
                if (selectedConversation) setConfirmDeleteConv(selectedConversation);
              }}
              onRequestRemoveContact={() => {
                if (selectedPeer) setConfirmRemoveFriend(selectedPeer);
              }}
            />
          </>
        ) : null}
      </div>

      {/* Create Private Group Modal */}
      <Dialog open={groupDialogOpen} onOpenChange={setGroupDialogOpen}>
        <DialogContent className="sm:max-w-lg" data-testid="create-group-modal">
          <DialogHeader>
            <DialogTitle className="font-display">Create Private Group</DialogTitle>
            <DialogDescription>
              Create a private group and invite accepted friends. They can accept or decline your invitation.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex items-center gap-3">
              <Avatar
                username={groupName.trim() || "G"}
                avatarUrl={groupAvatarUrl || null}
                size="lg"
              />
              <label className="cursor-pointer">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    void uploadAvatarFile(file)
                      .then((url) => {
                        setGroupAvatarUrl(url);
                        toast({ title: "Group picture uploaded" });
                      })
                      .catch((err) => {
                        toast({
                          variant: "destructive",
                          title: "Upload failed",
                          description: err instanceof Error ? err.message : "Could not upload image",
                        });
                      });
                  }}
                />
                <span className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl border border-border hover:bg-muted">
                  Group Picture (optional)
                </span>
              </label>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Group Name</label>
              <Input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. Weekend Hike"
                className="mt-1"
                data-testid="input-group-name"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">
                Description (optional)
              </label>
              <Input
                value={groupDescription}
                onChange={(e) => setGroupDescription(e.target.value)}
                placeholder="What is this group about?"
                className="mt-1"
                data-testid="input-group-description"
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-muted-foreground">
                  Invite Accepted Friends
                </label>
                {selectedMemberIds.length > 0 && (
                  <span className="text-[11px] text-primary font-medium">
                    {selectedMemberIds.length} selected
                  </span>
                )}
              </div>
              {selectedMemberIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {acceptedFriendUsers
                    .filter((f) => selectedMemberIds.includes(f.id))
                    .map((f) => (
                      <Badge
                        key={f.id}
                        variant="secondary"
                        className="text-xs gap-1 cursor-pointer"
                        onClick={() =>
                          setSelectedMemberIds((prev) => prev.filter((id) => id !== f.id))
                        }
                      >
                        @{f.username} ×
                      </Badge>
                    ))}
                </div>
              )}
              {acceptedFriendUsers.length > 0 ? (
                <>
                  <Input
                    value={groupMemberSearch}
                    onChange={(e) => setGroupMemberSearch(e.target.value)}
                    placeholder="Search within your friends..."
                    className="h-8 text-xs"
                  />
                  <div className="max-h-36 overflow-y-auto space-y-1.5 border border-border rounded-xl p-2.5">
                    {filteredFriendsForGroup.map((u) => {
                      const checked = selectedMemberIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className="flex items-center gap-2.5 text-sm cursor-pointer p-1 rounded-lg hover:bg-muted/60"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(val) => {
                              setSelectedMemberIds((prev) =>
                                val ? [...prev, u.id] : prev.filter((id) => id !== u.id),
                              );
                            }}
                            data-testid={`group-friend-checkbox-${u.username}`}
                          />
                          <Avatar username={u.username} avatarUrl={u.profile?.avatarUrl} size="sm" />
                          <span className="truncate">
                            {u.profile?.displayName || u.username}{" "}
                            <span className="text-xs text-muted-foreground font-mono">
                              @{u.username}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground text-center">
                  You have no accepted friends yet. Connect with friends first or create the group now and invite friends later.
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => createGroupMutation.mutate()}
              disabled={!groupName.trim() || createGroupMutation.isPending}
              data-testid="button-confirm-create-group"
            >
              {createGroupMutation.isPending ? "Creating..." : "Create Group"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Forward Message Modal */}
      <Dialog open={Boolean(forwardingMsg)} onOpenChange={(o) => !o && setForwardingMsg(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Forward Message</DialogTitle>
            <DialogDescription>Select a destination conversation.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {conversations.map((conv) => {
              const peer =
                conv.type === "private"
                  ? conv.members.find((m) => m.userId !== user.id)?.user
                  : null;
              const label =
                conv.type === "saved"
                  ? "Saved Messages"
                  : conv.type === "group"
                    ? conv.name || "Group Channel"
                    : peer?.profile?.displayName || peer?.username || "Direct Message";
              return (
                <button
                  key={conv.id}
                  type="button"
                  className="w-full text-left p-2.5 rounded-lg border border-border hover:bg-muted flex items-center justify-between"
                  onClick={() =>
                    forwardingMsg &&
                    forwardMessageMutation.mutate({
                      targetConversationId: conv.id,
                      sourceMessageId: forwardingMsg.id,
                    })
                  }
                >
                  <span className="font-medium text-sm">{label}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {conv.type}
                  </Badge>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {selectedConversation?.type === "group" && (
        <GroupManageDialog
          open={groupManageOpen}
          onOpenChange={setGroupManageOpen}
          conversation={selectedConversation}
          currentUserId={user.id}
          acceptedFriends={acceptedFriendUsers}
          onLeftGroup={() => setSelectedConversationId(null)}
        />
      )}

      <MediaLightbox
        attachment={lightboxAttachment}
        onClose={() => setLightboxAttachment(null)}
      />

      <CallModal
        callState={webrtc.callState}
        localStream={webrtc.localStream}
        remoteStream={webrtc.remoteStream}
        onAccept={() => void webrtc.acceptCall()}
        onReject={webrtc.rejectCall}
        onHangup={webrtc.hangupCall}
        onToggleMute={webrtc.toggleMute}
        onToggleCamera={webrtc.toggleCamera}
      />

      {/* Exact Username Friend Discovery Modal */}
      <FindFriendModal
        open={findFriendOpen}
        onOpenChange={setFindFriendOpen}
        currentUser={user}
        onStartChat={(userId) => openPrivateConversationMutation.mutate(userId)}
        onSocialUpdated={invalidateSocialState}
      />

      {/* Delete Message Dialog */}
      <DeleteMessageDialog
        open={Boolean(pendingDeleteMsg)}
        onOpenChange={(o) => !o && setPendingDeleteMsg(null)}
        canDeleteForEveryone={canDeleteSelectedMsgForEveryone}
        pending={deleteMessageMutation.isPending}
        onDeleteForMe={() => {
          if (pendingDeleteMsg && selectedConversationId) {
            deleteMessageMutation.mutate({
              conversationId: selectedConversationId,
              messageId: pendingDeleteMsg.id,
              scope: "me",
            });
          }
        }}
        onDeleteForEveryone={() => {
          if (pendingDeleteMsg && selectedConversationId) {
            deleteMessageMutation.mutate({
              conversationId: selectedConversationId,
              messageId: pendingDeleteMsg.id,
              scope: "everyone",
            });
          }
        }}
      />

      {/* Clear Chat History Confirmation */}
      <ConfirmActionDialog
        open={Boolean(confirmClearConv)}
        onOpenChange={(o) => !o && setConfirmClearConv(null)}
        title="Clear chat history for you?"
        description="Messages currently in this thread will be hidden from your view. Other participants will still keep their history."
        confirmLabel="Clear History"
        pending={clearHistoryMutation.isPending}
        onConfirm={() => {
          if (confirmClearConv) clearHistoryMutation.mutate(confirmClearConv.id);
        }}
      />

      {/* Delete Conversation Confirmation */}
      <ConfirmActionDialog
        open={Boolean(confirmDeleteConv)}
        onOpenChange={(o) => !o && setConfirmDeleteConv(null)}
        title={
          confirmDeleteConv?.type === "group"
            ? "Leave and remove group?"
            : "Delete conversation from your list?"
        }
        description={
          confirmDeleteConv?.type === "group"
            ? "You will leave this group conversation and stop receiving its messages unless re-invited."
            : "This removes the conversation and clears its history from your list without deleting the other person's account."
        }
        confirmLabel={confirmDeleteConv?.type === "group" ? "Leave & Remove" : "Delete Conversation"}
        pending={deleteConversationMutation.isPending}
        onConfirm={() => {
          if (confirmDeleteConv) deleteConversationMutation.mutate(confirmDeleteConv.id);
        }}
      />

      {/* Remove Friend Confirmation */}
      <ConfirmActionDialog
        open={Boolean(confirmRemoveFriend)}
        onOpenChange={(o) => !o && setConfirmRemoveFriend(null)}
        title={`Remove @${confirmRemoveFriend?.username ?? "friend"} from friends?`}
        description="This ends your friendship for both accounts and pauses private messaging. Past chat history remains read-only until you clear or delete it."
        confirmLabel="Remove Friend"
        pending={removeFriendMutation.isPending}
        onConfirm={() => {
          if (confirmRemoveFriend) removeFriendMutation.mutate(confirmRemoveFriend.id);
        }}
      />

      {/* Block User Confirmation */}
      <ConfirmActionDialog
        open={Boolean(confirmBlockUser)}
        onOpenChange={(o) => !o && setConfirmBlockUser(null)}
        title={`Block @${confirmBlockUser?.username ?? "user"}?`}
        description="Blocking removes any friendship, cancels pending requests, hides your online status, and prevents private messages or group invitations from them."
        confirmLabel="Block User"
        pending={toggleBlockMutation.isPending}
        onConfirm={() => {
          if (confirmBlockUser) {
            toggleBlockMutation.mutate({ targetId: confirmBlockUser.id, block: true });
          }
        }}
      />

      {/* Profile Viewer Modal */}
      <Dialog
        open={Boolean(viewingProfileUser)}
        onOpenChange={(o) => !o && setViewingProfileUser(null)}
      >
        <DialogContent className="sm:max-w-sm">
          {viewingProfileUser && (
            <div className="flex flex-col items-center text-center space-y-3 py-2">
              <Avatar
                username={viewingProfileUser.username}
                avatarUrl={viewingProfileUser.profile?.avatarUrl}
                size="lg"
                online={
                  acceptedFriendUsers.some((f) => f.id === viewingProfileUser.id)
                    ? onlineUsers.some((o) => o.id === viewingProfileUser.id)
                    : undefined
                }
              />
              <div>
                <h3 className="font-display text-lg font-bold">
                  {viewingProfileUser.profile?.displayName || viewingProfileUser.username}
                </h3>
                <p className="text-xs font-mono text-muted-foreground">
                  @{viewingProfileUser.username}
                </p>
              </div>
              {viewingProfileUser.profile?.statusText && (
                <Badge variant="secondary" className="text-xs font-normal">
                  {viewingProfileUser.profile.statusText}
                </Badge>
              )}
              {viewingProfileUser.profile?.bio && (
                <p className="text-xs text-muted-foreground leading-relaxed max-w-xs">
                  {viewingProfileUser.profile.bio}
                </p>
              )}
              {acceptedFriendUsers.some((f) => f.id === viewingProfileUser.id) ? (
                <div className="flex items-center gap-2 pt-3 w-full">
                  <Button
                    type="button"
                    className="flex-1 rounded-xl"
                    onClick={() => {
                      const targetId = viewingProfileUser.id;
                      setViewingProfileUser(null);
                      openPrivateConversationMutation.mutate(targetId);
                    }}
                  >
                    Send Message
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-xl"
                    onClick={() => {
                      const u = viewingProfileUser;
                      setViewingProfileUser(null);
                      setConfirmRemoveFriend(u);
                    }}
                  >
                    Remove Friend
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground pt-2">
                  Send a friend request via Add Friend to message directly.
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
