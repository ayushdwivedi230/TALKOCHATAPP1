import { useState } from "react";
import { Send, CheckCheck, Hash, ShieldCheck, Play, Pause } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { getWallpaperLayerStyle } from "@/lib/wallpapers";

interface PreviewMessage {
  id: number;
  sender: string;
  time: string;
  text: string;
  own?: boolean;
  voice?: boolean;
  reactions: { emoji: string; count: number; reacted?: boolean }[];
}

const CHANNELS: Record<string, { title: string; subtitle: string; messages: PreviewMessage[] }> = {
  design: {
    title: "studio-notes",
    subtitle: "4 online • Botanical Ivory",
    messages: [
      {
        id: 1,
        sender: "Elena Vance",
        time: "10:14 AM",
        text: "Switched the chat canvas to botanical sprigs on warm ivory—reads like fine paper.",
        reactions: [{ emoji: "🌿", count: 3, reacted: true }],
      },
      {
        id: 2,
        sender: "Marcus Chen",
        time: "10:16 AM",
        text: "Voice note • 0:18",
        voice: true,
        reactions: [{ emoji: "👍", count: 2 }],
      },
      {
        id: 3,
        sender: "You",
        time: "10:18 AM",
        text: "Thought of the Day and per-message delete options feel so much calmer now.",
        own: true,
        reactions: [{ emoji: "❤️", count: 4 }],
      },
    ],
  },
  alex: {
    title: "Alex Rivera",
    subtitle: "Online • Direct Message",
    messages: [
      {
        id: 10,
        sender: "Alex Rivera",
        time: "09:42 AM",
        text: "Did your thread recover cleanly after toggling airplane mode?",
        reactions: [],
      },
      {
        id: 11,
        sender: "You",
        time: "09:43 AM",
        text: "Every message came straight back in order—zero duplicates.",
        own: true,
        reactions: [{ emoji: "👍", count: 1, reacted: true }],
      },
    ],
  },
};

export function InteractivePreview({ dark = false }: { dark?: boolean }) {
  const [activeKey, setActiveKey] = useState<"design" | "alex">("design");
  const [threads, setThreads] = useState(CHANNELS);
  const [draft, setDraft] = useState("");
  const [playingVoice, setPlayingVoice] = useState(false);

  const current = threads[activeKey];
  const wallpaperStyle = getWallpaperLayerStyle("botanical-ivory", null, 85, dark);

  const toggleReaction = (msgId: number, emoji: string) => {
    setThreads((prev) => {
      const channel = prev[activeKey];
      return {
        ...prev,
        [activeKey]: {
          ...channel,
          messages: channel.messages.map((m) => {
            if (m.id !== msgId) return m;
            const existing = m.reactions.find((r) => r.emoji === emoji);
            if (!existing) {
              return { ...m, reactions: [...m.reactions, { emoji, count: 1, reacted: true }] };
            }
            return {
              ...m,
              reactions: m.reactions.map((r) =>
                r.emoji === emoji
                  ? { ...r, reacted: !r.reacted, count: r.reacted ? r.count - 1 : r.count + 1 }
                  : r,
              ),
            };
          }),
        },
      };
    });
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const text = draft.trim();
    setDraft("");
    setThreads((prev) => ({
      ...prev,
      [activeKey]: {
        ...prev[activeKey],
        messages: [
          ...prev[activeKey].messages,
          {
            id: Date.now(),
            sender: "You",
            time: "Just now",
            text,
            own: true,
            reactions: [],
          },
        ],
      },
    }));
  };

  return (
    <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden text-left">
      <div className="h-10 border-b border-border bg-sidebar px-4 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-destructive/65" />
          <span className="w-2.5 h-2.5 rounded-full bg-chart-3/70" />
          <span className="w-2.5 h-2.5 rounded-full bg-chart-2/75" />
        </div>
        <span className="text-[11px] font-mono text-muted-foreground flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-primary" />
          talko.app — workspace preview
        </span>
        <span className="text-[11px] font-mono text-primary">● live</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] min-h-[340px]">
        <div className="border-b md:border-b-0 md:border-r border-border bg-sidebar/75 p-3 space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2 pb-1">
            Conversations
          </p>
          <button
            type="button"
            onClick={() => setActiveKey("design")}
            className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors ${
              activeKey === "design"
                ? "bg-primary/15 text-foreground font-semibold"
                : "text-muted-foreground hover:bg-muted/60"
            }`}
          >
            <Hash className="w-3.5 h-3.5 text-primary" />
            <span className="truncate">studio-notes</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveKey("alex")}
            className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors ${
              activeKey === "alex"
                ? "bg-primary/15 text-foreground font-semibold"
                : "text-muted-foreground hover:bg-muted/60"
            }`}
          >
            <Avatar username="Alex" size="sm" online />
            <span className="truncate">Alex Rivera</span>
          </button>
        </div>

        <div
          className="relative flex flex-col justify-between overflow-hidden"
          style={{ backgroundColor: "hsl(var(--workspace-bg))" }}
        >
          <div
            className="pointer-events-none absolute inset-0"
            style={wallpaperStyle}
            aria-hidden="true"
          />

          <div className="relative z-10 px-4 py-2.5 border-b border-border bg-card/85 backdrop-blur-sm flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold">{current.title}</p>
              <p className="text-[11px] text-muted-foreground">{current.subtitle}</p>
            </div>
          </div>

          <div className="relative z-10 p-4 space-y-3 max-h-[240px] overflow-y-auto">
            {current.messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.own ? "items-end" : "items-start"} animate-message-enter`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {m.sender}
                  </span>
                  <span className="text-[10px] font-mono text-muted-foreground/75">{m.time}</span>
                </div>
                <div
                  className={`px-3.5 py-2 rounded-2xl max-w-[85%] text-xs sm:text-sm border shadow-2xs ${
                    m.own ? "rounded-br-sm border-primary/15" : "rounded-bl-sm border-border/85"
                  }`}
                  style={{
                    backgroundColor: m.own
                      ? "hsl(var(--bubble-own))"
                      : "hsl(var(--bubble-peer))",
                    color: m.own
                      ? "hsl(var(--bubble-own-foreground))"
                      : "hsl(var(--bubble-peer-foreground))",
                  }}
                >
                  {m.voice ? (
                    <div className="flex items-center gap-2.5 py-0.5">
                      <button
                        type="button"
                        onClick={() => setPlayingVoice((v) => !v)}
                        className="w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center"
                        aria-label="Toggle sample voice playback"
                      >
                        {playingVoice ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                      </button>
                      <div className="flex items-center gap-0.5 h-5">
                        {[0.3, 0.7, 0.5, 0.95, 0.6, 0.85, 0.4, 0.75, 0.5, 0.8, 0.45, 0.6].map(
                          (h, idx) => (
                            <span
                              key={idx}
                              className={`w-1 rounded-full ${
                                playingVoice && idx < 6 ? "bg-primary" : "bg-muted-foreground/45"
                              }`}
                              style={{ height: `${h * 100}%` }}
                            />
                          ),
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-muted-foreground">0:18</span>
                    </div>
                  ) : (
                    <p>{m.text}</p>
                  )}
                  {m.own && (
                    <div className="flex justify-end mt-1">
                      <CheckCheck className="w-3.5 h-3.5 text-primary" />
                    </div>
                  )}
                </div>
                {m.reactions.length > 0 && (
                  <div className="flex gap-1 mt-1">
                    {m.reactions.map((r) => (
                      <button
                        key={r.emoji}
                        type="button"
                        onClick={() => toggleReaction(m.id, r.emoji)}
                        className={`text-[11px] px-2 py-0.5 rounded-full border transition-colors ${
                          r.reacted
                            ? "bg-primary/15 border-primary/45 text-foreground"
                            : "bg-card border-border hover:bg-muted"
                        }`}
                      >
                        {r.emoji} {r.count}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={handleSend}
            className="relative z-10 p-2.5 border-t border-border bg-card/85 flex gap-2"
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Try typing a preview message..."
              className="flex-1 bg-background border border-border rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-medium inline-flex items-center gap-1 hover:opacity-90"
            >
              <Send className="w-3.5 h-3.5" />
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
