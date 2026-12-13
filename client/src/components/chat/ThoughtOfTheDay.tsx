import { useState } from "react";
import { Check, Copy, Share2, X, Leaf } from "lucide-react";
import {
  formatThoughtDate,
  getThoughtOfTheDay,
} from "@/lib/daily-thoughts";
import { useToast } from "@/hooks/use-toast";

interface ThoughtOfTheDayProps {
  variant?: "compact" | "featured";
  onShare?: (formattedQuote: string) => void;
  onDismiss?: () => void;
}

export function ThoughtOfTheDay({
  variant = "featured",
  onShare,
  onDismiss,
}: ThoughtOfTheDayProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const today = new Date();
  const thought = getThoughtOfTheDay(today);
  const dateLabel = formatThoughtDate(today);
  const shareText = thought.author
    ? `“${thought.text}” — ${thought.author}`
    : `“${thought.text}”`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      toast({ title: "Thought copied", description: "Ready to paste anywhere." });
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast({ variant: "destructive", title: "Could not access clipboard" });
    }
  };

  if (variant === "compact") {
    return (
      <div
        className="mx-2 mb-2 rounded-xl border border-border/80 bg-card/85 px-3 py-2.5 text-left transition-colors"
        data-testid="thought-sidebar-card"
      >
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-primary">
            <Leaf className="w-3 h-3" />
            <span>Daily Thought</span>
            <span className="text-muted-foreground/70">• {dateLabel}</span>
          </div>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
              title="Copy thought"
              aria-label="Copy daily thought"
            >
              {copied ? <Check className="w-3 h-3 text-primary" /> : <Copy className="w-3 h-3" />}
            </button>
            {onShare && (
              <button
                type="button"
                onClick={() => onShare(shareText)}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                title="Share to chat"
                aria-label="Share daily thought"
              >
                <Share2 className="w-3 h-3" />
              </button>
            )}
            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                title="Hide for today"
                aria-label="Dismiss daily thought"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <p className="font-editorial italic text-[13px] leading-snug text-foreground/90">
          “{thought.text}”
        </p>
        {thought.author && (
          <p className="text-[11px] text-muted-foreground mt-1">— {thought.author}</p>
        )}
      </div>
    );
  }

  return (
    <div
      className="relative max-w-lg mx-auto rounded-2xl border border-border/80 bg-card/90 px-6 py-5 text-center shadow-sm"
      data-testid="thought-featured-card"
    >
      <div className="flex items-center justify-between text-[11px] text-muted-foreground mb-2.5">
        <span className="inline-flex items-center gap-1.5 font-medium text-primary">
          <Leaf className="w-3.5 h-3.5" />
          Thought of the Day
        </span>
        <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-muted/70 text-muted-foreground">
          {dateLabel}
        </span>
      </div>

      <blockquote className="font-editorial italic text-lg sm:text-xl leading-relaxed text-foreground">
        “{thought.text}”
      </blockquote>

      {thought.author && (
        <p className="text-xs font-medium text-muted-foreground mt-2">— {thought.author}</p>
      )}

      <div className="flex items-center justify-center gap-2 mt-4 pt-3 border-t border-border/60">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
        {onShare && (
          <button
            type="button"
            onClick={() => onShare(shareText)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-primary hover:bg-primary/10 transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share to Saved
          </button>
        )}
      </div>
    </div>
  );
}
