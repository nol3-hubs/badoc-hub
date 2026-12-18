# Badoc Hub — Firebase EOD scheduler

Badoc Hub uses **Firebase Realtime Database** in project `badoc-hub-dashboard`, region
`asia-southeast1`. Daily History and CFR summary files remain in the existing Firebase
storage-shim layout under `badoc/blobs` and `badoc/meta`; this scheduler does not move,
rewrite, or delete EOD history.

## What runs

- Firebase Cloud Scheduler invokes `dispatchBadocEodReset` every 15 minutes during the
  Manila 11:00 PM–1:15 AM window.
- The function reads the existing Firebase reset marker and checks GitHub Actions for an
  already queued/running reset before dispatching the existing guarded
  `auto-reset.yml` workflow in `eod-reset` mode.
- The existing workflow opens the published dashboard. The dashboard's existing EOD
  capture and reset code continues to write/read the paired Daily History + CFR summary
  in Firebase, verify the shared capture ID/readiness, acquire its cross-device reset
  locks, and write the reset marker only after a successful clear.
- The dashboard's 1:30 AM clear-start cutoff and 2:00 AM hard stop remain in force.
- The Firebase scheduler stops dispatching after 1:15 AM. It skips dispatch if a reset
  marker for that reset date already exists or another workflow run is queued/running.

This is deliberately a Firebase-scheduled orchestration of the existing tested reset
path, not a premature rewrite of the dashboard's destructive reset logic into a new
server-side implementation.

## One-time deployment

1. Use the Firebase project `badoc-hub-dashboard` and ensure it is on the **Blaze**
   plan. Scheduled Cloud Functions require billing enabled.
2. Install Firebase CLI and authenticate:
   `npm install -g firebase-tools`
   `firebase login`
   `firebase use badoc-hub-dashboard`
3. Create a fine-grained GitHub personal access token limited to
   `nol3-hubs/badoc-hub` with **Actions: Read and write** permission. The token is
   used only to dispatch the existing workflow and inspect active workflow runs.
4. Store it as a Firebase secret (do not commit it):
   `firebase functions:secrets:set BADOC_GITHUB_TOKEN`
5. From the repository root, deploy:
   `firebase deploy --only functions:dispatchBadocEodReset`

Firebase automatically provisions the Cloud Scheduler job for the scheduled function.
The GitHub workflow remains available for manual preflight/recovery. Its built-in GitHub
cron is removed to avoid duplicate scheduling; Firebase is the scheduler of record.

## Validation

Run the function unit tests before deployment:

`cd functions && npm install && npm test`

After deployment, verify the function's Cloud Logs and the Cloud Scheduler job. A
successful dispatch only means GitHub accepted the workflow request; it does **not**
mean EOD was saved or reset was completed. Confirm the GitHub workflow's final logs
and the Firebase reset marker for the actual completion result.
