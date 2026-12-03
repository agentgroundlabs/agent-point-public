-- DropForeignKey
ALTER TABLE "analytics_sessions" DROP CONSTRAINT "analytics_session_endpoint_fk";

-- DropForeignKey
ALTER TABLE "analytics_sessions" DROP CONSTRAINT "analytics_session_visitor_fk";

-- CreateTable
CREATE TABLE "point_lots" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "environment" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "grant_key" TEXT NOT NULL,
    "issued" INTEGER NOT NULL,
    "remaining" INTEGER NOT NULL,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3),
    "order_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "point_lots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "point_entries" (
    "id" TEXT NOT NULL,
    "lot_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "request_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "point_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_usage" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "request_key" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "product_code" TEXT NOT NULL,
    "price_version" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "environment" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'reserved',
    "allocations" JSONB NOT NULL,
    "result_id" TEXT,
    "session_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "product_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_orders" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "request_key" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "product_code" TEXT NOT NULL,
    "price_version" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KRW',
    "status" TEXT NOT NULL DEFAULT 'CREATED',
    "payment_key" TEXT,
    "refunded_amount" INTEGER NOT NULL DEFAULT 0,
    "recovery_required" INTEGER NOT NULL DEFAULT 0,
    "receipt_url" TEXT,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "lease_until" TIMESTAMPTZ(3),
    "next_reconcile_at" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error_code" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_refunds" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "request_key" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RESERVED',
    "baseline_cancelled" INTEGER NOT NULL,
    "error_code" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_inbox" (
    "id" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_inbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_installations" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "installation_id" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "expiration_time" TIMESTAMPTZ(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "consent_version" TEXT NOT NULL,
    "topics" JSONB NOT NULL,
    "character_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Seoul',
    "max_weekly" INTEGER NOT NULL DEFAULT 2,
    "fortune_hour" INTEGER,
    "consent_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMPTZ(3),
    "last_verified_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_installations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_jobs" (
    "id" TEXT NOT NULL,
    "installation_id" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "content_id" TEXT,
    "target_path" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "scheduled_at" TIMESTAMPTZ(3) NOT NULL,
    "lease_until" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "accepted_at" TIMESTAMPTZ(3),
    "clicked_at" TIMESTAMPTZ(3),
    "error_code" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "point_lots_grant_key_key" ON "point_lots"("grant_key");

-- CreateIndex
CREATE INDEX "point_lots_user_id_environment_source_expires_at_idx" ON "point_lots"("user_id", "environment", "source", "expires_at");

-- CreateIndex
CREATE INDEX "point_lots_order_id_idx" ON "point_lots"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "point_entries_key_key" ON "point_entries"("key");

-- CreateIndex
CREATE INDEX "point_entries_request_id_idx" ON "point_entries"("request_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_usage_request_key_key" ON "product_usage"("request_key");

-- CreateIndex
CREATE INDEX "product_usage_user_id_created_at_idx" ON "product_usage"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "product_usage_status_created_at_idx" ON "product_usage"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_orders_request_key_key" ON "payment_orders"("request_key");

-- CreateIndex
CREATE UNIQUE INDEX "payment_orders_payment_key_key" ON "payment_orders"("payment_key");

-- CreateIndex
CREATE INDEX "payment_orders_user_id_created_at_idx" ON "payment_orders"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "payment_orders_status_next_reconcile_at_idx" ON "payment_orders"("status", "next_reconcile_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_refunds_request_key_key" ON "payment_refunds"("request_key");

-- CreateIndex
CREATE INDEX "payment_refunds_status_updated_at_idx" ON "payment_refunds"("status", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_inbox_dedupe_key_key" ON "payment_inbox"("dedupe_key");

-- CreateIndex
CREATE INDEX "payment_inbox_status_next_attempt_at_idx" ON "payment_inbox"("status", "next_attempt_at");

-- CreateIndex
CREATE UNIQUE INDEX "push_installations_installation_id_key" ON "push_installations"("installation_id");

-- CreateIndex
CREATE UNIQUE INDEX "push_installations_endpoint_key" ON "push_installations"("endpoint");

-- CreateIndex
CREATE INDEX "push_installations_user_id_active_idx" ON "push_installations"("user_id", "active");

-- CreateIndex
CREATE UNIQUE INDEX "push_jobs_dedupe_key_key" ON "push_jobs"("dedupe_key");

-- CreateIndex
CREATE INDEX "push_jobs_status_scheduled_at_idx" ON "push_jobs"("status", "scheduled_at");

-- AddForeignKey
ALTER TABLE "point_lots" ADD CONSTRAINT "point_lots_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_entries" ADD CONSTRAINT "point_entries_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "point_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_usage" ADD CONSTRAINT "product_usage_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "payment_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_installations" ADD CONSTRAINT "push_installations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_jobs" ADD CONSTRAINT "push_jobs_installation_id_fkey" FOREIGN KEY ("installation_id") REFERENCES "push_installations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE point_lots ADD CONSTRAINT point_lot_nonnegative CHECK (issued >= 0 AND remaining >= 0 AND reserved >= 0 AND reserved <= remaining);
ALTER TABLE point_entries ADD CONSTRAINT point_entry_positive CHECK (amount >= 0);
ALTER TABLE payment_orders ADD CONSTRAINT payment_order_amounts CHECK (amount > 0 AND points > 0 AND refunded_amount >= 0 AND refunded_amount <= amount AND recovery_required >= 0);
ALTER TABLE payment_refunds ADD CONSTRAINT payment_refund_positive CHECK (amount > 0);
-- Keep an append-only ledger even if application code regresses. No delete path.
CREATE FUNCTION point_entry_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'point_entries_are_immutable'; END $$;
CREATE TRIGGER point_entry_immutable BEFORE UPDATE OR DELETE ON point_entries FOR EACH ROW EXECUTE FUNCTION point_entry_immutable();
