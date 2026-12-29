-- Non-destructive, idempotent composite performance indexes for hot queries

CREATE INDEX IF NOT EXISTS "CashTransaction_org_occurred_created_idx"
  ON "CashTransaction"("organizationId", "occurredAt" DESC, "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "CashTransaction_org_status_type_occurred_idx"
  ON "CashTransaction"("organizationId", "status", "type", "occurredAt" DESC);

CREATE INDEX IF NOT EXISTS "CashTransaction_org_event_status_occurred_idx"
  ON "CashTransaction"("organizationId", "eventId", "status", "occurredAt" DESC);

CREATE INDEX IF NOT EXISTS "OrganizationInvitation_org_accepted_expires_idx"
  ON "OrganizationInvitation"("organizationId", "acceptedAt", "expiresAt");
