# Badoc Hub — Free EOD scheduler

Badoc Hub continues to use Firebase Realtime Database for shared dashboard data,
Daily History, CFR summary files, reset locks, and the reset marker.

Automatic EOD orchestration uses **GitHub Actions schedule**, not Firebase Cloud
Functions or Cloud Scheduler. This avoids requiring the Firebase Blaze plan,
Cloud Scheduler billing, or a GitHub token secret for scheduled dispatch.

## Schedule

The workflow `.github/workflows/auto-reset.yml` launches independent standby runners (all times Manila):

| Schedule | Manila time | Purpose |
|---|---:|---|
| `0 12 * * *` | 8:00 PM | Early standby; wait until 11 PM |
| `30 12 * * *` | 8:30 PM | Additional standby |
| `0 13 * * *` | 9:00 PM | Additional standby |
| `30 13 * * *` | 9:30 PM | Additional standby |
| `0 14 * * *` | 10:00 PM | Late standby |
| `30 14 * * *` | 10:30 PM | Late standby |
| `5 15 * * *` | 11:05 PM | Primary save/reset attempt |
| `25 15 * * *` | 11:25 PM | Retry |
| `45 15 * * *` | 11:45 PM | Retry |
| `55 15 * * *` | 11:55 PM | Final pre-midnight retry |
| `7 16 * * *` | 12:07 AM | Recovery retry |
| `23 16 * * *` | 12:23 AM | Recovery retry |
| `53 16 * * *` | 12:53 AM | Recovery retry |
| `10 17 * * *` | 1:10 AM | Last scheduled retry |


Each early standby runner waits for 11:00 PM Manila before beginning EOD work. The workflow no longer serializes these runners through GitHub's concurrency queue; Firebase shared reset locks and the dated reset marker arbitrate safely, so one runner performs the reset and the others exit after seeing the marker. The workflow timeout is 7 hours to cover setup, the wait, and the guarded reset window.

GitHub scheduled jobs can still be delayed or skipped. Multiple early standby starts improve the chance that at least one runner is already waiting before 11 PM, but they cannot guarantee execution during a GitHub Actions outage or severe queue delay. The dashboard's existing
safety logic remains authoritative:

- Save Daily History and CFR summary as a pair with one shared capture ID.
- Verify both files by reading them back before any operational clear.
- Require the existing EOD readiness checks and cross-device locks.
- The clear must start by 1:30 AM Manila time.
- The 2:00 AM hard stop remains in force.
- If readiness is incomplete or the safe window is missed, fail closed; do not
  clear operational data.

## What remains on Firebase

Firebase Realtime Database remains the persistence layer for the dashboard's
shared data and EOD history. This change only returns scheduling to GitHub Actions.
It does not migrate or rewrite the dashboard's EOD capture/reset implementation.

## Manual operation

The workflow still supports `workflow_dispatch`:
- `preflight` checks only and does not save/reset.
- `eod-reset` runs the guarded EOD save/reset path.
- `recover-reset` requires the explicit `RESET` confirmation and is still
  subject to the same Manila time window and clear-start cutoff.

A successful workflow dispatch or preflight is not proof of a completed reset.
Confirm the final workflow logs and Firebase reset marker before treating EOD
save/reset as complete.
