# SPX BRIDGE for BADOC HUB — Firefox

**Current package version:** 69.5.17  
**Existing Mozilla add-on ID:** `spx-bridge-badoc-hub@nol3-hubs.github.io`  
**Minimum Firefox version:** 128.0

This is the Firefox extension source for the Badoc Hub repository. It is maintained separately from the Chrome extension in `extension/`.

## Included

- Badoc Hub SPX bridge and parcel-export workflows
- Received Checking integration
- POD/POOH checker app and SPX page bridge
- Firefox Manifest V2 event-page configuration
- Firefox Add-ons settings route (`about:addons`)

## Download

The GitHub Actions packaging workflow validates the source, runs Mozilla's `web-ext lint`, and publishes the unsigned XPI with its SHA-256 checksum.

- [Download Firefox XPI 69.5.17](https://github.com/nol3-hubs/badoc-hub/raw/refs/heads/main/downloads/SPX-BRIDGE-BADOC-HUB-FIREFOX-69.5.17.xpi)
- [View SHA-256 checksum](https://github.com/nol3-hubs/badoc-hub/blob/main/downloads/SPX-BRIDGE-BADOC-HUB-FIREFOX-69.5.17.sha256)

## Submit as an update to the existing Mozilla listing

1. Download the current `.xpi` package above.
2. Sign in to the Mozilla Add-on Developer Hub.
3. Open the existing listing **SPX BRIDGE for BADOC HUB** (Add-on ID 3093259).
4. Choose **Upload a New Version** and upload the generated `.xpi`.
5. Review Mozilla's validation results and submit it for signing/review.

Do not create a new add-on listing. Keep the existing Gecko ID so Mozilla treats this as an update to the current add-on.

## Compatibility

- Uses the existing Gecko ID and Firefox Manifest V2 event-page behavior.
- Uses Firefox's Add-ons manager instead of Chrome's extension-management page.
- Requires Firefox 128+ for the supported `scripting.executeScript()` MAIN-world behavior.

A successful package workflow validates the extension files and lint result. Live SPX login/sync behavior and Mozilla signing/review still need to be completed separately.
