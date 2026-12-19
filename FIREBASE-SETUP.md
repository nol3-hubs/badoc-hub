# Badoc Hub — Firebase setup

The app continues to use Firebase Realtime Database for shared dashboard data and EOD history.

Database URL:
`https://badoc-hub-dashboard-default-rtdb.asia-southeast1.firebasedatabase.app`

1. **Rules** — Firebase console → Realtime Database → Rules → paste, then Publish:

       {
         "rules": {
           ".read": false,
           ".write": false,
           "badoc": { ".read": true, ".write": true }
         }
       }

2. **Optional** — paste `apiKey` / `appId` into `BADOC_FIREBASE_CONFIG` in `index.html`.
   Sync works with `databaseURL` alone.

3. Open the hub from your GitHub link → Settings → *Test Cloud Connection*.

## Automated EOD save + daily reset (free scheduler)

EOD automation uses GitHub Actions' scheduled workflow in
`.github/workflows/auto-reset.yml`; it does not require Firebase Cloud Functions,
Cloud Scheduler, a Firebase Blaze upgrade, or a GitHub personal access token for
the scheduler.

The workflow uses staggered scheduled attempts: a 9:00 PM Manila kickoff that waits until 11:00 PM, then retries at 11:05 PM, 11:25 PM, 11:45 PM, 11:55 PM, 12:07 AM, 12:23 AM, 12:53 AM, and 1:10 AM. GitHub may still start scheduled jobs late, so the existing dashboard safeguards
remain authoritative: both EOD files must be saved and read-back verified with the
same capture ID before operational data is cleared; the clear must start by 1:30 AM
and must stop by 2:00 AM. If readiness is incomplete or the safe window is missed,
the reset must fail closed rather than clear data.

Firebase Realtime Database remains in use for the dashboard's shared data, EOD
history, locks, and reset marker. Keep the existing Firebase database rules and
connection settings unchanged.
