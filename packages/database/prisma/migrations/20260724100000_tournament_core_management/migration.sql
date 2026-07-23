CREATE TYPE "TournamentAssignmentType" AS ENUM (
  'MANAGER',
  'SCORER',
  'STREAM_OPERATOR',
  'TEAM_MANAGER',
  'VIEWER'
);

ALTER TABLE "Tournament"
  ADD COLUMN "organizerName" VARCHAR(180),
  ADD COLUMN "countryCode" CHAR(2) NOT NULL DEFAULT 'BD',
  ADD COLUMN "city" VARCHAR(100),
  ADD COLUMN "defaultVenueId" UUID,
  ADD COLUMN "logoFileId" UUID,
  ADD COLUMN "coverFileId" UUID,
  ADD COLUMN "rulesFileId" UUID,
  ADD COLUMN "registrationOpensAt" TIMESTAMPTZ(3),
  ADD COLUMN "registrationClosesAt" TIMESTAMPTZ(3),
  ADD COLUMN "publicContactEmail" CITEXT,
  ADD COLUMN "publicContactPhone" VARCHAR(40),
  ADD COLUMN "publicWebsiteUrl" VARCHAR(500),
  ADD COLUMN "sponsorInfo" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "publicSettings" JSONB NOT NULL DEFAULT '{}';

DROP INDEX "Tournament_organizationId_slug_key";
CREATE UNIQUE INDEX "Tournament_slug_key" ON "Tournament" ("slug");
CREATE INDEX "Tournament_organizationId_defaultVenueId_idx"
  ON "Tournament" ("organizationId", "defaultVenueId");

ALTER TABLE "Tournament"
  ADD CONSTRAINT "Tournament_defaultVenueId_fkey"
    FOREIGN KEY ("defaultVenueId") REFERENCES "Venue"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Tournament_logoFileId_fkey"
    FOREIGN KEY ("logoFileId") REFERENCES "FileAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Tournament_coverFileId_fkey"
    FOREIGN KEY ("coverFileId") REFERENCES "FileAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Tournament_rulesFileId_fkey"
    FOREIGN KEY ("rulesFileId") REFERENCES "FileAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "TournamentAssignment" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "tournamentId" UUID NOT NULL,
  "organizationMemberId" UUID NOT NULL,
  "type" "TournamentAssignmentType" NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  "deletedAt" TIMESTAMPTZ(3),
  CONSTRAINT "TournamentAssignment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TournamentAssignment_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "TournamentAssignment_tournamentId_fkey"
    FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "TournamentAssignment_organizationMemberId_fkey"
    FOREIGN KEY ("organizationMemberId") REFERENCES "OrganizationMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "TournamentAssignment_tournamentId_organizationMemberId_type_key"
  ON "TournamentAssignment" ("tournamentId", "organizationMemberId", "type");
CREATE INDEX "TournamentAssignment_organizationId_tournamentId_deletedAt_idx"
  ON "TournamentAssignment" ("organizationId", "tournamentId", "deletedAt");
CREATE INDEX "TournamentAssignment_organizationId_organizationMemberId_deletedAt_idx"
  ON "TournamentAssignment" ("organizationId", "organizationMemberId", "deletedAt");

ALTER TABLE "Tournament"
  ADD CONSTRAINT "Tournament_registration_date_order_check"
    CHECK (
      "registrationClosesAt" IS NULL
      OR "registrationOpensAt" IS NULL
      OR "registrationClosesAt" >= "registrationOpensAt"
    ),
  ADD CONSTRAINT "Tournament_country_code_check"
    CHECK ("countryCode" ~ '^[A-Z]{2}$');
