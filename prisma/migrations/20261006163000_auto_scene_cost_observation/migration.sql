-- AlterTable
ALTER TABLE "api_usage" ADD COLUMN     "latency_ms" INTEGER,
ADD COLUMN     "measurement" TEXT NOT NULL DEFAULT 'estimated',
ADD COLUMN     "reasoning_tokens" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "auto_scene_sessions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "conversation_id" TEXT NOT NULL,
    "product_code" TEXT NOT NULL,
    "price_version" TEXT NOT NULL,
    "max_points" INTEGER NOT NULL,
    "consent_at" TIMESTAMPTZ(3) NOT NULL,
    "last_suggested_at" TIMESTAMPTZ(3),
    "last_fingerprint" TEXT,

    CONSTRAINT "auto_scene_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "auto_scene_sessions_user_id_environment_key" ON "auto_scene_sessions"("user_id", "environment");

-- AddForeignKey
ALTER TABLE "auto_scene_sessions" ADD CONSTRAINT "auto_scene_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "character_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

