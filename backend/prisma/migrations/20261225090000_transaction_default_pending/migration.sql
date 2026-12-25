-- AlterTable
-- Money written without a status waits for approval. Existing rows keep theirs.
ALTER TABLE "transactions" ALTER COLUMN "approvalStatus" SET DEFAULT 'PENDING';
