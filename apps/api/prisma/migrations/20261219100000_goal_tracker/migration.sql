-- CreateEnum
CREATE TYPE "goal_status" AS ENUM ('not_started', 'in_progress', 'done');

-- CreateTable
CREATE TABLE "goals" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "meeting_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "participant_user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "status" "goal_status" NOT NULL DEFAULT 'not_started',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "goals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "goals_participant_user_id_created_at_id_idx" ON "goals"("participant_user_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "goals_created_by_id_participant_user_id_created_at_id_idx" ON "goals"("created_by_id", "participant_user_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "goals_organization_id_idx" ON "goals"("organization_id");

-- CreateIndex
CREATE INDEX "goals_meeting_id_idx" ON "goals"("meeting_id");

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_participant_user_id_fkey" FOREIGN KEY ("participant_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Prisma cannot express check constraints. A goal title is 1 to 200 characters, and a goal is
-- never set for oneself.
ALTER TABLE "goals"
  ADD CONSTRAINT "goals_title_check"
  CHECK (char_length("title") BETWEEN 1 AND 200),
  ADD CONSTRAINT "goals_pair_check"
  CHECK ("created_by_id" <> "participant_user_id");
