# Badoc Hub — Firebase setup

The app points at your Realtime Database:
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

## Automated EOD save + daily reset

The Firebase-native scheduler and deployment instructions are in
[`FIREBASE-EOD-SCHEDULER.md`](FIREBASE-EOD-SCHEDULER.md).

The scheduled function uses Firebase Cloud Scheduler in `Asia/Manila` and dispatches
the existing guarded GitHub workflow. Daily History, CFR summary, operational data,
CFR1 reset, and the shared reset marker continue to use the existing Firebase
Realtime Database adapter and safety checks. Do not remove the EOD verification,
cross-device reset lock, 1:30 AM clear-start cutoff, or 2:00 AM hard stop.
