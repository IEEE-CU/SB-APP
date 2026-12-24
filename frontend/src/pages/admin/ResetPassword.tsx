import { useState } from "react";
import toast from "react-hot-toast";
import { Button, Input, Modal } from "@/components/ui";
import { extractServerError } from "@/lib/format";
import { adminService } from "@/services/admin";

const MIN_LENGTH = 15;

/** An administrator sets a temporary password; the person must change it at sign-in. */
export default function ResetPassword({
  userId,
  name,
}: {
  userId: string;
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const close = () => {
    setOpen(false);
    setPassword("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await adminService.resetPassword(userId, password);
      toast.success(`Password reset for ${name}`);
      close();
    } catch (err) {
      toast.error(extractServerError(err, "Could not reset the password"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Reset password
      </Button>
      {open && (
        <Modal isOpen onClose={close} title={`Reset password for ${name}`}>
          <form onSubmit={submit} className="space-y-3">
            <p className="text-body-sm text-ink-secondary">
              They are signed out everywhere and must choose their own password
              the next time they sign in.
            </p>
            <Input
              id="reset-password"
              type="password"
              autoComplete="new-password"
              label={`Temporary password (at least ${MIN_LENGTH} characters) *`}
              value={password}
              minLength={MIN_LENGTH}
              required
              onChange={(e) => setPassword(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={close}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" loading={saving}>
                Reset
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
