import type { CallPrivacyOption, ThemeMode } from "@shared/schema";
import type { PublicUser } from "@shared/types";
import { getDb } from "../db";
import { conversationsRepository } from "../repositories/conversations.repository";
import { friendsRepository } from "../repositories/friends.repository";
import { usersRepository } from "../repositories/users.repository";
import { isUniqueViolation } from "../utils/db-errors";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../utils/errors";
import { getWsBroadcaster } from "./ws-broadcaster";
import { TtlCache } from "../utils/cache";

const profileCache = new TtlCache<PublicUser>(10_000, 500);

export class UsersService {
  async getMe(userId: number): Promise<PublicUser> {
    const cacheKey = `me:${userId}`;
    const cached = profileCache.get(cacheKey);
    if (cached) return cached;

    const user = await usersRepository.findPublicById(userId, {
      includePrivatePreferences: true,
    });
    if (!user) {
      throw new NotFoundError("User not found", "USER_NOT_FOUND");
    }
    profileCache.set(cacheKey, user);
    return user;
  }

  async getUserById(actorUserId: number, targetUserId: number): Promise<PublicUser> {
    const user = await usersRepository.findPublicById(targetUserId, {
      includePrivatePreferences: false,
    });
    if (!user || !user.isActive) {
      throw new NotFoundError("User not found", "USER_NOT_FOUND");
    }

    if (actorUserId === targetUserId) {
      return user;
    }

    const isBlocked = await usersRepository.isEitherBlocked(actorUserId, targetUserId);
    if (isBlocked) {
      throw new ForbiddenError("You cannot view this profile", "USER_BLOCKED");
    }

    const areFriends = await friendsRepository.areFriends(actorUserId, targetUserId);
    const shareGroup = areFriends
      ? true
      : await conversationsRepository.shareActiveGroup(actorUserId, targetUserId);

    if (!areFriends && !shareGroup) {
      throw new ForbiddenError(
        "You must be friends or share an active group to view this profile",
        "FORBIDDEN",
      );
    }

    const broadcaster = getWsBroadcaster();
    if (!areFriends) {
      return {
        ...user,
        profile: user.profile
          ? {
              ...user.profile,
              lastSeenAt: null,
              isOnline: false,
            }
          : null,
      };
    }

    return {
      ...user,
      profile: user.profile
        ? {
            ...user.profile,
            isOnline: broadcaster.isUserVisiblyOnline(targetUserId),
          }
        : null,
    };
  }

  async updateProfile(
    userId: number,
    data: {
      username?: string;
      displayName?: string | null;
      bio?: string | null;
      avatarUrl?: string | null;
      statusText?: string | null;
    },
  ): Promise<PublicUser> {
    if (data.username !== undefined) {
      const existing = await usersRepository.findByUsernameNormalized(data.username);
      if (existing && existing.id !== userId) {
        throw new ConflictError("Username is already taken", "USERNAME_TAKEN");
      }
      try {
        await usersRepository.updateUsername(userId, data.username);
      } catch (err) {
        if (isUniqueViolation(err, "username")) {
          throw new ConflictError("Username is already taken", "USERNAME_TAKEN");
        }
        throw err;
      }
    }

    await usersRepository.createOrUpdateProfile(userId, {
      displayName: data.displayName,
      bio: data.bio,
      avatarUrl: data.avatarUrl,
      statusText: data.statusText,
    });
    profileCache.invalidate(`me:${userId}`);
    return this.getMe(userId);
  }

  async updatePreferences(
    userId: number,
    prefs: {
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
  ): Promise<PublicUser> {
    await usersRepository.createOrUpdateProfile(userId, prefs);
    profileCache.invalidate(`me:${userId}`);
    if (prefs.showOnlineStatus !== undefined) {
      await getWsBroadcaster().updateUserVisibility(userId, prefs.showOnlineStatus);
    }
    return this.getMe(userId);
  }

  async blockUser(actorUserId: number, targetUserId: number): Promise<void> {
    if (actorUserId === targetUserId) {
      throw new BadRequestError("You cannot block yourself", "INVALID_TARGET");
    }
    const target = await usersRepository.findById(targetUserId);
    if (!target) {
      throw new NotFoundError("User not found", "USER_NOT_FOUND");
    }

    const { removedFriendship } = await getDb().transaction(async (tx) => {
      await usersRepository.blockUser(actorUserId, targetUserId, tx);
      const removed = await friendsRepository.removeFriendship(actorUserId, targetUserId, tx);
      await friendsRepository.cancelPendingRequestsBetween(actorUserId, targetUserId, tx);
      await conversationsRepository.cancelPendingGroupInvitationsBetween(
        actorUserId,
        targetUserId,
        tx,
      );
      return { removedFriendship: removed };
    });

    const broadcaster = getWsBroadcaster();
    broadcaster.emitToUsers([actorUserId], {
      type: "user.blocked",
      userId: targetUserId,
    });
    if (removedFriendship) {
      broadcaster.emitToUsers([actorUserId], {
        type: "friendship.removed",
        peerUserId: targetUserId,
      });
      broadcaster.emitToUsers([targetUserId], {
        type: "friendship.removed",
        peerUserId: actorUserId,
      });
    }
    broadcaster.emitToUsers([actorUserId], {
      type: "presence:update",
      userId: targetUserId,
      isOnline: false,
      lastSeenAt: null,
    });
    broadcaster.emitToUsers([targetUserId], {
      type: "presence:update",
      userId: actorUserId,
      isOnline: false,
      lastSeenAt: null,
    });
  }

  async unblockUser(actorUserId: number, targetUserId: number): Promise<void> {
    await usersRepository.unblockUser(actorUserId, targetUserId);
    // Intentionally does NOT restore previous friendship
    getWsBroadcaster().emitToUsers([actorUserId], {
      type: "user.unblocked",
      userId: targetUserId,
    });
  }

  async listBlockedUsers(actorUserId: number): Promise<PublicUser[]> {
    return usersRepository.listBlockedUsers(actorUserId);
  }

  invalidateUserCache(userId: number): void {
    profileCache.invalidate(`me:${userId}`);
  }
}

export const usersService = new UsersService();
