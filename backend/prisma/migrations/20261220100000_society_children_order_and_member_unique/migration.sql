-- DropIndex
DROP INDEX "office_bearers_societyId_idx";

-- DropIndex
DROP INDEX "society_members_societyId_idx";

-- AlterTable
ALTER TABLE "office_bearers" ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "society_members" ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "office_bearers_societyId_sortOrder_idx" ON "office_bearers"("societyId", "sortOrder");

-- CreateIndex
CREATE INDEX "society_members_societyId_sortOrder_idx" ON "society_members"("societyId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "society_members_societyId_ieeeId_key" ON "society_members"("societyId", "ieeeId");

