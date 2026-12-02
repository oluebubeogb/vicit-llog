-- v36: platform-wide feature toggles + platform stripe default. Additive and idempotent. Defaults keep current behaviour.
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "featureGlobalRoles" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "featureCalls" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "guestSelfRegistration" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "identityReview" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "featureDispatch" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "featureAttendance" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "featureContractors" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "rfidEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "allowManualExit" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "stripeEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "stripeRed" TEXT;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "stripeNavy" TEXT;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "stripeSky" TEXT;
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "stripeLeaf" TEXT;
