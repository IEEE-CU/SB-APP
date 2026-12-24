-- AlterTable
ALTER TABLE "notifications" ADD COLUMN "link" TEXT;
ALTER TABLE "notifications" ADD COLUMN "societyId" UUID;

-- CreateIndex
CREATE INDEX "notifications_userId_createdAt_idx" ON "notifications"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "notifications_societyId_idx" ON "notifications"("societyId");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
