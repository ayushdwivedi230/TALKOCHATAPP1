import { and, desc, eq, inArray, or } from "drizzle-orm";
import { callLogs, userBlocks, type CallLogStatus } from "@shared/schema";
import type { CallLogDTO, CallMediaKind } from "@shared/types";
import { getDb, type AppDatabase } from "../db";
import { friendsRepository } from "./friends.repository";
import { usersRepository } from "./users.repository";

export class CallsRepository {
  async createLog(
    data: {
      callId: string;
      conversationId: number;
      callerId: number;
      calleeId: number;
      mediaKind: CallMediaKind;
      status?: CallLogStatus;
    },
    db: AppDatabase = getDb(),
  ): Promise<void> {
    await db
      .insert(callLogs)
      .values({
        callId: data.callId,
        conversationId: data.conversationId,
        callerId: data.callerId,
        calleeId: data.calleeId,
        mediaKind: data.mediaKind,
        status: data.status ?? "ringing",
      })
      .onConflictDoNothing({ target: callLogs.callId });
  }

  async markAnswered(callId: string, db: AppDatabase = getDb()): Promise<void> {
    await db
      .update(callLogs)
      .set({
        status: "answered",
        answeredAt: new Date(),
      })
      .where(eq(callLogs.callId, callId));
  }

  async markEnded(
    callId: string,
    status: "rejected" | "missed" | "ended",
    db: AppDatabase = getDb(),
  ): Promise<void> {
    const [existing] = await db
      .select()
      .from(callLogs)
      .where(eq(callLogs.callId, callId));
    if (!existing) return;

    const now = new Date();
    const durationSeconds = existing.answeredAt
      ? Math.max(0, Math.round((now.getTime() - existing.answeredAt.getTime()) / 1000))
      : 0;

    await db
      .update(callLogs)
      .set({
        status,
        endedAt: now,
        durationSeconds,
      })
      .where(eq(callLogs.callId, callId));
  }

  async listForUser(
    userId: number,
    limit = 50,
    db: AppDatabase = getDb(),
  ): Promise<CallLogDTO[]> {
    const rows = await db
      .select()
      .from(callLogs)
      .where(or(eq(callLogs.callerId, userId), eq(callLogs.calleeId, userId)))
      .orderBy(desc(callLogs.startedAt))
      .limit(limit);

    if (rows.length === 0) return [];

    const peerIds = Array.from(
      new Set(rows.map((r) => (r.callerId === userId ? r.calleeId : r.callerId))),
    );
    const [peerMap, friendIdSet, blockRows] = await Promise.all([
      usersRepository.findPublicByIds(peerIds, db),
      friendsRepository.findFriendUserIdSet(userId, peerIds, db),
      db
        .select({ blockerId: userBlocks.blockerId, blockedId: userBlocks.blockedId })
        .from(userBlocks)
        .where(
          or(
            and(eq(userBlocks.blockerId, userId), inArray(userBlocks.blockedId, peerIds)),
            and(eq(userBlocks.blockedId, userId), inArray(userBlocks.blockerId, peerIds)),
          ),
        ),
    ]);
    const blockedPeers = new Set(
      blockRows.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId)),
    );

    return rows.map((r) => {
      const peerId = r.callerId === userId ? r.calleeId : r.callerId;
      const rawPeer = peerMap.get(peerId) ?? {
        id: peerId,
        username: "unknown",
        isActive: false,
        createdAt: r.startedAt.toISOString(),
        profile: null,
      };
      const canSeePresence = friendIdSet.has(peerId) && !blockedPeers.has(peerId);
      const peer = canSeePresence
        ? rawPeer
        : {
            ...rawPeer,
            isOnline: false,
            profile: rawPeer.profile
              ? { ...rawPeer.profile, lastSeen: null, status: null }
              : null,
          };
      return {
        id: r.id,
        callId: r.callId,
        conversationId: r.conversationId,
        callerId: r.callerId,
        calleeId: r.calleeId,
        mediaKind: r.mediaKind === "video" ? "video" : "audio",
        status: r.status,
        startedAt: r.startedAt.toISOString(),
        answeredAt: r.answeredAt ? r.answeredAt.toISOString() : null,
        endedAt: r.endedAt ? r.endedAt.toISOString() : null,
        durationSeconds: r.durationSeconds ?? null,
        peer,
        direction: r.callerId === userId ? "outgoing" : "incoming",
      };
    });
  }
}

export const callsRepository = new CallsRepository();
