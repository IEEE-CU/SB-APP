import { usePresenceStore, type UserStatus } from "@/store/presenceStore";

const COLOURS: Record<Exclude<UserStatus, "offline">, string> = {
  online: "bg-green-500",
  idle: "bg-yellow-500",
  dnd: "bg-red-500",
};

const LABELS: Record<Exclude<UserStatus, "offline">, string> = {
  online: "Online",
  idle: "Away",
  dnd: "Do not disturb",
};

/**
 * A dot for someone who is connected. Nothing otherwise: only the caller's own society is
 * reported, so for anyone else "offline" would be a guess.
 */
export function UserPresenceBadge({
  userId,
  className = "",
}: {
  userId?: string;
  className?: string;
}) {
  const status = usePresenceStore((s) =>
    userId ? s.userStatuses[userId] : undefined,
  );
  if (!status || status === "offline") return null;

  return (
    <span
      role="img"
      aria-label={LABELS[status]}
      title={LABELS[status]}
      className={`inline-block w-2.5 h-2.5 rounded-full ring-2 ring-surface flex-shrink-0 ${COLOURS[status]} ${className}`}
    />
  );
}
