# v36.1: top stripe fixes

- Platform default stripe now saves and resets (live DBs that ran the offline v35.2 migration had NOT NULL colour columns).
- Each colour accepts opacity: `#RRGGBB` or `#RRGGBBAA`. Opacity 0 hides that line.
- Red/navy/sky share the width equally; the leaf line is independent.
- An organisation set to "Use platform default" follows the platform stripe. Editing a colour switches it to Show.

Live DB (optional, the migration does the same on start-up):

    psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<'SQL'
    ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeRed" DROP NOT NULL;
    ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeNavy" DROP NOT NULL;
    ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeSky" DROP NOT NULL;
    ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeLeaf" DROP NOT NULL;
    ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeRed" DROP DEFAULT;
    ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeNavy" DROP DEFAULT;
    ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeSky" DROP DEFAULT;
    ALTER TABLE "PlatformSettings" ALTER COLUMN "stripeLeaf" DROP DEFAULT;
    SQL
