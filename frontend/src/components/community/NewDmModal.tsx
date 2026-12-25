import { useEffect, useState } from "react";
import { conversationsService } from "@/services/conversations";
import { Button, Modal } from "@/components/ui";
import { type User } from "@/types/models";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Administrators pick from everyone; others from the people they may message. */
  isAdmin: boolean;
  allUsers: User[];
  userId?: string;
  onSelect: (target: { id: string }) => void;
}

export function NewDmModal({
  isOpen,
  onClose,
  isAdmin,
  allUsers,
  userId,
  onSelect,
}: Props) {
  const [recipients, setRecipients] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [recipientsStatus, setRecipientsStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");

  useEffect(() => {
    if (!isOpen || isAdmin) return;
    let cancelled = false;
    setRecipients([]);
    setRecipientsStatus("loading");
    conversationsService
      .getRecipients()
      .then((res) => {
        if (cancelled) return;
        const data = res.data?.data;
        setRecipients(Array.isArray(data) ? data : []);
        setRecipientsStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setRecipients([]);
        setRecipientsStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isAdmin, userId]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="New direct message">
      <div className="space-y-3">
        <p className="text-caption text-ink-muted">
          Select a member to start chatting with:
        </p>
        <div className="max-h-60 overflow-y-auto border border-hairline rounded-md divide-y divide-hairline">
          {!isAdmin && recipientsStatus === "loading" && (
            <p className="px-3 py-2 text-caption text-ink-muted">
              Loading members...
            </p>
          )}
          {!isAdmin && recipientsStatus === "error" && (
            <p className="px-3 py-2 text-caption text-red-600">
              Could not load members. Close and try again.
            </p>
          )}
          {!isAdmin &&
            recipientsStatus === "ready" &&
            recipients.length === 0 && (
              <p className="px-3 py-2 text-caption text-ink-muted">
                No other members are available to message.
              </p>
            )}
          {(isAdmin ? allUsers : recipients)
            .filter((u) => u.id !== userId)
            .map((target) => (
              <button
                type="button"
                key={target.id}
                onClick={() => onSelect(target)}
                className="w-full text-left px-3 py-2 hover:bg-surface-hover flex items-center gap-2.5"
              >
                <div className="w-6 h-6 rounded-md bg-primary-soft text-primary flex items-center justify-center font-semibold text-caption uppercase flex-shrink-0">
                  {target.name[0]}
                </div>
                <span className="text-body-sm font-medium text-ink">
                  {target.name}
                </span>
              </button>
            ))}
        </div>
        <div className="flex justify-end">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
