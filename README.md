# Badoc Hub

Repository for the Badoc Hub parcel operations dashboard and its SPX browser extensions.

**Live dashboard:** https://nol3-hubs.github.io/badoc-hub/

## Current extension versions

- **Chrome:** 4.6
- **Firefox:** 4.6

The extension source packages are maintained in `extension/` and `extension-firefox/`. Chrome's built-in installer is generated from `extension/` into `js/bridge-files.js` by `tools/sync_bridge.py`. The packaging workflows publish ZIP/XPI files and SHA-256 checksums in `downloads/`. The download directory retains the four newest releases for each browser; older release packages are removed from the active download list, while their Git history remains intact.

## Extension version policy

Chrome releases advance in the requested sequence: **1.8 → 1.9 → 2.0 → 2.1**, then continue by increasing the minor number. Use a patch suffix only when a correction must ship without advancing the planned release number. Firefox now follows the same package version as Chrome. Keep both browser manifests and dashboard requirements synchronized.

## Application structure

| Path | Purpose |
|---|---|
| `index.html` | Dashboard markup and ordered script loading |
| `css/app.css` | Dashboard styles; source order is intentional |
| `js/NNN-*.js` | Dashboard modules loaded in numeric order and sharing the classic-script global scope |
| `js/120-app-core.js` | Core parcel, rider, KPI, and shared application logic |
| `js/050-cloud-adapter.js` | Firebase Realtime Database adapter used by the cloud modules |
| `js/200-*.js`, `js/210-*.js`, `js/410-*.js`, `js/520-*.js` | CFR1, shared cloud sync, EOD history, and Pickup cloud features |
| `actual-scanned.js` | Actual Scanned by Riders data and view |
| `extension/` | Canonical Chrome extension source |
| `extension-firefox/` | Firefox extension source |
| `js/bridge-files.js` | Generated, lazy-loaded copy of the Chrome extension files |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA service worker, install manifest, and icons |
| `tools/` | Asset stamping, extension synchronization, reset automation, and regression checks |
| `.github/workflows/` | GitHub Pages deployment, extension packaging, asset stamping, and scheduled reset workflows |

The numbered scripts are loaded in order. Do not merge or reorder them without checking their dependencies and shared global scope.

## Firebase data

Badoc Hub uses **Firebase Realtime Database**, not Supabase. The app stores its shared data below the `badoc` root. The EOD files are stored by the cloud adapter under:

- `badoc/blobs/exported-files/daily-history/<YYYY-MM-DD>`
- `badoc/rows/daily_history_index/<YYYY-MM-DD>`
- `badoc/blobs/exported-files/cfr-summary/<YYYY-MM-DD>`

The shared reset marker is also stored in Firebase. Do not delete the top-level `badoc` node to clear EOD history; it contains the rest of the dashboard's shared data as well.

## Daily EOD save and operational reset

The `Badoc Hub 11 PM EOD save + operational reset (Manila)` workflow is scheduled every 10 minutes from 11:00 PM through 12:50 AM Manila, with final scheduled attempts at 1:00, 1:10, and 1:20 AM. These are independent scheduled runs; there is no 9:00 PM standby runner. GitHub scheduling is best-effort and jobs can be delayed or skipped.

The runner refreshes only data already synchronized to shared cloud; it does not fetch or scan new SPX data. Before saving, it opens the actual **EOD Data** menu, waits for its page refresh and source-readiness checks, then clicks **Capture Now** and confirms the preview. The menu capture writes the Daily History snapshot and CFR summary with one shared capture ID; both files must read back with that same ID and complete source-readiness metadata. A partial or mismatched pair is never treated as a verified EOD record.

Only after both EOD files pass cloud read-back does the runner open **Settings → Maintenance & Reset → Clear All Data**, confirm the action, and wait for the successful result. That Settings action clears local and shared parcel uploads/working data, linehaul, Pickup Orders/Tasks, the Pickup Point ID/name directory, exemptions, and the shared CFR1 ledger. A cross-device daily-reset lock protects the operation; the shared reset-completion marker is written and read back only after the Settings clear and CFR1 reset both succeed. Other devices then clear their own local working copies from that marker. Daily History files, Riders Data, town/station settings, and dashboard preferences remain.

The destructive clear must start before 1:30 AM Manila and all destructive work must finish before the 2:00 AM hard cutoff. If page loading, source readiness, either EOD save, paired verification, the lock, the Settings clear, or the deadline check fails, the runner stops without reporting a completed reset. Manual `workflow_dispatch` defaults to preflight only; it does not save a snapshot or reset working data. See `FIREBASE-EOD-SCHEDULER.md` for the exact cron schedule and manual modes.

## Development checks

- After editing files in `js/` or `css/`, run `node tools/stamp-assets.mjs`. It updates content-hash URLs in `index.html` and the service-worker precache list.
- After editing Chrome extension source files in `extension/`, run `python3 tools/sync_bridge.py` to refresh the generated installer files.
- The regression workflow checks JavaScript syntax, runs targeted tests from `tools/regression-tests.mjs`, and runs `tools/performance-regression-tests.mjs`.
- The GitHub Actions workflows also run the corresponding stamping, packaging, and deployment steps.

## Repository notes

- `FIREBASE-SETUP.md` documents Firebase project setup and the unchanged database rules/connection settings.
- `FIREBASE-EOD-SCHEDULER.md` documents the active scheduled EOD workflow and safety window.
- `REFACTOR-NOTES.md` records the modular script/style layout and later reliability safeguards.
- `archive/MERGE-NOTES.txt` preserves the historical change log; it is not loaded by the application.
