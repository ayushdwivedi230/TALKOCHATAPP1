import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import {
  friendRequests,
  friendships,
  users,
  userProfiles,
  type FriendRequestRow,
  type FriendRequestStatus,
  type FriendshipRow,
} from "@shared/schema";
import type { FriendRequestDTO, FriendshipDTO, PublicUser } from "@shared/types";
import { getDb, type AppDatabase } from "../db";
import { toPublicUser } from "./users.repository";

export function canonicalPair(a: number, b: number): [number, number] {
  return a < b ? [a, b] : [b, a];
}

export class FriendsRepository {
  async areFriends(
    userA: number,
    userB: number,
    db: AppDatabase = getDb(),
  ): Promise<boolean> {
    if (userA === userB) return false;
    const [a, b] = canonicalPair(userA, userB);
    const [row] = await db
      .select({ id: friendships.id })
      .from(friendships)
      .where(and(eq(friendships.userAId, a), eq(friendships.userBId, b)))
      .limit(1);
    return Boolean(row);
  }

  async findFriendUserIdSet(
    actorUserId: number,
    candidateIds: number[],
    db: AppDatabase = getDb(),
  ): Promise<Set<number>> {
    const result = new Set<number>();
    if (candidateIds.length === 0) return result;
    const rows = await db
      .select({ userAId: friendships.userAId, userBId: friendships.userBId })
      .from(friendships)
      .where(
        or(
          and(eq(friendships.userAId, actorUserId), inArray(friendships.userBId, candidateIds)),
          and(eq(friendships.userBId, actorUserId), inArray(friendships.userAId, candidateIds)),
        ),
      );
    for (const r of rows) {
      result.add(r.userAId === actorUserId ? r.userBId : r.userAId);
    }
    return result;
  }

  async listFriendIds(userId: number, db: AppDatabase = getDb()): Promise<number[]> {
    const rows = await db
      .select({ userAId: friendships.userAId, userBId: friendships.userBId })
      .from(friendships)
      .where(or(eq(friendships.userAId, userId), eq(friendships.userBId, userId)));
    return rows.map((r) => (r.userAId === userId ? r.userBId : r.userAId));
  }

  async listFriends(userId: number, db: AppDatabase = getDb()): Promise<FriendshipDTO[]> {
    const rows = await db
      .select({
        friendship: friendships,
        user: users,
        profile: userProfiles,
      })
      .from(friendships)
      .innerJoin(
        users,
        sql`${users.id} = CASE WHEN ${friendships.userAId} = ${userId} THEN ${friendships.userBId} ELSE ${friendships.userAId} END`,
      )
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(
        and(
          or(eq(friendships.userAId, userId), eq(friendships.userBId, userId)),
          eq(users.isActive, true),
        ),
      )
      .orderBy(asc(users.username));

    return rows.map((r) => ({
      id: r.friendship.id,
      friendId: r.user.id,
      createdAt: r.friendship.createdAt.toISOString(),
      friend: toPublicUser(r.user, r.profile, { includePrivatePreferences: false }),
    }));
  }

  async searchAcceptedFriends(
    userId: number,
    query: string,
    limit = 20,
    db: AppDatabase = getDb(),
  ): Promise<PublicUser[]> {
    const pattern = `%${query}%`;
    const rows = await db
      .select({ user: users, profile: userProfiles })
      .from(friendships)
      .innerJoin(
        users,
        sql`${users.id} = CASE WHEN ${friendships.userAId} = ${userId} THEN ${friendships.userBId} ELSE ${friendships.userAId} END`,
      )
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(
        and(
          or(eq(friendships.userAId, userId), eq(friendships.userBId, userId)),
          eq(users.isActive, true),
          or(ilike(users.username, pattern), ilike(userProfiles.displayName, pattern)),
        ),
      )
      .orderBy(asc(users.username))
      .limit(limit);

    return rows.map((r) => toPublicUser(r.user, r.profile, { includePrivatePreferences: false }));
  }

  async createFriendship(
    userA: number,
    userB: number,
    db: AppDatabase = getDb(),
  ): Promise<FriendshipRow> {
    const [a, b] = canonicalPair(userA, userB);
    const [inserted] = await db
      .insert(friendships)
      .values({ userAId: a, userBId: b })
      .onConflictDoNothing({ target: [friendships.userAId, friendships.userBId] })
      .returning();

    if (inserted) return inserted;

    const [existing] = await db
      .select()
      .from(friendships)
      .where(and(eq(friendships.userAId, a), eq(friendships.userBId, b)));
    if (!existing) {
      throw new Error("Failed to persist friendship");
    }
    return existing;
  }

  async removeFriendship(
    userA: number,
    userB: number,
    db: AppDatabase = getDb(),
  ): Promise<boolean> {
    const [a, b] = canonicalPair(userA, userB);
    const deleted = await db
      .delete(friendships)
      .where(and(eq(friendships.userAId, a), eq(friendships.userBId, b)))
      .returning({ id: friendships.id });
    return deleted.length > 0;
  }

  async findRequestById(
    requestId: number,
    db: AppDatabase = getDb(),
  ): Promise<FriendRequestRow | undefined> {
    const [row] = await db
      .select()
      .from(friendRequests)
      .where(eq(friendRequests.id, requestId));
    return row;
  }

  async findPendingRequestBetween(
    userA: number,
    userB: number,
    db: AppDatabase = getDb(),
  ): Promise<FriendRequestRow | undefined> {
    const [row] = await db
      .select()
      .from(friendRequests)
      .where(
        and(
          eq(friendRequests.status, "pending"),
          or(
            and(eq(friendRequests.senderId, userA), eq(friendRequests.receiverId, userB)),
            and(eq(friendRequests.senderId, userB), eq(friendRequests.receiverId, userA)),
          ),
        ),
      )
      .limit(1);
    return row;
  }

  async findLatestDeclinedRequest(
    senderId: number,
    receiverId: number,
    db: AppDatabase = getDb(),
  ): Promise<FriendRequestRow | undefined> {
    const [row] = await db
      .select()
      .from(friendRequests)
      .where(
        and(
          eq(friendRequests.senderId, senderId),
          eq(friendRequests.receiverId, receiverId),
          eq(friendRequests.status, "declined"),
        ),
      )
      .orderBy(desc(friendRequests.respondedAt), desc(friendRequests.id))
      .limit(1);
    return row;
  }

  async createFriendRequest(
    senderId: number,
    receiverId: number,
    db: AppDatabase = getDb(),
  ): Promise<FriendRequestRow> {
    const [row] = await db
      .insert(friendRequests)
      .values({ senderId, receiverId, status: "pending" })
      .returning();
    return row;
  }

  async updateRequestStatus(
    requestId: number,
    status: FriendRequestStatus,
    db: AppDatabase = getDb(),
  ): Promise<FriendRequestRow | undefined> {
    const [row] = await db
      .update(friendRequests)
      .set({ status, respondedAt: new Date() })
      .where(eq(friendRequests.id, requestId))
      .returning();
    return row;
  }

  async cancelPendingRequestsBetween(
    userA: number,
    userB: number,
    db: AppDatabase = getDb(),
  ): Promise<FriendRequestRow[]> {
    return db
      .update(friendRequests)
      .set({ status: "cancelled", respondedAt: new Date() })
      .where(
        and(
          eq(friendRequests.status, "pending"),
          or(
            and(eq(friendRequests.senderId, userA), eq(friendRequests.receiverId, userB)),
            and(eq(friendRequests.senderId, userB), eq(friendRequests.receiverId, userA)),
          ),
        ),
      )
      .returning();
  }

  async listIncomingRequests(
    userId: number,
    db: AppDatabase = getDb(),
  ): Promise<FriendRequestDTO[]> {
    const rows = await db
      .select({
        req: friendRequests,
        user: users,
        profile: userProfiles,
      })
      .from(friendRequests)
      .innerJoin(users, eq(friendRequests.senderId, users.id))
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(
        and(
          eq(friendRequests.receiverId, userId),
          eq(friendRequests.status, "pending"),
          eq(users.isActive, true),
        ),
      )
      .orderBy(desc(friendRequests.createdAt));

    return rows.map((r) => ({
      id: r.req.id,
      senderId: r.req.senderId,
      receiverId: r.req.receiverId,
      status: r.req.status,
      createdAt: r.req.createdAt.toISOString(),
      respondedAt: r.req.respondedAt ? r.req.respondedAt.toISOString() : null,
      peer: {
        id: r.user.id,
        username: r.user.username,
        isActive: r.user.isActive,
        createdAt: r.user.createdAt.toISOString(),
        profile: r.profile
          ? {
              displayName: r.profile.displayName ?? null,
              bio: null,
              avatarUrl: r.profile.avatarUrl ?? null,
              statusText: null,
              lastSeenAt: null,
            }
          : null,
      },
    }));
  }

  async listOutgoingRequests(
    userId: number,
    db: AppDatabase = getDb(),
  ): Promise<FriendRequestDTO[]> {
    const rows = await db
      .select({
        req: friendRequests,
        user: users,
        profile: userProfiles,
      })
      .from(friendRequests)
      .innerJoin(users, eq(friendRequests.receiverId, users.id))
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(
        and(
          eq(friendRequests.senderId, userId),
          eq(friendRequests.status, "pending"),
          eq(users.isActive, true),
        ),
      )
      .orderBy(desc(friendRequests.createdAt));

    return rows.map((r) => ({
      id: r.req.id,
      senderId: r.req.senderId,
      receiverId: r.req.receiverId,
      status: r.req.status,
      createdAt: r.req.createdAt.toISOString(),
      respondedAt: r.req.respondedAt ? r.req.respondedAt.toISOString() : null,
      peer: {
        id: r.user.id,
        username: r.user.username,
        isActive: r.user.isActive,
        createdAt: r.user.createdAt.toISOString(),
        profile: r.profile
          ? {
              displayName: r.profile.displayName ?? null,
              bio: null,
              avatarUrl: r.profile.avatarUrl ?? null,
              statusText: null,
              lastSeenAt: null,
            }
          : null,
      },
    }));
  }
}

export const friendsRepository = new FriendsRepository();
