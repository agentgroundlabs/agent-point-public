ALTER TABLE "character_messages" ADD COLUMN "reply_suggestions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
