import { useRef } from "react";
import { Paperclip, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmojiPicker } from "@/components/EmojiPicker";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import type { MessageDTO, StagedUploadDTO } from "@shared/types";

interface MessageComposerProps {
  disabled: boolean;
  isBlocked: boolean;
  readOnlyReason?: string | null;
  isSending: boolean;
  value: string;
  replyingTo: MessageDTO | null;
  stagedUploads: StagedUploadDTO[];
  uploadProgress: number | null;
  onChangeValue: (val: string) => void;
  onCancelReply: () => void;
  onRemoveUpload: (uploadId: string) => void;
  onFilesSelected: (files: FileList) => void;
  onVoiceReady: (upload: StagedUploadDTO) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function MessageComposer({
  disabled,
  isBlocked,
  readOnlyReason,
  isSending,
  value,
  replyingTo,
  stagedUploads,
  uploadProgress,
  onChangeValue,
  onCancelReply,
  onRemoveUpload,
  onFilesSelected,
  onVoiceReady,
  onSubmit,
}: MessageComposerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const locked = disabled || isBlocked || Boolean(readOnlyReason);

  return (
    <div className="border-t border-border px-3 sm:px-6 py-3 bg-card/90 backdrop-blur-sm space-y-2 flex-shrink-0">
      {locked && (
        <div
          className="max-w-3xl mx-auto rounded-xl border border-border bg-muted/70 px-3.5 py-2 text-xs text-muted-foreground text-center"
          data-testid="composer-readonly-banner"
        >
          {readOnlyReason ||
            (isBlocked
              ? "Messaging is disabled while this user is blocked."
              : "You must be accepted friends to send private messages.")}
        </div>
      )}
      {replyingTo && (
        <div className="max-w-3xl mx-auto flex items-center justify-between px-3 py-1.5 rounded-xl bg-muted/85 border border-border text-xs">
          <div className="min-w-0">
            <span className="font-semibold text-primary">
              Replying to {replyingTo.sender.username}:{" "}
            </span>
            <span className="text-muted-foreground truncate">{replyingTo.text}</span>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            className="text-muted-foreground hover:text-foreground ml-2"
            aria-label="Cancel reply"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {(stagedUploads.length > 0 || uploadProgress !== null) && (
        <div className="max-w-3xl mx-auto flex flex-wrap items-center gap-2">
          {stagedUploads.map((u) => (
            <div
              key={u.uploadId}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted text-xs border border-border"
            >
              <span className="truncate max-w-[160px]">{u.fileName}</span>
              <button
                type="button"
                onClick={() => onRemoveUpload(u.uploadId)}
                aria-label={`Remove ${u.fileName}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          {uploadProgress !== null && (
            <div className="flex items-center gap-2 text-xs font-mono text-primary">
              <span>Uploading {uploadProgress}%</span>
              <div className="w-24 h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      <form onSubmit={onSubmit} className="max-w-3xl mx-auto">
        <div className="flex items-center gap-1 sm:gap-2 bg-background border border-border rounded-2xl px-2 py-1.5 focus-within:ring-1 focus-within:ring-ring shadow-2xs">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) onFilesSelected(e.target.files);
              e.target.value = "";
            }}
          />

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-9 w-9 rounded-xl flex-shrink-0 text-muted-foreground hover:text-foreground"
            disabled={locked}
            onClick={() => fileInputRef.current?.click()}
            title="Attach file"
            data-testid="button-attach"
          >
            <Paperclip className="w-4 h-4" />
          </Button>

          <VoiceRecorder disabled={locked} onVoiceReady={onVoiceReady} />

          <Input
            value={value}
            onChange={(e) => onChangeValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && replyingTo) {
                onCancelReply();
              }
            }}
            placeholder={
              locked
                ? readOnlyReason ||
                  (isBlocked
                    ? "Messaging paused while blocked."
                    : "Messaging is read-only.")
                : "Write a message..."
            }
            disabled={locked || isSending}
            className="flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0 px-2 h-9 text-sm"
            data-testid="input-message"
          />

          <EmojiPicker
            title="Insert emoji"
            onSelect={(emoji) => {
              if (!locked) onChangeValue(`${value}${emoji}`);
            }}
          />

          <Button
            type="submit"
            size="icon"
            disabled={
              locked ||
              (!value.trim() && stagedUploads.length === 0) ||
              isSending
            }
            className="h-9 w-9 rounded-xl flex-shrink-0"
            data-testid="button-send"
          >
            <Send className="w-4 h-4" />
          </Button>
        </div>
      </form>
    </div>
  );
}
