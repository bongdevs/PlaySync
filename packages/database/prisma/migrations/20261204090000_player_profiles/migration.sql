-- AlterTable
ALTER TABLE "Player" ADD COLUMN     "profileId" UUID;

-- CreateTable
CREATE TABLE "PlayerProfile" (
    "id" UUID NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "userId" UUID NOT NULL,
    "sportId" UUID NOT NULL,
    "displayName" VARCHAR(120) NOT NULL,
    "nameBn" VARCHAR(120),
    "city" VARCHAR(80),
    "country" CHAR(2),
    "birthYear" INTEGER,
    "bio" VARCHAR(500),
    "primaryRole" VARCHAR(40),
    "battingStyle" VARCHAR(40),
    "bowlingStyle" VARCHAR(60),
    "preferredFoot" VARCHAR(10),
    "preferredNumber" INTEGER,
    "photoKey" VARCHAR(700),
    "photoContentType" VARCHAR(60),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "PlayerProfile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlayerProfile_code_key" ON "PlayerProfile"("code");

-- CreateIndex
CREATE INDEX "PlayerProfile_sportId_deletedAt_displayName_idx" ON "PlayerProfile"("sportId", "deletedAt", "displayName");

-- CreateIndex
CREATE UNIQUE INDEX "PlayerProfile_userId_sportId_key" ON "PlayerProfile"("userId", "sportId");

-- CreateIndex
CREATE INDEX "Player_profileId_idx" ON "Player"("profileId");

-- CreateIndex
CREATE UNIQUE INDEX "Player_organizationId_profileId_key" ON "Player"("organizationId", "profileId");

-- AddForeignKey
ALTER TABLE "Player" ADD CONSTRAINT "Player_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "PlayerProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerProfile" ADD CONSTRAINT "PlayerProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerProfile" ADD CONSTRAINT "PlayerProfile_sportId_fkey" FOREIGN KEY ("sportId") REFERENCES "Sport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

