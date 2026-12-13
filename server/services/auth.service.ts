import type { PublicUser, SessionDTO } from "@shared/types";
import { getEnv } from "../config/env";
import { getDb } from "../db";
import { conversationsRepository } from "../repositories/conversations.repository";
import { sessionsRepository } from "../repositories/sessions.repository";
import { toPublicUser, usersRepository } from "../repositories/users.repository";
import {
  generateOpaqueToken,
  generateUuid,
  hashPassword,
  sha256,
  signAccessToken,
  verifyPassword,
} from "../utils/crypto";
import { isUniqueViolation } from "../utils/db-errors";
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from "../utils/errors";
import { logger } from "../config/logger";
import { usersService } from "./users.service";

export interface ClientMetadata {
  userAgent?: string | null;
  ipAddress?: string | null;
}

export interface AuthResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  sessionId: string;
}

export class AuthService {
  private computeRefreshExpiry(): Date {
    const { REFRESH_TOKEN_TTL_DAYS } = getEnv();
    return new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  }

  async register(
    input: { username: string; password: string; displayName?: string },
    meta: ClientMetadata,
  ): Promise<AuthResult> {
    const existing = await usersRepository.findByUsernameNormalized(input.username);
    if (existing) {
      throw new ConflictError("Username is already taken", "USERNAME_TAKEN");
    }

    const passwordHash = await hashPassword(input.password);
    const rawRefreshToken = generateOpaqueToken(32);
    const refreshTokenHash = sha256(rawRefreshToken);
    const sessionId = generateUuid();
    const tokenFamily = generateUuid();
    const expiresAt = this.computeRefreshExpiry();

    try {
      const { user, profile } = await getDb().transaction(async (tx) => {
        const createdUser = await usersRepository.createUser(
          {
            username: input.username,
            password: passwordHash,
          },
          tx,
        );

        const createdProfile = await usersRepository.createOrUpdateProfile(
          createdUser.id,
          {
            displayName: input.displayName ?? createdUser.username,
            lastSeenAt: new Date(),
          },
          tx,
        );

        await sessionsRepository.create(
          {
            id: sessionId,
            userId: createdUser.id,
            refreshTokenHash,
            tokenFamily,
            userAgent: meta.userAgent ?? null,
            ipAddress: meta.ipAddress ?? null,
            expiresAt,
          },
          tx,
        );

        return { user: createdUser, profile: createdProfile };
      });

      const accessToken = signAccessToken(user.id, sessionId, user.username);
      logger.info("auth.registered", { userId: user.id, sessionId });

      return {
        user: toPublicUser(user, profile),
        accessToken,
        refreshToken: rawRefreshToken,
        sessionId,
      };
    } catch (err) {
      if (isUniqueViolation(err, "username")) {
        throw new ConflictError("Username is already taken", "USERNAME_TAKEN");
      }
      throw err;
    }
  }

  async login(
    input: { username: string; password: string },
    meta: ClientMetadata,
  ): Promise<AuthResult> {
    const user = await usersRepository.findByUsername(input.username);
    if (!user || !user.isActive) {
      throw new UnauthorizedError("Invalid username or password", "INVALID_CREDENTIALS");
    }

    const valid = await verifyPassword(input.password, user.password);
    if (!valid) {
      throw new UnauthorizedError("Invalid username or password", "INVALID_CREDENTIALS");
    }

    const rawRefreshToken = generateOpaqueToken(32);
    const refreshTokenHash = sha256(rawRefreshToken);
    const sessionId = generateUuid();
    const tokenFamily = generateUuid();
    const expiresAt = this.computeRefreshExpiry();

    const profile = await getDb().transaction(async (tx) => {
      const updatedProfile = await usersRepository.createOrUpdateProfile(
        user.id,
        { lastSeenAt: new Date() },
        tx,
      );

      await sessionsRepository.create(
        {
          id: sessionId,
          userId: user.id,
          refreshTokenHash,
          tokenFamily,
          userAgent: meta.userAgent ?? null,
          ipAddress: meta.ipAddress ?? null,
          expiresAt,
        },
        tx,
      );

      return updatedProfile;
    });

    const accessToken = signAccessToken(user.id, sessionId, user.username);
    logger.info("auth.logged_in", { userId: user.id, sessionId });

    return {
      user: toPublicUser(user, profile),
      accessToken,
      refreshToken: rawRefreshToken,
      sessionId,
    };
  }

  async refresh(rawRefreshToken: string, meta: ClientMetadata): Promise<AuthResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedError("Refresh token missing", "INVALID_REFRESH_TOKEN");
    }

    const hash = sha256(rawRefreshToken);
    const existingSession = await sessionsRepository.findByRefreshTokenHash(hash);

    if (!existingSession) {
      throw new UnauthorizedError("Invalid refresh token", "INVALID_REFRESH_TOKEN");
    }

    // Reuse detection: revoked refresh token presented again -> revoke entire token family
    if (existingSession.revokedAt) {
      await sessionsRepository.revokeFamily(existingSession.tokenFamily);
      logger.warn("auth.refresh_token_reuse_detected", {
        userId: existingSession.userId,
        tokenFamily: existingSession.tokenFamily,
      });
      throw new UnauthorizedError(
        "Session compromised; please sign in again",
        "TOKEN_REUSE_DETECTED",
      );
    }

    if (existingSession.expiresAt.getTime() <= Date.now()) {
      await sessionsRepository.revokeById(existingSession.id);
      throw new UnauthorizedError("Refresh token expired", "REFRESH_EXPIRED");
    }

    const user = await usersRepository.findById(existingSession.userId);
    if (!user || !user.isActive) {
      await sessionsRepository.revokeFamily(existingSession.tokenFamily);
      throw new UnauthorizedError("Account unavailable", "UNAUTHORIZED");
    }

    const nextRefreshToken = generateOpaqueToken(32);
    const nextRefreshHash = sha256(nextRefreshToken);
    const nextSessionId = generateUuid();
    const expiresAt = this.computeRefreshExpiry();

    await getDb().transaction(async (tx) => {
      await sessionsRepository.create(
        {
          id: nextSessionId,
          userId: user.id,
          refreshTokenHash: nextRefreshHash,
          tokenFamily: existingSession.tokenFamily,
          userAgent: meta.userAgent ?? existingSession.userAgent ?? null,
          ipAddress: meta.ipAddress ?? existingSession.ipAddress ?? null,
          expiresAt,
        },
        tx,
      );
      await sessionsRepository.markRotated(existingSession.id, nextSessionId, tx);
    });

    const publicUser = (await usersRepository.findPublicById(user.id)) ?? toPublicUser(user);
    const accessToken = signAccessToken(user.id, nextSessionId, user.username);

    logger.info("auth.session_rotated", {
      userId: user.id,
      previousSessionId: existingSession.id,
      sessionId: nextSessionId,
    });

    return {
      user: publicUser,
      accessToken,
      refreshToken: nextRefreshToken,
      sessionId: nextSessionId,
    };
  }

  async logout(sessionId: string): Promise<void> {
    await sessionsRepository.revokeById(sessionId);
    logger.info("auth.logged_out", { sessionId });
  }

  async logoutByRefreshToken(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) return;
    const session = await sessionsRepository.findByRefreshTokenHash(sha256(rawRefreshToken));
    if (session && !session.revokedAt) {
      await sessionsRepository.revokeById(session.id);
      logger.info("auth.logged_out_by_refresh", { sessionId: session.id });
    }
  }

  async logoutAll(userId: number): Promise<void> {
    await sessionsRepository.revokeAllForUser(userId);
    logger.info("auth.logged_out_all", { userId });
  }

  async listSessions(userId: number, currentSessionId: string): Promise<SessionDTO[]> {
    const rows = await sessionsRepository.listActiveByUserId(userId);
    return rows.map((row) => ({
      id: row.id,
      userAgent: row.userAgent ?? null,
      ipAddress: row.ipAddress ?? null,
      expiresAt: row.expiresAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      isCurrent: row.id === currentSessionId,
    }));
  }

  async revokeSession(userId: number, sessionId: string): Promise<void> {
    const revoked = await sessionsRepository.revokeById(sessionId, userId);
    if (!revoked) {
      throw new NotFoundError("Active session not found", "SESSION_NOT_FOUND");
    }
    logger.info("auth.session_revoked", { userId, sessionId });
  }

  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await usersRepository.findById(userId);
    if (!user || !user.isActive) {
      throw new NotFoundError("User not found", "USER_NOT_FOUND");
    }

    const valid = await verifyPassword(currentPassword, user.password);
    if (!valid) {
      throw new UnauthorizedError("Current password is incorrect", "INVALID_CREDENTIALS");
    }

    const newHash = await hashPassword(newPassword);
    await getDb().transaction(async (tx) => {
      await usersRepository.updatePassword(userId, newHash, tx);
      await sessionsRepository.revokeAllForUser(userId, tx);
    });

    logger.info("auth.password_changed", { userId });
  }

  async deleteAccount(userId: number, password: string): Promise<void> {
    const user = await usersRepository.findById(userId);
    if (!user || !user.isActive) {
      throw new NotFoundError("User not found", "USER_NOT_FOUND");
    }

    const valid = await verifyPassword(password, user.password);
    if (!valid) {
      throw new UnauthorizedError("Password is incorrect", "INVALID_CREDENTIALS");
    }

    await getDb().transaction(async (tx) => {
      await sessionsRepository.revokeAllForUser(userId, tx);
      await usersRepository.deleteUser(userId, tx);
    });

    usersService.invalidateUserCache(userId);
    logger.info("auth.account_deleted", { userId });
  }
}

export const authService = new AuthService();
