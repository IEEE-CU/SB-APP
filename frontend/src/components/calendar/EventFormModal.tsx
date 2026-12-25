import type { useCalendarForm } from "./useCalendarForm";
import { Button, DatePicker, Input, Modal, Textarea } from "@/components/ui";

export function EventFormModal({
  form,
}: {
  form: ReturnType<typeof useCalendarForm>;
}) {
  const {
    showCreateModal,
    creating,
    editingId,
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
    handleCreateCustomEvent,
  } = form;
  return (
    <Modal
      isOpen={showCreateModal}
      onClose={() => !creating && closeForm()}
      title={editingId ? "Edit calendar event" : "Add calendar event"}
    >
      <form
        onSubmit={handleCreateCustomEvent}
        inert={creating}
        className="space-y-3"
      >
        <Input
          id="cal-title"
          label="Event title *"
          required
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="e.g. Executive Committee Meet"
        />

        <div className="grid grid-cols-2 gap-3">
          <DatePicker
            id="cal-date"
            label="Date"
            variant="field"
            value={newDate}
            onChange={setNewDate}
            clearable={false}
          />
          <Input
            id="cal-time"
            label="Time"
            type="time"
            value={newTime}
            onChange={(e) => setNewTime(e.target.value)}
          />
        </div>

        <Input
          id="cal-venue"
          label="Venue"
          value={newVenue}
          onChange={(e) => setNewVenue(e.target.value)}
          placeholder="e.g. IEEE Conference Room"
        />

        <Textarea
          id="cal-desc"
          label="Description"
          rows={3}
          value={newDescription}
          onChange={(e) => setNewDescription(e.target.value)}
          placeholder="Brief note or agenda..."
        />

        <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={closeForm}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={creating}>
            Save event
          </Button>
        </div>
      </form>
    </Modal>
  );
}
