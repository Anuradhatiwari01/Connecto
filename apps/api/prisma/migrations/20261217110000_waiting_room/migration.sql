-- Waiting room (FR-5.1). Additive: a column with a default, and a nullable one.

-- AlterTable
ALTER TABLE "meetings" ADD COLUMN "waiting_room_enabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "meeting_participants" ADD COLUMN "waiting_since" TIMESTAMPTZ(3);
