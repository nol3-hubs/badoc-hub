# Badoc Hub

Repository for the Badoc Hub parcel operations dashboard and its SPX browser extensions.

**Live dashboard:** https://nol3-hubs.github.io/badoc-hub/

## Current extension versions

- **Chrome:** 1.7.2
- **Firefox:** 69.5.17

The extension source packages are maintained in `extension/` and `extension-firefox/`. Chrome's built-in installer is generated from `extension/` into `js/bridge-files.js` by `tools/sync_bridge.py`. The packaging workflows publish ZIP/XPI files and SHA-256 checksums in `downloads/`.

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

## Daily EOD save and reset

The `Badoc Hub cloud save + 12 AM reset (Manila)` workflow is scheduled for 11:30 PM, 12:00 AM, 12:30 AM, and 1:00 AM Manila time as primary/recovery attempts. GitHub may delay scheduled events. A manual `workflow_dispatch` run performs cloud and EOD preflight only; it does not save a daily snapshot or reset working data.

The reset is guarded: EOD Daily History and the CFR summary must save and verify before the shared working data is cleared. A failed capture or failed cloud verification must leave the working data intact.

## Development checks

- After editing files in `js/` or `css/`, run `node tools/stamp-assets.mjs`. It updates content-hash URLs in `index.html` and the service-worker precache list.
- After editing Chrome extension source files in `extension/`, run `python3 tools/sync_bridge.py` to refresh the generated installer files.
- Run `node tools/regression-tests.mjs` for the repository's static regression checks before publishing.
- The GitHub Actions workflows also run the corresponding stamping, packaging, and deployment steps.

## Repository notes

- `FIREBASE-SETUP.md` documents the Firebase project setup.
- `REFACTOR-NOTES.md` records the modular script/style layout and later reliability safeguards.
- `MERGE-NOTES.txt` is a historical change log; it is not loaded by the application.
