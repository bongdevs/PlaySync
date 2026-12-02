CREATE TYPE "CricketQualificationStatus" AS ENUM ('PENDING', 'QUALIFIED', 'ELIMINATED');
CREATE TYPE "CricketMatchOutcome" AS ENUM ('WIN', 'TIE', 'NO_RESULT');

ALTER TABLE "TournamentSetting"
ADD COLUMN "standingsConfig" JSONB NOT NULL DEFAULT '{}';

CREATE TABLE "CricketMatchResult" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "tournamentId" UUID NOT NULL,
  "matchId" UUID NOT NULL,
  "outcome" "CricketMatchOutcome" NOT NULL,
  "winnerTeamId" UUID,
  "loserTeamId" UUID,
  "playerOfMatchId" UUID,
  "isWalkover" BOOLEAN NOT NULL DEFAULT false,
  "sourceSequence" INTEGER NOT NULL,
  "confirmedById" UUID NOT NULL,
  "confirmedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "CricketMatchResult_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CricketTeamStanding" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "tournamentId" UUID NOT NULL,
  "teamId" UUID NOT NULL,
  "rank" INTEGER NOT NULL,
  "played" INTEGER NOT NULL,
  "won" INTEGER NOT NULL,
  "lost" INTEGER NOT NULL,
  "tied" INTEGER NOT NULL,
  "noResults" INTEGER NOT NULL,
  "points" INTEGER NOT NULL,
  "runsFor" INTEGER NOT NULL,
  "runsAgainst" INTEGER NOT NULL,
  "legalBallsFor" INTEGER NOT NULL,
  "legalBallsAgainst" INTEGER NOT NULL,
  "netRunRate" DECIMAL(14,6) NOT NULL,
  "runRate" DECIMAL(14,6) NOT NULL,
  "qualificationStatus" "CricketQualificationStatus" NOT NULL,
  "projectionVersion" INTEGER NOT NULL,
  "rebuiltAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "CricketTeamStanding_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CricketPlayerStatistic" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "tournamentId" UUID NOT NULL,
  "playerId" UUID NOT NULL,
  "teamId" UUID,
  "matches" INTEGER NOT NULL,
  "runs" INTEGER NOT NULL,
  "innings" INTEGER NOT NULL,
  "notOuts" INTEGER NOT NULL,
  "highestScore" INTEGER NOT NULL,
  "battingAverage" DECIMAL(14,6),
  "battingStrikeRate" DECIMAL(14,6) NOT NULL,
  "fours" INTEGER NOT NULL,
  "sixes" INTEGER NOT NULL,
  "wickets" INTEGER NOT NULL,
  "bowlingAverage" DECIMAL(14,6),
  "economy" DECIMAL(14,6) NOT NULL,
  "bowlingStrikeRate" DECIMAL(14,6),
  "bestBowlingWickets" INTEGER NOT NULL,
  "bestBowlingRuns" INTEGER NOT NULL,
  "maidens" INTEGER NOT NULL,
  "catches" INTEGER NOT NULL,
  "stumpings" INTEGER NOT NULL,
  "runOuts" INTEGER NOT NULL,
  "playerOfMatchAwards" INTEGER NOT NULL,
  "ballsFaced" INTEGER NOT NULL,
  "ballsBowled" INTEGER NOT NULL,
  "runsConceded" INTEGER NOT NULL,
  "projectionVersion" INTEGER NOT NULL,
  "rebuiltAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "CricketPlayerStatistic_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CricketTournamentOutcome" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "tournamentId" UUID NOT NULL,
  "winnerTeamId" UUID NOT NULL,
  "runnerUpTeamId" UUID NOT NULL,
  "completedById" UUID NOT NULL,
  "completedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "CricketTournamentOutcome_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CricketMatchResult_matchId_key" ON "CricketMatchResult"("matchId");
CREATE INDEX "CricketMatchResult_organizationId_tournamentId_confirmedAt_idx" ON "CricketMatchResult"("organizationId", "tournamentId", "confirmedAt");
CREATE INDEX "CricketMatchResult_winnerTeamId_idx" ON "CricketMatchResult"("winnerTeamId");
CREATE INDEX "CricketMatchResult_playerOfMatchId_idx" ON "CricketMatchResult"("playerOfMatchId");

CREATE UNIQUE INDEX "CricketTeamStanding_tournamentId_teamId_key" ON "CricketTeamStanding"("tournamentId", "teamId");
CREATE INDEX "CricketTeamStanding_organizationId_tournamentId_rank_idx" ON "CricketTeamStanding"("organizationId", "tournamentId", "rank");
CREATE INDEX "CricketTeamStanding_teamId_rebuiltAt_idx" ON "CricketTeamStanding"("teamId", "rebuiltAt");

CREATE UNIQUE INDEX "CricketPlayerStatistic_tournamentId_playerId_key" ON "CricketPlayerStatistic"("tournamentId", "playerId");
CREATE INDEX "CricketPlayerStatistic_organizationId_tournamentId_runs_idx" ON "CricketPlayerStatistic"("organizationId", "tournamentId", "runs");
CREATE INDEX "CricketPlayerStatistic_organizationId_tournamentId_wickets_idx" ON "CricketPlayerStatistic"("organizationId", "tournamentId", "wickets");
CREATE INDEX "CricketPlayerStatistic_playerId_rebuiltAt_idx" ON "CricketPlayerStatistic"("playerId", "rebuiltAt");

CREATE UNIQUE INDEX "CricketTournamentOutcome_tournamentId_key" ON "CricketTournamentOutcome"("tournamentId");
CREATE INDEX "CricketTournamentOutcome_organizationId_completedAt_idx" ON "CricketTournamentOutcome"("organizationId", "completedAt");
CREATE INDEX "CricketTournamentOutcome_winnerTeamId_idx" ON "CricketTournamentOutcome"("winnerTeamId");

ALTER TABLE "CricketMatchResult"
ADD CONSTRAINT "CricketMatchResult_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "CricketMatchResult_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "CricketMatchResult_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "CricketMatchResult_winnerTeamId_fkey" FOREIGN KEY ("winnerTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "CricketMatchResult_loserTeamId_fkey" FOREIGN KEY ("loserTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "CricketMatchResult_playerOfMatchId_fkey" FOREIGN KEY ("playerOfMatchId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CricketTeamStanding"
ADD CONSTRAINT "CricketTeamStanding_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "CricketTeamStanding_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "CricketTeamStanding_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CricketPlayerStatistic"
ADD CONSTRAINT "CricketPlayerStatistic_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "CricketPlayerStatistic_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "CricketPlayerStatistic_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "CricketPlayerStatistic_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CricketTournamentOutcome"
ADD CONSTRAINT "CricketTournamentOutcome_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "CricketTournamentOutcome_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "CricketTournamentOutcome_winnerTeamId_fkey" FOREIGN KEY ("winnerTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "CricketTournamentOutcome_runnerUpTeamId_fkey" FOREIGN KEY ("runnerUpTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
