import { useMemo, useState } from "react";
import {
  Check,
  Clock,
  Copy,
  MessageSquare,
  Search,
  ShieldBan,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
  Users,
  X,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ExactUsernameSearchBox } from "./FindFriendModal";
import type {
  FriendRequestDTO,
  FriendshipDTO,
  PublicUser,
} from "@shared/types";

export type FriendsTab = "friends" | "incoming" | "outgoing" | "blocked" | "add";

interface FriendsViewProps {
  currentUser: PublicUser;
  friends: FriendshipDTO[];
  incomingRequests: FriendRequestDTO[];
  outgoingRequests: FriendRequestDTO[];
  blockedUsers: PublicUser[];
  onlineUserIds: Set<number>;
  initialTab?: FriendsTab;
  onStartChat: (friendUserId: number) => void;
  onViewProfile: (user: PublicUser) => void;
  onAcceptRequest: (requestId: number) => void;
  onDeclineRequest: (requestId: number) => void;
  onBlockFromRequest: (userId: number) => void;
  onCancelRequest: (requestId: number) => void;
  onRequestRemoveFriend: (friend: PublicUser) => void;
  onRequestBlockUser: (user: PublicUser) => void;
  onUnblockUser: (userId: number) => void;
  onSocialUpdated: () => void;
  onCopyUsername: () => void;
}

export function FriendsView({
  currentUser,
  friends,
  incomingRequests,
  outgoingRequests,
  blockedUsers,
  onlineUserIds,
  initialTab = "friends",
  onStartChat,
  onViewProfile,
  onAcceptRequest,
  onDeclineRequest,
  onBlockFromRequest,
  onCancelRequest,
  onRequestRemoveFriend,
  onRequestBlockUser,
  onUnblockUser,
  onSocialUpdated,
  onCopyUsername,
}: FriendsViewProps) {
  const [tab, setTab] = useState<FriendsTab>(initialTab);
  const [friendSearch, setFriendSearch] = useState("");
  const [sortBy, setSortBy] = useState<"name" | "online">("online");

  const filteredFriends = useMemo(() => {
    const q = friendSearch.trim().toLowerCase();
    const list = friends.filter((f) => {
      if (!q) return true;
      const name = (f.friend.profile?.displayName || f.friend.username).toLowerCase();
      return name.includes(q) || f.friend.username.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === "online") {
        const aOn = onlineUserIds.has(a.friendId) ? 1 : 0;
        const bOn = onlineUserIds.has(b.friendId) ? 1 : 0;
        if (aOn !== bOn) return bOn - aOn;
      }
      const nameA = a.friend.profile?.displayName || a.friend.username;
      const nameB = b.friend.profile?.displayName || b.friend.username;
      return nameA.localeCompare(nameB);
    });
  }, [friends, friendSearch, sortBy, onlineUserIds]);

  const tabItems: { id: FriendsTab; label: string; count?: number }[] = [
    { id: "friends", label: "My Friends", count: friends.length },
    { id: "incoming", label: "Incoming", count: incomingRequests.length },
    { id: "outgoing", label: "Sent", count: outgoingRequests.length },
    { id: "blocked", label: "Blocked", count: blockedUsers.length },
    { id: "add", label: "Add Friends" },
  ];

  return (
    <div
      className="flex-1 flex flex-col h-full overflow-hidden"
      style={{ backgroundColor: "hsl(var(--workspace-bg))" }}
      data-testid="friends-view"
    >
      {/* Header */}
      <div className="border-b border-border bg-card/55 px-6 py-5 flex-shrink-0">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
              Friends
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Connect privately by exact username before chatting or inviting to groups.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onCopyUsername}
              className="gap-1.5 rounded-xl bg-card"
              data-testid="friends-copy-username"
            >
              <Copy className="w-3.5 h-3.5" />
              @{currentUser.username}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setTab("add")}
              className="gap-1.5 rounded-xl"
              data-testid="friends-tab-add-cta"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add Friend
            </Button>
          </div>
        </div>

        <div className="max-w-4xl mx-auto flex flex-wrap gap-1.5 mt-4">
          {tabItems.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                data-testid={`friends-tab-${t.id}`}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted/70 text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                <span>{t.label}</span>
                {typeof t.count === "number" && t.count > 0 && (
                  <span
                    className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-semibold flex items-center justify-center ${
                      active
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-card text-foreground border border-border"
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="max-w-4xl mx-auto">
          {tab === "friends" && (
            <div className="space-y-4">
              {friends.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={friendSearch}
                      onChange={(e) => setFriendSearch(e.target.value)}
                      placeholder="Filter my friends..."
                      className="pl-9 h-9 rounded-xl bg-card/80"
                      data-testid="input-filter-friends"
                    />
                  </div>
                  <div className="flex items-center gap-1 text-xs">
                    <span className="text-muted-foreground mr-1">Sort:</span>
                    <button
                      type="button"
                      onClick={() => setSortBy("online")}
                      className={`px-2.5 py-1 rounded-lg ${
                        sortBy === "online"
                          ? "bg-primary/15 text-primary font-medium"
                          : "text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      Online first
                    </button>
                    <button
                      type="button"
                      onClick={() => setSortBy("name")}
                      className={`px-2.5 py-1 rounded-lg ${
                        sortBy === "name"
                          ? "bg-primary/15 text-primary font-medium"
                          : "text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      Name
                    </button>
                  </div>
                </div>
              )}

              {friends.length === 0 ? (
                <div
                  className="rounded-2xl border border-border bg-card/70 p-10 text-center space-y-3"
                  data-testid="friends-empty-state"
                >
                  <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
                    <Users className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-lg font-semibold">
                    No friends added yet
                  </h2>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    Share your username <span className="font-mono text-foreground">@{currentUser.username}</span> or look up a friend by exact username to connect.
                  </p>
                  <Button
                    type="button"
                    onClick={() => setTab("add")}
                    className="rounded-xl gap-2 mt-1"
                  >
                    <UserPlus className="w-4 h-4" />
                    Find a Friend
                  </Button>
                </div>
              ) : filteredFriends.length === 0 ? (
                <div className="rounded-2xl border border-border bg-card/50 p-8 text-center text-sm text-muted-foreground">
                  No accepted friends match &ldquo;{friendSearch}&rdquo;.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredFriends.map((item) => {
                    const isOnline = onlineUserIds.has(item.friendId);
                    const display =
                      item.friend.profile?.displayName || item.friend.username;
                    return (
                      <div
                        key={item.friendId}
                        className="rounded-2xl border border-border bg-card p-4 flex items-center justify-between gap-3 hover:border-primary/35 transition-colors"
                        data-testid={`friend-card-${item.friend.username}`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar
                            username={item.friend.username}
                            avatarUrl={item.friend.profile?.avatarUrl}
                            size="md"
                            online={isOnline}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-sm font-semibold truncate">{display}</p>
                              <Badge
                                variant="secondary"
                                className="text-[10px] px-1.5 py-0 h-4"
                              >
                                {isOnline ? "Online" : "Offline"}
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground truncate">
                              @{item.friend.username}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 flex-shrink-0">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => onStartChat(item.friendId)}
                            className="h-8 px-2.5 rounded-xl gap-1 text-xs"
                            data-testid={`friend-start-chat-${item.friend.username}`}
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Chat
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => onViewProfile(item.friend)}
                            title="View profile"
                            className="h-8 w-8 rounded-xl"
                          >
                            <UserCheck className="w-4 h-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => onRequestRemoveFriend(item.friend)}
                            title="Remove friend"
                            data-testid={`friend-remove-${item.friend.username}`}
                            className="h-8 w-8 rounded-xl text-muted-foreground hover:text-destructive"
                          >
                            <UserMinus className="w-4 h-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => onRequestBlockUser(item.friend)}
                            title="Block user"
                            data-testid={`friend-block-${item.friend.username}`}
                            className="h-8 w-8 rounded-xl text-muted-foreground hover:text-destructive"
                          >
                            <ShieldBan className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === "incoming" && (
            <div className="space-y-3" data-testid="incoming-requests-section">
              {incomingRequests.length === 0 ? (
                <div className="rounded-2xl border border-border bg-card/70 p-10 text-center space-y-2">
                  <p className="font-display text-base font-semibold">
                    No incoming requests
                  </p>
                  <p className="text-xs text-muted-foreground">
                    When someone searches your username and sends a request, it will appear here for you to accept or decline.
                  </p>
                </div>
              ) : (
                incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-2xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    data-testid={`incoming-request-${req.peer.username}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        username={req.peer.username}
                        avatarUrl={req.peer.profile?.avatarUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {req.peer.profile?.displayName || req.peer.username}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          @{req.peer.username} wants to connect with you
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => onAcceptRequest(req.id)}
                        className="rounded-xl gap-1.5"
                        data-testid={`accept-request-${req.peer.username}`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        Accept
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => onDeclineRequest(req.id)}
                        className="rounded-xl gap-1.5"
                        data-testid={`decline-request-${req.peer.username}`}
                      >
                        <X className="w-3.5 h-3.5" />
                        Decline
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => onBlockFromRequest(req.senderId)}
                        className="rounded-xl text-destructive hover:text-destructive hover:bg-destructive/10"
                        data-testid={`block-request-${req.peer.username}`}
                      >
                        Block
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "outgoing" && (
            <div className="space-y-3" data-testid="outgoing-requests-section">
              {outgoingRequests.length === 0 ? (
                <div className="rounded-2xl border border-border bg-card/70 p-10 text-center space-y-2">
                  <p className="font-display text-base font-semibold">
                    No sent requests
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Pending friend requests you send appear here until accepted or declined.
                  </p>
                </div>
              ) : (
                outgoingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-2xl border border-border bg-card p-4 flex items-center justify-between gap-3"
                    data-testid={`outgoing-request-${req.peer.username}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        username={req.peer.username}
                        avatarUrl={req.peer.profile?.avatarUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {req.peer.profile?.displayName || req.peer.username}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          @{req.peer.username}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground px-2.5 py-1 rounded-lg bg-muted">
                        <Clock className="w-3.5 h-3.5" />
                        Pending
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => onCancelRequest(req.id)}
                        className="rounded-xl"
                        data-testid={`cancel-request-${req.peer.username}`}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "blocked" && (
            <div className="space-y-3" data-testid="blocked-users-section">
              {blockedUsers.length === 0 ? (
                <div className="rounded-2xl border border-border bg-card/70 p-10 text-center space-y-2">
                  <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center mx-auto text-muted-foreground">
                    <UserX className="w-5 h-5" />
                  </div>
                  <p className="font-display text-base font-semibold">
                    No blocked users
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Accounts you block cannot send friend requests, initiate private chats, or view your status.
                  </p>
                </div>
              ) : (
                blockedUsers.map((blocked) => (
                  <div
                    key={blocked.id}
                    className="rounded-2xl border border-border bg-card p-4 flex items-center justify-between gap-3"
                    data-testid={`blocked-user-${blocked.username}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        username={blocked.username}
                        avatarUrl={blocked.profile?.avatarUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {blocked.profile?.displayName || blocked.username}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          @{blocked.username}
                        </p>
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onUnblockUser(blocked.id)}
                      className="rounded-xl"
                      data-testid={`unblock-user-${blocked.username}`}
                    >
                      Unblock
                    </Button>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "add" && (
            <div className="rounded-2xl border border-border bg-card p-6 max-w-xl">
              <h2 className="font-display text-lg font-semibold mb-1">
                Find by Exact Username
              </h2>
              <p className="text-xs text-muted-foreground mb-4">
                No directory or stranger list is exposed. Enter the exact Talko username to connect.
              </p>
              <ExactUsernameSearchBox
                currentUser={currentUser}
                onStartChat={onStartChat}
                onSocialUpdated={onSocialUpdated}
                autoFocus
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
