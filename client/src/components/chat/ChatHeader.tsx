import { useState, useEffect } from "react";
import {
  ArrowLeft,
  Bookmark,
  Hash,
  PanelRight,
  Phone,
  Search,
  Video,
  MoreVertical,
  Pin,
  BellOff,
  Archive,
  Eraser,
  Trash2,
  UserMinus,
  Ban,
  ShieldCheck,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/Avatar";
import type { CallMediaKind, ConversationDTO, PublicUser } from "@shared/types";
import { formatDistanceToNow } from "date-fns";

interface ChatHeaderProps {
  conversation: ConversationDTO | null;
  peer: PublicUser | null;
  peerOnline: boolean;
  isPeerBlocked: boolean;
  onlineCount: number;
  typingUsers: string[];
  searchOpen: boolean;
  inspectorOpen: boolean;
  onBackMobile: () => void;
  onToggleSearch: () => void;
  onToggleInspector: () => void;
  onStartCall: (mediaKind: CallMediaKind) => void;
  onUpdatePrefs: (prefs: { isPinned?: boolean; isArchived?: boolean; mutedUntil?: string | null }) => void;
  onViewProfile: () => void;
  onRequestClearHistory: () => void;
  onRequestDeleteConversation: () => void;
  onRequestRemoveContact: () => void;
  onToggleBlock: (userId: number, block: boolean) => void;
}

export function ChatHeader({
  conversation,
  peer,
  peerOnline,
  isPeerBlocked,
  onlineCount,
  typingUsers,
  searchOpen,
  inspectorOpen,
  onBackMobile,
  onToggleSearch,
  onToggleInspector,
  onStartCall,
  onUpdatePrefs,
  onViewProfile,
  onRequestClearHistory,
  onRequestDeleteConversation,
  onRequestRemoveContact,
  onToggleBlock,
}: ChatHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [menuOpen]);

  if (!conversation) {
    return (
      <header className="h-16 border-b border-border px-6 flex items-center bg-card/75 backdrop-blur-sm">
        <h1 className="font-display text-lg font-semibold">Talko</h1>
      </header>
    );
  }

  const isMuted =
    Boolean(conversation.mutedUntil) && new Date(conversation.mutedUntil!).getTime() > Date.now();

  const title =
    conversation.type === "saved"
      ? "Saved Messages"
      : conversation.type === "group"
        ? conversation.name || "Group Channel"
        : peer?.profile?.displayName || peer?.username || "Direct Message";

  const canMessage = conversation.canMessage !== false;

  const subtitle =
    typingUsers.length > 0
      ? `${typingUsers.join(", ")} ${typingUsers.length === 1 ? "is" : "are"} typing...`
      : conversation.type === "saved"
        ? "Personal notes & bookmarks"
        : conversation.type === "group"
          ? `${onlineCount} online · ${conversation.members.length} members`
          : conversation.relationshipStatus && conversation.relationshipStatus !== "friends"
            ? conversation.relationshipStatus === "blocked"
              ? "Blocked"
              : "Historical chat (not friends)"
            : peerOnline
              ? peer?.profile?.statusText || "Online"
              : peer?.profile?.lastSeenAt
                ? `Last seen ${formatDistanceToNow(new Date(peer.profile.lastSeenAt), { addSuffix: true })}`
                : "Offline";

  return (
    <header className="relative z-20 h-16 border-b border-border px-3 sm:px-5 flex items-center justify-between gap-2 bg-card/85 backdrop-blur-sm flex-shrink-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="md:hidden h-9 w-9 flex-shrink-0"
          onClick={onBackMobile}
          aria-label="Back to conversations"
        >
          <ArrowLeft className="w-4 h-4" />
        </Button>

        <button
          type="button"
          onClick={onViewProfile}
          className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-90 transition-opacity"
        >
          {conversation.type === "saved" ? (
            <div className="w-10 h-10 rounded-full bg-primary/15 text-primary flex items-center justify-center flex-shrink-0 border border-primary/20">
              <Bookmark className="w-4 h-4" />
            </div>
          ) : conversation.type === "group" && !conversation.avatarUrl ? (
            <div className="w-10 h-10 rounded-full bg-secondary border border-border flex items-center justify-center flex-shrink-0">
              <Hash className="w-4 h-4 text-primary" />
            </div>
          ) : (
            <Avatar
              username={peer?.username ?? title}
              avatarUrl={conversation.type === "group" ? conversation.avatarUrl : peer?.profile?.avatarUrl}
              size="md"
              online={conversation.type === "private" ? peerOnline : undefined}
            />
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-sm sm:text-base font-bold truncate">{title}</h1>
              {conversation.type === "group" && (
                <Badge variant="secondary" className="text-[10px] h-4 px-1.5 font-medium">
                  {conversation.myRole}
                </Badge>
              )}
            </div>
            <p
              className={`text-xs truncate ${
                typingUsers.length > 0 ? "text-primary font-medium" : "text-muted-foreground"
              }`}
            >
              {subtitle}
            </p>
          </div>
        </button>
      </div>

      <div className="flex items-center gap-1 flex-shrink-0">
        {conversation.type === "private" && peer && canMessage && !isPeerBlocked && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9"
              onClick={() => onStartCall("audio")}
              title="Audio call"
              data-testid="button-audio-call"
            >
              <Phone className="w-4 h-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9"
              onClick={() => onStartCall("video")}
              title="Video call"
              data-testid="button-video-call"
            >
              <Video className="w-4 h-4" />
            </Button>
          </>
        )}

        <Button
          type="button"
          variant={searchOpen ? "secondary" : "ghost"}
          size="icon"
          className="h-9 w-9"
          onClick={onToggleSearch}
          title="Search messages"
          data-testid="button-conv-search"
        >
          <Search className="w-4 h-4" />
        </Button>

        <Button
          type="button"
          variant={inspectorOpen ? "secondary" : "ghost"}
          size="icon"
          className="h-9 w-9"
          onClick={onToggleInspector}
          title="Conversation info & media"
          data-testid="button-toggle-inspector"
        >
          <PanelRight className="w-4 h-4" />
        </Button>

        <div className="relative">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-9 w-9"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((o) => !o);
            }}
            aria-label="Conversation actions"
            data-testid="button-header-menu"
          >
            <MoreVertical className="w-4 h-4" />
          </Button>

          {menuOpen && (
            <div
              className="absolute right-0 top-11 w-52 rounded-xl border border-border bg-popover text-popover-foreground shadow-lg py-1.5 text-xs animate-menu-pop"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
                onClick={() => {
                  onViewProfile();
                  setMenuOpen(false);
                }}
              >
                <User className="w-3.5 h-3.5 text-muted-foreground" />
                {conversation.type === "private" ? "View profile" : "Conversation info"}
              </button>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
                onClick={() => {
                  onUpdatePrefs({ isPinned: !conversation.isPinned });
                  setMenuOpen(false);
                }}
              >
                <Pin className="w-3.5 h-3.5 text-muted-foreground" />
                {conversation.isPinned ? "Unpin conversation" : "Pin conversation"}
              </button>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
                onClick={() => {
                  onUpdatePrefs({
                    mutedUntil: isMuted
                      ? null
                      : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
                  });
                  setMenuOpen(false);
                }}
              >
                <BellOff className="w-3.5 h-3.5 text-muted-foreground" />
                {isMuted ? "Unmute" : "Mute for 24h"}
              </button>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
                onClick={() => {
                  onUpdatePrefs({ isArchived: !conversation.isArchived });
                  setMenuOpen(false);
                }}
              >
                <Archive className="w-3.5 h-3.5 text-muted-foreground" />
                {conversation.isArchived ? "Unarchive" : "Archive conversation"}
              </button>

              <div className="my-1 border-t border-border/70" />

              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
                onClick={() => {
                  onRequestClearHistory();
                  setMenuOpen(false);
                }}
              >
                <Eraser className="w-3.5 h-3.5 text-muted-foreground" />
                Clear history for me
              </button>

              {conversation.type === "private" && peer && (
                <>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
                    onClick={() => {
                      onRequestRemoveContact();
                      setMenuOpen(false);
                    }}
                  >
                    <UserMinus className="w-3.5 h-3.5 text-muted-foreground" />
                    Remove friend
                  </button>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
                    onClick={() => {
                      onToggleBlock(peer.id, !isPeerBlocked);
                      setMenuOpen(false);
                    }}
                  >
                    {isPeerBlocked ? (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                        Unblock user
                      </>
                    ) : (
                      <>
                        <Ban className="w-3.5 h-3.5 text-destructive" />
                        <span className="text-destructive">Block user</span>
                      </>
                    )}
                  </button>
                </>
              )}

              {!conversation.isDefault && (
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left hover:bg-destructive/10 text-destructive flex items-center gap-2.5"
                  onClick={() => {
                    onRequestDeleteConversation();
                    setMenuOpen(false);
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {conversation.type === "group" ? "Leave & remove" : "Delete from my list"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
