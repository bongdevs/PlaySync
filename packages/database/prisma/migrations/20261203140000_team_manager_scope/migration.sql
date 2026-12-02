-- A TEAM_MANAGER tournament assignment now names the team it manages.
ALTER TABLE "TournamentAssignment" ADD COLUMN "teamId" UUID;

ALTER TABLE "TournamentAssignment"
  ADD CONSTRAINT "TournamentAssignment_teamId_fkey"
  FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "TournamentAssignment_teamId_idx" ON "TournamentAssignment"("teamId");

-- Only TEAM_MANAGER assignments may carry a team.
ALTER TABLE "TournamentAssignment"
  ADD CONSTRAINT "TournamentAssignment_teamId_type_check"
  CHECK ("teamId" IS NULL OR "type" = 'TEAM_MANAGER');

-- Team managers may maintain their assigned team's roster, players and contact details.
INSERT INTO "Permission" ("id", "code", "description", "createdAt", "updatedAt")
VALUES (
  gen_random_uuid(),
  'rosters.manage_assigned',
  'Maintain the roster and profile of teams the member is assigned to manage.',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId", "createdAt")
SELECT role."id", permission."id", CURRENT_TIMESTAMP
FROM "Role" AS role
CROSS JOIN "Permission" AS permission
WHERE role."organizationId" IS NULL
  AND role."code" = 'TEAM_MANAGER'
  AND permission."code" IN ('rosters.manage_assigned', 'participants.read')
ON CONFLICT DO NOTHING;
