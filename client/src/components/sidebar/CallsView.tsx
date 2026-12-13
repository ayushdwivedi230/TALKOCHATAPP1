import { useQuery } from "@tanstack/react-query";
import { Phone, PhoneIncoming, PhoneOutgoing, PhoneMissed, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/Avatar";
import type { CallLogDTO, CallMediaKind, PublicUser } from "@shared/types";
import { formatDistanceToNow } from "date-fns";

interface CallsViewProps {
  onCallUser: (conversationId: number, peer: PublicUser, mediaKind: CallMediaKind) => void;
}

export function CallsView({ onCallUser }: CallsViewProps) {
  const { data, isLoading } = useQuery<{ calls: CallLogDTO[] }>({
    queryKey: ["/api/rtc/calls"],
  });

  const calls = data?.calls ?? [];

  const formatDuration = (sec: number | null) => {
    if (!sec) return "";
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-background">
      <header className="h-16 border-b border-border px-6 flex items-center justify-between bg-card/50">
        <div>
          <h1 className="font-display text-lg font-bold">Call History</h1>
          <p className="text-xs text-muted-foreground">
            Recent WebRTC 1:1 audio and video sessions
          </p>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-3xl mx-auto">
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 rounded-xl bg-card border border-border animate-pulse" />
              ))}
            </div>
          ) : calls.length === 0 ? (
            <div className="border border-border rounded-xl bg-card p-12 text-center space-y-2">
              <Phone className="w-8 h-8 text-muted-foreground mx-auto" />
              <h3 className="font-display font-semibold">No calls yet</h3>
              <p className="text-sm text-muted-foreground">
                Place an audio or video call from any direct conversation to see call logs here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border border border-border rounded-xl bg-card overflow-hidden">
              {calls.map((c) => {
                const isMissedOrRejected = c.status === "missed" || c.status === "rejected";
                return (
                  <div
                    key={c.id}
                    className="p-4 flex items-center justify-between gap-4 hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Avatar
                        username={c.peer.username}
                        avatarUrl={c.peer.profile?.avatarUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {c.peer.profile?.displayName || c.peer.username}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          {isMissedOrRejected ? (
                            <PhoneMissed className="w-3.5 h-3.5 text-destructive" />
                          ) : c.direction === "incoming" ? (
                            <PhoneIncoming className="w-3.5 h-3.5 text-chart-2" />
                          ) : (
                            <PhoneOutgoing className="w-3.5 h-3.5 text-primary" />
                          )}
                          <span className="capitalize">
                            {c.direction} {c.mediaKind} • {c.status}
                          </span>
                          {c.durationSeconds ? (
                            <span className="font-mono">({formatDuration(c.durationSeconds)})</span>
                          ) : null}
                          <span>• {formatDistanceToNow(new Date(c.startedAt), { addSuffix: true })}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => onCallUser(c.conversationId, c.peer, "audio")}
                        title="Audio call"
                      >
                        <Phone className="w-4 h-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => onCallUser(c.conversationId, c.peer, "video")}
                        title="Video call"
                      >
                        <Video className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
