# Feature list and improvements

Effort: S = hours, M = about a day, L = several days. "Have" means some code exists today.

## ClickUp features worth adapting

### Do first (daily use)

| Feature                                       | In this app                               | Today                               | Effort |
| --------------------------------------------- | ----------------------------------------- | ----------------------------------- | ------ |
| Hierarchy: Space > Folder > List              | Unit > Event or project > Task list       | Built                               | M      |
| Assignees, due dates, priority                | Job assignment to officers                | Built                               | M      |
| Notification inbox                            | Mentions on tasks only                    | Inbox, live bell and reminders work | M      |
| My Work                                       | Everything due for me, across my units    | Built                               | S      |
| List, board, calendar views of the same tasks | One task model, three views               | Built                               | M      |
| Custom statuses per unit                      | Planned > Approval > Running > Report due | Built                               | S      |
| Task comments, attachments, activity          | On every task                             | Built                               | M      |
| Subtasks and checklists                       | Event checklists                          | Built                               | S      |

### Do next (saves the most officer time)

| Feature                    | In this app                                                     | Today     | Effort |
| -------------------------- | --------------------------------------------------------------- | --------- | ------ |
| Templates                  | "New technical talk" creates the checklist, roles and due dates | Built     | M      |
| Recurring tasks            | Monthly report, MoM, vTools reporting                           | Built     | S      |
| Automations                | Event marked done > assign report to secretary, due in 7 days   | Built     | M      |
| Forms                      | Event proposal and registration forms that create records       | Not built | M      |
| Dashboards                 | Events held, reports pending, budget used, per society          | Built     | M      |
| Docs                       | Minutes and NFA drafts linked to events                         | Not built | L      |
| Search everywhere (Ctrl+K) | Events, tasks, people, documents                                | Built     | S      |

### Later

Timeline (Gantt), workload view, goals for the annual plan, time estimates, dependencies, guest access.
Skip: time tracking, billing, sprints (unused sprint code should be removed).

## Improvements beyond ClickUp

**Security (before real data)**

- Forced password change on first login; no shared seeded passwords in production.
- Email invitations and password reset (needs the branch email account).
- Two-step verification for super admin and advisors.
- Audit log screen for role and document changes.

**Reliability**

- Hosted database with daily backups and a tested restore.
- Production setup script that never deletes data.
- Run integration and browser tests in GitHub Actions on every pull request.
- Error logging on the deployed server.

**IEEE specific**

- Officer handover at term end: new term, old access ends, open tasks move over.
- Event pipeline: proposal > advisor approval > run > attendance > report > vTools.
- Attendance by QR code; certificates issued from the attendance list.
- Drive folders per year, society and event, created automatically.
- Membership list with IEEE member numbers and expiry reminders.

## Suggested order

1. Security items.
2. Task hierarchy, assignments, notification inbox, My Work.
3. Templates, recurring tasks, automations.
4. Storage, database, Google Calendar, deploy, pull request.
5. AI documents, vTools drafts, certificates (after you send the documents and skill).

## Rules for every feature

- Unit tests for who is allowed and denied.
- Frontend typecheck and build pass.
- Checked in the browser at desktop width and 390px.

## Task templates to ship first

- Technical talk
- Monthly report
