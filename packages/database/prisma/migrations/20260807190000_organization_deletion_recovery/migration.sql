ALTER TABLE "Organization"
  ADD COLUMN "deletionRequestedAt" TIMESTAMPTZ(3),
  ADD COLUMN "deletionScheduledFor" TIMESTAMPTZ(3);

CREATE INDEX "Organization_deletionScheduledFor_idx"
  ON "Organization"("deletionScheduledFor");
