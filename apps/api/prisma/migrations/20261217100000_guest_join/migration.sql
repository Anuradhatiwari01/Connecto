-- Guest join (ADR-016). Additive: new nullable columns, and one NOT NULL relaxed on messages.

-- AlterTable
ALTER TABLE "meeting_participants"
  ADD COLUMN "invite_token_hash" TEXT,
  ADD COLUMN "invite_token_expires_at" TIMESTAMPTZ(3),
  ADD COLUMN "invite_token_revoked_at" TIMESTAMPTZ(3),
  ADD COLUMN "guest_name" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "meeting_participants_invite_token_hash_key" ON "meeting_participants"("invite_token_hash");

-- AlterTable
ALTER TABLE "messages"
  ALTER COLUMN "sender_id" DROP NOT NULL,
  ADD COLUMN "guest_participant_id" UUID,
  ADD COLUMN "guest_name" TEXT;

-- CreateIndex
CREATE INDEX "messages_guest_participant_id_idx" ON "messages"("guest_participant_id");

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_guest_participant_id_fkey" FOREIGN KEY ("guest_participant_id") REFERENCES "meeting_participants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Prisma cannot express check constraints. A message comes from a member or from a named guest.
ALTER TABLE "messages"
  ADD CONSTRAINT "messages_sender_check"
  CHECK ("sender_id" IS NOT NULL OR "guest_name" IS NOT NULL);
