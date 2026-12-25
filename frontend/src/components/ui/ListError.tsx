import { AlertCircle } from "lucide-react";
import Button from "./Button";

/** What a list shows instead of its table when it could not be loaded. */
export default function ListError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="border border-hairline rounded-md bg-surface p-4 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-body-sm text-red-600">
        <AlertCircle size={15} />
        <span>{message}</span>
      </div>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
