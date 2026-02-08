-- AlterTable
ALTER TABLE "Group" ADD COLUMN "ownerUserId" TEXT;

-- Backfill existing groups for local development before enforcing NOT NULL.
UPDATE "Group" SET "ownerUserId" = 'local-dev-user' WHERE "ownerUserId" IS NULL;

ALTER TABLE "Group" ALTER COLUMN "ownerUserId" SET NOT NULL;

-- Replace global uniqueness with per-user uniqueness.
DROP INDEX IF EXISTS "Group_name_key";

CREATE INDEX "Group_ownerUserId_idx" ON "Group"("ownerUserId");
CREATE UNIQUE INDEX "Group_ownerUserId_name_key" ON "Group"("ownerUserId", "name");

