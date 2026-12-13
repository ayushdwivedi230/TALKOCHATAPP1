import { Check, Copy, Palette, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { WelcomeCorrespondenceIllustration } from "@/components/brand/Illustrations";
import { ThoughtOfTheDay } from "./ThoughtOfTheDay";
import { getWallpaperLayerStyle } from "@/lib/wallpapers";
import type { PublicUser } from "@shared/types";

interface WelcomeWorkspaceProps {
  user: PublicUser;
  hasFriends: boolean;
  hasConversations: boolean;
  darkMode: boolean;
  wallpaperId: string;
  wallpaperCustomUrl: string | null;
  wallpaperOpacity: number;
  onAddFriend: () => void;
  onCopyUsername: () => void;
  onNewGroup: () => void;
  onOpenWallpapers: () => void;
  onShareThought: (quote: string) => void;
}

function getTimeGreeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function WelcomeWorkspace({
  user,
  hasFriends,
  hasConversations,
  darkMode,
  wallpaperId,
  wallpaperCustomUrl,
  wallpaperOpacity,
  onAddFriend,
  onCopyUsername,
  onNewGroup,
  onOpenWallpapers,
  onShareThought,
}: WelcomeWorkspaceProps) {
  const [copied, setCopied] = useState(false);
  const firstName = user.profile?.displayName || user.username;
  const wallpaperStyle = getWallpaperLayerStyle(
    wallpaperId,
    wallpaperCustomUrl,
    wallpaperOpacity,
    darkMode,
  );

  const handleCopy = () => {
    onCopyUsername();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="relative flex-1 flex flex-col items-center justify-center p-6 sm:p-10 overflow-y-auto"
      style={{ backgroundColor: "hsl(var(--workspace-bg))" }}
      data-testid="welcome-workspace"
    >
      {/* Subtle Wallpaper Artwork Layer */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={wallpaperStyle}
        aria-hidden="true"
      />

      <div className="relative z-10 max-w-xl w-full text-center space-y-5 my-auto">
        <WelcomeCorrespondenceIllustration />

        <div className="space-y-2.5">
          <h2 className="font-editorial text-3xl sm:text-4xl font-medium tracking-tight text-foreground">
            {getTimeGreeting()}, {firstName}.
          </h2>
          {!hasConversations ? (
            <p className="text-sm sm:text-base text-muted-foreground max-w-md mx-auto leading-relaxed">
              Your conversations start here. Find your friends by their username and start making connections.
            </p>
          ) : (
            <p className="text-sm sm:text-base text-muted-foreground max-w-md mx-auto leading-relaxed">
              Pick up a conversation from your private sidebar, invite accepted friends to a group, or connect with someone new.
            </p>
          )}
        </div>

        {/* Unique Talko Username Pill + Copy */}
        <div className="inline-flex items-center gap-2 rounded-2xl border border-border bg-card/85 px-3.5 py-2 shadow-sm">
          <span className="text-xs text-muted-foreground">Your username:</span>
          <span
            className="font-mono text-xs sm:text-sm font-semibold text-foreground"
            data-testid="welcome-username-badge"
          >
            @{user.username}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleCopy}
            className="h-7 px-2 rounded-lg gap-1 text-xs"
            data-testid="welcome-copy-username"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-primary" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy
              </>
            )}
          </Button>
        </div>

        {!hasFriends && (
          <p className="text-xs text-muted-foreground/90 max-w-md mx-auto leading-relaxed">
            Talko is private by design—only people you connect with as friends can message you or invite you to groups. Conversations appear once you accept a friend request.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Button
            type="button"
            onClick={onAddFriend}
            className="gap-2 rounded-xl px-5"
            data-testid="welcome-add-friend"
          >
            <UserPlus className="w-4 h-4" />
            Add a Friend
          </Button>
          {hasFriends && (
            <Button
              type="button"
              variant="outline"
              onClick={onNewGroup}
              className="gap-2 rounded-xl bg-card/80"
              data-testid="welcome-new-group"
            >
              <Users className="w-4 h-4" />
              Create Group
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            onClick={onOpenWallpapers}
            className="gap-2 rounded-xl text-muted-foreground hover:text-foreground"
          >
            <Palette className="w-4 h-4" />
            Wallpapers
          </Button>
        </div>

        <div className="pt-2">
          <ThoughtOfTheDay variant="featured" onShare={onShareThought} />
        </div>
      </div>
    </div>
  );
}
