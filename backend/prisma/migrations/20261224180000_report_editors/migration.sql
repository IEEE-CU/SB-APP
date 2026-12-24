-- AlterTable
-- Report edits were never written to the audit log, so there is nothing to backfill.
ALTER TABLE "project_reports" ADD COLUMN "editedByIds" UUID[] DEFAULT ARRAY[]::UUID[];
