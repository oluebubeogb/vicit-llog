-- v36: per-organisation top stripe (null = inherit platform default). Additive and idempotent.
ALTER TABLE "Organisation" ADD COLUMN IF NOT EXISTS "stripeEnabled" BOOLEAN;
ALTER TABLE "Organisation" ADD COLUMN IF NOT EXISTS "stripeRed" TEXT;
ALTER TABLE "Organisation" ADD COLUMN IF NOT EXISTS "stripeNavy" TEXT;
ALTER TABLE "Organisation" ADD COLUMN IF NOT EXISTS "stripeSky" TEXT;
ALTER TABLE "Organisation" ADD COLUMN IF NOT EXISTS "stripeLeaf" TEXT;
