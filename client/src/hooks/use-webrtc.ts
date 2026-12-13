import { useState, useRef, useCallback, useEffect } from "react";
import type { CallMediaKind, PublicUser, RtcConfigDTO, ServerWsEvent } from "@shared/types";
import { apiRequest } from "@/lib/queryClient";
import type { TalkoWsClient } from "@/lib/ws-client";
import { useToast } from "@/hooks/use-toast";

export type CallStatus = "idle" | "outgoing" | "incoming" | "connecting" | "connected";

export interface ActiveCallState {
  callId: string;
  conversationId: number;
  mediaKind: CallMediaKind;
  peerUser: PublicUser;
  status: CallStatus;
  muted: boolean;
  cameraEnabled: boolean;
}

export function useWebRtcCall(wsClient: TalkoWsClient | null) {
  const { toast } = useToast();
  const [callState, setCallState] = useState<ActiveCallState | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingOfferRef = useRef<{ callId: string; sdp: RTCSessionDescriptionInit } | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const callStateRef = useRef<ActiveCallState | null>(null);
  callStateRef.current = callState;

  const cleanupMedia = useCallback(() => {
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    pendingOfferRef.current = null;
    pendingIceRef.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setCallState(null);
  }, []);

  const createPeerConnection = useCallback(
    async (callId: string, conversationId: number) => {
      const rtcConfig = await apiRequest<RtcConfigDTO>("GET", "/api/rtc/config");
      const pc = new RTCPeerConnection({ iceServers: rtcConfig.iceServers });
      pcRef.current = pc;

      const remote = new MediaStream();
      setRemoteStream(remote);

      pc.ontrack = (ev) => {
        ev.streams[0]?.getTracks().forEach((track) => {
          remote.addTrack(track);
        });
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate && wsClient) {
          wsClient.send({
            type: "call:ice-candidate",
            callId,
            conversationId,
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          setCallState((prev) => (prev ? { ...prev, status: "connected" } : prev));
        } else if (
          pc.connectionState === "failed" ||
          pc.connectionState === "disconnected" ||
          pc.connectionState === "closed"
        ) {
          cleanupMedia();
        }
      };

      return pc;
    },
    [wsClient, cleanupMedia],
  );

  const startCall = useCallback(
    async (conversationId: number, peerUser: PublicUser, mediaKind: CallMediaKind) => {
      if (!wsClient || callStateRef.current) return;
      const callId = crypto.randomUUID();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: mediaKind === "video",
        });
        localStreamRef.current = stream;
        setLocalStream(stream);

        setCallState({
          callId,
          conversationId,
          mediaKind,
          peerUser,
          status: "outgoing",
          muted: false,
          cameraEnabled: mediaKind === "video",
        });

        const pc = await createPeerConnection(callId, conversationId);
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        wsClient.send({
          type: "call:offer",
          callId,
          conversationId,
          mediaKind,
          sdp: offer,
        });
      } catch (err) {
        cleanupMedia();
        toast({
          variant: "destructive",
          title: "Cannot start call",
          description:
            err instanceof Error
              ? err.message
              : "Microphone or camera permission is required.",
        });
      }
    },
    [wsClient, createPeerConnection, cleanupMedia, toast],
  );

  const acceptCall = useCallback(async () => {
    const active = callStateRef.current;
    const offer = pendingOfferRef.current;
    if (!wsClient || !active || !offer) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: active.mediaKind === "video",
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setCallState((prev) => (prev ? { ...prev, status: "connecting" } : prev));

      const pc = await createPeerConnection(active.callId, active.conversationId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(offer.sdp));
      for (const ice of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(ice));
      }
      pendingIceRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      wsClient.send({
        type: "call:answer",
        callId: active.callId,
        conversationId: active.conversationId,
        sdp: answer,
      });
    } catch (err) {
      wsClient.send({
        type: "call:reject",
        callId: active.callId,
        conversationId: active.conversationId,
        reason: "Media device unavailable",
      });
      cleanupMedia();
      toast({
        variant: "destructive",
        title: "Call failed",
        description: err instanceof Error ? err.message : "Could not access audio/video device.",
      });
    }
  }, [wsClient, createPeerConnection, cleanupMedia, toast]);

  const rejectCall = useCallback(() => {
    const active = callStateRef.current;
    if (active && wsClient) {
      wsClient.send({
        type: "call:reject",
        callId: active.callId,
        conversationId: active.conversationId,
        reason: "Declined",
      });
    }
    cleanupMedia();
  }, [wsClient, cleanupMedia]);

  const hangupCall = useCallback(() => {
    const active = callStateRef.current;
    if (active && wsClient) {
      wsClient.send({
        type: "call:hangup",
        callId: active.callId,
        conversationId: active.conversationId,
      });
    }
    cleanupMedia();
  }, [wsClient, cleanupMedia]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    setCallState((prev) => {
      if (!prev) return prev;
      const nextMuted = !prev.muted;
      stream.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
      return { ...prev, muted: nextMuted };
    });
  }, []);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    setCallState((prev) => {
      if (!prev) return prev;
      const nextCam = !prev.cameraEnabled;
      stream.getVideoTracks().forEach((t) => {
        t.enabled = nextCam;
      });
      return { ...prev, cameraEnabled: nextCam };
    });
  }, []);

  const handleSignalEvent = useCallback(
    async (event: ServerWsEvent) => {
      if (event.type === "call:invite") {
        if (callStateRef.current) {
          wsClient?.send({
            type: "call:reject",
            callId: event.callId,
            conversationId: event.conversationId,
            reason: "Busy",
          });
          return;
        }
        pendingOfferRef.current = {
          callId: event.callId,
          sdp: event.sdp as RTCSessionDescriptionInit,
        };
        setCallState({
          callId: event.callId,
          conversationId: event.conversationId,
          mediaKind: event.mediaKind,
          peerUser: event.fromUser,
          status: "incoming",
          muted: false,
          cameraEnabled: event.mediaKind === "video",
        });
        wsClient?.send({
          type: "call:ringing",
          callId: event.callId,
          conversationId: event.conversationId,
        });
      } else if (event.type === "call:answer") {
        const pc = pcRef.current;
        if (pc && callStateRef.current?.callId === event.callId) {
          await pc.setRemoteDescription(
            new RTCSessionDescription(event.sdp as RTCSessionDescriptionInit),
          );
          for (const ice of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(ice));
          }
          pendingIceRef.current = [];
          setCallState((prev) => (prev ? { ...prev, status: "connecting" } : prev));
        }
      } else if (event.type === "call:ice-candidate") {
        if (callStateRef.current?.callId !== event.callId) return;
        const candidate = event.candidate as RTCIceCandidateInit;
        if (pcRef.current && pcRef.current.remoteDescription) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
        } else {
          pendingIceRef.current.push(candidate);
        }
      } else if (event.type === "call:reject" || event.type === "call:hangup") {
        if (callStateRef.current?.callId === event.callId) {
          if (event.type === "call:reject" && event.reason) {
            toast({ title: "Call ended", description: event.reason });
          }
          cleanupMedia();
        }
      }
    },
    [wsClient, cleanupMedia, toast],
  );

  useEffect(() => cleanupMedia, [cleanupMedia]);

  return {
    callState,
    localStream,
    remoteStream,
    startCall,
    acceptCall,
    rejectCall,
    hangupCall,
    toggleMute,
    toggleCamera,
    handleSignalEvent,
  };
}
