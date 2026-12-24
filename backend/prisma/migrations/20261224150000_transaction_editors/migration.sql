-- AlterTable
ALTER TABLE "transactions" ADD COLUMN "editedByIds" UUID[] DEFAULT ARRAY[]::UUID[];
