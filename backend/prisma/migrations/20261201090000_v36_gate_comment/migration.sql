-- v36: gate officers' comment on a visit (Visiting card). Additive and idempotent.
ALTER TABLE "Invite" ADD COLUMN IF NOT EXISTS "gateComment" TEXT;
ALTER TABLE "Invite" ADD COLUMN IF NOT EXISTS "gateCommentAt" TIMESTAMP(3);
ALTER TABLE "Invite" ADD COLUMN IF NOT EXISTS "gateCommentById" TEXT;
DO $$ BEGIN
  ALTER TABLE "Invite" ADD CONSTRAINT "Invite_gateCommentById_fkey" FOREIGN KEY ("gateCommentById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
