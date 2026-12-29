-- Tasks that create themselves: monthly repeats, and a record of what was already created.

-- CreateTable
CREATE TABLE "task_schedules" (
    "id" UUID NOT NULL,
    "societyId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "dueDay" INTEGER NOT NULL,
    "position" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "task_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_runs" (
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automation_runs_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "task_schedules_societyId_idx" ON "task_schedules"("societyId");

-- AddForeignKey
ALTER TABLE "task_schedules" ADD CONSTRAINT "task_schedules_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_schedules" ADD CONSTRAINT "task_schedules_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddCheck
ALTER TABLE "task_schedules" ADD CONSTRAINT "task_schedules_dueDay_check" CHECK ("dueDay" BETWEEN 1 AND 28);
