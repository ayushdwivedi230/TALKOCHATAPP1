import { useState, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { Crown, Trash2, Upload, Shield, UserMinus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { uploadAvatarFile } from "@/lib/upload";
import { Avatar } from "./Avatar";
import type { ConversationDTO, PublicUser } from "@shared/types";

interface GroupManageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversation: ConversationDTO;
  currentUserId: number;
  acceptedFriends: PublicUser[];
  onLeftGroup: () => void;
}

export function GroupManageDialog({
  open,
  onOpenChange,
  conversation,
  currentUserId,
  acceptedFriends,
  onLeftGroup,
}: GroupManageDialogProps) {
  const { toast } = useToast();
  const [name, setName] = useState(conversation.name ?? "");
  const [description, setDescription] = useState(conversation.description ?? "");
  const [avatarUrl, setAvatarUrl] = useState(conversation.avatarUrl ?? "");
  const [addUserId, setAddUserId] = useState<string>("");
  const [transferTargetId, setTransferTargetId] = useState<string>("");
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<{
    userId: number;
    username: string;
    isSelf: boolean;
  } | null>(null);

  useEffect(() => {
    setName(conversation.name ?? "");
    setDescription(conversation.description ?? "");
    setAvatarUrl(conversation.avatarUrl ?? "");
    setConfirmDeleteGroup(false);
    setConfirmRemove(null);
  }, [conversation]);

  const canManage = conversation.myRole === "owner" || conversation.myRole === "admin";
  const isOwner = conversation.myRole === "owner";

  const memberIds = new Set(conversation.members.map((m) => m.userId));
  const invitableFriends = acceptedFriends.filter((u) => !memberIds.has(u.id));
  const transferCandidates = conversation.members.filter((m) => m.userId !== currentUserId);

  const updateGroupMutation = useMutation({
    mutationFn: async () => {
      return apiRequest<{ conversation: ConversationDTO }>(
        "PATCH",
        `/api/conversations/${conversation.id}`,
        {
          name: name.trim(),
          description: description.trim() || null,
          avatarUrl: avatarUrl.trim() || null,
        },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      toast({ title: "Group updated" });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Failed to update group", description: err.message });
    },
  });

  const inviteFriendMutation = useMutation({
    mutationFn: async (userId: number) => {
      return apiRequest("POST", `/api/conversations/${conversation.id}/invitations`, {
        userIds: [userId],
      });
    },
    onSuccess: () => {
      setAddUserId("");
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      toast({ title: "Group invitation sent" });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Failed to invite friend", description: err.message });
    },
  });

  const transferOwnershipMutation = useMutation({
    mutationFn: async (targetUserId: number) => {
      return apiRequest("POST", `/api/conversations/${conversation.id}/transfer-ownership`, {
        targetUserId,
      });
    },
    onSuccess: () => {
      setTransferTargetId("");
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      toast({ title: "Group ownership transferred" });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Transfer failed", description: err.message });
    },
  });

  const leaveGroupMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("POST", `/api/conversations/${conversation.id}/leave`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      setConfirmRemove(null);
      onOpenChange(false);
      onLeftGroup();
      toast({ title: "Left group" });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Could not leave group", description: err.message });
    },
  });

  const deleteGroupMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("DELETE", `/api/conversations/${conversation.id}/group`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      setConfirmDeleteGroup(false);
      onOpenChange(false);
      onLeftGroup();
      toast({ title: "Group deleted" });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Delete failed", description: err.message });
    },
  });

  const changeRoleMutation = useMutation({
    mutationFn: async ({ userId, role }: { userId: number; role: "admin" | "member" }) => {
      return apiRequest("PATCH", `/api/conversations/${conversation.id}/members/${userId}`, {
        role,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Role change failed", description: err.message });
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: async (userId: number) => {
      return apiRequest("DELETE", `/api/conversations/${conversation.id}/members/${userId}`);
    },
    onSuccess: (_data, targetId) => {
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      if (targetId === currentUserId) {
        onOpenChange(false);
        onLeftGroup();
      } else {
        toast({ title: "Member removed from group" });
      }
      setConfirmRemove(null);
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Action failed", description: err.message });
    },
  });

  const handleGroupAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadAvatarFile(file);
      setAvatarUrl(url);
      toast({ title: "Group avatar uploaded", description: "Click Save Changes to apply." });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Could not upload image",
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Group Info &amp; Administration</DialogTitle>
          <DialogDescription>
            Manage group details, roles, and membership.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {canManage && (
            <div className="space-y-3 border-b border-border pb-4">
              <div className="flex items-center gap-3">
                <Avatar username={name || "G"} avatarUrl={avatarUrl || null} size="lg" />
                <label className="cursor-pointer">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleGroupAvatar(e)}
                  />
                  <span className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-md border border-border hover:bg-muted">
                    <Upload className="w-4 h-4" />
                    Group Avatar
                  </span>
                </label>
              </div>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Group name"
              />
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Group description"
              />
              <Button
                type="button"
                size="sm"
                disabled={!name.trim() || updateGroupMutation.isPending}
                onClick={() => updateGroupMutation.mutate()}
              >
                {updateGroupMutation.isPending ? "Saving..." : "Save Group Details"}
              </Button>
            </div>
          )}

          {canManage && invitableFriends.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                Invite Accepted Friend
              </p>
              <div className="flex gap-2">
                <select
                  value={addUserId}
                  onChange={(e) => setAddUserId(e.target.value)}
                  className="flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm"
                  data-testid="select-invite-friend"
                >
                  <option value="">Select a friend to invite...</option>
                  {invitableFriends.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.profile?.displayName || u.username} (@{u.username})
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  disabled={!addUserId || inviteFriendMutation.isPending}
                  onClick={() => inviteFriendMutation.mutate(Number(addUserId))}
                  data-testid="button-send-group-invite"
                >
                  <UserPlus className="w-4 h-4 mr-1" />
                  Invite
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-2 max-h-56 overflow-y-auto">
            <p className="text-xs font-medium text-muted-foreground">
              Members ({conversation.members.length})
            </p>
            {conversation.members.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between p-2 rounded-md border border-border"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar
                    username={m.user.username}
                    avatarUrl={m.user.profile?.avatarUrl}
                    size="sm"
                  />
                  <span className="text-sm font-medium truncate">{m.user.username}</span>
                  <Badge variant="secondary" className="text-[10px]">
                    {m.role}
                  </Badge>
                </div>
                <div className="flex items-center gap-1">
                  {isOwner && m.role !== "owner" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() =>
                        changeRoleMutation.mutate({
                          userId: m.userId,
                          role: m.role === "admin" ? "member" : "admin",
                        })
                      }
                    >
                      <Shield className="w-3.5 h-3.5 mr-1" />
                      {m.role === "admin" ? "Demote" : "Make Admin"}
                    </Button>
                  )}
                  {((isOwner && m.role !== "owner") ||
                    (conversation.myRole === "admin" && m.role === "member")) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive"
                      onClick={() =>
                        setConfirmRemove({
                          userId: m.userId,
                          username: m.user.username,
                          isSelf: false,
                        })
                      }
                      title="Remove member"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {isOwner && transferCandidates.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-border">
              <p className="text-xs font-medium text-muted-foreground">
                Transfer Group Ownership
              </p>
              <div className="flex gap-2">
                <select
                  value={transferTargetId}
                  onChange={(e) => setTransferTargetId(e.target.value)}
                  className="flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm"
                  data-testid="select-transfer-owner"
                >
                  <option value="">Select member...</option>
                  {transferCandidates.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      @{m.user.username} ({m.role})
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!transferTargetId || transferOwnershipMutation.isPending}
                  onClick={() => transferOwnershipMutation.mutate(Number(transferTargetId))}
                  data-testid="button-transfer-ownership"
                >
                  <Crown className="w-3.5 h-3.5 mr-1" />
                  Transfer
                </Button>
              </div>
            </div>
          )}

          {confirmRemove && (
            <div className="p-3 rounded-xl border border-destructive/40 bg-destructive/10 space-y-2 text-xs">
              <p className="font-medium text-foreground">
                {confirmRemove.isSelf
                  ? `Leave "${conversation.name || "this group"}"?`
                  : `Remove @${confirmRemove.username} from "${conversation.name || "this group"}"?`}
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setConfirmRemove(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={removeMemberMutation.isPending || leaveGroupMutation.isPending}
                  onClick={() =>
                    confirmRemove.isSelf
                      ? leaveGroupMutation.mutate()
                      : removeMemberMutation.mutate(confirmRemove.userId)
                  }
                  data-testid="button-confirm-group-member-action"
                >
                  {removeMemberMutation.isPending || leaveGroupMutation.isPending
                    ? "Working..."
                    : "Confirm"}
                </Button>
              </div>
            </div>
          )}

          {confirmDeleteGroup && isOwner && (
            <div className="p-3 rounded-xl border border-destructive/40 bg-destructive/10 space-y-2 text-xs">
              <p className="font-medium text-foreground">
                Permanently delete &ldquo;{conversation.name || "this group"}&rdquo; for all members?
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setConfirmDeleteGroup(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={deleteGroupMutation.isPending}
                  onClick={() => deleteGroupMutation.mutate()}
                  data-testid="button-confirm-delete-group"
                >
                  {deleteGroupMutation.isPending ? "Deleting..." : "Delete Group"}
                </Button>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {conversation.myRole !== "owner" ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="w-full"
                onClick={() =>
                  setConfirmRemove({
                    userId: currentUserId,
                    username: "yourself",
                    isSelf: true,
                  })
                }
                data-testid="button-leave-group"
              >
                Leave Group
              </Button>
            ) : (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="w-full gap-1.5"
                onClick={() => setConfirmDeleteGroup(true)}
                data-testid="button-delete-group"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Group
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
