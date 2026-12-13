import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  Ban,
  Bell,
  BellOff,
  Bookmark,
  Eraser,
  FileText,
  Hash,
  Pin,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserMinus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/Avatar";
import { VoicePlayer } from "@/components/VoicePlayer";
import type { AttachmentDTO, ConversationDTO, MessageDTO, PublicUser } from "@shared/types";

interface ContextInspectorPanelProps {
  open: boolean;
  conversation: ConversationDTO | null;
  peer: PublicUser | null;
  peerOnline: boolean;
  isPeerBlocked: boolean;
  onClose: () => void;
  onUpdatePrefs: (prefs: {
    isPinned?: boolean;
    isArchived?: boolean;
    mutedUntil?: string | null;
  }) => void;
  onToggleBlock: (userId: number, block: boolean) => void;
  onOpenGroupManage: () => void;
  onUnpinMessage: (messageId: number) => void;
  onOpenLightbox: (att: AttachmentDTO) => void;
  onRequestClearHistory: () => void;
  onRequestDeleteConversation: () => void;
  onRequestRemoveContact: () => void;
}

export function ContextInspectorPanel({
  open,
  conversation,
  peer,
  peerOnline,
  isPeerBlocked,
  onClose,
  onUpdatePrefs,
  onToggleBlock,
  onOpenGroupManage,
  onUnpinMessage,
  onOpenLightbox,
  onRequestClearHistory,
  onRequestDeleteConversation,
  onRequestRemoveContact,
}: ContextInspectorPanelProps) {
  const [tab, setTab] = useState<"info" | "media" | "pinned">("info");

  const { data: mediaData } = useQuery<{ media: AttachmentDTO[] }>({
    queryKey: ["/api/conversations", String(conversation?.id), "media"],
    enabled: open && Boolean(conversation?.id) && tab === "media",
  });

  const { data: pinnedData } = useQuery<{ messages: MessageDTO[] }>({
    queryKey: ["/api/conversations", String(conversation?.id), "messages", "pinned"],
    enabled: open && Boolean(conversation?.id) && tab === "pinned",
  });

  if (!open || !conversation) return null;

  const isMuted =
    Boolean(conversation.mutedUntil) && new Date(conversation.mutedUntil!).getTime() > Date.now();
  const title =
    conversation.type === "saved"
      ? "Saved Messages"
      : conversation.type === "group"
        ? conversation.name || "Group Channel"
        : peer?.profile?.displayName || peer?.username || "Direct Message";

  const mediaList = mediaData?.media ?? [];
  const visualMedia = mediaList.filter((m) => m.kind === "image" || m.kind === "video");
  const fileMedia = mediaList.filter((m) => m.kind === "document");
  const voiceMedia = mediaList.filter((m) => m.kind === "voice" || m.kind === "audio");

  return (
    <aside
      className="fixed inset-y-0 right-0 z-30 w-80 lg:static lg:z-auto border-l border-border flex flex-col h-full flex-shrink-0 shadow-xl lg:shadow-none"
      style={{ backgroundColor: "hsl(var(--panel-bg))" }}
      aria-label="Conversation details"
    >
      <div className="h-16 px-4 border-b border-border flex items-center justify-between flex-shrink-0">
        <span className="font-display text-sm font-bold">Details</span>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      {/* Tabs */}
      <div className="px-3 py-2 border-b border-border flex gap-1 flex-shrink-0">
        {(["info", "media", "pinned"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`flex-1 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
              tab === t
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {tab === "info" && (
          <>
            <div className="flex flex-col items-center text-center space-y-2 py-2">
              {conversation.type === "saved" ? (
                <div className="w-14 h-14 rounded-full bg-primary/15 text-primary flex items-center justify-center border border-primary/20">
                  <Bookmark className="w-6 h-6" />
                </div>
              ) : conversation.type === "group" && !conversation.avatarUrl ? (
                <div className="w-14 h-14 rounded-full bg-secondary border border-border flex items-center justify-center">
                  <Hash className="w-6 h-6 text-primary" />
                </div>
              ) : (
                <Avatar
                  username={peer?.username ?? title}
                  avatarUrl={
                    conversation.type === "group" ? conversation.avatarUrl : peer?.profile?.avatarUrl
                  }
                  size="lg"
                  online={conversation.type === "private" ? peerOnline : undefined}
                />
              )}

              <div>
                <h3 className="font-display text-base font-bold">{title}</h3>
                {peer && (
                  <p className="text-xs font-mono text-muted-foreground">@{peer.username}</p>
                )}
                {peer?.profile?.statusText && (
                  <p className="text-xs text-primary mt-0.5">{peer.profile.statusText}</p>
                )}
              </div>

              {(conversation.description || peer?.profile?.bio) && (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {conversation.type === "group" ? conversation.description : peer?.profile?.bio}
                </p>
              )}
            </div>

            {/* Conversation Controls */}
            <div className="space-y-1 border-t border-border pt-4">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start gap-2.5 text-xs"
                onClick={() => onUpdatePrefs({ isPinned: !conversation.isPinned })}
              >
                <Pin className={`w-4 h-4 ${conversation.isPinned ? "text-primary" : ""}`} />
                {conversation.isPinned ? "Unpin conversation" : "Pin conversation"}
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start gap-2.5 text-xs"
                onClick={() =>
                  onUpdatePrefs({
                    mutedUntil: isMuted
                      ? null
                      : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
                  })
                }
              >
                {isMuted ? (
                  <BellOff className="w-4 h-4 text-destructive" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
                {isMuted ? "Unmute notifications" : "Mute notifications (24h)"}
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start gap-2.5 text-xs"
                onClick={() => onUpdatePrefs({ isArchived: !conversation.isArchived })}
              >
                <Archive className="w-4 h-4" />
                {conversation.isArchived ? "Unarchive conversation" : "Archive conversation"}
              </Button>

              {conversation.type === "group" && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start gap-2.5 text-xs"
                  onClick={onOpenGroupManage}
                  data-testid="button-group-settings"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  Group Settings &amp; Members
                </Button>
              )}

              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start gap-2.5 text-xs"
                onClick={onRequestClearHistory}
              >
                <Eraser className="w-4 h-4" />
                Clear history for me
              </Button>

              {conversation.type === "private" && peer && (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start gap-2.5 text-xs"
                    onClick={onRequestRemoveContact}
                  >
                    <UserMinus className="w-4 h-4" />
                    Remove friend
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start gap-2.5 text-xs text-destructive hover:text-destructive"
                    onClick={() => onToggleBlock(peer.id, !isPeerBlocked)}
                  >
                    {isPeerBlocked ? (
                      <>
                        <ShieldCheck className="w-4 h-4 text-primary" />
                        <span className="text-primary">Unblock user</span>
                      </>
                    ) : (
                      <>
                        <Ban className="w-4 h-4" />
                        Block user
                      </>
                    )}
                  </Button>
                </>
              )}

              {!conversation.isDefault && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start gap-2.5 text-xs text-destructive hover:text-destructive"
                  onClick={onRequestDeleteConversation}
                >
                  <Trash2 className="w-4 h-4" />
                  {conversation.type === "group" ? "Leave & remove" : "Delete from my list"}
                </Button>
              )}
            </div>

            {/* Members Preview for Groups */}
            {conversation.type === "group" && (
              <div className="space-y-2 border-t border-border pt-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Members ({conversation.members.length})
                </p>
                <div className="space-y-1.5">
                  {conversation.members.slice(0, 12).map((m) => (
                    <div key={m.id} className="flex items-center justify-between text-xs py-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar
                          username={m.user.username}
                          avatarUrl={m.user.profile?.avatarUrl}
                          size="sm"
                        />
                        <span className="truncate">{m.user.username}</span>
                      </div>
                      <Badge variant="outline" className="text-[10px]">
                        {m.role}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {tab === "media" && (
          <div className="space-y-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Photos &amp; Videos ({visualMedia.length})
              </p>
              {visualMedia.length === 0 ? (
                <p className="text-xs text-muted-foreground">No shared media yet.</p>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {visualMedia.map((att) => (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => onOpenLightbox(att)}
                      className="aspect-square rounded-lg overflow-hidden border border-border bg-muted hover:opacity-90"
                    >
                      {att.kind === "video" ? (
                        <video src={att.url} className="w-full h-full object-cover" />
                      ) : (
                        <img
                          src={att.url}
                          alt={att.fileName}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Voice Notes ({voiceMedia.length})
              </p>
              {voiceMedia.length === 0 ? (
                <p className="text-xs text-muted-foreground">No voice notes.</p>
              ) : (
                <div className="space-y-2">
                  {voiceMedia.map((att) => (
                    <div key={att.id} className="p-2 rounded-lg border border-border bg-card">
                      <VoicePlayer
                        src={att.url}
                        durationMs={att.durationMs}
                        waveform={att.waveform}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Documents ({fileMedia.length})
              </p>
              {fileMedia.length === 0 ? (
                <p className="text-xs text-muted-foreground">No shared documents.</p>
              ) : (
                <div className="space-y-1.5">
                  {fileMedia.map((att) => (
                    <a
                      key={att.id}
                      href={att.url}
                      download={att.fileName}
                      className="flex items-center gap-2 p-2 rounded-lg border border-border bg-card hover:bg-muted/50 text-xs"
                    >
                      <FileText className="w-4 h-4 text-primary flex-shrink-0" />
                      <span className="truncate flex-1">{att.fileName}</span>
                      <span className="font-mono text-muted-foreground">
                        {Math.ceil(att.sizeBytes / 1024)}KB
                      </span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "pinned" && (
          <div className="space-y-2">
            {(pinnedData?.messages ?? []).length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">
                No pinned messages in this conversation.
              </p>
            ) : (
              pinnedData?.messages.map((pm) => (
                <div
                  key={pm.id}
                  className="p-3 rounded-xl border border-border bg-card space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{pm.sender.username}</span>
                    <button
                      type="button"
                      onClick={() => onUnpinMessage(pm.id)}
                      className="text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      Unpin
                    </button>
                  </div>
                  <p className="text-muted-foreground leading-relaxed">{pm.text}</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
