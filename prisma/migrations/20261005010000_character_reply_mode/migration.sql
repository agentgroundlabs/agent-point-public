ALTER TABLE "character_messages"
ADD COLUMN "reply_mode" TEXT;

UPDATE "character_messages"
SET "reply_mode" = 'everyday'
WHERE "role" = 'assistant' AND "reply_mode" IS NULL;
