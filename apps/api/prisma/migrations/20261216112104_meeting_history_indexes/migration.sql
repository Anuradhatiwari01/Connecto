-- CreateIndex
CREATE INDEX "meeting_participants_invite_email_idx" ON "meeting_participants"("invite_email");

-- Keyset pagination for the meeting list orders by the scheduled time, or the creation time for an
-- instant meeting, then by id. Prisma cannot model an expression index, so it lives only here.
CREATE INDEX "meetings_org_start_time_idx"
  ON "meetings" ("organization_id", (COALESCE("scheduled_at", "created_at")) DESC, "id" DESC);
