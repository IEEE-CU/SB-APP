import { useNavigate } from "react-router-dom";
import { Calendar as CalendarIcon, Clock, MapPin } from "lucide-react";
import { Badge, Button, Modal } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { type UnifiedCalendarEvent } from "@/types/models";
import { slugify } from "@/utils/slug";
import { SOURCE_META } from "@/components/calendar/constants";

interface Props {
  selectedEvent: UnifiedCalendarEvent | null;
  setSelectedEvent: (event: null) => void;
  may: (action: string, event: UnifiedCalendarEvent) => boolean;
  onEdit: (event: UnifiedCalendarEvent) => void;
  onDelete: (event: UnifiedCalendarEvent) => void;
}

export function EventDetailsModal({
  selectedEvent,
  setSelectedEvent,
  may,
  onEdit,
  onDelete,
}: Props) {
  const navigate = useNavigate();
  return (
    <Modal
      isOpen={Boolean(selectedEvent)}
      onClose={() => setSelectedEvent(null)}
      title={selectedEvent?.title || "Event details"}
    >
      {selectedEvent && (
        <div className="space-y-3 text-body-sm">
          <div>
            <Badge
              variant={
                (
                  SOURCE_META[selectedEvent.source || "CalendarEvent"] ||
                  SOURCE_META.CalendarEvent
                ).badgeVariant
              }
            >
              {
                (
                  SOURCE_META[selectedEvent.source || "CalendarEvent"] ||
                  SOURCE_META.CalendarEvent
                ).label
              }
            </Badge>
          </div>

          <div className="space-y-1.5 text-ink-secondary">
            <div className="flex items-center gap-2">
              <CalendarIcon size={14} className="text-ink-muted" />
              <span>{formatDate(selectedEvent.date)}</span>
              {selectedEvent.time && (
                <span className="inline-flex items-center gap-1 text-ink-muted">
                  <Clock size={12} /> {selectedEvent.time}
                </span>
              )}
            </div>
            {selectedEvent.venue && (
              <div className="flex items-center gap-2">
                <MapPin size={14} className="text-ink-muted" />
                <span>{selectedEvent.venue}</span>
              </div>
            )}
          </div>

          <p className="text-body-sm text-ink-secondary bg-canvas-soft border border-hairline rounded-md p-3">
            {selectedEvent.description || "No description provided."}
          </p>

          <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelectedEvent(null)}
            >
              Close
            </Button>
            {may("delete", selectedEvent) && (
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  onDelete(selectedEvent);
                  setSelectedEvent(null);
                }}
              >
                Delete
              </Button>
            )}
            {may("edit", selectedEvent) && (
              <Button size="sm" onClick={() => onEdit(selectedEvent)}>
                Edit
              </Button>
            )}
            {selectedEvent.source === "Event" && (
              <Button
                size="sm"
                onClick={() => {
                  const titleSlug = slugify(selectedEvent.title);
                  setSelectedEvent(null);
                  void navigate(`/events/${titleSlug}`);
                }}
              >
                View event
              </Button>
            )}
            {selectedEvent.source === "Task" && (
              <Button
                size="sm"
                onClick={() => {
                  setSelectedEvent(null);
                  void navigate("/tasks");
                }}
              >
                Open tasks
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
