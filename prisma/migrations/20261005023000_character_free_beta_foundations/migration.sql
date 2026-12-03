-- Additive free-beta foundation migration. Legacy Stay and entitlement records are retained
-- for audit/rollback, while acquisition attribution is copied onto the pseudonymous user.

ALTER TABLE "character_assets" ADD COLUMN "approved_at" TIMESTAMPTZ(3),
ADD COLUMN "eligibility_status" TEXT NOT NULL DEFAULT 'ineligible',
ADD COLUMN "family_id" TEXT,
ADD COLUMN "match_key" TEXT,
ADD COLUMN "policy_version" TEXT,
ADD COLUMN "revoked_at" TIMESTAMPTZ(3);

ALTER TABLE "character_conversations" ADD COLUMN "episode_completed_at" TIMESTAMPTZ(3),
ADD COLUMN "memory_epoch" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "reply_lease_expires_at" TIMESTAMPTZ(3),
ADD COLUMN "reply_lease_id" TEXT;

ALTER TABLE "character_messages" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'committed';

-- Existing image rows represented one delivery each. Convert them to the beta's
-- single 100P ledger unit before the new quota reader is deployed.
UPDATE "trial_usage_ledger" SET "amount" = 100 WHERE "kind" = 'image' AND "amount" = 1;

ALTER TABLE "character_users" ADD COLUMN "acquisition_campaign" TEXT,
ADD COLUMN "acquisition_endpoint_id" TEXT,
ADD COLUMN "deleted_at" TIMESTAMPTZ(3),
ADD COLUMN "display_alias" TEXT,
ADD COLUMN "memory_epoch" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "user_handle" TEXT;

UPDATE "character_users" u
SET "user_handle" = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
    "display_alias" = 'POINT 손님 ' || upper(substr(u.id, greatest(length(u.id) - 3, 1)))
WHERE u."user_handle" IS NULL;

UPDATE "character_users" u
SET "acquisition_endpoint_id" = COALESCE(
  (SELECT ce."source_endpoint_id" FROM "character_entitlements" ce
   WHERE ce."user_id" = u.id ORDER BY ce."granted_at" ASC LIMIT 1),
  (SELECT cc."source_endpoint_id" FROM "character_conversations" cc
   WHERE cc."user_id" = u.id ORDER BY cc."created_at" ASC LIMIT 1)
)
WHERE u."acquisition_endpoint_id" IS NULL;

CREATE TABLE "passkey_credentials" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "credential_id" TEXT NOT NULL,
    "public_key" BYTEA NOT NULL,
    "counter" BIGINT NOT NULL DEFAULT 0,
    "transports" JSONB NOT NULL DEFAULT '[]',
    "device_type" TEXT,
    "backed_up" BOOLEAN NOT NULL DEFAULT false,
    "label" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    CONSTRAINT "passkey_credentials_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "passkey_challenges" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "kind" TEXT NOT NULL,
    "challenge" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "rp_id" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "passkey_challenges_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "recovery_codes" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "secret_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "used_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    CONSTRAINT "recovery_codes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "memory_facts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "conversation_id" TEXT,
    "character_version_id" TEXT,
    "kind" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "source_message_ids" JSONB NOT NULL DEFAULT '[]',
    "confidence" TEXT NOT NULL DEFAULT 'explicit',
    "version" INTEGER NOT NULL DEFAULT 1,
    "memory_epoch" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    CONSTRAINT "memory_facts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "photo_requests" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "character_version_id" TEXT NOT NULL,
    "scene_message_id" TEXT NOT NULL,
    "client_request_id" TEXT NOT NULL,
    "quota_date" TEXT NOT NULL,
    "points_amount" INTEGER NOT NULL DEFAULT 100,
    "request_kind" TEXT NOT NULL,
    "source" TEXT,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "match_key" TEXT,
    "scene_definition" JSONB NOT NULL,
    "asset_id" TEXT,
    "generation_job_id" TEXT,
    "error_code" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),
    CONSTRAINT "photo_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "photo_deliveries" (
    "id" TEXT NOT NULL,
    "photo_request_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "asset_id" TEXT NOT NULL,
    "family_id" TEXT,
    "delivered_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "first_viewed_at" TIMESTAMPTZ(3),
    "downloaded_at" TIMESTAMPTZ(3),
    CONSTRAINT "photo_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "support_tickets" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "ticket_code" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "subject" TEXT,
    "app_version" TEXT,
    "related_operation_id" TEXT,
    "claimed_by" TEXT,
    "claim_expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "resolved_at" TIMESTAMPTZ(3),
    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "support_messages" (
    "id" TEXT NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "user_id" TEXT,
    "actor_type" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "support_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "support_audits" (
    "id" TEXT NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT,
    "policy_version" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "result" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "support_audits_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "passkey_credentials_credential_id_key" ON "passkey_credentials"("credential_id");
CREATE INDEX "passkey_credentials_user_id_revoked_at_idx" ON "passkey_credentials"("user_id", "revoked_at");
CREATE INDEX "passkey_challenges_expires_at_used_at_idx" ON "passkey_challenges"("expires_at", "used_at");
CREATE UNIQUE INDEX "recovery_codes_secret_hash_key" ON "recovery_codes"("secret_hash");
CREATE INDEX "recovery_codes_user_id_revoked_at_idx" ON "recovery_codes"("user_id", "revoked_at");
CREATE INDEX "memory_facts_user_id_character_version_id_deleted_at_idx" ON "memory_facts"("user_id", "character_version_id", "deleted_at");
CREATE INDEX "memory_facts_conversation_id_memory_epoch_deleted_at_idx" ON "memory_facts"("conversation_id", "memory_epoch", "deleted_at");
CREATE INDEX "photo_requests_generation_job_id_status_idx" ON "photo_requests"("generation_job_id", "status");
CREATE INDEX "photo_requests_user_id_quota_date_status_idx" ON "photo_requests"("user_id", "quota_date", "status");
CREATE INDEX "photo_requests_match_key_status_idx" ON "photo_requests"("match_key", "status");
CREATE UNIQUE INDEX "photo_requests_user_id_client_request_id_key" ON "photo_requests"("user_id", "client_request_id");
CREATE UNIQUE INDEX "photo_deliveries_photo_request_id_key" ON "photo_deliveries"("photo_request_id");
CREATE INDEX "photo_deliveries_user_id_family_id_idx" ON "photo_deliveries"("user_id", "family_id");
CREATE UNIQUE INDEX "photo_deliveries_user_id_asset_id_key" ON "photo_deliveries"("user_id", "asset_id");
CREATE UNIQUE INDEX "support_tickets_ticket_code_key" ON "support_tickets"("ticket_code");
CREATE INDEX "support_tickets_user_id_created_at_idx" ON "support_tickets"("user_id", "created_at");
CREATE INDEX "support_tickets_status_priority_created_at_idx" ON "support_tickets"("status", "priority", "created_at");
CREATE INDEX "support_messages_ticket_id_created_at_idx" ON "support_messages"("ticket_id", "created_at");
CREATE UNIQUE INDEX "support_audits_idempotency_key_key" ON "support_audits"("idempotency_key");
CREATE INDEX "support_audits_ticket_id_created_at_idx" ON "support_audits"("ticket_id", "created_at");
CREATE INDEX "character_assets_character_version_id_match_key_eligibility_idx" ON "character_assets"("character_version_id", "match_key", "eligibility_status", "status");
CREATE INDEX "character_assets_family_id_status_idx" ON "character_assets"("family_id", "status");
CREATE UNIQUE INDEX "character_users_user_handle_key" ON "character_users"("user_handle");
CREATE INDEX "character_users_acquisition_endpoint_id_created_at_idx" ON "character_users"("acquisition_endpoint_id", "created_at");

ALTER TABLE "character_users" ADD CONSTRAINT "character_users_acquisition_endpoint_id_fkey" FOREIGN KEY ("acquisition_endpoint_id") REFERENCES "endpoints"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "passkey_credentials" ADD CONSTRAINT "passkey_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "passkey_challenges" ADD CONSTRAINT "passkey_challenges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recovery_codes" ADD CONSTRAINT "recovery_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "memory_facts" ADD CONSTRAINT "memory_facts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "memory_facts" ADD CONSTRAINT "memory_facts_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "character_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "memory_facts" ADD CONSTRAINT "memory_facts_character_version_id_fkey" FOREIGN KEY ("character_version_id") REFERENCES "character_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "photo_requests" ADD CONSTRAINT "photo_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "photo_requests" ADD CONSTRAINT "photo_requests_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "character_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "photo_requests" ADD CONSTRAINT "photo_requests_character_version_id_fkey" FOREIGN KEY ("character_version_id") REFERENCES "character_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "photo_requests" ADD CONSTRAINT "photo_requests_scene_message_id_fkey" FOREIGN KEY ("scene_message_id") REFERENCES "character_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "photo_requests" ADD CONSTRAINT "photo_requests_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "character_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "photo_requests" ADD CONSTRAINT "photo_requests_generation_job_id_fkey" FOREIGN KEY ("generation_job_id") REFERENCES "generation_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "photo_deliveries" ADD CONSTRAINT "photo_deliveries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "photo_deliveries" ADD CONSTRAINT "photo_deliveries_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "character_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "photo_deliveries" ADD CONSTRAINT "photo_deliveries_photo_request_id_fkey" FOREIGN KEY ("photo_request_id") REFERENCES "photo_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "support_audits" ADD CONSTRAINT "support_audits_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
