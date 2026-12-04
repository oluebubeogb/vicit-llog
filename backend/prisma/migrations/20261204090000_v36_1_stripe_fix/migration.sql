-- v36.1: align PlatformSettings stripe columns with the v36 schema (nullable, no default).
-- A database that already ran the offline v35.2 migration has them NOT NULL DEFAULT '#...',
-- so a stripe reset (null) failed. Dropping the constraint is additive: no data is changed. Idempotent.
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "stripeEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "stripeRed" TEXT;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "stripeNavy" TEXT;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "stripeSky" TEXT;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "stripeLeaf" TEXT;
ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeRed" DROP NOT NULL;
ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeNavy" DROP NOT NULL;
ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeSky" DROP NOT NULL;
ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeLeaf" DROP NOT NULL;
ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeRed" DROP DEFAULT;
ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeNavy" DROP DEFAULT;
ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeSky" DROP DEFAULT;
ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeLeaf" DROP DEFAULT;
ALTER TABLE "Organisation" ADD COLUMN IF NOT EXISTS "stripeEnabled" BOOLEAN;
ALTER TABLE "Organisation" ADD COLUMN IF NOT EXISTS "stripeRed" TEXT;
ALTER TABLE "Organisation" ADD COLUMN IF NOT EXISTS "stripeNavy" TEXT;
ALTER TABLE "Organisation" ADD COLUMN IF NOT EXISTS "stripeSky" TEXT;
ALTER TABLE "Organisation" ADD COLUMN IF NOT EXISTS "stripeLeaf" TEXT;
