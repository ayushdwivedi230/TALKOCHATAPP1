import { Check, MessageSquare, Plus, UsersRound, X } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { ConversationDTO, GroupInvitationDTO } from "@shared/types";

interface GroupsViewProps {
  groups: ConversationDTO[];
  invitations: GroupInvitationDTO[];
  onCreateGroup: () => void;
  onOpenGroup: (conversationId: number) => void;
  onAcceptInvitation: (invitationId: number) => void;
  onDeclineInvitation: (invitationId: number) => void;
}

export function GroupsView({
  groups,
  invitations,
  onCreateGroup,
  onOpenGroup,
  onAcceptInvitation,
  onDeclineInvitation,
}: GroupsViewProps) {
  return (
    <div
      className="flex-1 flex flex-col h-full overflow-hidden"
      style={{ backgroundColor: "hsl(var(--workspace-bg))" }}
      data-testid="groups-view"
    >
      <div className="border-b border-border bg-card/55 px-6 py-5 flex-shrink-0">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              Private Groups
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Invite accepted friends to private groups. Accept or decline invitations before joining.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={onCreateGroup}
            className="gap-1.5 rounded-xl"
            data-testid="groups-view-create-btn"
          >
            <Plus className="w-4 h-4" />
            Create Group
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="max-w-4xl mx-auto space-y-6">
          {invitations.length > 0 && (
            <section className="space-y-3" data-testid="group-invitations-section">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Pending Group Invitations
                </h2>
                <Badge variant="default" className="h-5 px-2 text-[11px]">
                  {invitations.length}
                </Badge>
              </div>
              <div className="space-y-2.5">
                {invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="rounded-2xl border border-primary/30 bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    data-testid={`group-invitation-${inv.conversationId}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        username={inv.groupName}
                        avatarUrl={inv.groupAvatarUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {inv.groupName}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          Invited by {inv.inviter.profile?.displayName || inv.inviter.username} (@
                          {inv.inviter.username}) · {inv.memberCount} members
                        </p>
                        {inv.groupDescription && (
                          <p className="text-xs text-muted-foreground/85 mt-0.5 line-clamp-1">
                            {inv.groupDescription}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => onAcceptInvitation(inv.id)}
                        className="rounded-xl gap-1.5"
                        data-testid={`accept-group-invite-${inv.conversationId}`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        Accept
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => onDeclineInvitation(inv.id)}
                        className="rounded-xl gap-1.5"
                        data-testid={`decline-group-invite-${inv.conversationId}`}
                      >
                        <X className="w-3.5 h-3.5" />
                        Decline
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Your Groups ({groups.length})
            </h2>

            {groups.length === 0 ? (
              <div
                className="rounded-2xl border border-border bg-card/70 p-10 text-center space-y-3"
                data-testid="groups-empty-state"
              >
                <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
                  <UsersRound className="w-6 h-6" />
                </div>
                <h3 className="font-display text-lg font-semibold">
                  No private groups yet
                </h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Create a private group and invite accepted friends, or wait for an invitation to arrive.
                </p>
                <Button
                  type="button"
                  onClick={onCreateGroup}
                  className="rounded-xl gap-2"
                >
                  <Plus className="w-4 h-4" />
                  Create a Private Group
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {groups.map((g) => (
                  <div
                    key={g.id}
                    className="rounded-2xl border border-border bg-card p-4 flex items-center justify-between gap-3 hover:border-primary/35 transition-colors"
                    data-testid={`group-card-${g.id}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        username={g.name || "Group"}
                        avatarUrl={g.avatarUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold truncate">{g.name}</p>
                          {g.unreadCount > 0 && (
                            <Badge variant="default" className="h-4 px-1.5 text-[10px]">
                              {g.unreadCount}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground truncate">
                          {g.members.length} members
                          {g.description ? ` · ${g.description}` : ""}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => onOpenGroup(g.id)}
                      className="rounded-xl gap-1.5 flex-shrink-0"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Open
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
