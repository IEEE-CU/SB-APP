import { useState } from "react";
import { calendarService } from "@/services/calendar";
import { useWrite } from "@/queries/useWrite";
import { extractServerError, toLocalDateKey } from "@/lib/format";
import { type UnifiedCalendarEvent } from "@/types/models";
import toast from "react-hot-toast";

/** The add and edit form for calendar entries, and deleting them. */
export function useCalendarForm(
  targetSocietyId: string | null,
  /** Called when an entry is opened for editing. */
  onEdit: () => void,
) {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  /** The calendar entry being edited by the form, if it is not a new one. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<UnifiedCalendarEvent | null>(null);
  /** Date and time the edited entry opened with. */
  const [opened, setOpened] = useState({ date: "", time: "" });

  const [newTitle, setNewTitle] = useState("");
  const [newDate, setNewDate] = useState(() => toLocalDateKey(new Date()));
  const [newTime, setNewTime] = useState("14:00");
  const [newVenue, setNewVenue] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const createCalendarEvent = useWrite(
    "calendar",
    (data: Parameters<typeof calendarService.createEvent>[0]) =>
      calendarService.createEvent(data),
  );

  const updateCalendarEvent = useWrite(
    "calendar",
    (data: Parameters<typeof calendarService.updateEvent>[1]) =>
      calendarService.updateEvent(editingId!, data),
  );
  const deleteCalendarEvent = useWrite("calendar", (id: string) =>
    calendarService.deleteEvent(id),
  );

  const closeForm = () => {
    setShowCreateModal(false);
    if (!editingId) return;
    setEditingId(null);
    setNewTitle("");
    setNewVenue("");
    setNewDescription("");
  };

  const openEdit = (ev: UnifiedCalendarEvent) => {
    setEditingId(ev.id);
    setNewTitle(ev.title);
    setNewDate(toLocalDateKey(ev.date));
    setNewTime(ev.time || "00:00");
    setOpened({ date: toLocalDateKey(ev.date), time: ev.time || "00:00" });
    setNewVenue(ev.venue || "");
    setNewDescription(ev.description || "");
    onEdit();
    setShowCreateModal(true);
  };

  const handleDelete = async () => {
    try {
      await deleteCalendarEvent.mutateAsync(deleting!.id);
      toast.success("Calendar entry deleted");
    } catch (err) {
      toast.error(extractServerError(err, "Could not delete the entry"));
    } finally {
      setDeleting(null);
    }
  };

  const handleCreateCustomEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || (!editingId && !targetSocietyId)) return;

    setCreating(true);
    try {
      const localDateTime = new Date(`${newDate}T${newTime || "00:00"}:00`);
      if (editingId) {
        await updateCalendarEvent.mutateAsync({
          title: newTitle.trim(),
          description: newDescription.trim(),
          // left alone, the stored moment stays: it may come from another time zone
          ...((newDate !== opened.date || newTime !== opened.time) && {
            date: localDateTime.toISOString(),
            time: newTime,
          }),
          venue: newVenue.trim(),
        });
        toast.success("Calendar entry updated");
        closeForm();
        return;
      }
      await createCalendarEvent.mutateAsync({
        title: newTitle.trim(),
        description: newDescription.trim() || undefined,
        date: localDateTime.toISOString(),
        time: newTime,
        venue: newVenue.trim() || undefined,
        societyId: targetSocietyId ?? undefined,
      });
      toast.success("Calendar event added");
      setShowCreateModal(false);
      setNewTitle("");
      setNewVenue("");
      setNewDescription("");
    } catch (err) {
      toast.error(extractServerError(err, "Failed to add calendar event"));
    } finally {
      setCreating(false);
    }
  };

  return {
    showCreateModal,
    setShowCreateModal,
    creating,
    editingId,
    deleting,
    setDeleting,
    newTitle,
    setNewTitle,
    newDate,
    setNewDate,
    newTime,
    setNewTime,
    newVenue,
    setNewVenue,
    newDescription,
    setNewDescription,
    closeForm,
    openEdit,
    handleDelete,
    handleCreateCustomEvent,
    deletePending: deleteCalendarEvent.isPending,
  };
}
