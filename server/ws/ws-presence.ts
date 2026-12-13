import { WebSocket } from "ws";
import type { OnlineUserDTO, ServerWsEvent } from "@shared/types";
import type { AuthenticatedWsClient } from "./ws-types";

export class WsPresenceRegistry {
  private readonly clientsByUser = new Map<number, Set<AuthenticatedWsClient>>();
  private readonly visibilityByUser = new Map<number, boolean>();

  addClient(userId: number, ws: AuthenticatedWsClient, showOnline = true): boolean {
    let set = this.clientsByUser.get(userId);
    const wasOffline = !set || set.size === 0;
    if (!set) {
      set = new Set();
      this.clientsByUser.set(userId, set);
    }
    set.add(ws);
    this.visibilityByUser.set(userId, showOnline);
    return wasOffline;
  }

  setVisibility(userId: number, showOnline: boolean): void {
    if (this.clientsByUser.has(userId)) {
      this.visibilityByUser.set(userId, showOnline);
    }
  }

  removeClient(userId: number, ws: AuthenticatedWsClient): boolean {
    const set = this.clientsByUser.get(userId);
    if (!set) return false;
    set.delete(ws);
    if (set.size === 0) {
      this.clientsByUser.delete(userId);
      this.visibilityByUser.delete(userId);
      return true;
    }
    return false;
  }

  isUserOnline(userId: number): boolean {
    const sockets = this.clientsByUser.get(userId);
    if (!sockets || sockets.size === 0) return false;
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) return true;
    }
    return false;
  }

  isUserVisiblyOnline(userId: number): boolean {
    return this.isUserOnline(userId) && (this.visibilityByUser.get(userId) ?? true);
  }

  getOnlineUsers(): OnlineUserDTO[] {
    const online: OnlineUserDTO[] = [];
    for (const [userId, sockets] of this.clientsByUser.entries()) {
      if (this.visibilityByUser.get(userId) === false) continue;
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN && ws.username) {
          online.push({ id: userId, username: ws.username });
          break;
        }
      }
    }
    return online;
  }

  emitToUsers(userIds: number[], event: ServerWsEvent): void {
    const payload = JSON.stringify(event);
    for (const userId of userIds) {
      const sockets = this.clientsByUser.get(userId);
      if (!sockets) continue;
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(payload);
        }
      }
    }
  }

  broadcastAll(event: ServerWsEvent): void {
    const payload = JSON.stringify(event);
    for (const sockets of this.clientsByUser.values()) {
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(payload);
        }
      }
    }
  }
}
