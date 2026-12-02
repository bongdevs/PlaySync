-- Temporary local testing allowance. Restore the production FREE limit in a later migration.
UPDATE "EntitlementPlan"
SET
  "maxMatches" = 100,
  "entitlements" = jsonb_set("entitlements"::jsonb, '{max_matches}', '100'::jsonb, true),
  "version" = "version" + 1,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" = 'FREE';

UPDATE "TournamentEntitlement" AS entitlement
SET
  "maxMatches" = 100,
  "entitlements" = jsonb_set(entitlement."entitlements"::jsonb, '{max_matches}', '100'::jsonb, true),
  "planVersion" = plan."version",
  "updatedAt" = CURRENT_TIMESTAMP
FROM "EntitlementPlan" AS plan
WHERE entitlement."planId" = plan."id"
  AND plan."code" = 'FREE'
  AND entitlement."status" = 'ACTIVE';
