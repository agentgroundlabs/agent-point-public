-- Additive only. Preserve existing events and all monetary/token values.
ALTER TABLE analytics_events ADD COLUMN occurred_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE analytics_events SET occurred_at=created_at;
ALTER TABLE api_usage ADD COLUMN traffic_class TEXT NOT NULL DEFAULT 'unattributed',
 ADD COLUMN session_id TEXT, ADD COLUMN endpoint_id TEXT, ADD COLUMN analytics_version TEXT;
UPDATE api_usage a SET traffic_class = coalesce(u.traffic_class,'unattributed') FROM character_users u WHERE u.id=a.user_id;
CREATE INDEX analytics_events_version_class_created_idx ON analytics_events(version,traffic_class,created_at);
CREATE INDEX analytics_events_user_request_name_idx ON analytics_events(user_id,request_id,name);
CREATE INDEX analytics_events_session_created_idx ON analytics_events(session_id,created_at);
CREATE INDEX api_usage_class_created_idx ON api_usage(traffic_class,created_at);
CREATE TABLE growth_report_snapshots (
 id TEXT PRIMARY KEY, end_day_kst TEXT NOT NULL, scope TEXT NOT NULL,
 metrics_version TEXT NOT NULL, report JSONB NOT NULL,
 created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMPTZ(3) NOT NULL,
 CONSTRAINT growth_report_snapshots_scope_check CHECK (scope IN ('customer','test'))
);
CREATE UNIQUE INDEX growth_report_snapshots_end_day_kst_scope_metrics_version_key ON growth_report_snapshots(end_day_kst,scope,metrics_version);

-- Current test/operator/bot overrides historical classification. Prelaunch events never become customer events.
CREATE VIEW point_growth_events AS
SELECT e.*, coalesce(e.user_id,v.user_id,'visitor:'||e.visitor_id) AS person_id,
 CASE WHEN u.traffic_class IN ('test','operator','bot') THEN u.traffic_class
      WHEN v.traffic_class IN ('test','operator','bot') THEN v.traffic_class ELSE e.traffic_class END AS effective_traffic_class,
 (e.occurred_at AT TIME ZONE 'Asia/Seoul')::date AS day_kst,
 (s.id IS NOT NULL AND (e.visitor_id IS NULL OR e.visitor_id=s.visitor_id)) AS visit_joined
FROM analytics_events e
LEFT JOIN analytics_visitors v ON v.id=e.visitor_id
LEFT JOIN character_users u ON u.id=coalesce(e.user_id,v.user_id)
LEFT JOIN analytics_sessions s ON s.id=e.session_id
WHERE e.version='growth-v2';
