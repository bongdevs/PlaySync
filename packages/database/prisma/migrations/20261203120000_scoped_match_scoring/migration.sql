-- Scoring gets its own permission so the SCORER role no longer needs fixtures.manage.
-- Members without fixtures.manage may only score matches they are assigned to (API-enforced).
INSERT INTO "Permission" ("id", "code", "description", "createdAt", "updatedAt")
VALUES (
  gen_random_uuid(),
  'matches.score',
  'Score matches; members without fixtures.manage need a scorer assignment.',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("code") DO NOTHING;

-- Grant matches.score to the system roles that score.
INSERT INTO "RolePermission" ("roleId", "permissionId", "createdAt")
SELECT role."id", permission."id", CURRENT_TIMESTAMP
FROM "Role" AS role
CROSS JOIN "Permission" AS permission
WHERE role."organizationId" IS NULL
  AND role."code" IN ('OWNER', 'ADMIN', 'TOURNAMENT_MANAGER', 'SCORER')
  AND permission."code" = 'matches.score'
ON CONFLICT DO NOTHING;

-- Scorers need to read rosters to pick batters, bowlers and lineups.
INSERT INTO "RolePermission" ("roleId", "permissionId", "createdAt")
SELECT role."id", permission."id", CURRENT_TIMESTAMP
FROM "Role" AS role
CROSS JOIN "Permission" AS permission
WHERE role."organizationId" IS NULL
  AND role."code" = 'SCORER'
  AND permission."code" = 'participants.read'
ON CONFLICT DO NOTHING;

-- Scorers must not create, edit, or delete fixtures.
DELETE FROM "RolePermission"
WHERE "roleId" IN (SELECT "id" FROM "Role" WHERE "organizationId" IS NULL AND "code" = 'SCORER')
  AND "permissionId" IN (SELECT "id" FROM "Permission" WHERE "code" = 'fixtures.manage');
