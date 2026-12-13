import { useState, useRef, useEffect } from "react";
import { Play, Pause } from "lucide-react";
import { Button } from "@/components/ui/button";

interface VoicePlayerProps {
  src: string;
  durationMs?: number | null;
  waveform?: number[] | null;
  isOwn?: boolean;
}

export function VoicePlayer({ src, durationMs, waveform, isOwn }: VoicePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(durationMs ? durationMs / 1000 : 0);

  const bars =
    waveform && waveform.length > 0
      ? waveform
      : [0.3, 0.5, 0.8, 0.4, 0.9, 0.6, 0.3, 0.7, 0.5, 0.8, 0.4, 0.6, 0.3, 0.7, 0.5, 0.4];

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => {
      if (audio.duration && Number.isFinite(audio.duration)) {
        setDuration(audio.duration);
        setProgress(audio.currentTime / audio.duration);
      }
    };
    const onEnded = () => {
      setPlaying(false);
      setProgress(0);
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("ended", onEnded);
    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("ended", onEnded);
    };
  }, []);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      await audio.play();
      setPlaying(true);
    }
  };

  const handleSeek = (ratio: number) => {
    const audio = audioRef.current;
    if (!audio || !audio.duration || !Number.isFinite(audio.duration)) return;
    audio.currentTime = ratio * audio.duration;
    setProgress(ratio);
  };

  const formatDuration = (sec: number) => {
    if (!sec || !Number.isFinite(sec)) return "0:00";
    const s = Math.round(sec);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[210px] py-1">
      <audio ref={audioRef} src={src} preload="metadata" />
      <Button
        type="button"
        variant={isOwn ? "secondary" : "default"}
        size="icon"
        className="h-8 w-8 rounded-full flex-shrink-0"
        onClick={() => void togglePlay()}
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </Button>

      <div className="flex-1 flex items-center gap-0.5 h-7">
        {bars.map((amp, i) => {
          const barRatio = (i + 1) / bars.length;
          const active = barRatio <= progress;
          return (
            <button
              key={i}
              type="button"
              onClick={() => handleSeek(barRatio)}
              className={`flex-1 rounded-full transition-colors ${
                active
                  ? isOwn
                    ? "bg-current"
                    : "bg-primary"
                  : isOwn
                    ? "bg-current/30"
                    : "bg-muted-foreground/35"
              }`}
              style={{ height: `${Math.max(22, amp * 100)}%` }}
              aria-label={`Seek ${Math.round(barRatio * 100)}%`}
            />
          );
        })}
      </div>

      <span className="text-[11px] font-mono opacity-80 min-w-[32px] text-right">
        {formatDuration(duration)}
      </span>
    </div>
  );
}
