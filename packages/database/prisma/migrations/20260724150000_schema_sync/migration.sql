-- DropForeignKey
ALTER TABLE "Match" DROP CONSTRAINT "Match_walkoverTeamId_fkey";

-- DropIndex
DROP INDEX "Player_profilePhotoFileId_idx";

-- DropIndex
DROP INDEX "UserSession_userId_createdAt_idx";

-- RenameIndex
ALTER INDEX "TournamentAssignment_organizationId_organizationMemberId_delete" RENAME TO "TournamentAssignment_organizationId_organizationMemberId_de_idx";

-- RenameIndex
ALTER INDEX "TournamentTeamRegistration_organizationId_tournamentId_status_d" RENAME TO "TournamentTeamRegistration_organizationId_tournamentId_stat_idx";
