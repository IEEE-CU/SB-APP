# Build spec: create screens and ClickUp features

Order agreed with the user: frontend first, security afterwards. Every feature ships with the
backend it needs; nothing is mocked. Permissions and unit scoping apply to every endpoint
(x-unit-id; branch officers read all, write own).

## Stage 1: create and edit screens
One centred, ClickUp-style screen (max width ~760px): large borderless title; details as compact
chips (unit, type, date, status, audience); rich text editor (no "HTML or text" box; stored HTML
sanitised on the server); attachments; sticky footer with Cancel, Save draft and Publish/Create.
Attachments are part of this stage: upload, list, remove, size and type limits, download only
through an authorised, unit-checked route, local disk now behind an interface for Drive later.
Save draft appears wherever the record has or can sensibly gain a draft state (event, report,
announcement, project). Dialog-sized forms (channel, board, invite, officer) use the same chips
and footer. If the user sends a reference screenshot, follow it.

## Stage 2: one task model
Check what Task and BoardCard already hold before adding anything; extend Task, do not add a
third model.
Task: unit, list, title, description, status, priority, assignees[], startDate, dueDate,
parent (subtask), checklist[], createdBy, completedAt.
TaskList: unit, name, statuses[] {name, colour, done}, optional event or project it belongs to.
Every event and project gets its lists on its detail page.
Comments and activity: TaskComment {task, author, body}; activity entries written by the server.
Attachments: local disk in development behind a storage interface (Drive later), size and type
limits, download only through an authorised route.

## Stage 3: assignments, notifications, My Work
Assigning or mentioning creates a Notification (in app only, no email). Due-soon and overdue
computed on read. Bell with unread count and inbox page. My Work: everything assigned to me
across all units I hold, grouped Overdue / Today / This week / Later.

## Stage 4: views
List, Board and Calendar are views of the same tasks, with shared filters (assignee, status,
priority, due). Old separate board cards are migrated into tasks, then removed.

## Stage 5: templates and recurring tasks
Template = a saved list with tasks, checklists and due offsets from an anchor date; apply from
the event or project page. Ship two: Technical talk, Monthly report. Recurring: daily, weekly,
monthly; the next one is created when the current one is completed or falls due.

## Stage 6: automations
Fixed rule types, not a builder: when event is completed, create "Submit report" assigned to
the unit's secretary, due in 7 days; when a report is submitted, notify the unit's faculty
advisor; when a task is assigned, notify the assignee. Each rule can be switched off per unit.

## Acceptance for every stage
Unit tests for who is allowed and denied; frontend typecheck and build; checked in the browser
at desktop and 390px.
