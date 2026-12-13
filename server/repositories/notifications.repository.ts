import { and, desc, eq, isNull, sql } from "drizzle-orm";
import {
  notifications,
  users,
  userProfiles,
  type NotificationType,
} from "@shared/schema";
import type { NotificationDTO } from "@shared/types";
import { getDb, type AppDatabase } from "../db";

export class NotificationsRepository {
  async create(
    data: {
      recipientId: number;
      actorId?: number | null;
      notificationType: NotificationType;
      referenceId?: number | null;
      title: string;
      body: string;
    },
    db: AppDatabase = getDb(),
  ): Promise<NotificationDTO> {
    const [inserted] = await db
      .insert(notifications)
      .values({
        recipientId: data.recipientId,
        actorId: data.actorId ?? null,
        notificationType: data.notificationType,
        referenceId: data.referenceId ?? null,
        title: data.title,
        body: data.body,
      })
      .returning();

    let actor = null;
    if (inserted.actorId) {
      const [actorRow] = await db
        .select({ user: users, profile: userProfiles })
        .from(users)
        .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
        .where(eq(users.id, inserted.actorId));
      if (actorRow) {
        actor = {
          id: actorRow.user.id,
          username: actorRow.user.username,
          isActive: actorRow.user.isActive,
          createdAt: actorRow.user.createdAt.toISOString(),
          profile: actorRow.profile
            ? {
                displayName: actorRow.profile.displayName ?? null,
                bio: null,
                avatarUrl: actorRow.profile.avatarUrl ?? null,
                statusText: null,
                lastSeenAt: null,
              }
            : null,
        };
      }
    }

    return {
      id: inserted.id,
      recipientId: inserted.recipientId,
      actorId: inserted.actorId ?? null,
      notificationType: inserted.notificationType,
      referenceId: inserted.referenceId ?? null,
      title: inserted.title,
      body: inserted.body,
      readAt: inserted.readAt ? inserted.readAt.toISOString() : null,
      createdAt: inserted.createdAt.toISOString(),
      actor,
    };
  }

  async listForRecipient(
    recipientId: number,
    limit = 50,
    db: AppDatabase = getDb(),
  ): Promise<{ notifications: NotificationDTO[]; unreadCount: number }> {
    const rows = await db
      .select({
        notif: notifications,
        actorUser: users,
        actorProfile: userProfiles,
      })
      .from(notifications)
      .leftJoin(users, eq(notifications.actorId, users.id))
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(eq(notifications.recipientId, recipientId))
      .orderBy(desc(notifications.createdAt))
      .limit(limit);

    const [unreadRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.recipientId, recipientId), isNull(notifications.readAt)));

    return {
      notifications: rows.map((r) => ({
        id: r.notif.id,
        recipientId: r.notif.recipientId,
        actorId: r.notif.actorId ?? null,
        notificationType: r.notif.notificationType,
        referenceId: r.notif.referenceId ?? null,
        title: r.notif.title,
        body: r.notif.body,
        readAt: r.notif.readAt ? r.notif.readAt.toISOString() : null,
        createdAt: r.notif.createdAt.toISOString(),
        actor: r.actorUser
          ? {
              id: r.actorUser.id,
              username: r.actorUser.username,
              isActive: r.actorUser.isActive,
              createdAt: r.actorUser.createdAt.toISOString(),
              profile: r.actorProfile
                ? {
                    displayName: r.actorProfile.displayName ?? null,
                    bio: null,
                    avatarUrl: r.actorProfile.avatarUrl ?? null,
                    statusText: null,
                    lastSeenAt: null,
                  }
                : null,
            }
          : null,
      })),
      unreadCount: unreadRow?.count ?? 0,
    };
  }

  async markRead(
    notificationId: number,
    recipientId: number,
    db: AppDatabase = getDb(),
  ): Promise<boolean> {
    const updated = await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(notifications.id, notificationId),
          eq(notifications.recipientId, recipientId),
          isNull(notifications.readAt),
        ),
      )
      .returning({ id: notifications.id });
    return updated.length > 0;
  }

  async markAllRead(recipientId: number, db: AppDatabase = getDb()): Promise<void> {
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.recipientId, recipientId), isNull(notifications.readAt)));
  }
}

export const notificationsRepository = new NotificationsRepository();
