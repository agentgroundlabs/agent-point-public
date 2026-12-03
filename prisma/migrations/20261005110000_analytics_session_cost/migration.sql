-- Authoritative, privacy-minimizing launch analytics, PostgreSQL. All days are KST.
CREATE OR REPLACE VIEW point_customer_events AS
SELECT e.*, COALESCE(e.user_id, v.user_id, e.visitor_id) AS person_id,
       (e.created_at AT TIME ZONE 'Asia/Seoul')::date AS day_kst
FROM analytics_events e LEFT JOIN analytics_visitors v ON v.id=e.visitor_id
WHERE e.traffic_class='customer' AND (v.traffic_class IS NULL OR v.traffic_class='customer');

CREATE OR REPLACE VIEW point_daily_features AS
SELECT day_kst, feature, count(DISTINCT person_id) AS visitors,
 count(DISTINCT person_id) FILTER (WHERE (name IN ('succeeded','turn_completed','submitted') OR (name='active_time' AND (metadata->>'seconds')::int>0))) AS active_users,
 count(DISTINCT session_id) AS sessions,
 count(*) FILTER (WHERE name='requested' AND authority='server') AS requests,
 count(*) FILTER (WHERE name IN ('succeeded','image_delivered','photo_delivered') AND authority='server') AS successes,
 count(*) FILTER (WHERE name IN ('failed','generation_failed','photo_delivery_failed') AND authority='server') AS failures,
 count(*) FILTER (WHERE name='limit') AS limits,
 coalesce(sum((metadata->>'seconds')::int) FILTER (WHERE name='active_time'),0) AS active_seconds
FROM point_customer_events GROUP BY day_kst,feature;

CREATE OR REPLACE VIEW point_retention AS
WITH firsts AS (SELECT person_id, min(day_kst) AS cohort FROM point_customer_events WHERE person_id IS NOT NULL GROUP BY person_id),
active AS (SELECT DISTINCT person_id,day_kst FROM point_customer_events WHERE (name IN ('succeeded','turn_completed','submitted') OR (name='active_time' AND (metadata->>'seconds')::int>0)))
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
 count(DISTINCT person_id) FILTER (WHERE name IN ('failed','limit','generation_failed','photo_delivery_failed')) AS interrupted_users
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

-- One cost row per provider ledger row; ambiguous/missing visit attribution stays NULL.
CREATE OR REPLACE VIEW point_cost_by_session AS
SELECT a.id AS usage_id, a.user_id, a.request_id, e.session_id, a.category, a.model_id,
 (a.created_at AT TIME ZONE 'Asia/Seoul')::date AS day_kst,
 coalesce(u.traffic_class,'content_or_deleted') AS traffic_class,
 a.estimated_cost_micros/1000000.0 AS estimated_usd
FROM api_usage a LEFT JOIN character_users u ON u.id=a.user_id
LEFT JOIN LATERAL (SELECT session_id FROM analytics_events e WHERE e.request_id=a.request_id AND e.user_id=a.user_id AND e.authority='server' AND e.name='requested' AND e.session_id IS NOT NULL ORDER BY e.created_at LIMIT 1) e ON true;

-- First visitor session only. Stages counted within that same session, not arbitrary later visits.
CREATE OR REPLACE VIEW point_first_session_funnel AS
WITH firsts AS (SELECT DISTINCT ON (person_id) person_id,session_id FROM point_customer_events WHERE session_id IS NOT NULL ORDER BY person_id,created_at),
stages AS (SELECT e.person_id,e.session_id,e.feature,
 bool_or(e.name IN ('feature_exposed','visit')) AS exposed,
 bool_or(e.name IN ('feature_selected','world_selected','form_viewed')) AS selected,
 bool_or(e.name='requested') AS requested,
 bool_or(e.name IN ('succeeded','first_reply','photo_delivered')) AS succeeded,
 bool_or(e.name IN ('failed','limit','photo_delivery_failed')) AS interrupted
 FROM point_customer_events e JOIN firsts f USING(person_id,session_id) GROUP BY e.person_id,e.session_id,e.feature)
SELECT feature,count(*) FILTER(WHERE exposed) AS exposed_users,count(*) FILTER(WHERE selected) AS selected_users,
 count(*) FILTER(WHERE requested) AS requesting_users,count(*) FILTER(WHERE succeeded) AS successful_users,
 count(*) FILTER(WHERE selected AND NOT requested) AS left_before_request,
 count(*) FILTER(WHERE requested AND NOT succeeded) AS incomplete_requests,
 count(*) FILTER(WHERE interrupted) AS interrupted_users FROM stages GROUP BY feature;
