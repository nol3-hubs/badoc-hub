# Badoc Hub — Free EOD scheduler

Badoc Hub uses Firebase Realtime Database for shared dashboard data, Daily History, CFR summary files, reset locks, and the reset marker.

Automatic EOD orchestration uses **GitHub Actions schedule**, not Firebase Cloud Functions or Cloud Scheduler. This avoids requiring the Firebase Blaze plan, Cloud Scheduler billing, or a GitHub token secret for scheduled dispatch.

## Active schedule

The source of truth is `.github/workflows/auto-reset.yml`. Cron expressions are evaluated in UTC; the Manila times below are UTC+8.

| UTC cron | Manila time | Purpose |
|---|---:|---|
| `*/10 15-16 * * *` | 11:00 PM–12:50 AM, every 10 minutes | Repeated EOD save/reset attempts during the guarded window |
| `0,10,20 17 * * *` | 1:00, 1:10, and 1:20 AM | Final scheduled attempts before the clear-start cutoff |

There are no scheduled 8:00–10:30 PM standby runners and no 9:00 PM kickoff runner. Each scheduled event starts an independent workflow run. The job timeout is 7 hours, but the automation's Manila time checks—not the timeout—control when EOD work and the destructive clear are allowed to proceed.

GitHub scheduled jobs can be delayed or skipped. Repeated attempts improve the chance that a run starts within the valid window, but cannot guarantee execution during a GitHub Actions outage or severe queue delay. The dashboard and automation safeguards remain authoritative:

- Save Daily History and the CFR summary as a pair with one shared capture ID.
- Read both files back and verify the shared capture ID before any operational clear.
- Require the existing EOD readiness checks and cross-device locks.
- The destructive clear must start before 1:30 AM Manila time.
- All destructive work must stop by the 2:00 AM hard cutoff.
- If readiness is incomplete or the safe window is missed, fail closed; do not clear operational data.

## What remains on Firebase

Firebase Realtime Database remains the persistence layer for the dashboard's shared data and EOD history. This scheduler configuration does not migrate or rewrite the dashboard's EOD capture/reset implementation, Firebase rules, or connection settings.

## Manual operation

The workflow also supports `workflow_dispatch`:

- `preflight` checks only and does not save/reset.
- `eod-reset` runs the guarded EOD save/reset path.
- `recover-reset` requires the explicit `RESET` confirmation and remains subject to the same Manila time window and clear-start cutoff.

A successful workflow dispatch or preflight is not proof of a completed reset. Confirm the final workflow logs and Firebase reset marker before treating EOD save/reset as complete.
