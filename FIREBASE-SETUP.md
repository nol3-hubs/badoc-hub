# Badoc Hub — Firebase setup

The app uses Firebase Realtime Database for shared dashboard data and EOD history.

Database URL:
`https://badoc-hub-dashboard-default-rtdb.asia-southeast1.firebasedatabase.app`

1. **Rules** — Firebase console → Realtime Database → Rules → review the existing project rules before making any change. This cleanup does not modify or republish Firebase rules.
2. **Optional** — `apiKey` / `appId` may be placed in `BADOC_FIREBASE_CONFIG` in `index.html`. Sync works with `databaseURL` alone.
3. Open the hub from your GitHub link → Settings → *Test Cloud Connection*.

## Automated EOD save + daily reset (free scheduler)

EOD automation uses GitHub Actions' scheduled workflow in
`.github/workflows/auto-reset.yml`; it does not require Firebase Cloud Functions,
Cloud Scheduler, a Firebase Blaze upgrade, or a GitHub personal access token for
the scheduler.

The active workflow runs every 10 minutes from 11:00 PM through 12:50 AM Manila,
then makes final scheduled attempts at 1:00, 1:10, and 1:20 AM. GitHub may delay
or skip scheduled jobs. The safeguards remain authoritative: both EOD files must
be saved and read-back verified with the same capture ID before operational data
is cleared; the clear must start before 1:30 AM and all destructive work must stop
by 2:00 AM. If readiness is incomplete or the safe window is missed, the reset
must fail closed rather than clear data.

Firebase Realtime Database remains in use for the dashboard's shared data, EOD
history, locks, and reset marker. Keep the existing Firebase database rules and
connection settings unchanged. See `FIREBASE-EOD-SCHEDULER.md` for the exact
cron expressions and manual workflow modes.
