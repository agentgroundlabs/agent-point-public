-- Preserve access to completed personal photos created before photo_requests.
-- This does not charge users again or expose private assets to the shared pool.
WITH migrated AS (
  INSERT INTO "photo_requests" (
    "id", "user_id", "conversation_id", "character_version_id", "scene_message_id",
    "client_request_id", "quota_date", "points_amount", "request_kind", "source",
    "status", "scene_definition", "asset_id", "generation_job_id", "created_at", "completed_at"
  )
  SELECT
    gen_random_uuid()::text, j."user_id", c."id", c."character_version_id", m."id",
    COALESCE(j."input"->>'clientRequestId', j."id"),
    to_char(COALESCE(j."completed_at", j."created_at") AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD'),
    0, 'legacy', 'legacy_private', 'succeeded',
    jsonb_build_object('legacyJobId', j."id"), a."id", j."id", j."created_at", j."completed_at"
  FROM "generation_jobs" j
  JOIN "character_conversations" c ON c."id" = j."input"->>'conversationId' AND c."user_id" = j."user_id"
  JOIN "character_messages" m ON m."id" = j."input"->>'sceneMessageId' AND m."conversation_id" = c."id"
  JOIN "character_assets" a ON a."id" = j."output_asset_id" AND a."owner_user_id" = j."user_id" AND a."visibility" = 'private'
  WHERE j."kind" = 'scene_image' AND j."status" = 'completed' AND j."user_id" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "photo_requests" p WHERE p."generation_job_id" = j."id")
  ON CONFLICT ("user_id", "client_request_id") DO NOTHING
  RETURNING "id", "user_id", "asset_id"
)
INSERT INTO "photo_deliveries" ("id", "photo_request_id", "user_id", "asset_id")
SELECT gen_random_uuid()::text, "id", "user_id", "asset_id" FROM migrated
ON CONFLICT ("photo_request_id") DO NOTHING;
