import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { authService } from "@/services/auth";
import { useAuthStore } from "@/store/authStore";
import { acceptReplacementToken } from "@/lib/replacementToken";
import { Button, Input, PageHeader } from "@/components/ui";
import { extractServerError } from "@/lib/format";
import toast from "react-hot-toast";

const schema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: z
      .string()
      .min(15, "New password must be at least 15 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

type Form = z.infer<typeof schema>;

export default function ChangePasswordPage() {
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const navigate = useNavigate();
  const replaceToken = useAuthStore((state) => state.replaceToken);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Form>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async (data: Form) => {
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await authService.changePassword(
        data.currentPassword,
        data.newPassword,
      );
      // The server ended every earlier session, including this one; keep the user signed in
      // with the replacement token - and never overwrite the stored token with anything else.
      const replacement = acceptReplacementToken(res.data?.data);
      if (replacement) replaceToken(replacement);
      toast.success("Password changed successfully");
      navigate("/profile");
    } catch (err) {
      const msg = extractServerError(err, "Failed to change password");
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 max-w-lg">
      <PageHeader
        title="Change Password"
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("/profile")}
          >
            <ArrowLeft size={14} />
            Back
          </Button>
        }
      />

      <div className="bg-surface border border-hairline rounded-md p-5">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          {formError && (
            <div className="p-2.5 rounded-md border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/30 text-caption text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <Input
            id="current-password"
            label="Current password"
            type="password"
            error={errors.currentPassword?.message}
            {...register("currentPassword")}
          />

          <Input
            id="new-password"
            label="New password"
            type="password"
            placeholder="Min 15 characters"
            error={errors.newPassword?.message}
            {...register("newPassword")}
          />

          <Input
            id="confirm-password"
            label="Confirm new password"
            type="password"
            placeholder="Repeat new password"
            error={errors.confirmPassword?.message}
            {...register("confirmPassword")}
          />

          <div className="flex items-center gap-2 pt-2 border-t border-hairline">
            <Button type="submit" loading={submitting}>
              Change password
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => navigate("/profile")}
            >
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
