import { useState, useEffect } from "react";
import {
  Search,
  Plus,
  Hash,
  Pin,
  BellOff,
  Bookmark,
  X,
  MoreVertical,
  Archive,
  Eraser,
  Trash2,
  UserMinus,
  Ban,
  ShieldCheck,
  User,
  UserPlus,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/Avatar";
import { ThoughtOfTheDay } from "@/components/chat/ThoughtOfTheDay";
import type {
  ConversationDTO,
  GlobalSearchResultsDTO,
  OnlineUserDTO,
  PublicUser,
} from "@shared/types";
import { formatDistanceToNow } from "date-fns";

export type ChatFilter = "all" | "unread" | "groups";

interface ConversationListPanelProps {
  title: string;
  conversations: ConversationDTO[];
  isLoading?: boolean;
  blockedUserIds: Set<number>;
  onlineUsers: OnlineUserDTO[];
  currentUserId: number;
  selectedConversationId: number | null;
  typingByConv: Record<number, Record<number, string>>;
  isArchivedView: boolean;
  isGroupsOnlyView?: boolean;
  filter: ChatFilter;
  onFilterChange: (f: ChatFilter) => void;
  globalSearchQuery: string;
  onGlobalSearchChange: (q: string) => void;
  globalSearchResults?: GlobalSearchResultsDTO;
  thoughtDismissed: boolean;
  onDismissThought: () => void;
  onShareThought: (quote: string) => void;
  onSelectConversation: (conversationId: number) => void;
  onStartPrivateChat: (userId: number) => void;
  onOpenAddFriend: () => void;
  onOpenNewGroup: () => void;
  onToggleArchiveView: () => void;
  onUpdateConvPrefs: (
    conversationId: number,
    prefs: { isPinned?: boolean; isArchived?: boolean; mutedUntil?: string | null },
  ) => void;
  onViewProfile: (conv: ConversationDTO, peer: PublicUser | null) => void;
  onRequestClearHistory: (conv: ConversationDTO) => void;
  onRequestDeleteConversation: (conv: ConversationDTO) => void;
  onRequestRemoveFriend: (user: PublicUser) => void;
  onToggleBlock: (userId: number, block: boolean) => void;
}

export function ConversationListPanel({
  title,
  conversations,
  isLoading,
  blockedUserIds,
  onlineUsers,
  currentUserId,
  selectedConversationId,
  typingByConv,
  isArchivedView,
  isGroupsOnlyView,
  filter,
  onFilterChange,
  globalSearchQuery,
  onGlobalSearchChange,
  globalSearchResults,
  thoughtDismissed,
  onDismissThought,
  onShareThought,
  onSelectConversation,
  onStartPrivateChat,
  onOpenAddFriend,
  onOpenNewGroup,
  onToggleArchiveView,
  onUpdateConvPrefs,
  onViewProfile,
  onRequestClearHistory,
  onRequestDeleteConversation,
  onRequestRemoveFriend,
  onToggleBlock,
}: ConversationListPanelProps) {
  const [menuState, setMenuState] = useState<{
    convId: number;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    if (!menuState) return;
    const close = () => setMenuState(null);
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [menuState]);

  const getPrivatePeer = (conv: ConversationDTO): PublicUser | null =>
    conv.members.find((m) => m.userId !== currentUserId)?.user ?? null;

  const getConversationTitle = (conv: ConversationDTO): string => {
    if (conv.type === "saved") return "Saved Messages";
    if (conv.type === "group") return conv.name || "Group Channel";
    const peer = getPrivatePeer(conv);
    return peer?.profile?.displayName || peer?.username || "Direct Message";
  };

  const archivedCount = conversations.filter((c) => c.isArchived).length;

  const filteredConversations = conversations.filter((c) => {
    if (isArchivedView ? !c.isArchived : c.isArchived) return false;
    if (isGroupsOnlyView) return c.type === "group";
    if (filter === "unread" && c.unreadCount === 0) return false;
    if (filter === "groups" && c.type !== "group") return false;
    return true;
  });

  const pinnedList = filteredConversations.filter((c) => c.isPinned);
  const regularList = filteredConversations.filter((c) => !c.isPinned);

  const menuConversation = menuState
    ? conversations.find((c) => c.id === menuState.convId) ?? null
    : null;
  const menuPeer = menuConversation?.type === "private" ? getPrivatePeer(menuConversation) : null;
  const menuPeerBlocked = menuPeer
    ? blockedUserIds.has(menuPeer.id) || (menuPeer.isBlockedByMe ?? false)
    : false;

  const openContextMenu = (e: React.MouseEvent, convId: number) => {
    e.preventDefault();
    e.stopPropagation();
    const clampedX = Math.min(e.clientX, window.innerWidth - 230);
    const clampedY = Math.min(e.clientY, window.innerHeight - 310);
    setMenuState({ convId, x: Math.max(12, clampedX), y: Math.max(12, clampedY) });
  };

  const renderConversationRow = (conv: ConversationDTO) => {
    const isSelected = selectedConversationId === conv.id;
    const peer = conv.type === "private" ? getPrivatePeer(conv) : null;
    const isOnline = peer ? onlineUsers.some((u) => u.id === peer.id) : false;
    const isMuted =
      Boolean(conv.mutedUntil) && new Date(conv.mutedUntil!).getTime() > Date.now();
    const typingNames = Object.values(typingByConv[conv.id] ?? {});
    const testId =
      conv.type === "group"
        ? conv.isDefault
          ? "chat-group"
          : `group-${conv.id}`
        : conv.type === "saved"
          ? "chat-saved"
          : `dm-${peer?.username ?? conv.id}`;

    return (
      <div
        key={conv.id}
        onContextMenu={(e) => openContextMenu(e, conv.id)}
        className={`group relative rounded-xl transition-colors ${
          isSelected
            ? "bg-primary/14 text-foreground"
            : "hover:bg-muted/65 text-foreground/90"
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectConversation(conv.id)}
          data-testid={testId}
          className="w-full text-left px-3 py-2.5 pr-9 flex items-center gap-3"
        >
          {conv.type === "saved" ? (
            <div className="w-10 h-10 rounded-full bg-primary/15 text-primary flex items-center justify-center flex-shrink-0 border border-primary/20">
              <Bookmark className="w-4 h-4" />
            </div>
          ) : conv.type === "group" && !conv.avatarUrl ? (
            <div className="w-10 h-10 rounded-full bg-secondary text-foreground flex items-center justify-center flex-shrink-0 border border-border">
              <Hash className="w-4 h-4 text-primary" />
            </div>
          ) : (
            <Avatar
              username={peer?.username ?? getConversationTitle(conv)}
              avatarUrl={conv.type === "group" ? conv.avatarUrl : peer?.profile?.avatarUrl}
              size="md"
              online={conv.type === "private" ? isOnline : undefined}
            />
          )}

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold truncate">{getConversationTitle(conv)}</span>
              <span className="text-[10px] font-mono text-muted-foreground flex-shrink-0">
                {conv.lastMessage?.createdAt
                  ? formatDistanceToNow(new Date(conv.lastMessage.createdAt), { addSuffix: false })
                  : ""}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 mt-0.5">
              <p className="text-xs text-muted-foreground truncate">
                {typingNames.length > 0 ? (
                  <span className="text-primary font-medium">
                    {typingNames[0]} is typing...
                  </span>
                ) : conv.lastMessage ? (
                  conv.type === "group" ? (
                    `${conv.lastMessage.senderUsername}: ${conv.lastMessage.text}`
                  ) : (
                    conv.lastMessage.text
                  )
                ) : conv.type === "group" ? (
                  `${conv.members.length} members`
                ) : (
                  "No messages yet"
                )}
              </p>

              <div className="flex items-center gap-1 flex-shrink-0">
                {conv.isPinned && <Pin className="w-3 h-3 text-primary" />}
                {isMuted && <BellOff className="w-3 h-3 text-muted-foreground" />}
                {conv.unreadCount > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold flex items-center justify-center">
                    {conv.unreadCount}
                  </span>
                )}
              </div>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            openContextMenu(
              {
                ...e,
                clientX: rect.right,
                clientY: rect.bottom,
                preventDefault: () => e.preventDefault(),
                stopPropagation: () => e.stopPropagation(),
              } as React.MouseEvent,
              conv.id,
            );
          }}
          aria-label={`Manage ${getConversationTitle(conv)}`}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg opacity-0 group-hover:opacity-100 focus:opacity-100 text-muted-foreground hover:text-foreground hover:bg-background/80 transition-opacity"
        >
          <MoreVertical className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  return (
    <div
      className="flex flex-col h-full border-r border-border select-none relative"
      style={{ backgroundColor: "hsl(var(--panel-bg))" }}
    >
      {/* Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-border flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-display text-lg font-bold tracking-tight truncate">{title}</h2>
          {archivedCount > 0 && !isGroupsOnlyView && (
            <button
              type="button"
              onClick={onToggleArchiveView}
              className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border transition-colors ${
                isArchivedView
                  ? "bg-primary/15 border-primary/40 text-primary font-medium"
                  : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/60"
              }`}
              title={isArchivedView ? "Back to active chats" : "View archived chats"}
            >
              <Archive className="w-3 h-3" />
              {isArchivedView ? "Back" : archivedCount}
            </button>
          )}
        </div>

        {!isArchivedView && (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-lg hover:bg-muted"
              onClick={onOpenAddFriend}
              title="Add friend by username"
              data-testid="button-add-friend"
            >
              <UserPlus className="w-4 h-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-lg hover:bg-muted"
              onClick={onOpenNewGroup}
              title="Create private group"
              data-testid="button-new-group"
            >
              <Plus className="w-4 h-4" />
            </Button>
          </div>
        )}
      </div>

      {/* Search & Filter Pills */}
      <div className="p-3 space-y-2.5 border-b border-border flex-shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={globalSearchQuery}
            onChange={(e) => onGlobalSearchChange(e.target.value)}
            placeholder="Search chats, friends, messages..."
            className="h-9 pl-8 pr-8 text-xs bg-card/85 rounded-xl border-border/80"
            data-testid="input-global-search"
          />
          {globalSearchQuery && (
            <button
              type="button"
              onClick={() => onGlobalSearchChange("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {!globalSearchQuery && !isGroupsOnlyView && (
          <div className="flex items-center gap-1">
            {(["all", "unread", "groups"] as ChatFilter[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => onFilterChange(tab)}
                className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition-colors ${
                  filter === tab
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Search Results OR Conversation List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-3">
        {isLoading ? (
          <div className="space-y-2 p-2">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center gap-3 p-2 animate-pulse">
                <div className="w-10 h-10 rounded-full bg-muted flex-shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 w-28 bg-muted rounded" />
                  <div className="h-3 w-40 bg-muted/70 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : globalSearchQuery.trim().length > 0 && globalSearchResults ? (
          <div className="space-y-3 px-1">
            {globalSearchResults.contacts.length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2">
                  Friends
                </p>
                {globalSearchResults.contacts.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onStartPrivateChat(c.id);
                      onGlobalSearchChange("");
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-muted/60 flex items-center gap-2.5 text-xs"
                  >
                    <Avatar username={c.username} avatarUrl={c.profile?.avatarUrl} size="sm" />
                    <span className="font-medium truncate">
                      {c.profile?.displayName || c.username}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {globalSearchResults.conversations.length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2">
                  Conversations
                </p>
                {globalSearchResults.conversations.map((conv) => (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      onSelectConversation(conv.id);
                      onGlobalSearchChange("");
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-muted/60 text-xs font-medium truncate"
                  >
                    {getConversationTitle(conv)}
                  </button>
                ))}
              </div>
            )}
            {globalSearchResults.messages.length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2">
                  Messages
                </p>
                {globalSearchResults.messages.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onSelectConversation(m.conversationId);
                      onGlobalSearchChange("");
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-muted/60 text-xs"
                  >
                    <p className="font-semibold truncate">{m.sender.username}</p>
                    <p className="text-muted-foreground truncate">{m.text}</p>
                  </button>
                ))}
              </div>
            )}
            {globalSearchResults.contacts.length === 0 &&
              globalSearchResults.conversations.length === 0 &&
              globalSearchResults.messages.length === 0 && (
                <p className="text-xs text-muted-foreground text-center py-8">
                  No results for &ldquo;{globalSearchQuery}&rdquo;
                </p>
              )}
          </div>
        ) : (
          <>
            {pinnedList.length > 0 && (
              <div className="space-y-0.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-3 py-1">
                  Pinned
                </p>
                {pinnedList.map(renderConversationRow)}
              </div>
            )}

            {regularList.length > 0 && (
              <div className="space-y-0.5">
                {pinnedList.length > 0 && (
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-3 py-1">
                    Conversations
                  </p>
                )}
                {regularList.map(renderConversationRow)}
              </div>
            )}

            {filteredConversations.length === 0 && (
              <div
                className="text-center py-10 px-4 space-y-2.5"
                data-testid="sidebar-empty-conversations"
              >
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {isArchivedView
                    ? "No archived conversations."
                    : isGroupsOnlyView
                      ? "No private groups yet. Create one with accepted friends."
                      : filter === "unread"
                        ? "No unread conversations."
                        : filter === "groups"
                          ? "No private groups yet."
                          : "No conversations yet. Conversations appear once you connect with friends."}
                </p>
                {!isArchivedView && !isGroupsOnlyView && filter === "all" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onOpenAddFriend}
                    className="rounded-xl gap-1.5 text-xs"
                    data-testid="sidebar-empty-add-friend"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Add a Friend
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Subtle Thought of the Day footer */}
      {!thoughtDismissed && !globalSearchQuery && !isArchivedView && (
        <ThoughtOfTheDay
          variant="compact"
          onDismiss={onDismissThought}
          onShare={onShareThought}
        />
      )}

      {/* Conversation Context Menu */}
      {menuState && menuConversation && (
        <div
          className="fixed z-50 w-52 rounded-xl border border-border bg-popover text-popover-foreground shadow-lg py-1.5 text-xs animate-menu-pop"
          style={{ left: menuState.x, top: menuState.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
            onClick={() => {
              onViewProfile(menuConversation, menuPeer);
              setMenuState(null);
            }}
          >
            <User className="w-3.5 h-3.5 text-muted-foreground" />
            {menuConversation.type === "private" ? "View profile" : "Conversation info"}
          </button>

          <button
            type="button"
            className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
            onClick={() => {
              onUpdateConvPrefs(menuConversation.id, { isPinned: !menuConversation.isPinned });
              setMenuState(null);
            }}
          >
            <Pin className="w-3.5 h-3.5 text-muted-foreground" />
            {menuConversation.isPinned ? "Unpin conversation" : "Pin conversation"}
          </button>

          <button
            type="button"
            className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
            onClick={() => {
              const isMuted =
                Boolean(menuConversation.mutedUntil) &&
                new Date(menuConversation.mutedUntil!).getTime() > Date.now();
              const until = isMuted
                ? null
                : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
              onUpdateConvPrefs(menuConversation.id, { mutedUntil: until });
              setMenuState(null);
            }}
          >
            <BellOff className="w-3.5 h-3.5 text-muted-foreground" />
            {Boolean(menuConversation.mutedUntil) &&
            new Date(menuConversation.mutedUntil!).getTime() > Date.now()
              ? "Unmute"
              : "Mute for 24h"}
          </button>

          <button
            type="button"
            className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
            onClick={() => {
              onUpdateConvPrefs(menuConversation.id, { isArchived: !menuConversation.isArchived });
              setMenuState(null);
            }}
          >
            <Archive className="w-3.5 h-3.5 text-muted-foreground" />
            {menuConversation.isArchived ? "Unarchive" : "Archive conversation"}
          </button>

          <div className="my-1 border-t border-border/70" />

          <button
            type="button"
            className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
            onClick={() => {
              onRequestClearHistory(menuConversation);
              setMenuState(null);
            }}
          >
            <Eraser className="w-3.5 h-3.5 text-muted-foreground" />
            Clear history for me
          </button>

          {menuConversation.type === "private" && menuPeer && (
            <>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
                onClick={() => {
                  onRequestRemoveFriend(menuPeer);
                  setMenuState(null);
                }}
              >
                <UserMinus className="w-3.5 h-3.5 text-muted-foreground" />
                Remove friend
              </button>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
                onClick={() => {
                  onToggleBlock(menuPeer.id, !menuPeerBlocked);
                  setMenuState(null);
                }}
              >
                {menuPeerBlocked ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                    Unblock {menuPeer.username}
                  </>
                ) : (
                  <>
                    <Ban className="w-3.5 h-3.5 text-destructive" />
                    <span className="text-destructive">Block {menuPeer.username}</span>
                  </>
                )}
              </button>
            </>
          )}

          {!menuConversation.isDefault && (
            <button
              type="button"
              className="w-full px-3 py-2 text-left hover:bg-destructive/10 text-destructive flex items-center gap-2.5"
              onClick={() => {
                onRequestDeleteConversation(menuConversation);
                setMenuState(null);
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {menuConversation.type === "group" ? "Leave & remove" : "Delete from my list"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
