ALTER TYPE "InvitationStatus" ADD VALUE IF NOT EXISTS 'REJECTED';

ALTER TABLE "OrganizationInvitation"
  ADD COLUMN "rejectedAt" TIMESTAMPTZ(3);

ALTER TABLE "AuditLog"
  ALTER COLUMN "organizationId" DROP NOT NULL;

CREATE INDEX "UserSession_userId_createdAt_idx"
  ON "UserSession" ("userId", "createdAt" DESC);

CREATE UNIQUE INDEX "OrganizationInvitation_pending_email_unique"
  ON "OrganizationInvitation" ("organizationId", "email")
  WHERE "status" = 'PENDING';

CREATE INDEX "AuditLog_actorUserId_createdAt_idx"
  ON "AuditLog" ("actorUserId", "createdAt" DESC)
  WHERE "organizationId" IS NULL;
