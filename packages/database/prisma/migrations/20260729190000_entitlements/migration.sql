CREATE TYPE "EntitlementStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'SUPERSEDED', 'REVOKED');
CREATE TYPE "EntitlementUsageType" AS ENUM ('ENTITLEMENT_GRANTED', 'MATCH_STARTED', 'UPGRADED', 'EXTENDED', 'EXPIRED', 'ADJUSTMENT');

CREATE TABLE "EntitlementFeature" (
    "key" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "valueType" VARCHAR(20) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "EntitlementFeature_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "EntitlementPlan" (
    "id" UUID NOT NULL,
    "code" CITEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "maxMatches" INTEGER,
    "validityDays" INTEGER NOT NULL,
    "entitlements" JSONB NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "EntitlementPlan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TournamentEntitlement" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "tournamentId" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "status" "EntitlementStatus" NOT NULL DEFAULT 'ACTIVE',
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "maxMatches" INTEGER,
    "entitlements" JSONB NOT NULL,
    "planVersion" INTEGER NOT NULL,
    "assignedById" UUID,
    "assignmentType" VARCHAR(40) NOT NULL,
    "sourceReference" VARCHAR(160),
    "supersedesId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "TournamentEntitlement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EntitlementUsageLedger" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "tournamentId" UUID NOT NULL,
    "entitlementId" UUID NOT NULL,
    "matchId" UUID,
    "actorUserId" UUID,
    "type" "EntitlementUsageType" NOT NULL,
    "featureKey" VARCHAR(80),
    "matchDelta" INTEGER NOT NULL DEFAULT 0,
    "usedMatchesAfter" INTEGER NOT NULL,
    "reason" VARCHAR(500),
    "idempotencyKey" VARCHAR(180) NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EntitlementUsageLedger_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EntitlementPlan_code_key" ON "EntitlementPlan"("code");
CREATE INDEX "EntitlementPlan_enabled_sortOrder_idx" ON "EntitlementPlan"("enabled", "sortOrder");
CREATE INDEX "TournamentEntitlement_organizationId_tournamentId_status_idx" ON "TournamentEntitlement"("organizationId", "tournamentId", "status");
CREATE INDEX "TournamentEntitlement_status_expiresAt_idx" ON "TournamentEntitlement"("status", "expiresAt");
CREATE INDEX "TournamentEntitlement_planId_idx" ON "TournamentEntitlement"("planId");
CREATE UNIQUE INDEX "TournamentEntitlement_one_active_per_tournament" ON "TournamentEntitlement"("tournamentId") WHERE "status" = 'ACTIVE';
CREATE UNIQUE INDEX "EntitlementUsageLedger_idempotencyKey_key" ON "EntitlementUsageLedger"("idempotencyKey");
CREATE UNIQUE INDEX "EntitlementUsageLedger_entitlementId_matchId_type_key" ON "EntitlementUsageLedger"("entitlementId", "matchId", "type");
CREATE INDEX "EntitlementUsageLedger_organizationId_tournamentId_createdAt_idx" ON "EntitlementUsageLedger"("organizationId", "tournamentId", "createdAt");
CREATE INDEX "EntitlementUsageLedger_entitlementId_createdAt_idx" ON "EntitlementUsageLedger"("entitlementId", "createdAt");
CREATE INDEX "EntitlementUsageLedger_matchId_idx" ON "EntitlementUsageLedger"("matchId");

ALTER TABLE "TournamentEntitlement" ADD CONSTRAINT "TournamentEntitlement_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TournamentEntitlement" ADD CONSTRAINT "TournamentEntitlement_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TournamentEntitlement" ADD CONSTRAINT "TournamentEntitlement_planId_fkey" FOREIGN KEY ("planId") REFERENCES "EntitlementPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TournamentEntitlement" ADD CONSTRAINT "TournamentEntitlement_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TournamentEntitlement" ADD CONSTRAINT "TournamentEntitlement_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "TournamentEntitlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EntitlementUsageLedger" ADD CONSTRAINT "EntitlementUsageLedger_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EntitlementUsageLedger" ADD CONSTRAINT "EntitlementUsageLedger_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EntitlementUsageLedger" ADD CONSTRAINT "EntitlementUsageLedger_entitlementId_fkey" FOREIGN KEY ("entitlementId") REFERENCES "TournamentEntitlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EntitlementUsageLedger" ADD CONSTRAINT "EntitlementUsageLedger_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EntitlementUsageLedger" ADD CONSTRAINT "EntitlementUsageLedger_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "EntitlementFeature" ("key", "name", "description", "valueType", "updatedAt") VALUES
('max_matches', 'Maximum started matches', 'Distinct matches that may be started during validity; null means unlimited.', 'integer', CURRENT_TIMESTAMP),
('max_teams', 'Maximum teams', 'Maximum tournament team registrations.', 'integer', CURRENT_TIMESTAMP),
('max_members', 'Maximum members', 'Maximum active organization members allowed for entitlement-gated actions.', 'integer', CURRENT_TIMESTAMP),
('max_active_scorers', 'Maximum active scorers', 'Maximum simultaneous scoring sessions.', 'integer', CURRENT_TIMESTAMP),
('max_concurrent_live_matches', 'Concurrent live matches', 'Maximum matches that may be live at once.', 'integer', CURRENT_TIMESTAMP),
('basic_overlay', 'Basic overlay', 'Allows the basic read-only OBS overlay.', 'boolean', CURRENT_TIMESTAMP),
('premium_overlay', 'Premium overlay', 'Allows premium overlay layouts and controls.', 'boolean', CURRENT_TIMESTAMP),
('custom_branding', 'Custom branding', 'Allows custom tournament and overlay branding.', 'boolean', CURRENT_TIMESTAMP),
('remove_platform_branding', 'Remove platform branding', 'Allows PlaySync branding to be removed.', 'boolean', CURRENT_TIMESTAMP),
('sponsor_rotation', 'Sponsor rotation', 'Allows premium rotating sponsor graphics.', 'boolean', CURRENT_TIMESTAMP),
('csv_export', 'CSV export', 'Allows tournament statistics CSV export.', 'boolean', CURRENT_TIMESTAMP),
('custom_domain', 'Custom domain', 'Allows a custom public domain when a future provider exists.', 'boolean', CURRENT_TIMESTAMP),
('api_access', 'API access', 'Allows future external API credentials.', 'boolean', CURRENT_TIMESTAMP),
('validity_days', 'Validity days', 'Number of days in a newly assigned entitlement period.', 'integer', CURRENT_TIMESTAMP);

INSERT INTO "EntitlementPlan" ("id", "code", "name", "description", "maxMatches", "validityDays", "entitlements", "enabled", "sortOrder", "updatedAt") VALUES
('10000000-0000-4000-8000-000000000001', 'FREE', 'Free', 'Local starter entitlement with platform branding.', 2, 15, '{"max_matches":2,"max_teams":4,"max_members":3,"max_active_scorers":1,"max_concurrent_live_matches":1,"basic_overlay":true,"premium_overlay":false,"custom_branding":false,"remove_platform_branding":false,"sponsor_rotation":false,"csv_export":false,"custom_domain":false,"api_access":false,"validity_days":15}', true, 10, CURRENT_TIMESTAMP),
('10000000-0000-4000-8000-000000000002', 'STARTER', 'Starter', 'Small tournament package.', 10, 60, '{"max_matches":10,"max_teams":12,"max_members":5,"max_active_scorers":2,"max_concurrent_live_matches":2,"basic_overlay":true,"premium_overlay":true,"custom_branding":true,"remove_platform_branding":false,"sponsor_rotation":false,"csv_export":true,"custom_domain":false,"api_access":false,"validity_days":60}', true, 20, CURRENT_TIMESTAMP),
('10000000-0000-4000-8000-000000000003', 'TOURNAMENT', 'Tournament', 'Standard tournament package.', 16, 90, '{"max_matches":16,"max_teams":20,"max_members":10,"max_active_scorers":4,"max_concurrent_live_matches":4,"basic_overlay":true,"premium_overlay":true,"custom_branding":true,"remove_platform_branding":true,"sponsor_rotation":true,"csv_export":true,"custom_domain":false,"api_access":false,"validity_days":90}', true, 30, CURRENT_TIMESTAMP),
('10000000-0000-4000-8000-000000000004', 'LEAGUE', 'League', 'Extended league package.', 30, 120, '{"max_matches":30,"max_teams":40,"max_members":20,"max_active_scorers":8,"max_concurrent_live_matches":8,"basic_overlay":true,"premium_overlay":true,"custom_branding":true,"remove_platform_branding":true,"sponsor_rotation":true,"csv_export":true,"custom_domain":false,"api_access":true,"validity_days":120}', true, 40, CURRENT_TIMESTAMP),
('10000000-0000-4000-8000-000000000005', 'UNLIMITED_EVENT', 'Unlimited Event', 'Unlimited match starts within validity, with concurrency and fair-use controls.', NULL, 90, '{"max_matches":null,"max_teams":64,"max_members":30,"max_active_scorers":12,"max_concurrent_live_matches":12,"basic_overlay":true,"premium_overlay":true,"custom_branding":true,"remove_platform_branding":true,"sponsor_rotation":true,"csv_export":true,"custom_domain":false,"api_access":true,"validity_days":90}', true, 50, CURRENT_TIMESTAMP);

INSERT INTO "TournamentEntitlement" ("id", "organizationId", "tournamentId", "planId", "startsAt", "expiresAt", "maxMatches", "entitlements", "planVersion", "assignmentType", "updatedAt")
SELECT gen_random_uuid(), t."organizationId", t."id", p."id", CURRENT_TIMESTAMP,
       CURRENT_TIMESTAMP + make_interval(days => p."validityDays"), p."maxMatches",
       p."entitlements", p."version", 'MIGRATION_FREE', CURRENT_TIMESTAMP
FROM "Tournament" t
CROSS JOIN "EntitlementPlan" p
WHERE p."code" = 'FREE' AND t."deletedAt" IS NULL;

INSERT INTO "EntitlementUsageLedger" ("id", "organizationId", "tournamentId", "entitlementId", "type", "matchDelta", "usedMatchesAfter", "idempotencyKey", "reason")
SELECT gen_random_uuid(), e."organizationId", e."tournamentId", e."id", 'ENTITLEMENT_GRANTED', 0, 0,
       'migration-grant:' || e."tournamentId", 'Initial local FREE entitlement'
FROM "TournamentEntitlement" e;
