CREATE TYPE "TeamStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');
CREATE TYPE "TeamRegistrationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN');
ALTER TYPE "OfficialType" ADD VALUE IF NOT EXISTS 'ASSISTANT_REFEREE';
ALTER TYPE "OfficialType" ADD VALUE IF NOT EXISTS 'STREAM_OPERATOR';

ALTER TABLE "TournamentSetting"
  ADD COLUMN "rosterLockAt" TIMESTAMPTZ(3),
  ADD COLUMN "enforceUniqueJerseyNumbers" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Venue" ADD COLUMN "pitchFieldName" VARCHAR(180);

ALTER TABLE "Team"
  ADD COLUMN "primaryColor" VARCHAR(7),
  ADD COLUMN "secondaryColor" VARCHAR(7),
  ADD COLUMN "managerName" VARCHAR(180),
  ADD COLUMN "managerEmail" CITEXT,
  ADD COLUMN "managerPhone" VARCHAR(32),
  ADD COLUMN "status" "TeamStatus" NOT NULL DEFAULT 'ACTIVE';

ALTER TABLE "Player"
  ADD COLUMN "profilePhotoFileId" UUID,
  ADD COLUMN "contactEmail" CITEXT,
  ADD COLUMN "contactPhone" VARCHAR(32),
  ADD COLUMN "playingRoles" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "battingStyle" VARCHAR(80),
  ADD COLUMN "bowlingStyle" VARCHAR(80),
  ADD COLUMN "footballPosition" VARCHAR(80),
  ADD COLUMN "privacy" JSONB NOT NULL DEFAULT '{}';

ALTER TABLE "TeamRoster"
  ADD COLUMN "jerseyNumber" INTEGER,
  ADD COLUMN "isCaptain" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "isViceCaptain" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "isWicketkeeper" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "startingEligible" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "TournamentTeamRegistration" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "tournamentId" UUID NOT NULL,
  "teamId" UUID NOT NULL,
  "status" "TeamRegistrationStatus" NOT NULL DEFAULT 'PENDING',
  "submittedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMPTZ(3),
  "reviewedById" UUID,
  "notes" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  "deletedAt" TIMESTAMPTZ(3),
  CONSTRAINT "TournamentTeamRegistration_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TournamentTeamRegistration_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "TournamentTeamRegistration_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "TournamentTeamRegistration_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

ALTER TABLE "Player" ADD CONSTRAINT "Player_profilePhotoFileId_fkey" FOREIGN KEY ("profilePhotoFileId") REFERENCES "FileAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "TournamentTeamRegistration_tournamentId_teamId_key" ON "TournamentTeamRegistration"("tournamentId", "teamId");
CREATE INDEX "TournamentTeamRegistration_organizationId_tournamentId_status_deletedAt_idx" ON "TournamentTeamRegistration"("organizationId", "tournamentId", "status", "deletedAt");
CREATE INDEX "TeamRoster_tournamentId_teamId_jerseyNumber_idx" ON "TeamRoster"("tournamentId", "teamId", "jerseyNumber");
CREATE INDEX "Player_profilePhotoFileId_idx" ON "Player"("profilePhotoFileId");

ALTER TABLE "Team" ADD CONSTRAINT "Team_color_format_check" CHECK (("primaryColor" IS NULL OR "primaryColor" ~ '^#[0-9A-Fa-f]{6}$') AND ("secondaryColor" IS NULL OR "secondaryColor" ~ '^#[0-9A-Fa-f]{6}$'));
ALTER TABLE "TeamRoster" ADD CONSTRAINT "TeamRoster_jersey_number_check" CHECK ("jerseyNumber" IS NULL OR ("jerseyNumber" >= 0 AND "jerseyNumber" <= 999));
