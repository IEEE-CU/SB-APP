"use strict";

// The tasks each template creates. `days` counts from the chosen date; `position` is who the
// step goes to (see ROLES in automation.js).

const TEMPLATES = {
  "technical-talk": {
    name: "Technical talk",
    description:
      "Speaker, venue, budget, publicity and the session itself. The report task appears when the event is marked completed.",
    nameLabel: "Talk title",
    nameRequired: true,
    dateLabel: "Date of the talk",
    title: (name) => `Technical talk: ${name}`,
    owner: "chair",
    checklist: [
      "Event added to the calendar",
      "Attendance sheet ready",
      "Speaker certificate and memento ready",
      "Photos collected",
    ],
    steps: [
      { title: "Confirm the speaker", position: "chair", days: -21 },
      { title: "Book the venue", position: "secretary", days: -14 },
      { title: "Approve the budget", position: "treasurer", days: -14 },
      {
        title: "Publish the announcement and registration",
        position: "webmaster",
        days: -10,
      },
      { title: "Run the session", position: "chair", days: 0 },
      {
        title: "Collect feedback and attendance",
        position: "secretary",
        days: 2,
      },
    ],
  },
  "monthly-report": {
    name: "Monthly report",
    description:
      "Collect the month's activity, add finances, draft and review.",
    nameLabel: "Name (optional)",
    nameRequired: false,
    dateLabel: "Report due date",
    title: (name, month) => name || `Monthly report, ${month}`,
    owner: "secretary",
    checklist: [
      "Events and meetings listed",
      "Photos attached",
      "Membership numbers updated",
      "Submitted on vTools",
    ],
    steps: [
      {
        title: "Collect activity from the officers",
        position: "secretary",
        days: -7,
      },
      { title: "Add the finance summary", position: "treasurer", days: -5 },
      { title: "Draft the report", position: "secretary", days: -3 },
      { title: "Review the report", position: "chair", days: -1 },
    ],
  },
};

module.exports = { TEMPLATES };
