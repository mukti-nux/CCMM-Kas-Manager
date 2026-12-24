-- CreateEnum
CREATE TYPE "JoinRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Organization"
  ADD COLUMN "joinCodeHash" TEXT,
  ADD COLUMN "joinCodeDisplay" TEXT,
  ADD COLUMN "joinEnabled" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE UNIQUE INDEX "Organization_joinCodeHash_key" ON "Organization"("joinCodeHash");

-- CreateTable
CREATE TABLE "OrganizationJoinRequest" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "status" "JoinRequestStatus" NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "assignedRole" "MemberRole",
    "assignedTitle" TEXT,
    "reviewedByUserId" UUID,
    "reviewedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrganizationJoinRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrganizationJoinRequest_organizationId_status_createdAt_idx"
  ON "OrganizationJoinRequest"("organizationId", "status", "createdAt" DESC);

CREATE INDEX "OrganizationJoinRequest_userId_status_idx"
  ON "OrganizationJoinRequest"("userId", "status");

-- Partial unique index: max 1 PENDING request per (organizationId, userId)
CREATE UNIQUE INDEX "join_request_one_pending_per_user"
  ON "OrganizationJoinRequest"("organizationId", "userId")
  WHERE "status" = 'PENDING';

-- AddForeignKey
ALTER TABLE "OrganizationJoinRequest"
  ADD CONSTRAINT "OrganizationJoinRequest_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganizationJoinRequest"
  ADD CONSTRAINT "OrganizationJoinRequest_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganizationJoinRequest"
  ADD CONSTRAINT "OrganizationJoinRequest_reviewedByUserId_fkey"
  FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
