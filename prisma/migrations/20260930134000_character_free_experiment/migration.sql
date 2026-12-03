-- CreateTable
CREATE TABLE "character_users" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "personalization_enabled" BOOLEAN NOT NULL DEFAULT false,
    "personalization_consent_version" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "character_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "browser_keys" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "public_key_jwk" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "browser_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_challenges" (
    "id" TEXT NOT NULL,
    "browser_key_id" TEXT,
    "nonce_hash" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "character_auth_sessions" (
    "id" TEXT NOT NULL,
    "browser_key_id" TEXT NOT NULL,
    "credential_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "character_auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stays" (
    "id" TEXT NOT NULL,
    "endpoint_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "activation_code_hash" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "checked_out_at" TIMESTAMPTZ(3),
    "max_browser_activations" INTEGER NOT NULL DEFAULT 2,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stay_activations" (
    "id" TEXT NOT NULL,
    "stay_id" TEXT NOT NULL,
    "browser_key_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "activated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stay_activations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "character_entitlements" (
    "id" TEXT NOT NULL,
    "browser_key_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "capability_key" TEXT NOT NULL DEFAULT 'character_chat',
    "source_endpoint_id" TEXT NOT NULL,
    "source_stay_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "terms_version" TEXT NOT NULL,
    "presence_verified_at" TIMESTAMPTZ(3) NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "character_entitlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "character_worlds" (
    "id" TEXT NOT NULL,
    "family_key" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "character_worlds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "character_world_versions" (
    "id" TEXT NOT NULL,
    "world_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "schema_version" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "title" TEXT NOT NULL,
    "hook" TEXT NOT NULL,
    "player_role" TEXT NOT NULL,
    "premise" TEXT NOT NULL,
    "conflict" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "first_scene" TEXT NOT NULL,
    "first_choices" JSONB NOT NULL,
    "tags" JSONB NOT NULL,
    "rating" JSONB NOT NULL,
    "provenance" JSONB NOT NULL,
    "generation_prompt_version" TEXT NOT NULL,
    "model_id" TEXT NOT NULL,
    "quality_policy_version" TEXT NOT NULL,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "character_world_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "characters" (
    "id" TEXT NOT NULL,
    "world_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "characters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "character_versions" (
    "id" TEXT NOT NULL,
    "character_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "age" INTEGER NOT NULL,
    "profile" JSONB NOT NULL,
    "visual_spec" JSONB NOT NULL,
    "canonical_asset_id" TEXT,
    "prompt_version" TEXT NOT NULL,
    "model_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "character_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "character_variants" (
    "id" TEXT NOT NULL,
    "world_version_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "hook" TEXT NOT NULL,
    "first_line" TEXT NOT NULL,
    "card_asset_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "character_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "character_conversations" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "world_version_id" TEXT NOT NULL,
    "character_version_id" TEXT NOT NULL,
    "source_endpoint_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "summary" TEXT NOT NULL DEFAULT '',
    "relationship" JSONB NOT NULL DEFAULT '{}',
    "scene_index" INTEGER NOT NULL DEFAULT 0,
    "last_message_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "character_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "character_messages" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "turn_id" TEXT,
    "request_id" TEXT,
    "model_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "character_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "character_assets" (
    "id" TEXT NOT NULL,
    "owner_user_id" TEXT,
    "world_version_id" TEXT,
    "character_version_id" TEXT,
    "kind" TEXT NOT NULL,
    "visibility" TEXT NOT NULL DEFAULT 'private',
    "mime_type" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "sha256" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "model_id" TEXT NOT NULL,
    "prompt_version" TEXT NOT NULL,
    "reference_asset_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "character_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "generation_jobs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "request_fingerprint" TEXT NOT NULL,
    "model_id" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "output_asset_id" TEXT,
    "quality_result" JSONB,
    "error_code" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "reserved_cost_micros" BIGINT NOT NULL DEFAULT 0,
    "actual_cost_micros" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "generation_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trial_usage_ledger" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "day_kst" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'reserved',
    "reservation_key" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trial_usage_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_usage" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "request_id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "model_id" TEXT NOT NULL,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "cached_input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "image_input_tokens" INTEGER NOT NULL DEFAULT 0,
    "image_output_tokens" INTEGER NOT NULL DEFAULT 0,
    "estimated_cost_micros" BIGINT NOT NULL DEFAULT 0,
    "rate_version" TEXT NOT NULL,
    "is_estimate" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_reservations" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "reservation_key" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "day_kst" TEXT NOT NULL,
    "month_kst" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "amount_micros" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'reserved',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "budget_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "character_events" (
    "id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "event_name" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT,
    "session_id" TEXT,
    "source_endpoint_id" TEXT,
    "world_id" TEXT,
    "world_version_id" TEXT,
    "variant_id" TEXT,
    "experiment_id" TEXT,
    "assignment_id" TEXT,
    "request_id" TEXT,
    "policy_version" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "character_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "character_experiments" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "hypothesis" TEXT NOT NULL,
    "primary_metric" TEXT NOT NULL,
    "allocation" JSONB NOT NULL,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "character_experiments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiment_assignments" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "experiment_id" TEXT NOT NULL,
    "variant_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "experiment_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taste_profiles" (
    "user_id" TEXT NOT NULL,
    "consent_version" TEXT NOT NULL,
    "profile" JSONB NOT NULL DEFAULT '{}',
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taste_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "character_reports" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "conversation_id" TEXT,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "character_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "browser_keys_user_id_status_idx" ON "browser_keys"("user_id", "status");

-- CreateIndex
CREATE INDEX "auth_challenges_expires_at_used_at_idx" ON "auth_challenges"("expires_at", "used_at");

-- CreateIndex
CREATE UNIQUE INDEX "character_auth_sessions_credential_hash_key" ON "character_auth_sessions"("credential_hash");

-- CreateIndex
CREATE INDEX "character_auth_sessions_browser_key_id_expires_at_idx" ON "character_auth_sessions"("browser_key_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "stays_activation_code_hash_key" ON "stays"("activation_code_hash");

-- CreateIndex
CREATE INDEX "stays_endpoint_id_status_ends_at_idx" ON "stays"("endpoint_id", "status", "ends_at");

-- CreateIndex
CREATE INDEX "stay_activations_user_id_activated_at_idx" ON "stay_activations"("user_id", "activated_at");

-- CreateIndex
CREATE UNIQUE INDEX "stay_activations_stay_id_browser_key_id_key" ON "stay_activations"("stay_id", "browser_key_id");

-- CreateIndex
CREATE INDEX "character_entitlements_user_id_status_idx" ON "character_entitlements"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "character_entitlements_browser_key_id_capability_key_key" ON "character_entitlements"("browser_key_id", "capability_key");

-- CreateIndex
CREATE UNIQUE INDEX "character_worlds_family_key_key" ON "character_worlds"("family_key");

-- CreateIndex
CREATE INDEX "character_world_versions_status_published_at_idx" ON "character_world_versions"("status", "published_at");

-- CreateIndex
CREATE UNIQUE INDEX "character_world_versions_world_id_version_key" ON "character_world_versions"("world_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "characters_world_id_key_key" ON "characters"("world_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "character_versions_character_id_version_key" ON "character_versions"("character_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "character_variants_world_version_id_key_key" ON "character_variants"("world_version_id", "key");

-- CreateIndex
CREATE INDEX "character_conversations_user_id_last_message_at_idx" ON "character_conversations"("user_id", "last_message_at");

-- CreateIndex
CREATE UNIQUE INDEX "character_messages_request_id_key" ON "character_messages"("request_id");

-- CreateIndex
CREATE INDEX "character_messages_conversation_id_created_at_idx" ON "character_messages"("conversation_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "character_messages_conversation_id_sequence_key" ON "character_messages"("conversation_id", "sequence");

-- CreateIndex
CREATE INDEX "character_assets_visibility_world_version_id_kind_idx" ON "character_assets"("visibility", "world_version_id", "kind");

-- CreateIndex
CREATE INDEX "character_assets_owner_user_id_created_at_idx" ON "character_assets"("owner_user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "generation_jobs_idempotency_key_key" ON "generation_jobs"("idempotency_key");

-- CreateIndex
CREATE INDEX "generation_jobs_status_created_at_idx" ON "generation_jobs"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "trial_usage_ledger_reservation_key_key" ON "trial_usage_ledger"("reservation_key");

-- CreateIndex
CREATE INDEX "trial_usage_ledger_user_id_day_kst_kind_status_idx" ON "trial_usage_ledger"("user_id", "day_kst", "kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "api_usage_request_id_key" ON "api_usage"("request_id");

-- CreateIndex
CREATE INDEX "api_usage_created_at_category_idx" ON "api_usage"("created_at", "category");

-- CreateIndex
CREATE UNIQUE INDEX "budget_reservations_reservation_key_key" ON "budget_reservations"("reservation_key");

-- CreateIndex
CREATE INDEX "budget_reservations_day_kst_status_idx" ON "budget_reservations"("day_kst", "status");

-- CreateIndex
CREATE INDEX "budget_reservations_month_kst_status_idx" ON "budget_reservations"("month_kst", "status");

-- CreateIndex
CREATE UNIQUE INDEX "character_events_event_id_key" ON "character_events"("event_id");

-- CreateIndex
CREATE INDEX "character_events_event_name_received_at_idx" ON "character_events"("event_name", "received_at");

-- CreateIndex
CREATE INDEX "character_events_user_id_received_at_idx" ON "character_events"("user_id", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "character_experiments_key_key" ON "character_experiments"("key");

-- CreateIndex
CREATE UNIQUE INDEX "experiment_assignments_user_id_experiment_id_key" ON "experiment_assignments"("user_id", "experiment_id");

-- CreateIndex
CREATE INDEX "character_reports_status_created_at_idx" ON "character_reports"("status", "created_at");

-- AddForeignKey
ALTER TABLE "browser_keys" ADD CONSTRAINT "browser_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_challenges" ADD CONSTRAINT "auth_challenges_browser_key_id_fkey" FOREIGN KEY ("browser_key_id") REFERENCES "browser_keys"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_auth_sessions" ADD CONSTRAINT "character_auth_sessions_browser_key_id_fkey" FOREIGN KEY ("browser_key_id") REFERENCES "browser_keys"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stays" ADD CONSTRAINT "stays_endpoint_id_fkey" FOREIGN KEY ("endpoint_id") REFERENCES "endpoints"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_activations" ADD CONSTRAINT "stay_activations_stay_id_fkey" FOREIGN KEY ("stay_id") REFERENCES "stays"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_activations" ADD CONSTRAINT "stay_activations_browser_key_id_fkey" FOREIGN KEY ("browser_key_id") REFERENCES "browser_keys"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_activations" ADD CONSTRAINT "stay_activations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_entitlements" ADD CONSTRAINT "character_entitlements_browser_key_id_fkey" FOREIGN KEY ("browser_key_id") REFERENCES "browser_keys"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_entitlements" ADD CONSTRAINT "character_entitlements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_entitlements" ADD CONSTRAINT "character_entitlements_source_endpoint_id_fkey" FOREIGN KEY ("source_endpoint_id") REFERENCES "endpoints"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_entitlements" ADD CONSTRAINT "character_entitlements_source_stay_id_fkey" FOREIGN KEY ("source_stay_id") REFERENCES "stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_world_versions" ADD CONSTRAINT "character_world_versions_world_id_fkey" FOREIGN KEY ("world_id") REFERENCES "character_worlds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "characters" ADD CONSTRAINT "characters_world_id_fkey" FOREIGN KEY ("world_id") REFERENCES "character_worlds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_versions" ADD CONSTRAINT "character_versions_character_id_fkey" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_variants" ADD CONSTRAINT "character_variants_world_version_id_fkey" FOREIGN KEY ("world_version_id") REFERENCES "character_world_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_conversations" ADD CONSTRAINT "character_conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_conversations" ADD CONSTRAINT "character_conversations_world_version_id_fkey" FOREIGN KEY ("world_version_id") REFERENCES "character_world_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_conversations" ADD CONSTRAINT "character_conversations_character_version_id_fkey" FOREIGN KEY ("character_version_id") REFERENCES "character_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_conversations" ADD CONSTRAINT "character_conversations_source_endpoint_id_fkey" FOREIGN KEY ("source_endpoint_id") REFERENCES "endpoints"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_messages" ADD CONSTRAINT "character_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "character_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_assets" ADD CONSTRAINT "character_assets_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generation_jobs" ADD CONSTRAINT "generation_jobs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trial_usage_ledger" ADD CONSTRAINT "trial_usage_ledger_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_usage" ADD CONSTRAINT "api_usage_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_reservations" ADD CONSTRAINT "budget_reservations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_events" ADD CONSTRAINT "character_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_events" ADD CONSTRAINT "character_events_source_endpoint_id_fkey" FOREIGN KEY ("source_endpoint_id") REFERENCES "endpoints"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_assignments" ADD CONSTRAINT "experiment_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_assignments" ADD CONSTRAINT "experiment_assignments_experiment_id_fkey" FOREIGN KEY ("experiment_id") REFERENCES "character_experiments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taste_profiles" ADD CONSTRAINT "taste_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_reports" ADD CONSTRAINT "character_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_reports" ADD CONSTRAINT "character_reports_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "character_conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
