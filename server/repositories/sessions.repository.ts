import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { sessions, type SessionRow } from "@shared/schema";
import { getDb, type AppDatabase } from "../db";

export class SessionsRepository {
  async create(
    data: {
      id?: string;
      userId: number;
      refreshTokenHash: string;
      tokenFamily: string;
      userAgent?: string | null;
      ipAddress?: string | null;
      expiresAt: Date;
    },
    db: AppDatabase = getDb(),
  ): Promise<SessionRow> {
    const [row] = await db
      .insert(sessions)
      .values({
        ...(data.id ? { id: data.id } : {}),
        userId: data.userId,
        refreshTokenHash: data.refreshTokenHash,
        tokenFamily: data.tokenFamily,
        userAgent: data.userAgent ?? null,
        ipAddress: data.ipAddress ?? null,
        expiresAt: data.expiresAt,
      })
      .returning();
    return row;
  }

  async findById(id: string, db: AppDatabase = getDb()): Promise<SessionRow | undefined> {
    const [row] = await db.select().from(sessions).where(eq(sessions.id, id));
    return row;
  }

  async findActiveById(id: string, db: AppDatabase = getDb()): Promise<SessionRow | undefined> {
    const now = new Date();
    const [row] = await db
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.id, id),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
        ),
      );
    return row;
  }

  async findByRefreshTokenHash(
    refreshTokenHash: string,
    db: AppDatabase = getDb(),
  ): Promise<SessionRow | undefined> {
    const [row] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.refreshTokenHash, refreshTokenHash));
    return row;
  }

  async listActiveByUserId(userId: number, db: AppDatabase = getDb()): Promise<SessionRow[]> {
    const now = new Date();
    return db
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.userId, userId),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
        ),
      )
      .orderBy(desc(sessions.createdAt));
  }

  async markRotated(
    oldSessionId: string,
    newSessionId: string,
    db: AppDatabase = getDb(),
  ): Promise<void> {
    await db
      .update(sessions)
      .set({
        revokedAt: new Date(),
        replacedBySessionId: newSessionId,
      })
      .where(eq(sessions.id, oldSessionId));
  }

  async revokeById(
    sessionId: string,
    userId?: number,
    db: AppDatabase = getDb(),
  ): Promise<boolean> {
    const condition = userId
      ? and(eq(sessions.id, sessionId), eq(sessions.userId, userId), isNull(sessions.revokedAt))
      : and(eq(sessions.id, sessionId), isNull(sessions.revokedAt));

    const updated = await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(condition)
      .returning({ id: sessions.id });
    return updated.length > 0;
  }

  async revokeFamily(tokenFamily: string, db: AppDatabase = getDb()): Promise<void> {
    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.tokenFamily, tokenFamily), isNull(sessions.revokedAt)));
  }

  async revokeAllForUser(userId: number, db: AppDatabase = getDb()): Promise<void> {
    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  }
}

export const sessionsRepository = new SessionsRepository();
