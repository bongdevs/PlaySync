-- CreateEnum
CREATE TYPE "PurchaseStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'REVIEW_REQUIRED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('REQUESTED', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SupportAccessStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "AnnouncementStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'EXPIRED');

-- AlterTable
ALTER TABLE "UserSession" ADD COLUMN     "reauthenticatedAt" TIMESTAMPTZ(3),
ADD COLUMN     "twoFactorVerifiedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "PlatformAdminSecurity" (
    "userId" UUID NOT NULL,
    "twoFactorEnabled" BOOLEAN NOT NULL DEFAULT false,
    "twoFactorMethod" VARCHAR(32),
    "twoFactorSecretCiphertext" TEXT,
    "recoveryCodeHashes" JSONB NOT NULL DEFAULT '[]',
    "canReviewPayments" BOOLEAN NOT NULL DEFAULT false,
    "canChangeOwnership" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PlatformAdminSecurity_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "Coupon" (
    "id" UUID NOT NULL,
    "code" CITEXT NOT NULL,
    "description" VARCHAR(500),
    "discountType" VARCHAR(24) NOT NULL,
    "discountValue" INTEGER NOT NULL,
    "maxRedemptions" INTEGER,
    "redemptionCount" INTEGER NOT NULL DEFAULT 0,
    "startsAt" TIMESTAMPTZ(3),
    "expiresAt" TIMESTAMPTZ(3),
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Purchase" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "tournamentId" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "purchaserUserId" UUID NOT NULL,
    "couponId" UUID,
    "status" "PurchaseStatus" NOT NULL DEFAULT 'PENDING',
    "amountMinor" INTEGER NOT NULL,
    "discountMinor" INTEGER NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL DEFAULT 'BDT',
    "idempotencyKey" VARCHAR(180) NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "completedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Purchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentRecord" (
    "id" UUID NOT NULL,
    "purchaseId" UUID NOT NULL,
    "provider" VARCHAR(32) NOT NULL,
    "providerReference" VARCHAR(180) NOT NULL,
    "status" "PaymentStatus" NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "failureCode" VARCHAR(100),
    "failureMessage" VARCHAR(500),
    "rawSummary" JSONB NOT NULL DEFAULT '{}',
    "paidAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PaymentRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManualPaymentReview" (
    "id" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "reviewerUserId" UUID,
    "status" "PaymentReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reason" VARCHAR(500) NOT NULL,
    "decisionNote" VARCHAR(1000),
    "reviewedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ManualPaymentReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefundRecord" (
    "id" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "reviewerUserId" UUID,
    "status" "RefundStatus" NOT NULL DEFAULT 'REQUESTED',
    "amountMinor" INTEGER NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "providerReference" VARCHAR(180),
    "completedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RefundRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportAccessGrant" (
    "id" UUID NOT NULL,
    "adminUserId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "tournamentId" UUID,
    "reason" VARCHAR(1000) NOT NULL,
    "status" "SupportAccessStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SupportAccessGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportNote" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "tournamentId" UUID,
    "createdById" UUID NOT NULL,
    "subjectType" VARCHAR(50) NOT NULL,
    "subjectId" UUID NOT NULL,
    "body" VARCHAR(4000) NOT NULL,
    "visibility" VARCHAR(32) NOT NULL DEFAULT 'PLATFORM_ONLY',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SupportNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeatureFlag" (
    "key" VARCHAR(100) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "rules" JSONB NOT NULL DEFAULT '{}',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FeatureFlag_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "SystemAnnouncement" (
    "id" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "body" VARCHAR(4000) NOT NULL,
    "audience" VARCHAR(50) NOT NULL DEFAULT 'ALL',
    "status" "AnnouncementStatus" NOT NULL DEFAULT 'DRAFT',
    "startsAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SystemAnnouncement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BackgroundJobFailure" (
    "id" UUID NOT NULL,
    "jobType" VARCHAR(120) NOT NULL,
    "jobKey" VARCHAR(180),
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "errorCode" VARCHAR(100),
    "errorMessage" VARCHAR(2000) NOT NULL,
    "payloadSummary" JSONB NOT NULL DEFAULT '{}',
    "failedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ(3),
    "resolution" VARCHAR(1000),

    CONSTRAINT "BackgroundJobFailure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailDeliveryLog" (
    "id" UUID NOT NULL,
    "organizationId" UUID,
    "recipientHash" CHAR(64) NOT NULL,
    "recipientHint" VARCHAR(100),
    "templateKey" VARCHAR(120) NOT NULL,
    "subject" VARCHAR(200) NOT NULL,
    "status" "NotificationStatus" NOT NULL,
    "provider" VARCHAR(32) NOT NULL DEFAULT 'smtp',
    "providerMessageId" VARCHAR(180),
    "errorMessage" VARCHAR(1000),
    "sentAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailDeliveryLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ErrorOccurrence" (
    "id" UUID NOT NULL,
    "fingerprint" VARCHAR(128) NOT NULL,
    "service" VARCHAR(80) NOT NULL,
    "severity" VARCHAR(20) NOT NULL,
    "code" VARCHAR(100),
    "message" VARCHAR(2000) NOT NULL,
    "context" JSONB NOT NULL DEFAULT '{}',
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ErrorOccurrence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_code_key" ON "Coupon"("code");

-- CreateIndex
CREATE INDEX "Coupon_enabled_expiresAt_idx" ON "Coupon"("enabled", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Purchase_idempotencyKey_key" ON "Purchase"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Purchase_organizationId_createdAt_idx" ON "Purchase"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "Purchase_tournamentId_status_idx" ON "Purchase"("tournamentId", "status");

-- CreateIndex
CREATE INDEX "Purchase_status_createdAt_idx" ON "Purchase"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRecord_providerReference_key" ON "PaymentRecord"("providerReference");

-- CreateIndex
CREATE INDEX "PaymentRecord_status_createdAt_idx" ON "PaymentRecord"("status", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentRecord_purchaseId_createdAt_idx" ON "PaymentRecord"("purchaseId", "createdAt");

-- CreateIndex
CREATE INDEX "ManualPaymentReview_status_createdAt_idx" ON "ManualPaymentReview"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ManualPaymentReview_paymentId_createdAt_idx" ON "ManualPaymentReview"("paymentId", "createdAt");

-- CreateIndex
CREATE INDEX "RefundRecord_status_createdAt_idx" ON "RefundRecord"("status", "createdAt");

-- CreateIndex
CREATE INDEX "RefundRecord_paymentId_createdAt_idx" ON "RefundRecord"("paymentId", "createdAt");

-- CreateIndex
CREATE INDEX "SupportAccessGrant_adminUserId_status_expiresAt_idx" ON "SupportAccessGrant"("adminUserId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "SupportAccessGrant_organizationId_status_idx" ON "SupportAccessGrant"("organizationId", "status");

-- CreateIndex
CREATE INDEX "SupportNote_subjectType_subjectId_createdAt_idx" ON "SupportNote"("subjectType", "subjectId", "createdAt");

-- CreateIndex
CREATE INDEX "SupportNote_organizationId_createdAt_idx" ON "SupportNote"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "SystemAnnouncement_status_startsAt_endsAt_idx" ON "SystemAnnouncement"("status", "startsAt", "endsAt");

-- CreateIndex
CREATE INDEX "BackgroundJobFailure_resolvedAt_failedAt_idx" ON "BackgroundJobFailure"("resolvedAt", "failedAt");

-- CreateIndex
CREATE INDEX "BackgroundJobFailure_jobType_failedAt_idx" ON "BackgroundJobFailure"("jobType", "failedAt");

-- CreateIndex
CREATE INDEX "EmailDeliveryLog_status_createdAt_idx" ON "EmailDeliveryLog"("status", "createdAt");

-- CreateIndex
CREATE INDEX "EmailDeliveryLog_organizationId_createdAt_idx" ON "EmailDeliveryLog"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "ErrorOccurrence_fingerprint_occurredAt_idx" ON "ErrorOccurrence"("fingerprint", "occurredAt");

-- CreateIndex
CREATE INDEX "ErrorOccurrence_service_severity_occurredAt_idx" ON "ErrorOccurrence"("service", "severity", "occurredAt");

-- AddForeignKey
ALTER TABLE "PlatformAdminSecurity" ADD CONSTRAINT "PlatformAdminSecurity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_planId_fkey" FOREIGN KEY ("planId") REFERENCES "EntitlementPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_purchaserUserId_fkey" FOREIGN KEY ("purchaserUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRecord" ADD CONSTRAINT "PaymentRecord_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManualPaymentReview" ADD CONSTRAINT "ManualPaymentReview_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "PaymentRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManualPaymentReview" ADD CONSTRAINT "ManualPaymentReview_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefundRecord" ADD CONSTRAINT "RefundRecord_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "PaymentRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefundRecord" ADD CONSTRAINT "RefundRecord_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportAccessGrant" ADD CONSTRAINT "SupportAccessGrant_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportAccessGrant" ADD CONSTRAINT "SupportAccessGrant_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportAccessGrant" ADD CONSTRAINT "SupportAccessGrant_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportNote" ADD CONSTRAINT "SupportNote_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportNote" ADD CONSTRAINT "SupportNote_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportNote" ADD CONSTRAINT "SupportNote_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemAnnouncement" ADD CONSTRAINT "SystemAnnouncement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailDeliveryLog" ADD CONSTRAINT "EmailDeliveryLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "EntitlementUsageLedger_organizationId_tournamentId_createdAt_id" RENAME TO "EntitlementUsageLedger_organizationId_tournamentId_createdA_idx";
