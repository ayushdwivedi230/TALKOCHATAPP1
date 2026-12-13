import { useEffect, useState } from "react";
import {
  Check,
  Clock,
  Loader2,
  MessageSquare,
  Search,
  ShieldBan,
  UserPlus,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar } from "@/components/Avatar";
import { apiRequest } from "@/lib/queryClient";
import type { ExactUserLookupDTO, PublicUser } from "@shared/types";

type LookupUser = NonNullable<ExactUserLookupDTO["user"]>;

interface FindFriendModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUser: PublicUser;
  onStartChat: (userId: number) => void;
  onSocialUpdated: () => void;
}

const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]{3,30}$/;

export function ExactUsernameSearchBox({
  currentUser,
  onStartChat,
  onSocialUpdated,
  autoFocus = false,
}: {
  currentUser: PublicUser;
  onStartChat: (userId: number) => void;
  onSocialUpdated: () => void;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [acting, setActing] = useState(false);
  const [submittedQuery, setSubmittedQuery] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<LookupUser | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const normalizeInput = (raw: string) => raw.trim().replace(/^@+/, "");

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeInput(query);
    setErrorMsg(null);
    setNotFound(false);
    setLookupResult(null);

    if (!cleaned) {
      setErrorMsg("Enter an exact username to search.");
      return;
    }
    if (!USERNAME_PATTERN.test(cleaned)) {
      setErrorMsg(
        "Usernames are 3–30 characters using letters, numbers, dots, underscores, or hyphens.",
      );
      return;
    }
    if (cleaned.toLowerCase() === currentUser.username.toLowerCase()) {
      setErrorMsg("That is your own username.");
      return;
    }

    setSearching(true);
    setSubmittedQuery(cleaned);
    try {
      const res = await apiRequest<ExactUserLookupDTO>(
        "GET",
        `/api/friends/search?username=${encodeURIComponent(cleaned)}`,
      );
      if (res.found && res.user) {
        setLookupResult(res.user);
      } else {
        setNotFound(true);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not search username right now.");
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async () => {
    if (!lookupResult) return;
    setActing(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{
        autoAccepted: boolean;
        request?: { id: number };
      }>("POST", "/api/friends/requests", { targetUserId: lookupResult.id });
      setLookupResult((prev) =>
        prev
          ? {
              ...prev,
              relationshipStatus: res.autoAccepted ? "friends" : "request_sent",
              friendRequestId: res.autoAccepted ? null : (res.request?.id ?? null),
            }
          : null,
      );
      onSocialUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not send friend request.");
    } finally {
      setActing(false);
    }
  };

  const handleCancelRequest = async () => {
    if (!lookupResult?.friendRequestId) return;
    setActing(true);
    setErrorMsg(null);
    try {
      await apiRequest("DELETE", `/api/friends/requests/${lookupResult.friendRequestId}`);
      setLookupResult((prev) =>
        prev
          ? { ...prev, relationshipStatus: "none", friendRequestId: null }
          : null,
      );
      onSocialUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not cancel friend request.");
    } finally {
      setActing(false);
    }
  };

  const handleAcceptRequest = async () => {
    if (!lookupResult?.friendRequestId) return;
    setActing(true);
    setErrorMsg(null);
    try {
      await apiRequest("POST", `/api/friends/requests/${lookupResult.friendRequestId}/accept`);
      setLookupResult((prev) =>
        prev
          ? { ...prev, relationshipStatus: "friends", friendRequestId: null }
          : null,
      );
      onSocialUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not accept friend request.");
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder="Exact username (e.g. bob or @bob)"
            className="pl-9 h-10 bg-background/80 rounded-xl"
            autoFocus={autoFocus}
            data-testid="input-exact-username-search"
          />
        </div>
        <Button
          type="submit"
          disabled={searching}
          className="h-10 px-4 rounded-xl"
          data-testid="button-search-username"
        >
          {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : "Find"}
        </Button>
      </form>

      <p className="text-[11px] text-muted-foreground leading-relaxed">
        Talko keeps profiles private. Enter someone&apos;s complete username (case-insensitive) to send a friend request.
      </p>

      {errorMsg && (
        <div
          className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
          data-testid="friend-search-error"
        >
          {errorMsg}
        </div>
      )}

      {notFound && submittedQuery && (
        <div
          className="rounded-xl border border-border bg-card/60 p-4 text-center space-y-1"
          data-testid="friend-search-not-found"
        >
          <p className="text-sm font-medium text-foreground">No user found</p>
          <p className="text-xs text-muted-foreground">
            Check the exact spelling of <span className="font-mono">@{submittedQuery}</span> and try again.
          </p>
        </div>
      )}

      {lookupResult && (
        <div
          className="rounded-2xl border border-border bg-card p-3.5 flex items-center justify-between gap-3 animate-in fade-in-0 duration-150"
          data-testid={`friend-search-result-${lookupResult.username}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Avatar
              username={lookupResult.username}
              avatarUrl={lookupResult.avatarUrl}
              size="md"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground truncate">
                {lookupResult.displayName || lookupResult.username}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                @{lookupResult.username}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {lookupResult.relationshipStatus === "none" && (
              <Button
                type="button"
                size="sm"
                onClick={handleSendRequest}
                disabled={acting}
                className="gap-1.5 rounded-xl"
                data-testid="button-send-friend-request"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Add Friend
              </Button>
            )}

            {lookupResult.relationshipStatus === "request_sent" && (
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground px-2.5 py-1 rounded-lg bg-muted">
                  <Clock className="w-3.5 h-3.5" />
                  Request Sent
                </span>
                {lookupResult.friendRequestId && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleCancelRequest}
                    disabled={acting}
                    className="h-8 rounded-xl"
                    data-testid="button-cancel-found-request"
                  >
                    <X className="w-3.5 h-3.5 mr-1" />
                    Cancel
                  </Button>
                )}
              </div>
            )}

            {lookupResult.relationshipStatus === "request_received" && (
              <Button
                type="button"
                size="sm"
                onClick={handleAcceptRequest}
                disabled={acting}
                className="gap-1.5 rounded-xl"
                data-testid="button-accept-found-request"
              >
                <Check className="w-3.5 h-3.5" />
                Accept Request
              </Button>
            )}

            {lookupResult.relationshipStatus === "friends" && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => onStartChat(lookupResult.id)}
                className="gap-1.5 rounded-xl"
                data-testid="button-start-chat-found-friend"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Start Chat
              </Button>
            )}

            {lookupResult.relationshipStatus === "unavailable" && (
              <span
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground px-2.5 py-1 rounded-lg bg-muted"
                data-testid="friend-status-unavailable"
              >
                <ShieldBan className="w-3.5 h-3.5" />
                Unavailable
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function FindFriendModal({
  open,
  onOpenChange,
  currentUser,
  onStartChat,
  onSocialUpdated,
}: FindFriendModalProps) {
  const [sessionKey, setSessionKey] = useState(0);

  useEffect(() => {
    if (open) {
      setSessionKey((k) => k + 1);
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="find-friend-modal">
        <DialogHeader>
          <DialogTitle className="font-display text-lg">Add a Friend</DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            Your username is{" "}
            <span className="font-mono font-medium text-foreground">
              @{currentUser.username}
            </span>
            . Search your friend&apos;s exact Talko username below.
          </DialogDescription>
        </DialogHeader>

        <ExactUsernameSearchBox
          key={sessionKey}
          currentUser={currentUser}
          onStartChat={(userId) => {
            onStartChat(userId);
            onOpenChange(false);
          }}
          onSocialUpdated={onSocialUpdated}
          autoFocus
        />
      </DialogContent>
    </Dialog>
  );
}
