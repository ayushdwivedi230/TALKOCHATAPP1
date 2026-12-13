import { useState } from "react";
import { Smile } from "lucide-react";
import { Button } from "@/components/ui/button";

const EMOJI_CATEGORIES: Record<string, string[]> = {
  "Frequent": ["👍", "❤️", "😂", "🔥", "🎉", "🙏", "👏", "💯", "😮", "😢", "😡", "🚀"],
  "Smileys": ["😀", "😄", "😁", "😅", "🤣", "😊", "😇", "😉", "😍", "🥰", "😎", "🤔", "😴", "🤯"],
  "Hands & Symbols": ["👋", "👌", "✌️", "🤝", "💪", "✅", "❌", "⭐", "⚡", "💡", "📌", "🔔"],
};

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  title?: string;
  compact?: boolean;
}

export function EmojiPicker({ onSelect, title = "Pick an emoji", compact = false }: EmojiPickerProps) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<string>("Frequent");

  return (
    <div className="relative inline-block">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={compact ? "h-7 w-7" : "h-9 w-9"}
        onClick={() => setOpen((v) => !v)}
        title={title}
        data-testid="button-emoji-picker"
      >
        <Smile className={compact ? "w-4 h-4" : "w-5 h-5"} />
      </Button>

      {open && (
        <div className="absolute bottom-full right-0 mb-2 w-64 rounded-lg border border-border bg-popover text-popover-foreground shadow-lg p-2 z-50">
          <div className="flex gap-1 border-b border-border pb-1.5 mb-2 overflow-x-auto">
            {Object.keys(EMOJI_CATEGORIES).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`text-xs px-2 py-1 rounded ${
                  category === cat ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-6 gap-1">
            {EMOJI_CATEGORIES[category].map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="h-8 w-8 rounded hover:bg-muted flex items-center justify-center text-lg"
                onClick={() => {
                  onSelect(emoji);
                  setOpen(false);
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
