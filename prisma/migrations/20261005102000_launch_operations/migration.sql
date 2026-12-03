-- AlterTable
ALTER TABLE "character_users" ADD COLUMN     "traffic_class" TEXT NOT NULL DEFAULT 'legacy';

-- AlterTable
ALTER TABLE "support_tickets" ADD COLUMN     "dedupe_key" TEXT,
ADD COLUMN     "last_viewed_at" TIMESTAMPTZ(3),
ADD COLUMN     "session_id" TEXT;

-- CreateTable
CREATE TABLE "analytics_visitors" (
    "id" TEXT NOT NULL,
    "secret_hash" TEXT NOT NULL,
    "user_id" TEXT,
    "traffic_class" TEXT NOT NULL DEFAULT 'customer',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_visitors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_sessions" (
    "id" TEXT NOT NULL,
    "visitor_id" TEXT NOT NULL,
    "endpoint_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_events" (
    "id" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "visitor_id" TEXT,
    "user_id" TEXT,
    "session_id" TEXT,
    "endpoint_id" TEXT,
    "name" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "authority" TEXT NOT NULL,
    "traffic_class" TEXT NOT NULL,
    "world_version_id" TEXT,
    "request_id" TEXT,
    "version" TEXT NOT NULL DEFAULT 'launch-v1',
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operation_runs" (
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),
    "next_run_at" TIMESTAMPTZ(3),
    "error_code" TEXT,
    "result" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "operation_runs_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "operational_incidents" (
    "key" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "cause" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "first_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recovered_at" TIMESTAMPTZ(3),
    "notified_at" TIMESTAMPTZ(3),
    "recovery_notified_at" TIMESTAMPTZ(3),
    "count" INTEGER NOT NULL DEFAULT 1,
    "simulated" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "operational_incidents_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "content_candidates" (
    "id" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "world_version_id" TEXT,
    "content" JSONB NOT NULL,
    "review" JSONB NOT NULL DEFAULT '{}',
    "history" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "content_candidates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pilot_configuration" (
    "id" TEXT NOT NULL DEFAULT 'ten-room',
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "room_count" INTEGER NOT NULL DEFAULT 10,
    "metadata" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "pilot_configuration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "analytics_visitors_secret_hash_key" ON "analytics_visitors"("secret_hash");

-- CreateIndex
CREATE INDEX "analytics_visitors_user_id_idx" ON "analytics_visitors"("user_id");

-- CreateIndex
CREATE INDEX "analytics_sessions_visitor_id_created_at_idx" ON "analytics_sessions"("visitor_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "analytics_events_dedupe_key_key" ON "analytics_events"("dedupe_key");

-- CreateIndex
CREATE INDEX "analytics_events_created_at_traffic_class_feature_idx" ON "analytics_events"("created_at", "traffic_class", "feature");

-- CreateIndex
CREATE INDEX "analytics_events_user_id_created_at_idx" ON "analytics_events"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "analytics_events_visitor_id_created_at_idx" ON "analytics_events"("visitor_id", "created_at");

-- CreateIndex
CREATE INDEX "analytics_events_world_version_id_name_created_at_idx" ON "analytics_events"("world_version_id", "name", "created_at");

-- CreateIndex
CREATE INDEX "operation_runs_kind_started_at_idx" ON "operation_runs"("kind", "started_at");

-- CreateIndex
CREATE UNIQUE INDEX "content_candidates_dedupe_key_key" ON "content_candidates"("dedupe_key");

-- CreateIndex
CREATE INDEX "content_candidates_status_created_at_idx" ON "content_candidates"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "support_tickets_dedupe_key_key" ON "support_tickets"("dedupe_key");


-- Venue-only acquisition. Preserve all historic IDs/relations and printed URLs.
INSERT INTO endpoints (id, public_id, site_id, code, kind, display_name, status, metadata)
SELECT 'c' || substr(md5(s.id || ':venue-v1'),1,24), 'ep_' || substr(md5(s.id || ':venue-v1'),1,10), s.id, 'venue-main', 'venue', s.name, 'active', '{}'::jsonb
FROM sites s WHERE EXISTS (SELECT 1 FROM endpoints e WHERE e.site_id=s.id)
ON CONFLICT (site_id,code) DO NOTHING;
INSERT INTO endpoint_capabilities (endpoint_id, capability_id, enabled, priority, config)
SELECT v.id, ec.capability_id, bool_or(ec.enabled), min(ec.priority), '{}'::jsonb
FROM endpoints v JOIN endpoints old ON old.site_id=v.site_id AND old.id<>v.id JOIN endpoint_capabilities ec ON ec.endpoint_id=old.id
WHERE v.kind='venue' GROUP BY v.id,ec.capability_id ON CONFLICT DO NOTHING;
UPDATE endpoints SET code='legacy-entry-' || substr(md5(id),1,10), kind='legacy_alias', metadata='{}'::jsonb
WHERE kind='motel_room';
-- Referential integrity for new analytics tables; old analytics untouched.
ALTER TABLE analytics_sessions ADD CONSTRAINT analytics_session_visitor_fk FOREIGN KEY(visitor_id) REFERENCES analytics_visitors(id) ON DELETE CASCADE;
ALTER TABLE analytics_sessions ADD CONSTRAINT analytics_session_endpoint_fk FOREIGN KEY(endpoint_id) REFERENCES endpoints(id) ON DELETE RESTRICT;
INSERT INTO pilot_configuration (id, room_count, metadata) VALUES ('ten-room',10,'{"observation":"not_started","scope":"venue_only","room_linkage":false}') ON CONFLICT DO NOTHING;
-- Authoritative, privacy-minimizing launch analytics, PostgreSQL. All days are KST.
CREATE OR REPLACE VIEW point_customer_events AS
SELECT e.*, COALESCE(e.user_id, v.user_id, e.visitor_id) AS person_id,
       (e.created_at AT TIME ZONE 'Asia/Seoul')::date AS day_kst
FROM analytics_events e LEFT JOIN analytics_visitors v ON v.id=e.visitor_id
WHERE e.traffic_class='customer' AND (v.traffic_class IS NULL OR v.traffic_class='customer');

CREATE OR REPLACE VIEW point_daily_features AS
SELECT day_kst, feature, count(DISTINCT person_id) AS visitors,
 count(DISTINCT person_id) FILTER (WHERE name IN ('active_time','succeeded','turn_completed','submitted')) AS active_users,
 count(DISTINCT session_id) AS sessions,
 count(*) FILTER (WHERE name IN ('requested','image_requested','photo_requested') AND authority='server') AS requests,
 count(*) FILTER (WHERE name IN ('succeeded','image_delivered','photo_delivered') AND authority='server') AS successes,
 count(*) FILTER (WHERE name IN ('failed','generation_failed') AND authority='server') AS failures,
 count(*) FILTER (WHERE name='limit') AS limits,
 coalesce(sum((metadata->>'seconds')::int) FILTER (WHERE name='active_time'),0) AS active_seconds
FROM point_customer_events GROUP BY day_kst,feature;

CREATE OR REPLACE VIEW point_retention AS
WITH firsts AS (SELECT person_id, min(day_kst) AS cohort FROM point_customer_events WHERE person_id IS NOT NULL GROUP BY person_id),
active AS (SELECT DISTINCT person_id,day_kst FROM point_customer_events WHERE name IN ('active_time','succeeded','turn_completed','submitted'))
SELECT f.cohort, n.day AS retention_day, count(*) AS cohort_size,
 count(*) FILTER (WHERE f.cohort+n.day < (now() AT TIME ZONE 'Asia/Seoul')::date) AS mature_users,
 count(*) FILTER (WHERE f.cohort+n.day < (now() AT TIME ZONE 'Asia/Seoul')::date AND EXISTS(SELECT 1 FROM active a WHERE a.person_id=f.person_id AND a.day_kst=f.cohort+n.day)) AS returned_users
FROM firsts f CROSS JOIN (VALUES (1),(7),(30)) n(day) GROUP BY f.cohort,n.day;

CREATE OR REPLACE VIEW point_funnel AS
SELECT feature,
 count(DISTINCT person_id) FILTER (WHERE name IN ('feature_exposed','visit')) AS exposed_users,
 count(DISTINCT person_id) FILTER (WHERE name IN ('feature_selected','world_selected','form_viewed','world_open')) AS selected_users,
 count(DISTINCT person_id) FILTER (WHERE name IN ('requested','image_requested','photo_requested')) AS requesting_users,
 count(DISTINCT person_id) FILTER (WHERE name IN ('succeeded','first_reply','image_delivered','photo_delivered')) AS successful_users,
 count(DISTINCT person_id) FILTER (WHERE name IN ('failed','limit','generation_failed')) AS interrupted_users
FROM point_customer_events GROUP BY feature;

CREATE OR REPLACE VIEW point_cost_by_user_feature AS
SELECT (a.created_at AT TIME ZONE 'Asia/Seoul')::date AS day_kst,a.user_id,a.category,a.model_id,a.rate_version,
 coalesce(u.traffic_class,'content_or_deleted') AS traffic_class, count(*) AS calls,
 sum(a.input_tokens) AS input_tokens,sum(a.output_tokens) AS output_tokens,
 sum(a.estimated_cost_micros)/1000000.0 AS estimated_usd
FROM api_usage a LEFT JOIN character_users u ON u.id=a.user_id
GROUP BY 1,a.user_id,a.category,a.model_id,a.rate_version,u.traffic_class;

CREATE OR REPLACE VIEW point_character_performance AS
SELECT world_version_id,
 count(DISTINCT person_id) FILTER (WHERE name='world_impression') AS exposed_users,
 count(DISTINCT person_id) FILTER (WHERE name='first_reply') AS first_repliers,
 count(DISTINCT person_id) FILTER (WHERE name='sustained_conversation') AS five_turn_users,
 count(DISTINCT person_id) FILTER (WHERE name='character_returned') AS returning_users,
 count(*) FILTER (WHERE name='turn_completed') AS turns
FROM point_customer_events WHERE world_version_id IS NOT NULL GROUP BY world_version_id;
