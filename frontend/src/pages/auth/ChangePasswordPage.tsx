import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { authService } from "@/services/auth";
import { useAuthStore } from "@/store/authStore";
import { acceptReplacementToken } from "@/lib/replacementToken";
import { Input } from "@/components/ui";
import { FormPageLayout } from "@/components/layout/PageLayouts";
import { extractServerError } from "@/lib/format";

const schema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: z
      .string()
      .min(15, "New password must be at least 15 characters"),
    confirmPassword: z.string().min(1, "Please confirm your new password"),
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
  const user = useAuthStore((state) => state.user);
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
      void navigate("/profile");
    } catch (err) {
      const msg = extractServerError(err, "Failed to change password");
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormPageLayout
      backTo="/profile"
      backLabel="Back to profile"
      title="Change password"
      fallbackTitle="Change password"
      formId="change-password-form"
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Change password"
      submitting={submitting}
      serverError={formError}
      forbidden={!user}
      forbiddenMessage="Sign in to change your password."
      sidePanel={
        <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-2">
          <h2 className="text-section text-ink">Password requirements</h2>
          <p className="text-body-sm text-ink-secondary leading-relaxed">
            Use at least 15 characters. Changing your password signs out any
            other active sessions.
          </p>
        </section>
      }
    >
      <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-4">
        <h2 className="text-section text-ink">Update credentials</h2>

        <Input
          id="current-password"
          label="Current password *"
          type="password"
          error={errors.currentPassword?.message}
          {...register("currentPassword")}
        />

        <Input
          id="new-password"
          label="New password *"
          type="password"
          placeholder="Min 15 characters"
          error={errors.newPassword?.message}
          {...register("newPassword")}
        />

        <Input
          id="confirm-password"
          label="Confirm new password *"
          type="password"
          placeholder="Repeat new password"
          error={errors.confirmPassword?.message}
          {...register("confirmPassword")}
        />
      </section>
    </FormPageLayout>
  );
}
