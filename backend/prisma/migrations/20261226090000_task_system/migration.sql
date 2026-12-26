-- The task system: boards and personal tasks become one task model.
-- Existing rows are carried across before the old tables are dropped.

-- CreateEnum
CREATE TYPE "TaskCategory" AS ENUM ('open', 'done', 'cancelled');

-- DropForeignKey
ALTER TABLE "board_card_assignees" DROP CONSTRAINT "board_card_assignees_cardId_fkey";

-- DropForeignKey
ALTER TABLE "board_card_assignees" DROP CONSTRAINT "board_card_assignees_userId_fkey";

-- DropForeignKey
ALTER TABLE "board_card_blockers" DROP CONSTRAINT "board_card_blockers_blockerId_fkey";

-- DropForeignKey
ALTER TABLE "board_card_blockers" DROP CONSTRAINT "board_card_blockers_cardId_fkey";

-- DropForeignKey
ALTER TABLE "board_cards" DROP CONSTRAINT "board_cards_channelId_fkey";

-- DropForeignKey
ALTER TABLE "board_cards" DROP CONSTRAINT "board_cards_parentCardId_fkey";

-- DropForeignKey
ALTER TABLE "board_cards" DROP CONSTRAINT "board_cards_projectId_fkey";

-- DropForeignKey
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_userId_fkey";

-- DropIndex
DROP INDEX "tasks_societyId_idx";

-- DropIndex
DROP INDEX "tasks_userId_idx";

-- DropIndex
DROP INDEX "tasks_userId_societyId_dueDate_idx";

-- CreateTable
CREATE TABLE "task_lists" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "societyId" UUID NOT NULL,
    "eventId" UUID,
    "projectId" UUID,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "task_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_statuses" (
    "id" UUID NOT NULL,
    "societyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#64748b',
    "category" "TaskCategory" NOT NULL DEFAULT 'open',
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_statuses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_assignees" (
    "taskId" UUID NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "task_assignees_pkey" PRIMARY KEY ("taskId","userId")
);

-- CreateTable
CREATE TABLE "task_checklist_items" (
    "id" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_comments" (
    "id" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "authorId" UUID,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_activity" (
    "id" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "actorId" UUID,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_attachments" (
    "id" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "uploadedById" UUID,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "blobName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_attachments_pkey" PRIMARY KEY ("id")
);

-- The new task columns start nullable, so the rows already there can be filled in.
ALTER TABLE "tasks"
  ADD COLUMN "completedAt" TIMESTAMP(3),
  ADD COLUMN "createdById" UUID,
  ADD COLUMN "isPrivate" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "label" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "listId" UUID,
  ADD COLUMN "parentId" UUID,
  ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "statusId" UUID;
ALTER TABLE "tasks" ALTER COLUMN "userId" DROP NOT NULL;

-- Every unit starts with the same columns (services/taskStatuses.js holds the same list).
INSERT INTO "task_statuses" ("id", "societyId", "name", "color", "category", "position")
SELECT gen_random_uuid(), s."id", d.name, d.color, d.category::"TaskCategory", d.position
FROM "societies" s
CROSS JOIN (VALUES
  ('To do', '#64748b', 'open', 0),
  ('In progress', '#3b82f6', 'open', 1),
  ('In review', '#a855f7', 'open', 2),
  ('On hold', '#f59e0b', 'open', 3),
  ('Done', '#22c55e', 'done', 4),
  ('Cancelled', '#ef4444', 'cancelled', 5)
) AS d(name, color, category, position);

-- Personal tasks stay personal: private, made by and assigned to their owner.
UPDATE "tasks" t SET
  "createdById" = t."userId",
  "isPrivate" = true,
  "label" = CASE WHEN t."categoryName" = 'General' THEN '' ELSE t."categoryName" END,
  "statusId" = s."id",
  "completedAt" = CASE WHEN t."status" <> 'CANCELLED' AND (t."completed" OR t."status" = 'COMPLETED')
    THEN t."updatedAt" END
FROM "task_statuses" s
WHERE s."societyId" = t."societyId" AND s."name" = CASE
  WHEN t."status" = 'CANCELLED' THEN 'Cancelled'
  WHEN t."completed" OR t."status" = 'COMPLETED' THEN 'Done'
  WHEN t."status" = 'IN_PROGRESS' THEN 'In progress'
  WHEN t."status" = 'ON_HOLD' THEN 'On hold'
  ELSE 'To do'
END;

INSERT INTO "task_assignees" ("taskId", "userId")
SELECT "id", "userId" FROM "tasks" WHERE "userId" IS NOT NULL;

-- A board becomes a task list with the same id, which keeps old links working.
INSERT INTO "task_lists" ("id", "name", "societyId", "updatedAt")
SELECT c."id", c."name", c."societyId", CURRENT_TIMESTAMP
FROM "channels" c
WHERE c."type" = 'board' OR EXISTS (SELECT 1 FROM "board_cards" b WHERE b."channelId" = c."id");

-- A board whose cards all belong to one project of its own unit becomes that project's list.
UPDATE "task_lists" l SET "projectId" = one."projectId"
FROM (
  SELECT "channelId", (array_agg(DISTINCT "projectId"))[1] AS "projectId"
  FROM "board_cards"
  GROUP BY "channelId"
  HAVING count(DISTINCT "projectId") = 1 AND count("projectId") = count(*)
) one
JOIN "projects" p ON p."id" = one."projectId"
WHERE l."id" = one."channelId" AND p."societyId" = l."societyId";

-- A board with cards from several projects (or some from none) keeps its list for the unlinked
-- cards and gets one more list for each project, so no card loses its project.
CREATE TABLE "_board_project_lists" AS
SELECT gen_random_uuid() AS "listId", x."channelId", x."projectId"
FROM (
  SELECT DISTINCT b."channelId", b."projectId"
  FROM "board_cards" b
  JOIN "channels" c ON c."id" = b."channelId"
  JOIN "projects" p ON p."id" = b."projectId" AND p."societyId" = c."societyId"
) x
JOIN "task_lists" l ON l."id" = x."channelId"
WHERE l."projectId" IS NULL;

INSERT INTO "task_lists" ("id", "name", "societyId", "projectId", "position", "updatedAt")
SELECT m."listId", left(l."name" || ' - ' || p."title", 80), l."societyId", m."projectId", 1,
  CURRENT_TIMESTAMP
FROM "_board_project_lists" m
JOIN "task_lists" l ON l."id" = m."channelId"
JOIN "projects" p ON p."id" = m."projectId";

-- Cards become shared tasks and keep their ids. Parents are linked below.
INSERT INTO "tasks" (
  "id", "title", "description", "societyId", "listId", "statusId", "priority",
  "dueDate", "position", "completedAt", "createdAt", "updatedAt",
  "completed"
)
SELECT
  b."id", b."title", b."description", c."societyId", COALESCE(m."listId", c."id"), s."id",
  b."priority",
  b."dueDate", b."order", CASE WHEN b."status" = 'DONE' THEN b."updatedAt" END,
  b."createdAt", b."updatedAt",
  b."status" = 'DONE'
FROM "board_cards" b
JOIN "channels" c ON c."id" = b."channelId"
LEFT JOIN "_board_project_lists" m
  ON m."channelId" = b."channelId" AND m."projectId" = b."projectId"
JOIN "task_statuses" s ON s."societyId" = c."societyId" AND s."name" = CASE b."status"
  WHEN 'TODO' THEN 'To do'
  WHEN 'IN_PROGRESS' THEN 'In progress'
  WHEN 'IN_REVIEW' THEN 'In review'
  ELSE 'Done'
END;

-- Subtasks are one level deep: a card nested further moves under its top card.
WITH RECURSIVE chain AS (
  SELECT "id", "id" AS root, ARRAY["id"] AS seen FROM "board_cards" WHERE "parentCardId" IS NULL
  UNION ALL
  SELECT b."id", chain.root, chain.seen || b."id"
  FROM "board_cards" b
  JOIN chain ON b."parentCardId" = chain."id"
  WHERE NOT b."id" = ANY(chain.seen)
)
UPDATE "tasks" t SET "parentId" = chain.root
FROM chain
WHERE t."id" = chain."id" AND chain.root <> chain."id";

-- A subtask lives in its parent's list. One whose project put it elsewhere becomes a task of
-- its own, with the former parent noted in its history.
INSERT INTO "task_activity" ("id", "taskId", "text")
SELECT gen_random_uuid(), t."id", 'was a subtask of "' || p."title" || '" before the task system'
FROM "tasks" t
JOIN "tasks" p ON p."id" = t."parentId"
WHERE t."listId" IS DISTINCT FROM p."listId";

UPDATE "tasks" t SET "parentId" = NULL
FROM "tasks" p
WHERE p."id" = t."parentId" AND t."listId" IS DISTINCT FROM p."listId";

DROP TABLE "_board_project_lists";

INSERT INTO "task_assignees" ("taskId", "userId")
SELECT "cardId", "userId" FROM "board_card_assignees";

-- The old blocker table points at the old task rows only; cards bring their own links.
INSERT INTO "task_blockers" ("taskId", "blockerId")
SELECT "cardId", "blockerId" FROM "board_card_blockers"
ON CONFLICT DO NOTHING;

UPDATE "notifications" SET "link" = '/tasks?list=' || substr("link", 9)
WHERE "link" LIKE '/boards/%';

-- A reminder already sent for a card is not sent again for the task it became.
UPDATE "sent_reminders" SET "key" = 'task:' || substr("key", 6)
WHERE "key" LIKE 'card:%';

-- Board channels are gone from the app. An empty one is removed (its cards live on in the list
-- of the same id); one that holds messages or a drawing stays as a chat channel.
DELETE FROM "channels" c
WHERE c."type" = 'board'
  AND NOT EXISTS (SELECT 1 FROM "messages" m WHERE m."channelId" = c."id")
  AND NOT EXISTS (SELECT 1 FROM "canvas_elements" e WHERE e."channelId" = c."id");

UPDATE "channels" SET "type" = 'chat' WHERE "type" = 'board';

ALTER TABLE "tasks"
  DROP COLUMN "categoryColor",
  DROP COLUMN "categoryName",
  DROP COLUMN "completed",
  DROP COLUMN "status",
  DROP COLUMN "userId",
  ALTER COLUMN "statusId" SET NOT NULL;

DROP TABLE "board_card_assignees";
DROP TABLE "board_card_blockers";
DROP TABLE "board_cards";

DROP TYPE "CardStatus";
DROP TYPE "TaskStatus";

-- CreateIndex
CREATE INDEX "task_lists_societyId_idx" ON "task_lists"("societyId");

-- CreateIndex
CREATE UNIQUE INDEX "task_statuses_societyId_name_key" ON "task_statuses"("societyId", "name");

-- CreateIndex
CREATE INDEX "task_assignees_userId_idx" ON "task_assignees"("userId");

-- CreateIndex
CREATE INDEX "task_checklist_items_taskId_idx" ON "task_checklist_items"("taskId");

-- CreateIndex
CREATE INDEX "task_comments_taskId_createdAt_idx" ON "task_comments"("taskId", "createdAt");

-- CreateIndex
CREATE INDEX "task_activity_taskId_createdAt_idx" ON "task_activity"("taskId", "createdAt");

-- CreateIndex
CREATE INDEX "task_attachments_taskId_idx" ON "task_attachments"("taskId");

-- CreateIndex
CREATE INDEX "tasks_societyId_statusId_position_idx" ON "tasks"("societyId", "statusId", "position");

-- CreateIndex
CREATE INDEX "tasks_listId_idx" ON "tasks"("listId");

-- CreateIndex
CREATE INDEX "tasks_parentId_idx" ON "tasks"("parentId");

-- CreateIndex
CREATE INDEX "tasks_createdById_idx" ON "tasks"("createdById");

-- AddForeignKey
ALTER TABLE "task_lists" ADD CONSTRAINT "task_lists_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_lists" ADD CONSTRAINT "task_lists_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_lists" ADD CONSTRAINT "task_lists_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_statuses" ADD CONSTRAINT "task_statuses_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_listId_fkey" FOREIGN KEY ("listId") REFERENCES "task_lists"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_statusId_fkey" FOREIGN KEY ("statusId") REFERENCES "task_statuses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_checklist_items" ADD CONSTRAINT "task_checklist_items_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_activity" ADD CONSTRAINT "task_activity_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_activity" ADD CONSTRAINT "task_activity_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_attachments" ADD CONSTRAINT "task_attachments_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_attachments" ADD CONSTRAINT "task_attachments_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
