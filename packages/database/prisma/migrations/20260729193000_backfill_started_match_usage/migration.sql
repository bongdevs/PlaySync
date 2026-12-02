WITH started_matches AS (
  SELECT
    m."id" AS "matchId",
    m."organizationId",
    m."tournamentId",
    e."id" AS "entitlementId",
    ROW_NUMBER() OVER (
      PARTITION BY m."tournamentId"
      ORDER BY m."startedAt" ASC NULLS LAST, m."createdAt" ASC, m."id" ASC
    )::INTEGER AS "usedMatchesAfter"
  FROM "Match" m
  JOIN "TournamentEntitlement" e
    ON e."tournamentId" = m."tournamentId"
   AND e."status" = 'ACTIVE'
  WHERE m."startedAt" IS NOT NULL
     OR m."status" IN ('LIVE', 'PAUSED', 'COMPLETED', 'FINAL', 'ABANDONED')
)
INSERT INTO "EntitlementUsageLedger" (
  "id",
  "organizationId",
  "tournamentId",
  "entitlementId",
  "matchId",
  "type",
  "featureKey",
  "matchDelta",
  "usedMatchesAfter",
  "idempotencyKey",
  "reason",
  "metadata"
)
SELECT
  gen_random_uuid(),
  s."organizationId",
  s."tournamentId",
  s."entitlementId",
  s."matchId",
  'MATCH_STARTED',
  'max_matches',
  1,
  s."usedMatchesAfter",
  'match-start:' || s."matchId",
  'Historical match start backfilled during entitlement rollout',
  '{"source":"milestone-14-backfill"}'::jsonb
FROM started_matches s
WHERE NOT EXISTS (
  SELECT 1
  FROM "EntitlementUsageLedger" l
  WHERE l."tournamentId" = s."tournamentId"
    AND l."matchId" = s."matchId"
    AND l."type" = 'MATCH_STARTED'
);
