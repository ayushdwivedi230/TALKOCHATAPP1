import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface ConfirmActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  pending?: boolean;
  onConfirm: () => void;
}

export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive = true,
  pending = false,
  onConfirm,
}: ConfirmActionDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-lg">{title}</DialogTitle>
          <DialogDescription className="text-sm leading-relaxed pt-1">
            {description}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? "Working..." : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface DeleteMessageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canDeleteForEveryone: boolean;
  pending?: boolean;
  onDeleteForMe: () => void;
  onDeleteForEveryone: () => void;
}

export function DeleteMessageDialog({
  open,
  onOpenChange,
  canDeleteForEveryone,
  pending = false,
  onDeleteForMe,
  onDeleteForEveryone,
}: DeleteMessageDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-lg">Delete message</DialogTitle>
          <DialogDescription className="text-sm leading-relaxed pt-1">
            {canDeleteForEveryone
              ? "Choose whether to remove this message only on your account or delete it for everyone in this conversation."
              : "Removing this message deletes it only from your view. Other participants will still see their copy."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 pt-2">
          {canDeleteForEveryone && (
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={onDeleteForEveryone}
              className="w-full justify-center"
              data-testid="button-delete-for-everyone"
            >
              Delete for everyone
            </Button>
          )}
          <Button
            type="button"
            variant={canDeleteForEveryone ? "outline" : "destructive"}
            disabled={pending}
            onClick={onDeleteForMe}
            className="w-full justify-center"
            data-testid="button-delete-for-me"
          >
            Delete for me
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => onOpenChange(false)}
            className="w-full justify-center text-muted-foreground"
          >
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
