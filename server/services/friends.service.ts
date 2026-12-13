import {
  usernameSchema,
  type ExactUserLookupDTO,
  type FriendRequestDTO,
  type FriendshipDTO,
  type LookupRelationshipStatus,
} from "@shared/types";
import { getDb } from "../db";
import { getEnv } from "../config/env";
import { friendsRepository } from "../repositories/friends.repository";
import { toPublicUser, usersRepository } from "../repositories/users.repository";
import { isUniqueViolation } from "../utils/db-errors";
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../utils/errors";
import { notificationsService } from "./notifications.service";
import { getWsBroadcaster } from "./ws-broadcaster";

export class FriendsService {
  async lookupExactUsername(
    actorUserId: number,
    rawInput: string,
  ): Promise<ExactUserLookupDTO> {
    const cleaned = rawInput.replace(/^@/, "").trim();
    const parsed = usernameSchema.safeParse(cleaned);
    if (!parsed.success) {
      throw new BadRequestError(
        parsed.error.issues[0]?.message ?? "Enter a complete valid username",
        "INVALID_USERNAME",
      );
    }

    const actor = await usersRepository.findById(actorUserId);
    if (!actor) {
      throw new NotFoundError("User not found", "USER_NOT_FOUND");
    }

    const normalized = cleaned.toLowerCase();
    if (normalized === actor.username.toLowerCase() || normalized === actor.usernameNormalized) {
      throw new BadRequestError("You cannot search for your own username", "CANNOT_SEARCH_SELF");
    }

    const target = await usersRepository.findByUsernameNormalized(cleaned);
    if (!target || !target.isActive) {
      return { found: false };
    }

    const isBlocked = await usersRepository.isEitherBlocked(actorUserId, target.id);
    if (isBlocked) {
      return {
        found: true,
        user: {
          id: target.id,
          username: target.username,
          displayName: null,
          avatarUrl: null,
          relationshipStatus: "unavailable",
          friendRequestId: null,
        },
      };
    }

    const publicTarget = await usersRepository.findPublicById(target.id, {
      includePrivatePreferences: false,
    });

    let relationshipStatus: LookupRelationshipStatus = "none";
    let friendRequestId: number | null = null;

    const alreadyFriends = await friendsRepository.areFriends(actorUserId, target.id);
    if (alreadyFriends) {
      relationshipStatus = "friends";
    } else {
      const pending = await friendsRepository.findPendingRequestBetween(actorUserId, target.id);
      if (pending) {
        relationshipStatus =
          pending.senderId === actorUserId ? "request_sent" : "request_received";
        friendRequestId = pending.id;
      }
    }

    return {
      found: true,
      user: {
        id: target.id,
        username: target.username,
        displayName: publicTarget?.profile?.displayName ?? null,
        avatarUrl: publicTarget?.profile?.avatarUrl ?? null,
        relationshipStatus,
        friendRequestId,
      },
    };
  }

  async listFriends(actorUserId: number): Promise<FriendshipDTO[]> {
    const friends = await friendsRepository.listFriends(actorUserId);
    const blockedIds = new Set(await usersRepository.listBlockedUserIds(actorUserId));
    const broadcaster = getWsBroadcaster();

    return friends
      .filter((f) => !blockedIds.has(f.friendId))
      .map((f) => {
        const visibleOnline = broadcaster.isUserVisiblyOnline(f.friendId);
        return {
          ...f,
          friend: f.friend.profile
            ? {
                ...f.friend,
                profile: { ...f.friend.profile, isOnline: visibleOnline },
              }
            : f.friend,
        };
      });
  }

  async listIncomingRequests(actorUserId: number): Promise<FriendRequestDTO[]> {
    return friendsRepository.listIncomingRequests(actorUserId);
  }

  async listOutgoingRequests(actorUserId: number): Promise<FriendRequestDTO[]> {
    return friendsRepository.listOutgoingRequests(actorUserId);
  }

  async sendFriendRequest(
    actorUserId: number,
    input: { targetUserId?: number; username?: string },
  ): Promise<{ request?: FriendRequestDTO; friendship?: FriendshipDTO; autoAccepted: boolean }> {
    let targetUser =
      input.targetUserId !== undefined
        ? await usersRepository.findById(input.targetUserId)
        : input.username
          ? await usersRepository.findByUsernameNormalized(input.username)
          : undefined;

    if (!targetUser || !targetUser.isActive) {
      throw new NotFoundError("User not found", "USER_NOT_FOUND");
    }

    if (targetUser.id === actorUserId) {
      throw new BadRequestError("You cannot send a friend request to yourself", "CANNOT_REQUEST_SELF");
    }

    const blocked = await usersRepository.isEitherBlocked(actorUserId, targetUser.id);
    if (blocked) {
      throw new ForbiddenError("User is unavailable", "USER_BLOCKED");
    }

    const actorPublic = await usersRepository.findPublicById(actorUserId, {
      includePrivatePreferences: false,
    });
    const targetPublic = await usersRepository.findPublicById(targetUser.id, {
      includePrivatePreferences: false,
    });
    if (!actorPublic || !targetPublic) {
      throw new NotFoundError("User not found", "USER_NOT_FOUND");
    }

    const env = getEnv();

    try {
      const outcome = await getDb().transaction(async (tx) => {
        const alreadyFriends = await friendsRepository.areFriends(actorUserId, targetUser!.id, tx);
        if (alreadyFriends) {
          throw new ConflictError("You are already friends", "ALREADY_FRIENDS");
        }

        const existingPending = await friendsRepository.findPendingRequestBetween(
          actorUserId,
          targetUser!.id,
          tx,
        );

        if (existingPending) {
          if (existingPending.senderId === actorUserId) {
            throw new ConflictError("Friend request already sent", "REQUEST_ALREADY_SENT");
          }

          // Simultaneous request from targetUser -> accept atomically
          await friendsRepository.updateRequestStatus(existingPending.id, "accepted", tx);
          const friendshipRow = await friendsRepository.createFriendship(
            actorUserId,
            targetUser!.id,
            tx,
          );
          return { kind: "auto_accepted" as const, requestId: existingPending.id, friendshipRow };
        }

        const latestDeclined = await friendsRepository.findLatestDeclinedRequest(
          actorUserId,
          targetUser!.id,
          tx,
        );
        if (latestDeclined?.respondedAt && env.FRIEND_REQUEST_COOLDOWN_SECONDS > 0) {
          const elapsedMs = Date.now() - latestDeclined.respondedAt.getTime();
          const cooldownMs = env.FRIEND_REQUEST_COOLDOWN_SECONDS * 1000;
          if (elapsedMs < cooldownMs) {
            const waitSec = Math.ceil((cooldownMs - elapsedMs) / 1000);
            throw new AppError(
              429,
              "FRIEND_REQUEST_COOLDOWN",
              `Please wait ${waitSec}s before sending another friend request to @${targetUser!.username}`,
            );
          }
        }

        const createdReq = await friendsRepository.createFriendRequest(
          actorUserId,
          targetUser!.id,
          tx,
        );
        return { kind: "created" as const, createdReq };
      });

      if (outcome.kind === "auto_accepted") {
        const actorDto: FriendshipDTO = {
          id: outcome.friendshipRow.id,
          friendId: targetUser.id,
          createdAt: outcome.friendshipRow.createdAt.toISOString(),
          friend: targetPublic,
        };
        const targetDto: FriendshipDTO = {
          id: outcome.friendshipRow.id,
          friendId: actorUserId,
          createdAt: outcome.friendshipRow.createdAt.toISOString(),
          friend: actorPublic,
        };

        const broadcaster = getWsBroadcaster();
        broadcaster.emitToUsers([actorUserId], {
          type: "friend.request.accepted",
          requestId: outcome.requestId,
          friendship: actorDto,
        });
        broadcaster.emitToUsers([targetUser.id], {
          type: "friend.request.accepted",
          requestId: outcome.requestId,
          friendship: targetDto,
        });
        await broadcaster.syncPresenceForPair(actorUserId, targetUser.id);

        await notificationsService.createAndEmit({
          recipientId: targetUser.id,
          actorId: actorUserId,
          notificationType: "friend_accepted",
          referenceId: outcome.requestId,
          title: "Friend request accepted",
          body: `${actorPublic.profile?.displayName || actorPublic.username} (@${actorPublic.username}) accepted your friend request.`,
        });

        return { friendship: actorDto, autoAccepted: true };
      }

      const receiverRequestDto: FriendRequestDTO = {
        id: outcome.createdReq.id,
        senderId: actorUserId,
        receiverId: targetUser.id,
        status: outcome.createdReq.status,
        createdAt: outcome.createdReq.createdAt.toISOString(),
        respondedAt: null,
        peer: {
          ...actorPublic,
          profile: actorPublic.profile
            ? {
                displayName: actorPublic.profile.displayName,
                bio: null,
                avatarUrl: actorPublic.profile.avatarUrl,
                statusText: null,
                lastSeenAt: null,
              }
            : null,
        },
      };

      const senderRequestDto: FriendRequestDTO = {
        ...receiverRequestDto,
        peer: {
          ...targetPublic,
          profile: targetPublic.profile
            ? {
                displayName: targetPublic.profile.displayName,
                bio: null,
                avatarUrl: targetPublic.profile.avatarUrl,
                statusText: null,
                lastSeenAt: null,
              }
            : null,
        },
      };

      getWsBroadcaster().emitToUsers([targetUser.id], {
        type: "friend.request.received",
        request: receiverRequestDto,
      });

      await notificationsService.createAndEmit({
        recipientId: targetUser.id,
        actorId: actorUserId,
        notificationType: "friend_request",
        referenceId: outcome.createdReq.id,
        title: "New friend request",
        body: `${actorPublic.profile?.displayName || actorPublic.username} (@${actorPublic.username}) sent you a friend request.`,
      });

      return { request: senderRequestDto, autoAccepted: false };
    } catch (err) {
      if (isUniqueViolation(err, "uq_friend_requests_pending_pair")) {
        throw new ConflictError("A pending friend request already exists", "REQUEST_ALREADY_EXISTS");
      }
      throw err;
    }
  }

  async acceptFriendRequest(
    actorUserId: number,
    requestId: number,
  ): Promise<FriendshipDTO> {
    const req = await friendsRepository.findRequestById(requestId);
    if (!req) {
      throw new NotFoundError("Friend request not found", "FRIEND_REQUEST_NOT_FOUND");
    }
    if (req.receiverId !== actorUserId) {
      throw new ForbiddenError(
        "You can only accept friend requests sent to you",
        "FORBIDDEN",
      );
    }
    if (req.status !== "pending") {
      throw new ConflictError(
        `Friend request is already ${req.status}`,
        "REQUEST_NOT_PENDING",
      );
    }

    const sender = await usersRepository.findById(req.senderId);
    if (!sender || !sender.isActive) {
      throw new NotFoundError("Sender account is no longer active", "USER_NOT_FOUND");
    }

    const blocked = await usersRepository.isEitherBlocked(actorUserId, req.senderId);
    if (blocked) {
      throw new ForbiddenError("Cannot accept request from a blocked user", "USER_BLOCKED");
    }

    const friendshipRow = await getDb().transaction(async (tx) => {
      await friendsRepository.updateRequestStatus(requestId, "accepted", tx);
      return friendsRepository.createFriendship(actorUserId, req.senderId, tx);
    });

    const actorPublic =
      (await usersRepository.findPublicById(actorUserId, { includePrivatePreferences: false })) ??
      toPublicUser((await usersRepository.findById(actorUserId))!);
    const senderPublic =
      (await usersRepository.findPublicById(req.senderId, { includePrivatePreferences: false })) ??
      toPublicUser(sender);

    const broadcaster = getWsBroadcaster();
    const receiverFriendshipDto: FriendshipDTO = {
      id: friendshipRow.id,
      friendId: req.senderId,
      createdAt: friendshipRow.createdAt.toISOString(),
      friend: {
        ...senderPublic,
        profile: senderPublic.profile
          ? {
              ...senderPublic.profile,
              isOnline: broadcaster.isUserVisiblyOnline(req.senderId),
            }
          : null,
      },
    };
    const senderFriendshipDto: FriendshipDTO = {
      id: friendshipRow.id,
      friendId: actorUserId,
      createdAt: friendshipRow.createdAt.toISOString(),
      friend: {
        ...actorPublic,
        profile: actorPublic.profile
          ? {
              ...actorPublic.profile,
              isOnline: broadcaster.isUserVisiblyOnline(actorUserId),
            }
          : null,
      },
    };

    broadcaster.emitToUsers([actorUserId], {
      type: "friend.request.accepted",
      requestId,
      friendship: receiverFriendshipDto,
    });
    broadcaster.emitToUsers([req.senderId], {
      type: "friend.request.accepted",
      requestId,
      friendship: senderFriendshipDto,
    });
    await broadcaster.syncPresenceForPair(actorUserId, req.senderId);

    await notificationsService.createAndEmit({
      recipientId: req.senderId,
      actorId: actorUserId,
      notificationType: "friend_accepted",
      referenceId: requestId,
      title: "Friend request accepted",
      body: `${actorPublic.profile?.displayName || actorPublic.username} (@${actorPublic.username}) accepted your friend request.`,
    });

    return receiverFriendshipDto;
  }

  async declineFriendRequest(actorUserId: number, requestId: number): Promise<void> {
    const req = await friendsRepository.findRequestById(requestId);
    if (!req) {
      throw new NotFoundError("Friend request not found", "FRIEND_REQUEST_NOT_FOUND");
    }
    if (req.receiverId !== actorUserId) {
      throw new ForbiddenError(
        "You can only decline friend requests sent to you",
        "FORBIDDEN",
      );
    }
    if (req.status !== "pending") {
      throw new ConflictError(`Friend request is already ${req.status}`, "REQUEST_NOT_PENDING");
    }

    await friendsRepository.updateRequestStatus(requestId, "declined");
    getWsBroadcaster().emitToUsers([req.senderId, actorUserId], {
      type: "friend.request.declined",
      requestId,
      receiverId: actorUserId,
    });
  }

  async cancelFriendRequest(actorUserId: number, requestId: number): Promise<void> {
    const req = await friendsRepository.findRequestById(requestId);
    if (!req) {
      throw new NotFoundError("Friend request not found", "FRIEND_REQUEST_NOT_FOUND");
    }
    if (req.senderId !== actorUserId) {
      throw new ForbiddenError(
        "You can only cancel friend requests you sent",
        "FORBIDDEN",
      );
    }
    if (req.status !== "pending") {
      throw new ConflictError(`Friend request is already ${req.status}`, "REQUEST_NOT_PENDING");
    }

    await friendsRepository.updateRequestStatus(requestId, "cancelled");
    getWsBroadcaster().emitToUsers([req.receiverId, actorUserId], {
      type: "friend.request.cancelled",
      requestId,
      senderId: actorUserId,
    });
  }

  async removeFriend(actorUserId: number, friendUserId: number): Promise<void> {
    if (actorUserId === friendUserId) {
      throw new BadRequestError("Invalid friend user ID", "INVALID_TARGET");
    }

    const removed = await friendsRepository.removeFriendship(actorUserId, friendUserId);
    if (!removed) {
      throw new NotFoundError("Friendship not found", "FRIENDSHIP_NOT_FOUND");
    }

    const broadcaster = getWsBroadcaster();
    broadcaster.emitToUsers([actorUserId], {
      type: "friendship.removed",
      peerUserId: friendUserId,
    });
    broadcaster.emitToUsers([friendUserId], {
      type: "friendship.removed",
      peerUserId: actorUserId,
    });
    // Revoke online/last-seen sharing immediately
    broadcaster.emitToUsers([actorUserId], {
      type: "presence:update",
      userId: friendUserId,
      isOnline: false,
      lastSeenAt: null,
    });
    broadcaster.emitToUsers([friendUserId], {
      type: "presence:update",
      userId: actorUserId,
      isOnline: false,
      lastSeenAt: null,
    });
  }
}

export const friendsService = new FriendsService();
