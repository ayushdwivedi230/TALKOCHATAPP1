import {
  MessageSquare,
  Users,
  UsersRound,
  Bell,
  Bookmark,
  Settings,
  Sun,
  Moon,
  LogOut,
  Phone,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TalkoLogo } from "@/components/brand/TalkoLogo";
import { Avatar } from "@/components/Avatar";
import type { PublicUser } from "@shared/types";
import type { WsConnectionState } from "@/lib/ws-client";

export type NavSection =
  | "chats"
  | "friends"
  | "groups"
  | "notifications"
  | "calls"
  | "saved"
  | "archived"
  | "settings";

interface NavigationRailProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  totalUnread: number;
  incomingFriendRequestsCount: number;
  pendingGroupInvitesCount: number;
  unreadNotificationsCount: number;
  darkMode: boolean;
  onToggleTheme: () => void;
  wsState: WsConnectionState;
  user: PublicUser;
  onLogout: () => void;
}

const DESKTOP_NAV_ITEMS: { id: NavSection; label: string; icon: typeof MessageSquare }[] = [
  { id: "chats", label: "Chats", icon: MessageSquare },
  { id: "friends", label: "Friends", icon: Users },
  { id: "groups", label: "Groups", icon: UsersRound },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "settings", label: "Settings", icon: Settings },
];

const SECONDARY_UTILITY_ITEMS: { id: NavSection; label: string; icon: typeof MessageSquare }[] = [
  { id: "saved", label: "Saved Notes", icon: Bookmark },
  { id: "calls", label: "Calls", icon: Phone },
];

const MOBILE_NAV_ITEMS: { id: NavSection; label: string; icon: typeof MessageSquare }[] = [
  { id: "chats", label: "Chats", icon: MessageSquare },
  { id: "friends", label: "Friends", icon: Users },
  { id: "groups", label: "Groups", icon: UsersRound },
  { id: "notifications", label: "Alerts", icon: Bell },
  { id: "settings", label: "Settings", icon: Settings },
];

function formatBadgeCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}

export function NavigationRail({
  activeSection,
  onSelectSection,
  totalUnread,
  incomingFriendRequestsCount,
  pendingGroupInvitesCount,
  unreadNotificationsCount,
  darkMode,
  onToggleTheme,
  wsState,
  user,
  onLogout,
}: NavigationRailProps) {
  const badgeFor = (id: NavSection): number => {
    if (id === "chats") return totalUnread;
    if (id === "friends") return incomingFriendRequestsCount;
    if (id === "groups") return pendingGroupInvitesCount;
    if (id === "notifications") return unreadNotificationsCount;
    return 0;
  };
  return (
    <nav
      aria-label="Primary navigation"
      className="hidden md:flex flex-col items-center justify-between w-[68px] flex-shrink-0 border-r border-border py-3.5 select-none"
      style={{ backgroundColor: "hsl(var(--rail-bg))" }}
    >
      <div className="flex flex-col items-center gap-4 w-full">
        <button
          type="button"
          onClick={() => onSelectSection("chats")}
          className="p-1 rounded-xl hover:opacity-90 transition-opacity"
          title="Talko"
        >
          <TalkoLogo size="sm" showWordmark={false} />
        </button>

        <div className="w-8 h-px bg-border" />

        <div className="flex flex-col items-center gap-1.5 w-full px-2">
          {DESKTOP_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              activeSection === item.id ||
              (item.id === "chats" && activeSection === "archived");
            const badge = badgeFor(item.id);
            return (
              <Tooltip key={item.id}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => onSelectSection(item.id)}
                    data-testid={`nav-${item.id}`}
                    aria-label={item.label}
                    className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                      active
                        ? "bg-primary/15 text-primary"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
                    }`}
                  >
                    {active && (
                      <span className="absolute left-0 top-2.5 bottom-2.5 w-0.5 rounded-r bg-primary" />
                    )}
                    <Icon className="w-[19px] h-[19px]" />
                    {badge > 0 && (
                      <span
                        data-testid={`nav-badge-${item.id}`}
                        className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold flex items-center justify-center"
                      >
                        {formatBadgeCount(badge)}
                      </span>
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">{item.label}</TooltipContent>
              </Tooltip>
            );
          })}

          <div className="w-6 h-px bg-border/80 my-1" />

          {SECONDARY_UTILITY_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <Tooltip key={item.id}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => onSelectSection(item.id)}
                    data-testid={`nav-${item.id}`}
                    aria-label={item.label}
                    className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                      active
                        ? "bg-primary/15 text-primary"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
                    }`}
                  >
                    <Icon className="w-[17px] h-[17px]" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">{item.label}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col items-center gap-2.5 px-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <div
              className="flex items-center justify-center w-8 h-5"
              aria-label={`Connection status: ${wsState}`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  wsState === "connected"
                    ? "bg-chart-2"
                    : wsState === "reconnecting" || wsState === "connecting"
                      ? "bg-chart-3 animate-pulse"
                      : "bg-destructive"
                }`}
              />
            </div>
          </TooltipTrigger>
          <TooltipContent side="right">Sync: {wsState}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onToggleTheme}
              data-testid="button-theme-toggle"
              aria-label="Toggle appearance"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {darkMode ? "Switch to warm light" : "Switch to charcoal dark"}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => onSelectSection("settings")}
              data-testid="button-profile-settings"
              aria-label="Profile & Settings"
              className="rounded-full hover:ring-2 hover:ring-primary/40 transition-all"
            >
              <Avatar
                username={user.username}
                avatarUrl={user.profile?.avatarUrl}
                size="sm"
                online={wsState === "connected"}
              />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {user.profile?.displayName || user.username}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onLogout}
              data-testid="button-logout"
              aria-label="Sign out"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">Sign out</TooltipContent>
        </Tooltip>
      </div>
    </nav>
  );
}

interface MobileBottomNavProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  totalUnread: number;
  incomingFriendRequestsCount: number;
  pendingGroupInvitesCount: number;
  unreadNotificationsCount: number;
}

export function MobileBottomNav({
  activeSection,
  onSelectSection,
  totalUnread,
  incomingFriendRequestsCount,
  pendingGroupInvitesCount,
  unreadNotificationsCount,
}: MobileBottomNavProps) {
  const badgeFor = (id: NavSection): number => {
    if (id === "chats") return totalUnread;
    if (id === "friends") return incomingFriendRequestsCount;
    if (id === "groups") return pendingGroupInvitesCount;
    if (id === "notifications") return unreadNotificationsCount;
    return 0;
  };
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden flex items-center justify-around border-t border-border h-14 px-1 flex-shrink-0 pb-safe"
      style={{ backgroundColor: "hsl(var(--rail-bg))" }}
    >
      {MOBILE_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active =
          activeSection === item.id ||
          (item.id === "chats" && activeSection === "archived");
        const badge = badgeFor(item.id);
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectSection(item.id)}
            data-testid={`mobile-nav-${item.id}`}
            className={`relative flex flex-col items-center justify-center gap-0.5 px-3 py-1.5 rounded-lg text-[10px] font-medium min-h-[44px] ${
              active ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <Icon className="w-[18px] h-[18px]" />
            <span>{item.label}</span>
            {badge > 0 && (
              <span className="absolute top-1 right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-semibold flex items-center justify-center">
                {badge > 9 ? "9+" : badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
