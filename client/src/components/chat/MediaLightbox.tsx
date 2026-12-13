import { useEffect } from "react";
import { X, Download } from "lucide-react";
import type { AttachmentDTO } from "@shared/types";

interface MediaLightboxProps {
  attachment: AttachmentDTO | null;
  onClose: () => void;
}

export function MediaLightbox({ attachment, onClose }: MediaLightboxProps) {
  useEffect(() => {
    if (!attachment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [attachment, onClose]);

  if (!attachment) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={attachment.fileName}
      onClick={onClose}
    >
      <div
        className="h-14 px-5 flex items-center justify-between text-white border-b border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-sm font-medium truncate">{attachment.fileName}</span>
        <div className="flex items-center gap-2">
          <a
            href={attachment.url}
            download={attachment.fileName}
            className="p-2 rounded-lg hover:bg-white/10 transition-colors"
            title="Download"
          >
            <Download className="w-4 h-4" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-white/10 transition-colors"
            aria-label="Close preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        className="flex-1 flex items-center justify-center p-6 overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {attachment.kind === "video" ? (
          <video
            src={attachment.url}
            controls
            autoPlay
            className="max-h-[82vh] max-w-[90vw] rounded-xl shadow-2xl"
          />
        ) : (
          <img
            src={attachment.url}
            alt={attachment.fileName}
            className="max-h-[82vh] max-w-[90vw] object-contain rounded-xl shadow-2xl"
          />
        )}
      </div>
    </div>
  );
}
