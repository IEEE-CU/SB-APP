import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { Button, Input } from "@/components/ui";
import { extractServerError } from "@/lib/format";
import toast from "react-hot-toast";
import { SESSION_EXPIRED_KEY } from "@/lib/api";

const loginSchema = z.object({
  email: z.string().email("Invalid email address").min(1, "Email is required"),
  password: z.string().min(1, "Password is required"),
});

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const [isLoading, setIsLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { login } = useAuthStore();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  useEffect(() => {
    if (sessionStorage.getItem(SESSION_EXPIRED_KEY)) {
      sessionStorage.removeItem(SESSION_EXPIRED_KEY);
      toast.error("Your session ended. Please sign in again.", {
        id: "session-expired",
      });
    }
  }, []);

  const onSubmit = async (data: LoginForm) => {
    setIsLoading(true);
    setFormError(null);
    try {
      await login(data.email, data.password);
      toast.success("Welcome back!");
      void navigate("/dashboard");
    } catch (err) {
      const message = extractServerError(err, "Login failed");
      setFormError(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-section text-ink">Sign in</h2>
        <p className="text-caption text-ink-muted mt-0.5">
          Use your IEEE branch account credentials.
        </p>
      </div>

      {formError && (
        <div className="p-2.5 rounded-md border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/30 text-caption text-red-700 dark:text-red-300">
          {formError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
        <Input
          id="login-email"
          label="Email"
          type="email"
          placeholder="you@example.com"
          error={errors.email?.message}
          {...register("email")}
        />
        <Input
          id="login-password"
          label="Password"
          type="password"
          placeholder="Your password"
          error={errors.password?.message}
          {...register("password")}
        />
        <Button type="submit" loading={isLoading} className="w-full">
          {isLoading ? "Signing in..." : "Sign in"}
        </Button>
      </form>
    </div>
  );
}
