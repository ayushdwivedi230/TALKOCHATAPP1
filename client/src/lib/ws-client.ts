import type { ServerWsEvent } from "@shared/types";
import { tryRefreshSession } from "./queryClient";

export type WsConnectionState = "connecting" | "connected" | "reconnecting" | "offline";

export type WsEventListener = (event: ServerWsEvent) => void;
export type WsStateListener = (state: WsConnectionState) => void;

export class TalkoWsClient {
  private socket: WebSocket | null = null;
  private state: WsConnectionState = "offline";
  private attempt = 0;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private stopped = false;
  private hasConnectedOnce = false;
  private readonly eventListeners = new Set<WsEventListener>();
  private readonly stateListeners = new Set<WsStateListener>();
  private readonly pendingQueue: string[] = [];

  private readonly handleWindowOffline = () => {
    if (this.stopped) return;
    this.stopHeartbeat();
    if (this.socket) {
      try {
        this.socket.close(4000, "Browser offline");
      } catch {
        // Ignore
      }
      this.socket = null;
    }
    this.setState("reconnecting");
  };

  private readonly handleWindowOnline = () => {
    if (this.stopped) return;
    this.attempt = 0;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.connect();
  };

  getState(): WsConnectionState {
    return this.state;
  }

  onEvent(listener: WsEventListener): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  onStateChange(listener: WsStateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.state);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  private setState(next: WsConnectionState): void {
    this.state = next;
    for (const listener of this.stateListeners) {
      listener(next);
    }
  }

  connect(): void {
    this.stopped = false;
    window.addEventListener("offline", this.handleWindowOffline);
    window.addEventListener("online", this.handleWindowOnline);

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      this.setState("reconnecting");
      return;
    }

    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.setState(this.hasConnectedOnce ? "reconnecting" : "connecting");

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.socket = ws;

    ws.onopen = () => {
      this.attempt = 0;
      this.hasConnectedOnce = true;
      this.setState("connected");
      this.startHeartbeat();
      this.flushQueue();
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data) as ServerWsEvent;
        for (const listener of this.eventListeners) {
          listener(parsed);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = async (ev) => {
      this.stopHeartbeat();
      if (this.socket === ws) {
        this.socket = null;
      }

      if (this.stopped) {
        this.setState("offline");
        return;
      }

      if (ev.code === 1008) {
        const refreshed = await tryRefreshSession();
        if (!refreshed) {
          this.setState("offline");
          return;
        }
      }

      this.scheduleReconnect();
    };

    ws.onerror = () => {
      // onclose handles reconnect cleanly
    };
  }

  disconnect(): void {
    this.stopped = true;
    window.removeEventListener("offline", this.handleWindowOffline);
    window.removeEventListener("online", this.handleWindowOnline);
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.pendingQueue.length = 0;
    if (this.socket) {
      this.socket.close(1000, "Client logout");
      this.socket = null;
    }
    this.setState("offline");
  }

  send(payload: Record<string, unknown>, queueIfOffline = false): boolean {
    const serialized = JSON.stringify(payload);
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(serialized);
      return true;
    }
    if (queueIfOffline && this.pendingQueue.length < 50) {
      this.pendingQueue.push(serialized);
    }
    return false;
  }

  private flushQueue(): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    while (this.pendingQueue.length > 0) {
      const next = this.pendingQueue.shift();
      if (next) this.socket.send(next);
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      this.send({ type: "ping" });
    }, 20_000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer !== null) return;
    this.setState("reconnecting");
    const baseDelay = Math.min(15_000, 500 * Math.pow(2, this.attempt));
    const jitter = Math.floor(Math.random() * 400);
    this.attempt += 1;

    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, baseDelay + jitter);
  }
}
