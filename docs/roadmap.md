# Feature list and improvements

Status checked against the code on 2026-12-31: ✅ done, 🟡 partly done, ❌ not built. Effort: S = hours, M = about a day, L = several days.

## At a glance

| Area                 | Status                                  |
| -------------------- | --------------------------------------- |
| Daily-use features   | ✅ All 8 done                           |
| Time-saving features | ✅ 5 done, ❌ 2 not built (Forms, Docs) |
| Later features       | ✅ Only task dependencies               |
| Security             | ✅ 2 done, 🟡 1 partial, 1 not planned  |
| Reliability          | ✅ 2 done, 🟡 1 partial, ❌ 1 not built |
| IEEE specific        | 🟡 3 partial, ❌ 2 not built            |

## ClickUp features worth adapting

### Do first (daily use)

| Feature                                       | In this app                                   | Status  | Effort |
| --------------------------------------------- | --------------------------------------------- | ------- | ------ |
| Hierarchy: Space > Folder > List              | Unit > Event or project > Task list           | ✅ Done | M      |
| Assignees, due dates, priority                | Job assignment to officers                    | ✅ Done | M      |
| Notification inbox                            | Inbox, live bell, reminders and task mentions | ✅ Done | M      |
| My Work                                       | Everything due for me, across my units        | ✅ Done | S      |
| List, board, calendar views of the same tasks | One task model, three views                   | ✅ Done | M      |
| Custom statuses per unit                      | Planned > Approval > Running > Report due     | ✅ Done | S      |
| Task comments, attachments, activity          | On every task                                 | ✅ Done | M      |
| Subtasks and checklists                       | Event checklists                              | ✅ Done | S      |

### Do next (saves the most officer time)

| Feature                    | In this app                                                     | Status       | Effort |
| -------------------------- | --------------------------------------------------------------- | ------------ | ------ |
| Templates                  | "New technical talk" creates the checklist, roles and due dates | ✅ Done      | M      |
| Recurring tasks            | Monthly report, MoM, vTools reporting                           | ✅ Done      | S      |
| Automations                | Event marked done > assign report to secretary, due in 7 days   | ✅ Done      | M      |
| Forms                      | Event proposal and registration forms that create records       | ❌ Not built | M      |
| Dashboards                 | Events held, reports pending, budget used, per society          | ✅ Done      | M      |
| Docs                       | Minutes and NFA drafts linked to events                         | ❌ Not built | L      |
| Search everywhere (Ctrl+K) | Events, tasks, people, documents                                | ✅ Done      | S      |

### Later

| Feature                   | Status                              |
| ------------------------- | ----------------------------------- |
| Task dependencies         | ✅ Done (blocked-by links on tasks) |
| Timeline (Gantt)          | ❌ Not built                        |
| Workload view             | ❌ Not built                        |
| Goals for the annual plan | ❌ Not built                        |
| Time estimates            | ❌ Not built                        |
| Guest access              | ❌ Not built                        |

Skip: time tracking, billing, sprints (unused sprint code is still there and should be removed).

## Improvements beyond ClickUp

**Security (before real data)**

| Item                                                                            | Status      | What is left                                                               |
| ------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------- |
| Forced password change on first login; no shared seeded passwords in production | ✅ Done     | Nothing                                                                    |
| Audit log screen for role and document changes                                  | ✅ Done     | Nothing                                                                    |
| Email invitations and password reset (needs the branch email account)           | 🟡 Partial  | An administrator can create accounts and reset passwords; no email is sent |
| Two-step verification for super admin and advisors                              | Not planned | Decided against                                                            |

**Reliability**

| Item                                                                      | Status       | What is left                                                                |
| ------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------- |
| Production setup script that never deletes data                           | ✅ Done      | Run it once through the production compose                                  |
| Run integration and browser tests in GitHub Actions on every pull request | ✅ Done      | Make `browser` a required check                                             |
| Hosted database with daily backups and a tested restore                   | 🟡 Partial   | The backup job is weekly; no server, off-site copy or restore rehearsal yet |
| Error logging on the deployed server                                      | ❌ Not built | All of it                                                                   |

**IEEE specific**

| Item                                                                             | Status       | What is left                                                                                     |
| -------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------ |
| Officer handover at term end: new term, old access ends, open tasks move over    | 🟡 Partial   | Terms and a handover checklist exist in the API only; no screen, open tasks do not move          |
| Event pipeline: proposal > advisor approval > run > attendance > report > vTools | 🟡 Partial   | Statuses, registrations and the report task work; attendance and vTools are checklist items only |
| Membership list with IEEE member numbers and expiry reminders                    | 🟡 Partial   | Society rosters hold IEEE IDs; no expiry date or reminder                                        |
| Attendance by QR code; certificates issued from the attendance list              | ❌ Not built | All of it                                                                                        |
| Drive folders per year, society and event, created automatically                 | ❌ Not built | Needs a Google client ID and a decision                                                          |

## Suggested order

| Step | Work                                                                               | Status                                                            |
| ---- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 1    | Security items                                                                     | 🟡 Email invitations and reset left                               |
| 2    | Task hierarchy, assignments, notification inbox, My Work                           | ✅ Done                                                           |
| 3    | Templates, recurring tasks, automations                                            | ✅ Done                                                           |
| 4    | Storage, database, Google Calendar, deploy, pull request                           | 🟡 Storage and database done; Google Calendar and deployment left |
| 5    | AI documents, vTools drafts, certificates (after you send the documents and skill) | ❌ Not built                                                      |

## Rules for every feature

- Unit tests for who is allowed and denied.
- Frontend typecheck and build pass.
- Checked in the browser at desktop width and 390px.

## Task templates to ship first

- ✅ Technical talk
- ✅ Monthly report
