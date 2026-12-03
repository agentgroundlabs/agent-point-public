CREATE TABLE "development_tickets" (
  "id" TEXT NOT NULL,
  "ticket_code" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'open',
  "request_key" TEXT NOT NULL,
  "source_ticket_id" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  "resolved_at" TIMESTAMPTZ(3),
  CONSTRAINT "development_tickets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "development_tickets_status_check" CHECK ("status" IN ('open', 'in_progress', 'resolved'))
);
CREATE UNIQUE INDEX "development_tickets_ticket_code_key" ON "development_tickets"("ticket_code");
CREATE UNIQUE INDEX "development_tickets_request_key_key" ON "development_tickets"("request_key");
CREATE INDEX "development_tickets_status_created_at_idx" ON "development_tickets"("status", "created_at");
CREATE INDEX "development_tickets_source_ticket_id_idx" ON "development_tickets"("source_ticket_id");
ALTER TABLE "development_tickets" ADD CONSTRAINT "development_tickets_source_ticket_id_fkey"
  FOREIGN KEY ("source_ticket_id") REFERENCES "support_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
