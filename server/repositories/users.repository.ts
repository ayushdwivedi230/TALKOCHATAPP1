import { and, asc, eq, ilike, inArray, ne, notInArray, or } from "drizzle-orm";
import {
  users,
  userProfiles,
  userBlocks,
  hiddenContacts,
  type UserRow,
  type UserProfileRow,
  type CallPrivacyOption,
  type ThemeMode,
} from "@shared/schema";
import type { PublicUser, UserPreferences } from "@shared/types";
import { getDb, type AppDatabase } from "../db";

export function extractPreferences(profile?: UserProfileRow | null): UserPreferences {
  return {
    showOnlineStatus: profile?.showOnlineStatus ?? true,
    showLastSeen: profile?.showLastSeen ?? true,
    allowReadReceipts: profile?.allowReadReceipts ?? true,
    allowCallsFrom: profile?.allowCallsFrom ?? "everyone",
    notificationsEnabled: profile?.notificationsEnabled ?? true,
    soundEnabled: profile?.soundEnabled ?? true,
    desktopNotifications: profile?.desktopNotifications ?? true,
    themeMode: profile?.themeMode ?? "light",
    wallpaperId: profile?.wallpaperId ?? "botanical-ivory",
    wallpaperCustomUrl: profile?.wallpaperCustomUrl ?? null,
    wallpaperOpacity: profile?.wallpaperOpacity ?? 85,
  };
}

export function toPublicUser(
  user: UserRow,
  profile?: UserProfileRow | null,
  options?: { includePrivatePreferences?: boolean; isOnline?: boolean; isBlockedByMe?: boolean },
): PublicUser {
  const showLastSeen = profile?.showLastSeen ?? true;
  const showOnline = profile?.showOnlineStatus ?? true;
  const includePrefs = options?.includePrivatePreferences === true;

  return {
    id: user.id,
    username: user.username,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    ...(options?.isBlockedByMe !== undefined ? { isBlockedByMe: options.isBlockedByMe } : {}),
    profile: profile
      ? {
          displayName: profile.displayName ?? null,
          bio: profile.bio ?? null,
          avatarUrl: profile.avatarUrl ?? null,
          statusText: profile.statusText ?? null,
          lastSeenAt:
            includePrefs || showLastSeen
              ? profile.lastSeenAt
                ? profile.lastSeenAt.toISOString()
                : null
              : null,
          ...(options?.isOnline !== undefined
            ? { isOnline: includePrefs || showOnline ? options.isOnline : false }
            : {}),
          ...(includePrefs ? { preferences: extractPreferences(profile) } : {}),
        }
      : null,
  };
}

export class UsersRepository {
  async findById(id: number, db: AppDatabase = getDb()): Promise<UserRow | undefined> {
    const [row] = await db.select().from(users).where(eq(users.id, id));
    return row;
  }

  async findByUsername(username: string, db: AppDatabase = getDb()): Promise<UserRow | undefined> {
    const [row] = await db.select().from(users).where(eq(users.username, username));
    return row;
  }

  async findByUsernameNormalized(
    username: string,
    db: AppDatabase = getDb(),
  ): Promise<UserRow | undefined> {
    const normalized = username.replace(/^@/, "").trim().toLowerCase();
    const [byNormalized] = await db
      .select()
      .from(users)
      .where(eq(users.usernameNormalized, normalized))
      .limit(1);
    if (byNormalized) return byNormalized;

    // Fallback for exact case match if a legacy duplicate existed
    return this.findByUsername(username.replace(/^@/, "").trim(), db);
  }

  async findPublicById(
    id: number,
    options?: { includePrivatePreferences?: boolean },
    db: AppDatabase = getDb(),
  ): Promise<PublicUser | undefined> {
    const [row] = await db
      .select({ user: users, profile: userProfiles })
      .from(users)
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(eq(users.id, id));

    if (!row) return undefined;
    return toPublicUser(row.user, row.profile, {
      includePrivatePreferences: options?.includePrivatePreferences ?? true,
    });
  }

  async findPublicByIds(ids: number[], db: AppDatabase = getDb()): Promise<Map<number, PublicUser>> {
    const map = new Map<number, PublicUser>();
    if (ids.length === 0) return map;

    const rows = await db
      .select({ user: users, profile: userProfiles })
      .from(users)
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(inArray(users.id, ids));

    for (const row of rows) {
      map.set(row.user.id, toPublicUser(row.user, row.profile));
    }
    return map;
  }

  async listPublicUsers(
    excludeUserId?: number,
    db: AppDatabase = getDb(),
  ): Promise<PublicUser[]> {
    const hiddenIds = excludeUserId ? await this.listHiddenContactIds(excludeUserId, db) : [];
    const excludedIds = excludeUserId ? [excludeUserId, ...hiddenIds] : [];

    const baseQuery = db
      .select({ user: users, profile: userProfiles })
      .from(users)
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId));

    const rows =
      excludedIds.length > 0
        ? await baseQuery.where(notInArray(users.id, excludedIds)).orderBy(asc(users.username))
        : await baseQuery.orderBy(asc(users.username));

    const blockedSet = excludeUserId
      ? new Set(await this.listBlockedUserIds(excludeUserId, db))
      : new Set<number>();

    return rows.map((r) =>
      toPublicUser(r.user, r.profile, {
        isBlockedByMe: blockedSet.has(r.user.id),
      }),
    );
  }

  async searchUsers(
    query: string,
    excludeUserId: number,
    limit = 20,
    db: AppDatabase = getDb(),
  ): Promise<PublicUser[]> {
    const pattern = `%${query}%`;
    const rows = await db
      .select({ user: users, profile: userProfiles })
      .from(users)
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(
        and(
          ne(users.id, excludeUserId),
          eq(users.isActive, true),
          or(
            ilike(users.username, pattern),
            ilike(userProfiles.displayName, pattern),
          ),
        ),
      )
      .orderBy(asc(users.username))
      .limit(limit);

    const blockedSet = new Set(await this.listBlockedUserIds(excludeUserId, db));
    return rows.map((r) =>
      toPublicUser(r.user, r.profile, {
        isBlockedByMe: blockedSet.has(r.user.id),
      }),
    );
  }

  async createUser(
    data: { username: string; password: string },
    db: AppDatabase = getDb(),
  ): Promise<UserRow> {
    const [row] = await db
      .insert(users)
      .values({
        username: data.username,
        usernameNormalized: data.username.trim().toLowerCase(),
        password: data.password,
      })
      .returning();
    return row;
  }

  async updateUsername(
    userId: number,
    username: string,
    db: AppDatabase = getDb(),
  ): Promise<UserRow | undefined> {
    const [row] = await db
      .update(users)
      .set({
        username,
        usernameNormalized: username.trim().toLowerCase(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return row;
  }

  async createOrUpdateProfile(
    userId: number,
    data: {
      displayName?: string | null;
      bio?: string | null;
      avatarUrl?: string | null;
      statusText?: string | null;
      lastSeenAt?: Date | null;
      showOnlineStatus?: boolean;
      showLastSeen?: boolean;
      allowReadReceipts?: boolean;
      allowCallsFrom?: CallPrivacyOption;
      notificationsEnabled?: boolean;
      soundEnabled?: boolean;
      desktopNotifications?: boolean;
      themeMode?: ThemeMode;
      wallpaperId?: string;
      wallpaperCustomUrl?: string | null;
      wallpaperOpacity?: number;
    },
    db: AppDatabase = getDb(),
  ): Promise<UserProfileRow> {
    const now = new Date();
    const [existing] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId));

    if (!existing) {
      const [inserted] = await db
        .insert(userProfiles)
        .values({
          userId,
          displayName: data.displayName ?? null,
          bio: data.bio ?? null,
          avatarUrl: data.avatarUrl ?? null,
          statusText: data.statusText ?? null,
          lastSeenAt: data.lastSeenAt ?? null,
          showOnlineStatus: data.showOnlineStatus ?? true,
          showLastSeen: data.showLastSeen ?? true,
          allowReadReceipts: data.allowReadReceipts ?? true,
          allowCallsFrom: data.allowCallsFrom ?? "everyone",
          notificationsEnabled: data.notificationsEnabled ?? true,
          soundEnabled: data.soundEnabled ?? true,
          desktopNotifications: data.desktopNotifications ?? true,
          themeMode: data.themeMode ?? "light",
          wallpaperId: data.wallpaperId ?? "botanical-ivory",
          wallpaperCustomUrl: data.wallpaperCustomUrl ?? null,
          wallpaperOpacity: data.wallpaperOpacity ?? 85,
          updatedAt: now,
        })
        .returning();
      return inserted;
    }

    const [updated] = await db
      .update(userProfiles)
      .set({
        ...(data.displayName !== undefined ? { displayName: data.displayName } : {}),
        ...(data.bio !== undefined ? { bio: data.bio } : {}),
        ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl } : {}),
        ...(data.statusText !== undefined ? { statusText: data.statusText } : {}),
        ...(data.lastSeenAt !== undefined ? { lastSeenAt: data.lastSeenAt } : {}),
        ...(data.showOnlineStatus !== undefined ? { showOnlineStatus: data.showOnlineStatus } : {}),
        ...(data.showLastSeen !== undefined ? { showLastSeen: data.showLastSeen } : {}),
        ...(data.allowReadReceipts !== undefined ? { allowReadReceipts: data.allowReadReceipts } : {}),
        ...(data.allowCallsFrom !== undefined ? { allowCallsFrom: data.allowCallsFrom } : {}),
        ...(data.notificationsEnabled !== undefined ? { notificationsEnabled: data.notificationsEnabled } : {}),
        ...(data.soundEnabled !== undefined ? { soundEnabled: data.soundEnabled } : {}),
        ...(data.desktopNotifications !== undefined ? { desktopNotifications: data.desktopNotifications } : {}),
        ...(data.themeMode !== undefined ? { themeMode: data.themeMode } : {}),
        ...(data.wallpaperId !== undefined ? { wallpaperId: data.wallpaperId } : {}),
        ...(data.wallpaperCustomUrl !== undefined ? { wallpaperCustomUrl: data.wallpaperCustomUrl } : {}),
        ...(data.wallpaperOpacity !== undefined ? { wallpaperOpacity: data.wallpaperOpacity } : {}),
        updatedAt: now,
      })
      .where(eq(userProfiles.userId, userId))
      .returning();
    return updated;
  }

  async updatePassword(
    userId: number,
    passwordHash: string,
    db: AppDatabase = getDb(),
  ): Promise<void> {
    await db
      .update(users)
      .set({ password: passwordHash, updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  async blockUser(
    blockerId: number,
    blockedId: number,
    db: AppDatabase = getDb(),
  ): Promise<void> {
    await db
      .insert(userBlocks)
      .values({ blockerId, blockedId })
      .onConflictDoNothing({ target: [userBlocks.blockerId, userBlocks.blockedId] });
  }

  async unblockUser(
    blockerId: number,
    blockedId: number,
    db: AppDatabase = getDb(),
  ): Promise<void> {
    await db
      .delete(userBlocks)
      .where(and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blockedId)));
  }

  async listBlockedUserIds(blockerId: number, db: AppDatabase = getDb()): Promise<number[]> {
    const rows = await db
      .select({ blockedId: userBlocks.blockedId })
      .from(userBlocks)
      .where(eq(userBlocks.blockerId, blockerId));
    return rows.map((r) => r.blockedId);
  }

  async listBlockedUsers(blockerId: number, db: AppDatabase = getDb()): Promise<PublicUser[]> {
    const ids = await this.listBlockedUserIds(blockerId, db);
    if (ids.length === 0) return [];
    const map = await this.findPublicByIds(ids, db);
    return ids
      .map((id) => map.get(id))
      .filter((u): u is PublicUser => Boolean(u))
      .map((u) => ({ ...u, isBlockedByMe: true }));
  }

  async isEitherBlocked(
    userA: number,
    userB: number,
    db: AppDatabase = getDb(),
  ): Promise<boolean> {
    const [row] = await db
      .select({ id: userBlocks.id })
      .from(userBlocks)
      .where(
        or(
          and(eq(userBlocks.blockerId, userA), eq(userBlocks.blockedId, userB)),
          and(eq(userBlocks.blockerId, userB), eq(userBlocks.blockedId, userA)),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  async listHiddenContactIds(userId: number, db: AppDatabase = getDb()): Promise<number[]> {
    const rows = await db
      .select({ contactUserId: hiddenContacts.contactUserId })
      .from(hiddenContacts)
      .where(eq(hiddenContacts.userId, userId));
    return rows.map((r) => r.contactUserId);
  }

  async hideContact(
    userId: number,
    contactUserId: number,
    db: AppDatabase = getDb(),
  ): Promise<void> {
    await db
      .insert(hiddenContacts)
      .values({ userId, contactUserId })
      .onConflictDoNothing({ target: [hiddenContacts.userId, hiddenContacts.contactUserId] });
  }

  async unhideContact(
    userId: number,
    contactUserId: number,
    db: AppDatabase = getDb(),
  ): Promise<void> {
    await db
      .delete(hiddenContacts)
      .where(
        and(eq(hiddenContacts.userId, userId), eq(hiddenContacts.contactUserId, contactUserId)),
      );
  }

  async deleteUser(userId: number, db: AppDatabase = getDb()): Promise<boolean> {
    const deleted = await db
      .delete(users)
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    return deleted.length > 0;
  }
}

export const usersRepository = new UsersRepository();
