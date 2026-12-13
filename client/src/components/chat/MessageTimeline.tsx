import { memo, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  Check,
  CheckCheck,
  Copy,
  FileText,
  Forward,
  MoreHorizontal,
  Pencil,
  Pin,
  Reply,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar } from "@/components/Avatar";
import { EmojiPicker } from "@/components/EmojiPicker";
import { VoicePlayer } from "@/components/VoicePlayer";
import { EmptyMessagesIllustration } from "@/components/brand/Illustrations";
import { getWallpaperLayerStyle } from "@/lib/wallpapers";
import { useToast } from "@/hooks/use-toast";
import type { AttachmentDTO, ConversationDTO, MessageDTO } from "@shared/types";
import { format, isSameDay, isToday, isYesterday } from "date-fns";

const QUICK_EMOJIS = ["👍", "❤️", "😂", "🌿"];
const VIRTUAL_WINDOW_STEP = 60;

interface MessageTimelineProps {
  conversation: ConversationDTO | null;
  messages: MessageDTO[];
  currentUserId: number;
  unreadDividerMessageId?: number | null;
  darkMode: boolean;
  wallpaperId: string;
  wallpaperCustomUrl: string | null;
  wallpaperOpacity: number;
  isLoading: boolean;
  isSearchMode: boolean;
  hasMoreOlder: boolean;
  loadingOlder: boolean;
  typingUsers: string[];
  messagesEndRef: React.RefObject<HTMLDivElement>;
  onLoadOlder: () => void;
  onReply: (msg: MessageDTO) => void;
  onForward: (msg: MessageDTO) => void;
  onEdit: (messageId: number, text: string) => void;
  onRequestDelete: (msg: MessageDTO) => void;
  onTogglePin: (messageId: number, pinned: boolean) => void;
  onToggleReaction: (messageId: number, emoji: string) => void;
  onOpenLightbox: (attachment: AttachmentDTO) => void;
}

function formatDateHeading(date: Date): string {
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";
  return format(date, "MMMM d, yyyy");
}

interface MessageRowProps {
  msg: MessageDTO;
  showDateSeparator: boolean;
  showUnreadDivider: boolean;
  groupedWithPrev: boolean;
  currentUserId: number;
  canPinMessages: boolean;
  canModerateOthers: boolean;
  onOpenContextMenu: (msg: MessageDTO, x: number, y: number) => void;
  onEdit: (messageId: number, text: string) => void;
  onToggleReaction: (messageId: number, emoji: string) => void;
  onReply: (msg: MessageDTO) => void;
  onOpenLightbox: (attachment: AttachmentDTO) => void;
}

const MessageRow = memo(function MessageRow({
  msg,
  showDateSeparator,
  showUnreadDivider,
  groupedWithPrev,
  currentUserId,
  onOpenContextMenu,
  onEdit,
  onToggleReaction,
  onReply,
  onOpenLightbox,
}: MessageRowProps) {
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(msg.text);
  const longPressRef = useRef<number | null>(null);

  useEffect(() => {
    const startEditListener = (ev: Event) => {
      const custom = ev as CustomEvent<{ messageId: number }>;
      if (custom.detail?.messageId === msg.id) {
        setEditDraft(msg.text);
        setEditing(true);
      }
    };
    window.addEventListener("talko:edit-message", startEditListener);
    return () => window.removeEventListener("talko:edit-message", startEditListener);
  }, [msg.id, msg.text]);

  const msgDate = new Date(msg.createdAt);
  const isOwn = msg.senderId === currentUserId;

  const renderReceipt = () => {
    if (!isOwn) return null;
    const otherReceipts = msg.receipts.filter((r) => r.userId !== currentUserId);
    const hasRead = otherReceipts.some((r) => r.status === "read");
    const hasDelivered = otherReceipts.some((r) => r.status === "delivered" || r.status === "read");

    if (hasRead) {
      return <CheckCheck className="w-3.5 h-3.5 text-primary" aria-label="Read" />;
    }
    if (hasDelivered) {
      return (
        <CheckCheck className="w-3.5 h-3.5 opacity-60" aria-label="Delivered" />
      );
    }
    return <Check className="w-3.5 h-3.5 opacity-55" aria-label="Sent" />;
  };

  return (
    <div>
      {showDateSeparator && (
        <div className="flex items-center justify-center my-4">
          <span className="px-3 py-1 rounded-full border border-border/80 bg-card/90 shadow-xs text-[11px] font-medium text-muted-foreground">
            {formatDateHeading(msgDate)}
          </span>
        </div>
      )}

      {showUnreadDivider && (
        <div className="flex items-center gap-3 my-3">
          <div className="flex-1 h-px bg-primary/35" />
          <span className="text-[11px] font-medium text-primary px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/25">
            Unread messages
          </span>
          <div className="flex-1 h-px bg-primary/35" />
        </div>
      )}

      <div
        className={`group flex gap-2.5 animate-message-enter ${
          isOwn ? "justify-end" : "justify-start"
        } ${groupedWithPrev ? "mt-0.5" : "mt-3"}`}
        data-testid={`message-${msg.id}`}
      >
        {!isOwn && (
          <div className="w-8 flex-shrink-0 flex items-end">
            {!groupedWithPrev && (
              <Avatar
                username={msg.sender.username}
                avatarUrl={msg.sender.profile?.avatarUrl}
                size="sm"
              />
            )}
          </div>
        )}

        <div className={`flex flex-col ${isOwn ? "items-end" : "items-start"} max-w-[82%] sm:max-w-[68%]`}>
          {!groupedWithPrev && !isOwn && (
            <span className="text-[11px] font-semibold text-muted-foreground mb-1 px-1">
              {msg.sender.profile?.displayName || msg.sender.username}
            </span>
          )}

          <div
            onContextMenu={(e) => {
              if (msg.deletedAt) return;
              e.preventDefault();
              onOpenContextMenu(msg, e.clientX, e.clientY);
            }}
            onTouchStart={(e) => {
              if (msg.deletedAt) return;
              const touch = e.touches[0];
              if (!touch) return;
              const cx = touch.clientX;
              const cy = touch.clientY;
              longPressRef.current = window.setTimeout(() => {
                onOpenContextMenu(msg, cx, cy);
              }, 460);
            }}
            onTouchEnd={() => {
              if (longPressRef.current) {
                clearTimeout(longPressRef.current);
                longPressRef.current = null;
              }
            }}
            onTouchMove={() => {
              if (longPressRef.current) {
                clearTimeout(longPressRef.current);
                longPressRef.current = null;
              }
            }}
            className={`relative px-3.5 py-2 rounded-2xl text-sm leading-relaxed space-y-1.5 shadow-[0_1px_2px_rgba(38,35,31,0.06)] select-text ${
              msg.deletedAt
                ? "bg-muted/80 text-muted-foreground italic border border-border/60"
                : isOwn
                  ? "rounded-br-sm border border-primary/15"
                  : "rounded-bl-sm border border-border/85"
            }`}
            style={
              msg.deletedAt
                ? undefined
                : {
                    backgroundColor: isOwn
                      ? "hsl(var(--bubble-own))"
                      : "hsl(var(--bubble-peer))",
                    color: isOwn
                      ? "hsl(var(--bubble-own-foreground))"
                      : "hsl(var(--bubble-peer-foreground))",
                  }
            }
          >
            {msg.forwardedFromUsername && (
              <p className="text-[11px] opacity-75 flex items-center gap-1">
                <Forward className="w-3 h-3" />
                Forwarded from {msg.forwardedFromUsername}
              </p>
            )}

            {msg.replyTo && (
              <div className="text-xs border-l-2 border-primary/60 pl-2.5 py-1 rounded-r bg-black/[0.045] dark:bg-white/[0.05]">
                <p className="font-semibold text-[11px] text-primary">
                  {msg.replyTo.senderUsername}
                </p>
                <p className="truncate opacity-80 max-w-[240px]">{msg.replyTo.text}</p>
              </div>
            )}

            {editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!editDraft.trim()) return;
                  onEdit(msg.id, editDraft.trim());
                  setEditing(false);
                }}
                className="flex items-center gap-1.5 min-w-[220px]"
              >
                <Input
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  className="h-8 text-xs bg-background text-foreground"
                  autoFocus
                />
                <Button type="submit" size="sm" variant="default" className="h-8 text-xs">
                  Save
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 text-xs"
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </Button>
              </form>
            ) : (
              <p className="whitespace-pre-wrap break-words">{msg.text}</p>
            )}

            {!msg.deletedAt && msg.attachments.length > 0 && (
              <div className="space-y-2 pt-0.5">
                {msg.attachments.map((att) => {
                  if (att.kind === "image") {
                    return (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => onOpenLightbox(att)}
                        className="block text-left overflow-hidden rounded-xl border border-black/10"
                      >
                        <img
                          src={att.url}
                          alt={att.fileName}
                          loading="lazy"
                          decoding="async"
                          className="max-h-60 object-cover hover:opacity-95 transition-opacity"
                        />
                      </button>
                    );
                  }
                  if (att.kind === "video") {
                    return (
                      <video
                        key={att.id}
                        src={att.url}
                        controls
                        preload="metadata"
                        className="max-h-60 rounded-xl w-full border border-black/10"
                      />
                    );
                  }
                  if (att.kind === "voice" || att.kind === "audio") {
                    return (
                      <VoicePlayer
                        key={att.id}
                        src={att.url}
                        durationMs={att.durationMs}
                        waveform={att.waveform}
                        isOwn={isOwn}
                      />
                    );
                  }
                  return (
                    <a
                      key={att.id}
                      href={att.url}
                      download={att.fileName}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl bg-black/[0.06] dark:bg-white/[0.08] hover:bg-black/10 text-xs transition-colors"
                    >
                      <FileText className="w-4 h-4 flex-shrink-0" />
                      <span className="truncate max-w-[180px]">{att.fileName}</span>
                      <span className="font-mono opacity-75 flex-shrink-0">
                        {Math.ceil(att.sizeBytes / 1024)} KB
                      </span>
                    </a>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-end gap-1.5 text-[10px] font-mono opacity-70 pt-0.5">
              {msg.isPinned && <Pin className="w-2.5 h-2.5 text-primary" />}
              {msg.editedAt && <span>edited</span>}
              <span>{format(msgDate, "h:mm a")}</span>
              {renderReceipt()}
            </div>
          </div>

          {!msg.deletedAt && (
            <div className="flex items-center flex-wrap gap-1 mt-1 px-0.5">
              {msg.reactions.map((r) => (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={() => onToggleReaction(msg.id, r.emoji)}
                  className={`text-[11px] px-2 py-0.5 rounded-full border transition-colors ${
                    r.userIds.includes(currentUserId)
                      ? "bg-primary/15 border-primary/45 text-foreground"
                      : "bg-card/90 border-border text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {r.emoji} {r.count}
                </button>
              ))}

              <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 bg-card/95 border border-border rounded-lg px-1 py-0.5 shadow-sm">
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className="text-xs hover:scale-110 px-1 transition-transform"
                    onClick={() => onToggleReaction(msg.id, emoji)}
                    title={`React ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
                <EmojiPicker
                  compact
                  title="More reactions"
                  onSelect={(emoji) => onToggleReaction(msg.id, emoji)}
                />
                <button
                  type="button"
                  className="p-1 text-muted-foreground hover:text-foreground"
                  onClick={() => onReply(msg)}
                  title="Reply"
                >
                  <Reply className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  className="p-1 text-muted-foreground hover:text-foreground"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    onOpenContextMenu(msg, rect.left, rect.bottom + 4);
                  }}
                  title="Message actions"
                  aria-label="More message actions"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

export function MessageTimeline({
  conversation,
  messages,
  currentUserId,
  unreadDividerMessageId,
  darkMode,
  wallpaperId,
  wallpaperCustomUrl,
  wallpaperOpacity,
  isLoading,
  isSearchMode,
  hasMoreOlder,
  loadingOlder,
  typingUsers,
  messagesEndRef,
  onLoadOlder,
  onReply,
  onForward,
  onEdit,
  onRequestDelete,
  onTogglePin,
  onToggleReaction,
  onOpenLightbox,
}: MessageTimelineProps) {
  const { toast } = useToast();
  const [renderedCount, setRenderedCount] = useState(VIRTUAL_WINDOW_STEP);
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    msg: MessageDTO;
    x: number;
    y: number;
  } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setRenderedCount(VIRTUAL_WINDOW_STEP);
    setShowJumpToBottom(false);
    setContextMenu(null);
  }, [conversation?.id]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [contextMenu]);

  const startIndex = Math.max(0, messages.length - renderedCount);
  const windowedMessages = messages.slice(startIndex);
  const hasHiddenInMemory = startIndex > 0;

  const canPinMessages =
    conversation?.type !== "group" ||
    conversation.myRole === "owner" ||
    conversation.myRole === "admin";

  const canModerateOthers =
    conversation?.type === "group" &&
    (conversation.myRole === "owner" || conversation.myRole === "admin");

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollTop < 120 && hasHiddenInMemory) {
      setRenderedCount((c) => c + VIRTUAL_WINDOW_STEP);
    }
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowJumpToBottom(distanceFromBottom > 240);
  };

  const wallpaperStyle = getWallpaperLayerStyle(
    wallpaperId,
    wallpaperCustomUrl,
    wallpaperOpacity,
    darkMode,
  );

  return (
    <div
      className="relative flex-1 min-h-0 overflow-hidden"
      style={{ backgroundColor: "hsl(var(--workspace-bg))" }}
    >
      {/* Wallpaper Illustration Layer */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={wallpaperStyle}
        aria-hidden="true"
      />

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="relative z-10 h-full overflow-y-auto px-3 sm:px-6 py-5"
      >
        <div className="max-w-3xl mx-auto space-y-2">
          {hasHiddenInMemory && (
            <div className="flex justify-center pb-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRenderedCount((c) => c + VIRTUAL_WINDOW_STEP)}
                className="text-xs rounded-full bg-card/90"
              >
                Show {Math.min(VIRTUAL_WINDOW_STEP, startIndex)} earlier loaded messages
              </Button>
            </div>
          )}

          {!isSearchMode && hasMoreOlder && !hasHiddenInMemory && (
            <div className="flex justify-center pb-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onLoadOlder}
                disabled={loadingOlder}
                className="text-xs rounded-full bg-card/90"
              >
                {loadingOlder ? "Loading older..." : "Load earlier messages"}
              </Button>
            </div>
          )}

          {isLoading ? (
            <div className="space-y-4 py-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className={`flex gap-3 animate-pulse ${i % 2 === 0 ? "justify-end" : "justify-start"}`}
                >
                  {i % 2 !== 0 && <div className="w-9 h-9 rounded-full bg-muted flex-shrink-0" />}
                  <div className="space-y-1.5 max-w-xs w-full">
                    <div className="h-3 bg-muted rounded w-20" />
                    <div className="h-12 bg-muted rounded-2xl w-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : windowedMessages.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <div className="inline-block rounded-2xl bg-card/85 backdrop-blur-sm border border-border/80 px-8 py-7 shadow-xs">
                <EmptyMessagesIllustration />
                <h3 className="font-display text-base font-semibold mt-3">
                  {isSearchMode ? "No matching messages" : "Quiet thread"}
                </h3>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto mt-1">
                  {isSearchMode
                    ? "Try searching with a different keyword."
                    : "Send a message, voice note, or attach a file to start the conversation."}
                </p>
              </div>
            </div>
          ) : (
            windowedMessages.map((msg, idx) => {
              const msgDate = new Date(msg.createdAt);
              const prevMsg = idx > 0 ? windowedMessages[idx - 1] : null;
              const prevDate = prevMsg ? new Date(prevMsg.createdAt) : null;
              const showDateSeparator = !prevDate || !isSameDay(msgDate, prevDate);
              const showUnreadDivider =
                Boolean(unreadDividerMessageId) && msg.id === unreadDividerMessageId;
              const groupedWithPrev =
                !showDateSeparator &&
                !showUnreadDivider &&
                prevMsg?.senderId === msg.senderId &&
                msgDate.getTime() - prevDate!.getTime() < 5 * 60 * 1000;

              return (
                <MessageRow
                  key={msg.id}
                  msg={msg}
                  showDateSeparator={showDateSeparator}
                  showUnreadDivider={showUnreadDivider}
                  groupedWithPrev={groupedWithPrev}
                  currentUserId={currentUserId}
                  canPinMessages={canPinMessages}
                  canModerateOthers={canModerateOthers}
                  onOpenContextMenu={(m, x, y) => {
                    const clampedX = Math.min(x, window.innerWidth - 210);
                    const clampedY = Math.min(y, window.innerHeight - 280);
                    setContextMenu({
                      msg: m,
                      x: Math.max(12, clampedX),
                      y: Math.max(12, clampedY),
                    });
                  }}
                  onEdit={onEdit}
                  onToggleReaction={onToggleReaction}
                  onReply={onReply}
                  onOpenLightbox={onOpenLightbox}
                />
              );
            })
          )}

          {typingUsers.length > 0 && (
            <div className="flex items-center gap-2 pt-2">
              <div className="px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-card border border-border inline-flex items-center gap-1.5 shadow-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-typing-dot-1" />
                <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-typing-dot-2" />
                <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-typing-dot-3" />
              </div>
              <span className="text-[11px] text-muted-foreground">
                {typingUsers.join(", ")} typing
              </span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Jump to Latest Button */}
      {showJumpToBottom && (
        <Button
          type="button"
          size="icon"
          variant="secondary"
          onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })}
          className="absolute bottom-4 right-5 z-20 h-10 w-10 rounded-full shadow-md border border-border bg-card hover:bg-muted"
          aria-label="Jump to latest message"
          title="Jump to latest message"
        >
          <ArrowDown className="w-4 h-4" />
        </Button>
      )}

      {/* Message Context Menu */}
      {contextMenu && (
        <div
          className="fixed z-50 w-48 rounded-xl border border-border bg-popover text-popover-foreground shadow-lg py-1.5 text-xs animate-menu-pop"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-border/70">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="text-sm hover:scale-115 transition-transform p-0.5"
                onClick={() => {
                  onToggleReaction(contextMenu.msg.id, emoji);
                  setContextMenu(null);
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
            onClick={() => {
              onReply(contextMenu.msg);
              setContextMenu(null);
            }}
          >
            <Reply className="w-3.5 h-3.5 text-muted-foreground" />
            Reply
          </button>
          <button
            type="button"
            className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
            onClick={() => {
              void navigator.clipboard.writeText(contextMenu.msg.text);
              toast({ title: "Copied message text" });
              setContextMenu(null);
            }}
          >
            <Copy className="w-3.5 h-3.5 text-muted-foreground" />
            Copy text
          </button>
          <button
            type="button"
            className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
            onClick={() => {
              onForward(contextMenu.msg);
              setContextMenu(null);
            }}
          >
            <Forward className="w-3.5 h-3.5 text-muted-foreground" />
            Forward
          </button>
          {canPinMessages && (
            <button
              type="button"
              className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
              onClick={() => {
                onTogglePin(contextMenu.msg.id, !contextMenu.msg.isPinned);
                setContextMenu(null);
              }}
            >
              <Pin className="w-3.5 h-3.5 text-muted-foreground" />
              {contextMenu.msg.isPinned ? "Unpin message" : "Pin message"}
            </button>
          )}
          {contextMenu.msg.senderId === currentUserId && (
            <button
              type="button"
              className="w-full px-3 py-2 text-left hover:bg-muted flex items-center gap-2.5"
              onClick={() => {
                window.dispatchEvent(
                  new CustomEvent("talko:edit-message", {
                    detail: { messageId: contextMenu.msg.id },
                  }),
                );
                setContextMenu(null);
              }}
            >
              <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
              Edit message
            </button>
          )}
          <div className="my-1 border-t border-border/70" />
          <button
            type="button"
            className="w-full px-3 py-2 text-left hover:bg-destructive/10 text-destructive flex items-center gap-2.5"
            onClick={() => {
              onRequestDelete(contextMenu.msg);
              setContextMenu(null);
            }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete...
          </button>
        </div>
      )}
    </div>
  );
}
