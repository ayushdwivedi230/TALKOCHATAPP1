import { Bell, CheckCheck, Sparkles, Users, UsersRound } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/ui/button";
import type { NotificationDTO } from "@shared/types";

interface NotificationsViewProps {
  notifications: NotificationDTO[];
  unreadCount: number;
  onMarkRead: (notificationId: number) => void;
  onMarkAllRead: () => void;
  onNavigateFromNotification: (notification: NotificationDTO) => void;
}

function formatNotificationContent(n: NotificationDTO): {
  title: string;
  body: string;
  kind: "friend" | "group" | "other";
} {
  const kind =
    n.notificationType === "friend_request" || n.notificationType === "friend_accepted"
      ? "friend"
      : n.notificationType.startsWith("group_")
        ? "group"
        : "other";

  return {
    title: n.title,
    body: n.body,
    kind,
  };
}

export function NotificationsView({
  notifications,
  unreadCount,
  onMarkRead,
  onMarkAllRead,
  onNavigateFromNotification,
}: NotificationsViewProps) {
  return (
    <div
      className="flex-1 flex flex-col h-full overflow-hidden"
      style={{ backgroundColor: "hsl(var(--workspace-bg))" }}
      data-testid="notifications-view"
    >
      <div className="border-b border-border bg-card/55 px-6 py-5 flex-shrink-0">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              Notifications
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Friend requests, acceptances, and private group invitations.
            </p>
          </div>
          {unreadCount > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onMarkAllRead}
              className="gap-1.5 rounded-xl bg-card"
              data-testid="button-mark-all-notifications-read"
            >
              <CheckCheck className="w-4 h-4" />
              Mark all read
            </Button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="max-w-3xl mx-auto space-y-2.5">
          {notifications.length === 0 ? (
            <div
              className="rounded-2xl border border-border bg-card/70 p-10 text-center space-y-2.5"
              data-testid="notifications-empty-state"
            >
              <div className="w-11 h-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
                <Bell className="w-5 h-5" />
              </div>
              <p className="font-display text-base font-semibold">You&apos;re all caught up</p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Notifications for new friend requests, acceptances, and group invitations appear here in real time.
              </p>
            </div>
          ) : (
            notifications.map((n) => {
              const info = formatNotificationContent(n);
              const unread = !n.readAt;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (unread) onMarkRead(n.id);
                    onNavigateFromNotification(n);
                  }}
                  data-testid={`notification-item-${n.id}`}
                  className={`w-full text-left rounded-2xl border p-4 flex items-start gap-3.5 transition-colors ${
                    unread
                      ? "border-primary/35 bg-primary/5 hover:bg-primary/10"
                      : "border-border bg-card/75 hover:bg-card"
                  }`}
                >
                  {n.actor ? (
                    <Avatar
                      username={n.actor.username}
                      avatarUrl={n.actor.profile?.avatarUrl}
                      size="md"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-primary/15 text-primary flex items-center justify-center flex-shrink-0">
                      {info.kind === "friend" ? (
                        <Users className="w-4 h-4" />
                      ) : info.kind === "group" ? (
                        <UsersRound className="w-4 h-4" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground">{info.title}</p>
                      <span className="text-[11px] text-muted-foreground flex-shrink-0">
                        {new Date(n.createdAt).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                      {info.body}
                    </p>
                  </div>

                  {unread && (
                    <span
                      className="w-2.5 h-2.5 rounded-full bg-primary mt-1.5 flex-shrink-0"
                      aria-label="Unread"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
