-- AlterTable
ALTER TABLE "transactions" ADD COLUMN "editedByIds" UUID[] DEFAULT ARRAY[]::UUID[];

-- Edits made before this column existed are in the audit log.
UPDATE "transactions" t SET "editedByIds" = e.ids
FROM (
    SELECT "details"->'metadata'->>'transactionId' AS id, array_agg(DISTINCT "userId") AS ids
    FROM "audit_logs"
    WHERE "action" = 'finance_transaction_edited' AND "userId" IS NOT NULL
    GROUP BY 1
) e
WHERE t."id"::text = e.id;
