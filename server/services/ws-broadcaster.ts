import type { ServerWsEvent } from "@shared/types";

export interface WsBroadcaster {
  emitToUsers(userIds: number[], event: ServerWsEvent): void;
  isUserVisiblyOnline(userId: number): boolean;
  updateUserVisibility(userId: number, showOnline: boolean): Promise<void>;
  syncPresenceForPair(userA: number, userB: number): Promise<void>;
}

let activeBroadcaster: WsBroadcaster = {
  emitToUsers: () => {},
  isUserVisiblyOnline: () => false,
  updateUserVisibility: async () => {},
  syncPresenceForPair: async () => {},
};

export function setWsBroadcaster(broadcaster: WsBroadcaster): void {
  activeBroadcaster = broadcaster;
}

export function getWsBroadcaster(): WsBroadcaster {
  return activeBroadcaster;
}
