CREATE TABLE "OverlayAccess" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "tournamentId" UUID NOT NULL,
  "matchId" UUID NOT NULL,
  "tokenHash" CHAR(64) NOT NULL,
  "tokenHint" VARCHAR(12) NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "expiresAt" TIMESTAMPTZ(3),
  "configuration" JSONB NOT NULL DEFAULT '{}',
  "createdById" UUID,
  "rotatedAt" TIMESTAMPTZ(3),
  "revokedAt" TIMESTAMPTZ(3),
  "lastUsedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "OverlayAccess_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OverlaySession" (
  "id" UUID NOT NULL,
  "overlayId" UUID NOT NULL,
  "clientNonce" VARCHAR(80) NOT NULL,
  "preview" BOOLEAN NOT NULL DEFAULT false,
  "connectedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "disconnectedAt" TIMESTAMPTZ(3),
  CONSTRAINT "OverlaySession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OverlayAccess_tokenHash_key" ON "OverlayAccess"("tokenHash");
CREATE INDEX "OverlayAccess_organizationId_tournamentId_matchId_idx" ON "OverlayAccess"("organizationId", "tournamentId", "matchId");
CREATE INDEX "OverlayAccess_matchId_enabled_revokedAt_idx" ON "OverlayAccess"("matchId", "enabled", "revokedAt");
CREATE INDEX "OverlayAccess_expiresAt_idx" ON "OverlayAccess"("expiresAt");
CREATE INDEX "OverlaySession_overlayId_connectedAt_idx" ON "OverlaySession"("overlayId", "connectedAt");

ALTER TABLE "OverlayAccess" ADD CONSTRAINT "OverlayAccess_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OverlayAccess" ADD CONSTRAINT "OverlayAccess_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OverlayAccess" ADD CONSTRAINT "OverlayAccess_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OverlayAccess" ADD CONSTRAINT "OverlayAccess_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OverlaySession" ADD CONSTRAINT "OverlaySession_overlayId_fkey" FOREIGN KEY ("overlayId") REFERENCES "OverlayAccess"("id") ON DELETE CASCADE ON UPDATE CASCADE;
