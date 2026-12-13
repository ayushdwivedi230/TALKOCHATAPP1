import { useEffect, useRef } from "react";
import { Phone, PhoneOff, Mic, MicOff, Video, VideoOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar } from "./Avatar";
import type { ActiveCallState } from "@/hooks/use-webrtc";

interface CallModalProps {
  callState: ActiveCallState | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  onAccept: () => void;
  onReject: () => void;
  onHangup: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
}

export function CallModal({
  callState,
  localStream,
  remoteStream,
  onAccept,
  onReject,
  onHangup,
  onToggleMute,
  onToggleCamera,
}: CallModalProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  if (!callState) return null;

  return (
    <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
        <div className="p-6 flex flex-col items-center gap-4">
          {callState.mediaKind === "video" && callState.status !== "incoming" ? (
            <div className="relative w-full aspect-video rounded-xl bg-black overflow-hidden">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="w-full h-full object-cover"
              />
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="absolute bottom-3 right-3 w-32 aspect-video rounded-lg object-cover border border-border shadow-md"
              />
            </div>
          ) : (
            <div className="py-6 flex flex-col items-center gap-3">
              <audio ref={remoteVideoRef as unknown as React.RefObject<HTMLAudioElement>} autoPlay />
              <Avatar
                username={callState.peerUser.username}
                avatarUrl={callState.peerUser.profile?.avatarUrl}
                size="lg"
              />
              <h3 className="text-xl font-semibold">
                {callState.peerUser.profile?.displayName || callState.peerUser.username}
              </h3>
              <p className="text-sm text-muted-foreground capitalize">
                {callState.mediaKind} call • {callState.status}
              </p>
            </div>
          )}

          <div className="flex items-center gap-3 pt-2">
            {callState.status === "incoming" ? (
              <>
                <Button
                  type="button"
                  variant="destructive"
                  className="rounded-full gap-2 px-5"
                  onClick={onReject}
                >
                  <PhoneOff className="w-4 h-4" />
                  Decline
                </Button>
                <Button
                  type="button"
                  className="rounded-full gap-2 px-5 bg-chart-2 hover:bg-chart-2/90 text-white"
                  onClick={onAccept}
                >
                  <Phone className="w-4 h-4" />
                  Accept
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant={callState.muted ? "destructive" : "secondary"}
                  size="icon"
                  className="rounded-full h-11 w-11"
                  onClick={onToggleMute}
                  title={callState.muted ? "Unmute" : "Mute"}
                >
                  {callState.muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </Button>
                {callState.mediaKind === "video" && (
                  <Button
                    type="button"
                    variant={!callState.cameraEnabled ? "destructive" : "secondary"}
                    size="icon"
                    className="rounded-full h-11 w-11"
                    onClick={onToggleCamera}
                    title={callState.cameraEnabled ? "Turn camera off" : "Turn camera on"}
                  >
                    {callState.cameraEnabled ? (
                      <Video className="w-5 h-5" />
                    ) : (
                      <VideoOff className="w-5 h-5" />
                    )}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="destructive"
                  size="icon"
                  className="rounded-full h-11 w-11"
                  onClick={onHangup}
                  title="End call"
                >
                  <PhoneOff className="w-5 h-5" />
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
