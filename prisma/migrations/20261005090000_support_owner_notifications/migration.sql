ALTER TABLE "support_tickets"
  ADD COLUMN "owner_email_sent_at" TIMESTAMPTZ(3),
  ADD COLUMN "owner_reported_at" TIMESTAMPTZ(3);

CREATE INDEX "support_tickets_owner_email_sent_at_created_at_idx"
  ON "support_tickets"("owner_email_sent_at", "created_at");
CREATE INDEX "support_tickets_owner_reported_at_created_at_idx"
  ON "support_tickets"("owner_reported_at", "created_at");
