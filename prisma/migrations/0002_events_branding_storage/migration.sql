-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AttachmentKind" AS ENUM ('RECEIPT', 'ITEM');

-- CreateEnum
CREATE TYPE "PublicReportScope" AS ENUM ('EVENT', 'DATE_RANGE');

-- AlterTable: User profile fields
ALTER TABLE "User"
ADD COLUMN "avatarStorageKey" TEXT,
ADD COLUMN "phone" TEXT,
ADD COLUMN "jobTitle" TEXT,
ADD COLUMN "bio" TEXT;

-- AlterTable: Organization branding fields
ALTER TABLE "Organization"
ADD COLUMN "logoStorageKey" TEXT,
ADD COLUMN "faviconStorageKey" TEXT;

-- AlterTable: OrganizationMember customization fields
ALTER TABLE "OrganizationMember"
ADD COLUMN "displayTitle" TEXT,
ADD COLUMN "division" TEXT;

-- AlterTable: CashTransaction event + qty/unit fields
ALTER TABLE "CashTransaction"
ADD COLUMN "eventId" UUID,
ADD COLUMN "quantity" DECIMAL(12,3),
ADD COLUMN "unit" TEXT;

-- CreateTable: Event
CREATE TABLE "Event" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "budget" DECIMAL(18,2),
    "status" "EventStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable: TransactionAttachment
CREATE TABLE "TransactionAttachment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "transactionId" UUID NOT NULL,
    "kind" "AttachmentKind" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransactionAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable: PublicReportLink
CREATE TABLE "PublicReportLink" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "codeDisplay" TEXT NOT NULL,
    "scope" "PublicReportScope" NOT NULL,
    "eventId" UUID,
    "fromDate" TIMESTAMP(3),
    "toDate" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3),
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "PublicReportLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Event_organizationId_id_key" ON "Event"("organizationId", "id");
CREATE INDEX "Event_organizationId_status_createdAt_idx" ON "Event"("organizationId", "status", "createdAt" DESC);

CREATE INDEX "CashTransaction_organizationId_eventId_idx" ON "CashTransaction"("organizationId", "eventId");

CREATE INDEX "TransactionAttachment_organizationId_transactionId_kind_idx" ON "TransactionAttachment"("organizationId", "transactionId", "kind");

CREATE UNIQUE INDEX "PublicReportLink_codeHash_key" ON "PublicReportLink"("codeHash");
CREATE INDEX "PublicReportLink_organizationId_isActive_createdAt_idx" ON "PublicReportLink"("organizationId", "isActive", "createdAt" DESC);
CREATE INDEX "PublicReportLink_organizationId_eventId_idx" ON "PublicReportLink"("organizationId", "eventId");

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Event" ADD CONSTRAINT "Event_organizationId_createdByUserId_fkey" FOREIGN KEY ("organizationId", "createdByUserId") REFERENCES "OrganizationMember"("organizationId", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CashTransaction" ADD CONSTRAINT "CashTransaction_organizationId_eventId_fkey" FOREIGN KEY ("organizationId", "eventId") REFERENCES "Event"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TransactionAttachment" ADD CONSTRAINT "TransactionAttachment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TransactionAttachment" ADD CONSTRAINT "TransactionAttachment_organizationId_transactionId_fkey" FOREIGN KEY ("organizationId", "transactionId") REFERENCES "CashTransaction"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransactionAttachment" ADD CONSTRAINT "TransactionAttachment_organizationId_uploadedByUserId_fkey" FOREIGN KEY ("organizationId", "uploadedByUserId") REFERENCES "OrganizationMember"("organizationId", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PublicReportLink" ADD CONSTRAINT "PublicReportLink_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublicReportLink" ADD CONSTRAINT "PublicReportLink_organizationId_eventId_fkey" FOREIGN KEY ("organizationId", "eventId") REFERENCES "Event"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PublicReportLink" ADD CONSTRAINT "PublicReportLink_organizationId_createdByUserId_fkey" FOREIGN KEY ("organizationId", "createdByUserId") REFERENCES "OrganizationMember"("organizationId", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- Wave 2 Tahap 1 Integrity CHECK Constraints
-- =============================================================================

ALTER TABLE "CashTransaction"
ADD CONSTRAINT "transaction_quantity_positive"
CHECK ("quantity" IS NULL OR "quantity" > 0);

ALTER TABLE "Event"
ADD CONSTRAINT "event_budget_non_negative"
CHECK ("budget" IS NULL OR "budget" >= 0);

ALTER TABLE "TransactionAttachment"
ADD CONSTRAINT "attachment_size_limit"
CHECK ("sizeBytes" > 0 AND "sizeBytes" <= 5242880);
