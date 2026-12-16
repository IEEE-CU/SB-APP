import { useNavigate } from "react-router-dom";
import { FileQuestion } from "lucide-react";
import { Button, EmptyState } from "@/components/ui";
import { DetailPageLayout } from "@/components/layout/PageLayouts";

export default function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <DetailPageLayout
      backTo="/dashboard"
      backLabel="Back to dashboard"
      title="Page not found"
    >
      <EmptyState
        className="py-12"
        icon={<FileQuestion size={24} />}
        title="404 — Page not found"
        description="The page you're looking for doesn't exist or may have been moved."
        action={
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => navigate("/dashboard")}
          >
            Back to dashboard
          </Button>
        }
      />
    </DetailPageLayout>
  );
}
