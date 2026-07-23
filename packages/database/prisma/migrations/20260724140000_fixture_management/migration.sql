CREATE TYPE "FixtureDependencyType" AS ENUM ('WINNER', 'LOSER', 'QUALIFIER');

ALTER TABLE "TournamentSetting"
  ADD COLUMN "fixtureFormat" VARCHAR(40),
  ADD COLUMN "fixtureConfig" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "minimumRestMinutes" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "MatchParticipant"
  ALTER COLUMN "teamId" DROP NOT NULL,
  ADD COLUMN "slotLabel" VARCHAR(80);

ALTER TABLE "Match"
  ADD COLUMN "isManuallyEdited" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "generatedRunId" UUID,
  ADD COLUMN "postponedReason" VARCHAR(500),
  ADD COLUMN "cancelledReason" VARCHAR(500),
  ADD COLUMN "walkoverTeamId" UUID;

CREATE TABLE "MatchDependency" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "tournamentId" UUID NOT NULL,
  "predecessorId" UUID NOT NULL,
  "successorId" UUID NOT NULL,
  "type" "FixtureDependencyType" NOT NULL DEFAULT 'WINNER',
  "slotLabel" VARCHAR(80),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MatchDependency_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MatchDependency_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "MatchDependency_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "MatchDependency_predecessorId_fkey" FOREIGN KEY ("predecessorId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "MatchDependency_successorId_fkey" FOREIGN KEY ("successorId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "MatchDependency_predecessorId_successorId_type_slotLabel_key" ON "MatchDependency"("predecessorId", "successorId", "type", "slotLabel");
CREATE INDEX "MatchDependency_organizationId_tournamentId_successorId_idx" ON "MatchDependency"("organizationId", "tournamentId", "successorId");
ALTER TABLE "Match" ADD CONSTRAINT "Match_walkoverTeamId_fkey" FOREIGN KEY ("walkoverTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Match" ADD CONSTRAINT "Match_status_reason_check" CHECK (("status" <> 'POSTPONED' OR "postponedReason" IS NOT NULL) AND ("status" <> 'CANCELLED' OR "cancelledReason" IS NOT NULL));
ALTER TABLE "TournamentSetting" ADD CONSTRAINT "TournamentSetting_minimumRestMinutes_check" CHECK ("minimumRestMinutes" >= 0);
