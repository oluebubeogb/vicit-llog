# v36.2: agency-admin stripe save

PATCH /branding as an agency Admin already wrote that organisation's stripe. What looked like a failed save was the editor sending "Use platform default" (all null, a no-op) or a faint/missing error, then re-reading branding.

- Saving while still on "Use platform default" now explains that the platform default is off and asks you to choose Show.
- The save response (including stripeOwn) is applied immediately.
- API fetches use cache: 'no-store'. Errors and success show as a toast.
