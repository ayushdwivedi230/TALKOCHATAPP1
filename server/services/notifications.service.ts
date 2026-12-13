import type { NotificationType } from "@shared/schema";
import type { NotificationDTO } from "@shared/types";
import type { AppDatabase } from "../db";
import { notificationsRepository } from "../repositories/notifications.repository";
import { NotFoundError } from "../utils/errors";
import { getWsBroadcaster } from "./ws-broadcaster";

export class NotificationsService {
  async createAndEmit(
    data: {
      recipientId: number;
      actorId?: number | null;
      notificationType: NotificationType;
      referenceId?: number | null;
      title: string;
      body: string;
    },
    db?: AppDatabase,
  ): Promise<NotificationDTO> {
    const dto = await notificationsRepository.create(data, db);
    getWsBroadcaster().emitToUsers([data.recipientId], {
      type: "notification.created",
      notification: dto,
    });
    return dto;
  }

  async list(recipientId: number): Promise<{ notifications: NotificationDTO[]; unreadCount: number }> {
    return notificationsRepository.listForRecipient(recipientId, 50);
  }

  async markRead(actorUserId: number, notificationId: number): Promise<void> {
    const updated = await notificationsRepository.markRead(notificationId, actorUserId);
    if (!updated) {
      // Confirm existence or allow idempotent read on owned notification
      const list = await notificationsRepository.listForRecipient(actorUserId, 100);
      const exists = list.notifications.some((n) => n.id === notificationId);
      if (!exists) {
        throw new NotFoundError("Notification not found", "NOTIFICATION_NOT_FOUND");
      }
    }
  }

  async markAllRead(actorUserId: number): Promise<void> {
    await notificationsRepository.markAllRead(actorUserId);
  }
}

export const notificationsService = new NotificationsService();
