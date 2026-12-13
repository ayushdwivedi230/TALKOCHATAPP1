import { useState, useRef, useEffect } from "react";
import { Mic, Square, Trash2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { uploadMediaWithProgress } from "@/lib/upload";
import type { StagedUploadDTO } from "@shared/types";

interface VoiceRecorderProps {
  disabled?: boolean;
  onVoiceReady: (upload: StagedUploadDTO) => void;
}

export function VoiceRecorder({ disabled, onVoiceReady }: VoiceRecorderProps) {
  const { toast } = useToast();
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [liveBars, setLiveBars] = useState<number[]>(Array(24).fill(0.15));

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const samplesRef = useRef<number[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);

  const cleanup = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void audioCtxRef.current?.close();
    audioCtxRef.current = null;
    recorderRef.current = null;
  };

  useEffect(() => cleanup, []);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "audio/ogg";

      const recorder = new MediaRecorder(stream, { mimeType });
      recorderRef.current = recorder;
      chunksRef.current = [];
      samplesRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const sampleLoop = () => {
        analyser.getByteTimeDomainData(dataArray);
        let peak = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const v = Math.abs(dataArray[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        const normalized = Math.max(0.1, Math.min(1, Number(peak.toFixed(3))));
        samplesRef.current.push(normalized);
        setLiveBars((prev) => [...prev.slice(1), normalized]);
        rafRef.current = window.requestAnimationFrame(sampleLoop);
      };
      rafRef.current = window.requestAnimationFrame(sampleLoop);

      startedAtRef.current = Date.now();
      setElapsedMs(0);
      timerRef.current = window.setInterval(() => {
        setElapsedMs(Date.now() - startedAtRef.current);
      }, 100);

      recorder.start(200);
      setRecording(true);
    } catch (err) {
      cleanup();
      toast({
        variant: "destructive",
        title: "Microphone unavailable",
        description:
          err instanceof Error
            ? err.message
            : "Please grant microphone access to record voice messages.",
      });
    }
  };

  const cancelRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    cleanup();
    setRecording(false);
    setElapsedMs(0);
  };

  const finishAndUpload = () => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") return;

    const durationMs = Math.max(500, Date.now() - startedAtRef.current);
    const rawSamples = [...samplesRef.current];
    const targetBars = 32;
    const waveform: number[] = [];
    if (rawSamples.length > 0) {
      const step = Math.max(1, Math.floor(rawSamples.length / targetBars));
      for (let i = 0; i < targetBars; i++) {
        const idx = Math.min(rawSamples.length - 1, i * step);
        waveform.push(rawSamples[idx]);
      }
    }

    recorder.onstop = async () => {
      const mimeType = recorder.mimeType || "audio/webm";
      const blob = new Blob(chunksRef.current, { type: mimeType });
      cleanup();
      setRecording(false);
      setElapsedMs(0);

      if (blob.size === 0) return;
      setUploading(true);
      try {
        const ext = mimeType.includes("ogg") ? "ogg" : "webm";
        const upload = await uploadMediaWithProgress(blob, `voice-${Date.now()}.${ext}`, {
          kind: "voice",
          durationMs,
          waveform,
        });
        onVoiceReady(upload);
      } catch (err) {
        toast({
          variant: "destructive",
          title: "Voice upload failed",
          description: err instanceof Error ? err.message : "Could not upload voice message.",
        });
      } finally {
        setUploading(false);
      }
    };

    recorder.stop();
  };

  const formatSeconds = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  if (recording) {
    return (
      <div className="flex items-center gap-2 bg-destructive/10 border border-destructive/30 rounded-full px-3 py-1.5">
        <span className="w-2.5 h-2.5 rounded-full bg-destructive animate-pulse" />
        <span className="text-xs font-mono font-medium min-w-[36px]">
          {formatSeconds(elapsedMs)}
        </span>
        <div className="flex items-center gap-0.5 h-6">
          {liveBars.map((val, idx) => (
            <div
              key={idx}
              className="w-1 bg-destructive rounded-full transition-all duration-75"
              style={{ height: `${Math.max(20, val * 100)}%` }}
            />
          ))}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-destructive"
          onClick={cancelRecording}
          title="Discard recording"
        >
          <Trash2 className="w-4 h-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          className="h-7 w-7 rounded-full"
          onClick={finishAndUpload}
          title="Send voice message"
        >
          {uploading ? <Square className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
        </Button>
      </div>
    );
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={disabled || uploading}
      onClick={() => void startRecording()}
      title="Record voice message"
      data-testid="button-voice-record"
    >
      <Mic className="w-5 h-5" />
    </Button>
  );
}
