// Badoc Hub — GitHub-only shared-cloud refresh, 11 PM EOD capture, and guarded operational reset.
// GitHub Actions has no authenticated SPX tab or local Chrome extension, so it cannot run SPX Sync All.
// It refreshes only parcel/linehaul files that have already been uploaded to the shared cloud.
import { chromium } from 'playwright';

const APP_URL = process.env.APP_URL;
const EVENT = process.env.GITHUB_EVENT_NAME || 'workflow_dispatch';
// Modes: scheduled cron runs, or workflow_dispatch with MODE =
//   preflight     (default) refresh + preview only; never saves or resets
//   eod-reset     the normal 11 PM save + operational reset, same window rules as a scheduled run
//                 (lets an external timer invoke the same guarded flow)
//   recover-reset manual recovery after a missed night: bypasses stale-marker checks,
//                 but still obeys the 11 PM–2 AM reset window and 1:30 AM clear-start cutoff
const MODE = String(process.env.MODE || '').trim();
const CONFIRM = String(process.env.CONFIRM || '').trim();
const IS_RECOVER = EVENT !== 'schedule' && MODE === 'recover-reset';
const PREFLIGHT_ONLY = EVENT !== 'schedule' && MODE !== 'eod-reset' && !IS_RECOVER;
const IS_SCHEDULED = !PREFLIGHT_ONLY && !IS_RECOVER; // scheduled cron OR dispatch eod-reset
const POLL_MS = Number(process.env.POLL_MS || 5000);

if (!APP_URL) throw new Error('APP_URL is missing. Set it under Settings → Secrets and variables → Actions → Variables.');

const dateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit'
});
const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
function manilaNow() {
  const now = new Date();
  const p = {};
  timeFmt.formatToParts(now).forEach(x => { if (x.type !== 'literal') p[x.type] = Number(x.value); });
  return { date: dateFmt.format(now), hour: p.hour, minute: p.minute, second: p.second };
}
function addDays(key, amount) {
  const a = key.split('-').map(Number);
  const d = new Date(Date.UTC(a[0], a[1] - 1, a[2] + amount));
  return [d.getUTCFullYear(), String(d.getUTCMonth() + 1).padStart(2, '0'), String(d.getUTCDate()).padStart(2, '0')].join('-');
}
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

function shouldCaptureFinalEod({
  isRecover,
  afterMidnightRecovery,
  markerDate,
  operationalDate,
  existingEod,
  existingFinal,
  readinessVerified
}) {
  if (isRecover) return !existingEod;
  const markerIsStale = markerDate !== operationalDate;
  // After midnight, never rebuild yesterday from the new day's live CFR1 data.
  if (afterMidnightRecovery) return !markerIsStale && !existingEod;
  // On the first scheduled reset (no shared marker yet), promote a same-date
  // provisional pair only when its original source-readiness check was verified.
  const canFinalizeFirstRunProvisional =
    markerDate == null && existingEod && !existingFinal && readinessVerified === true;
  return !existingFinal && (!markerIsStale || canFinalizeFirstRunProvisional);
}

const startedAt = manilaNow();
// Manual preflight checks today's data; scheduled recovery after midnight captures yesterday's operations.
const operationalDate = IS_RECOVER
  ? addDays(startedAt.date, -1)
  : IS_SCHEDULED
    ? (startedAt.hour < 2 ? addDays(startedAt.date, -1) : startedAt.date)
    : startedAt.date;
const resetDate = addDays(operationalDate, 1);
const HARD_CUTOFF_MS = Date.parse(resetDate + 'T02:00:00+08:00');
const HARD_CUTOFF_ENABLED = IS_SCHEDULED || IS_RECOVER;
function inResetWindow(t) {
  // EOD save/reset window: 11:00 PM through 1:59 AM Manila.
  // At 2:00 AM the automated and manual recovery paths both stop.
  return (t.date === operationalDate && t.hour === 23) ||
    (t.date === resetDate && t.hour < 2);
}
function clearStartWindowOpen(t) {
  // Reserve the final 30 minutes for the destructive operational clear.
  return inResetWindow(t) && !(t.date === resetDate && t.hour === 1 && t.minute >= 30);
}
if (IS_RECOVER && CONFIRM !== 'RESET') {
  throw new Error('recover-reset needs the confirm input set to RESET. Run mode=preflight first and check the numbers.');
}
// No mode, including confirmed manual recovery, may clear after the 2:00 AM cutoff.
const windowOk = t => inResetWindow(t);
console.log('Mode: ' + (IS_RECOVER ? 'recover-reset' : IS_SCHEDULED ? (EVENT === 'schedule' ? 'scheduled eod-reset' : 'manual eod-reset') : 'preflight'));
console.log('Manila time: ' + startedAt.date + ' ' + startedAt.hour + ':' + startedAt.minute + ':' + startedAt.second);
async function waitForScheduledResetWindow() {
  // The 9 PM Manila cron is intentionally started early and holds this runner
  // until the 11 PM cutoff. If GitHub queues it late, it proceeds immediately
  // when it starts within the 11 PM–1:59 AM recovery window.
  if(EVENT==="schedule"&&startedAt.date===operationalDate&&startedAt.hour>=18&&startedAt.hour<23){
    const cutoff=Date.parse(operationalDate+"T23:00:00+08:00");
    const waitMs=cutoff-Date.now();
    if(waitMs>0){
      console.log("Scheduled runner started before cutoff; waiting until 11:00 PM Manila ("+Math.ceil(waitMs/60000)+" minute(s)).");
      await sleep(waitMs);
    }
  }
  const checkedAt=manilaNow();
  if((IS_SCHEDULED||IS_RECOVER)&&!inResetWindow(checkedAt)){
    throw new Error(
      'SAFE SKIP: runner did not reach the 11 PM–1:59 AM Manila reset window. ' +
      'Nothing was changed; all operational data remains preserved. ' +
      'No scheduled retry or confirmed recovery may clear data at or after 2:00 AM.'
    );
  }
  console.log("EOD reset window confirmed at "+checkedAt.date+" "+checkedAt.hour+":"+checkedAt.minute+" Manila.");
}
await waitForScheduledResetWindow();
const windowCheckAt=manilaNow();
if((IS_SCHEDULED||IS_RECOVER)&&!clearStartWindowOpen(windowCheckAt)){
  throw new Error('SAFE SKIP: this run started too late to protect the 30-minute operational clear window. The final clear must start before 1:30 AM Manila; no live data was cleared.');
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ timezoneId: 'Asia/Manila', viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();

// Every scheduled/recovery action is bounded by the 2:00 AM Manila hard cutoff.
// Closing the page at the deadline also cancels browser-side work that is still pending.
function assertBeforeHardCutoff(description) {
  if (HARD_CUTOFF_ENABLED && Date.now() >= HARD_CUTOFF_MS) {
    throw new Error('SAFE STOP: 2:00 AM Manila hard cutoff reached during ' + description + '. No further save retries or clear steps were started.');
  }
}
async function withHardDeadline(promise, description) {
  assertBeforeHardCutoff(description);
  if (!HARD_CUTOFF_ENABLED) return promise;
  const remaining = HARD_CUTOFF_MS - Date.now();
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          page.close().catch(() => {});
          reject(new Error('SAFE STOP: 2:00 AM Manila hard cutoff reached during ' + description + '.'));
        }, Math.max(1, remaining));
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
async function pageEvalBeforeCutoff(fn, arg, description) {
  assertBeforeHardCutoff(description || 'dashboard action');
  return withHardDeadline(page.evaluate(fn, arg), description || 'dashboard action');
}
// Use CSP-compatible polling instead of Playwright's page.waitForFunction.
async function waitForPageCondition(predicate, timeout, description, arg) {
  const requestedDeadline = Date.now() + timeout;
  const deadline = HARD_CUTOFF_ENABLED ? Math.min(requestedDeadline, HARD_CUTOFF_MS) : requestedDeadline;
  while (Date.now() < deadline) {
    if (await pageEvalBeforeCutoff(predicate, arg, description)) return true;
    await sleep(Math.min(POLL_MS, Math.max(1, deadline - Date.now())));
  }
  assertBeforeHardCutoff(description);
  throw new Error('Timed out waiting for ' + description + '.');
}

page.on('console', msg => {
  if (msg.type() === 'warning' || msg.type() === 'error') console.log('[app]', msg.text().slice(0, 300));
});
page.on('pageerror', error => console.log('[pageerror]', error.message));

try {
  // Hold the dashboard's own reset timer until this job explicitly releases it.
  await page.addInitScript(() => { window.__BADOC_GITHUB_AUTOMATION_HOLD_RESET = true; });
  await withHardDeadline(page.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 60000 }), 'dashboard load');

  await waitForPageCondition(() =>
    typeof window.__badocSharedPullNow === 'function' &&
    typeof window.__badocCaptureDailyEod === 'function' &&
    typeof window.__badocPreviewDailyCapture === 'function' &&
    typeof window.__badocEodStatus === 'function' &&
    typeof window.__badocCheckEodReadiness === 'function' &&
    typeof window.__badocRunDailyReset === 'function' &&
    typeof window.__badocWithSettingsDailyResetLock === 'function' &&
    !!window.BadocCloud,
    60000, 'Badoc Hub automation functions'
  );

  assertBeforeHardCutoff('shared reset marker read');
  const markerDate = await pageEvalBeforeCutoff(async () => {
    const cfg = window.BADOC_SHARED_CONFIG || {};
    if (!cfg.url || !cfg.key) throw new Error('Shared cloud configuration is incomplete.');
    const client = window.BadocCloud.createClient(cfg.url, cfg.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    const result = await client.storage.from('exported-files').download('current/.badoc-daily-reset.json');
    if (result.error) {
      if (/not found|404|object not found/i.test(result.error.message || '')) return null;
      throw new Error('Could not read shared reset marker: ' + (result.error.message || 'unknown cloud error'));
    }
    const saved = JSON.parse(await result.data.text());
    return String(saved && saved.date || '') || null;
  });
  console.log('Shared reset marker: ' + (markerDate || 'missing') + '; expected operational date: ' + operationalDate);

  const midnightClearPriority = (IS_SCHEDULED || IS_RECOVER) && startedAt.hour < 2;
  const existingEodForClear = midnightClearPriority
    ? await pageEvalBeforeCutoff(async date => {
        if (typeof window.__badocEodStatus !== 'function') return false;
        const status = await window.__badocEodStatus(date);
        return !!(status && status.exists === true && status.readinessVerified === true);
      }, operationalDate)
    : false;
  const skipLiveRefreshForVerifiedEod = midnightClearPriority && existingEodForClear;
  if (skipLiveRefreshForVerifiedEod) {
    console.log('CLEAR PRIORITY: EOD snapshot and CFR summary are already verified. Reusing them and skipping repeat cloud refresh/previews so the operational clear can start sooner.');
  }

  if ((IS_SCHEDULED || IS_RECOVER) && markerDate === resetDate) {
    console.log('Already reset for ' + resetDate + '; leaving data untouched.');
    process.exit(0);
  }
  // An empty but successfully loaded Parcel Count dataset is valid. Wait for
  // the import state itself, not for at least one parcel row; otherwise a
  // legitimate empty day prevents the guarded reset forever.
  const waitForParcelData = async timeout => waitForPageCondition(() => {
    try {
      return !!current && Array.isArray(current.valid) && Array.isArray(current.mis) &&
        Array.isArray(current.rows);
    } catch (_) { return false; }
  }, timeout, 'parcel count data to load');
  // Wait for the existing shared-cloud pulls to finish; never invoke SPX Sync All.
  // Actual Scanned by Riders and the full EOD readiness contract are checked below
  // before Capture Now is allowed to save either EOD record.
  const waitForEodSourceChecks = async timeout => waitForPageCondition(() => {
    const shared = window.__badocEodSharedCloudSources || {};
    return shared.parcelCount?.checked === true && shared.assignedToday?.checked === true &&
      window.__badocRidersDataCloudLoaded === true &&
      window.__badocActualScannedOnholdHistoryReadiness?.checked === true;
  }, timeout, 'Parcel Count, Assigned Today, Riders Data, and OnHold history source checks');

  if (!skipLiveRefreshForVerifiedEod) {
    console.log('Refreshing data already saved in the shared cloud. This does not import fresh SPX data.');
    await pageEvalBeforeCutoff(async () => { await window.__badocSharedPullNow(); }, undefined, 'shared-cloud refresh');
    await waitForParcelData(90000);
    await waitForPageCondition(() => !!window.__badocCfr1Details, 60000, 'CFR1 details');
    await waitForEodSourceChecks(8 * 60 * 1000);

    // Current Badoc Hub EOD data is built from the Daily History preview/capture APIs.
    const firstPreview = await pageEvalBeforeCutoff(async date => {
      const preview = await window.__badocPreviewDailyCapture(date);
      if (!preview || preview.date !== date) throw new Error('Daily History preview returned an invalid date.');
      return {
        date: preview.date,
        totalVolume: Number(preview.totalVolume) || 0,
        delivered: Number(preview.delivered) || 0,
        onHold: Number(preview.onHold) || 0,
        cfr1Total: Number(preview.cfr1Total) || 0,
        cfr1Scanned: Number(preview.cfr1Scanned) || 0,
        cfr1Unscanned: Number(preview.cfr1Unscanned) || 0,
        eodReadiness: preview.eodReadiness || null
      };
    }, operationalDate);
    const firstStats = await pageEvalBeforeCutoff(() => ({
      valid: Array.isArray(current && current.valid) ? current.valid.length : 0,
      misrouted: Array.isArray(current && current.mis) ? current.mis.length : 0,
      batches: Array.isArray(batches) ? batches.length : 0
    }));
    console.log('Initial shared-cloud preflight passed: ' + JSON.stringify(firstStats));
    console.log('Initial Daily History preview passed: ' + JSON.stringify(firstPreview));
  }

  const verificationDate = (IS_SCHEDULED || IS_RECOVER) ? operationalDate : addDays(startedAt.date, -1);
  const previousEod = await pageEvalBeforeCutoff(async date => {
    const [history, cfr] = await Promise.all([
      window.__badocLoadDailyHistorySnapshot(date),
      window.__badocLoadCfrSummary(date)
    ]);
    return {
      dailyHistory: !!(history && history.date === date && history.metrics),
      cfrSummary: !!(cfr && cfr.date === date),
      readinessVerified: !!(history?.eodReadiness?.complete === true && cfr?.eodReadiness?.complete === true &&
        history?.eodReadiness?.date === date && cfr?.eodReadiness?.date === date)
    };
  }, verificationDate);
  console.log('EOD verification for ' + verificationDate + ': ' + JSON.stringify(previousEod));

  if (!IS_SCHEDULED && !IS_RECOVER) {
    console.log('PREFLIGHT ONLY: cloud refresh and previews completed. No snapshot, export, or reset was performed.');
    process.exit(0);
  }

  // A stale marker means current uploads may span multiple operational days.
  // Preserve the uploads and require review instead of saving them under the wrong date.
  // final = written by a reset attempt; provisional = in-app autosave / manual Capture Now.
  const eodState = await pageEvalBeforeCutoff(async date => {
    if (typeof window.__badocEodStatus === 'function') return await window.__badocEodStatus(date);
    const [history, cfr] = await Promise.all([
      window.__badocLoadDailyHistorySnapshot(date),
      window.__badocLoadCfrSummary(date)
    ]);
    const exists = !!(history && history.date === date && history.metrics && cfr && cfr.date === date);
    return { exists, final: exists }; // older deployed site: treat any snapshot as final, as before
  }, operationalDate);
  const existingEod = !!eodState.exists;
  const existingFinal = !!eodState.final;
  console.log('EOD state for ' + operationalDate + ': ' + JSON.stringify(eodState));
  const markerIsStale = markerDate !== operationalDate;
  // A normal 11 PM run must turn a provisional pair into a final capture.
  // The first reset has no shared marker yet, so a same-date, readiness-verified
  // provisional pair is a valid anchor for finalization after the fresh cloud pull.
  // A dated stale marker remains fail-closed. After midnight, preserve any existing
  // verified pair rather than rebuilding yesterday from the new day's live CFR1 ledger.
  const afterMidnightRecovery = startedAt.hour < 2;
  const shouldCapture = shouldCaptureFinalEod({
    isRecover: IS_RECOVER,
    afterMidnightRecovery,
    markerDate,
    operationalDate,
    existingEod,
    existingFinal,
    readinessVerified: eodState.readinessVerified === true
  });
  if (markerIsStale && !existingEod && !IS_RECOVER) {
    throw new Error(
      'SAFE SKIP: reset marker is ' + (markerDate || 'missing') + ' instead of ' + operationalDate +
      ', and there is no verified Daily History + CFR snapshot for that date. ' +
      'Current shared uploads were preserved; do not overwrite or reset until the historical data is reviewed. ' +
      'If you have checked the numbers, run this workflow manually with mode=recover-reset and confirm=RESET.'
    );
  }
  if (markerIsStale && existingEod && !shouldCapture) {
    console.log('RECOVERY: date-specific Daily History and CFR snapshots are already verified for ' + operationalDate +
      '; preserve those snapshots and continue only when the run mode permits reusing this capture.');
  } else if (markerDate == null && shouldCapture) {
    console.log('FIRST RESET: shared reset marker is missing; upgrading the same-date readiness-verified provisional EOD pair to a final capture after the fresh cloud refresh.');
  }

  if (!windowOk(manilaNow())) throw new Error('SAFE STOP: cloud preflight finished outside the 11 PM operational reset window.');

  // The shared-cloud refresh and readiness preview above are the single final
  // pre-capture pass. Avoid a second refresh/preview: it only delays the clear
  // and can consume the reserved 30-minute reset window.
  if (skipLiveRefreshForVerifiedEod) {
    console.log('CLEAR PRIORITY: the paired Daily History + CFR capture already passed cloud read-back. Reusing it and skipping another refresh.');
  }

  // Follow the operator's requested sequence: open Actual Scanned by Riders,
  // allow its cloud-backed table to settle for 30 seconds, then open EOD Data.
  const actualScannedNav=page.locator('button[data-page="actualScannedByRiders"]');
  await withHardDeadline(actualScannedNav.click(), "open Actual Scanned by Riders");
  await waitForPageCondition(() => {
    const node=document.getElementById("actualScannedByRiders");
    return !!(node && node.classList.contains("active") &&
      document.getElementById("pageTitle")?.textContent.trim()==="Actual Scanned by Riders");
  }, 30000, "Actual Scanned by Riders page to open");
  console.log("Actual Scanned by Riders opened; waiting 30 seconds for its data to settle.");
  await withHardDeadline(sleep(30000), "Actual Scanned by Riders 30-second wait");

  // Open EOD Data and allow its menu/table to load for 30 seconds before Capture Now.
  const eodNav=page.locator('button[data-page="dailyHistory"]');
  await withHardDeadline(eodNav.click(), "open EOD Data menu");
  await waitForPageCondition(() => {
    const pageNode=document.getElementById("dailyHistory");
    const host=document.getElementById("dailyHistoryDashboard");
    return !!(pageNode && pageNode.classList.contains("active") && host &&
      !host.querySelector(".dh2-skel") && document.getElementById("pageTitle")?.textContent.trim()==="EOD Data");
  }, 60000, "EOD Data menu to open and render");
  console.log("EOD Data menu opened; waiting 30 seconds before Capture Now.");
  await withHardDeadline(sleep(30000), "EOD Data 30-second wait");
  if(shouldCapture) {
    const readiness=await pageEvalBeforeCutoff(async date => {
      return await window.__badocCheckEodReadiness(date);
    }, operationalDate, "check EOD Data readiness");
    if(!readiness || readiness.complete!==true) {
      throw new Error("EOD readiness is incomplete after the required 30-second waits: "+JSON.stringify(readiness));
    }
    console.log("EOD Data sources passed readiness checks after the 30-second wait.");
  } else {
    console.log("EOD Data menu loaded; the existing cloud-verified EOD pair will be reused without rebuilding it from the new day.");
  }

  if (shouldCapture) {
    assertBeforeHardCutoff("Capture Now menu save");
    if (!clearStartWindowOpen(manilaNow())) {
      throw new Error("SAFE STOP: EOD capture cannot start at or after 1:30 AM Manila because the clear needs its reserved completion window.");
    }
    await pageEvalBeforeCutoff(date => {
      window.__BADOC_GITHUB_AUTOMATION_CAPTURE=true;
      window.__BADOC_GITHUB_AUTOMATION_EOD_DATE=date;
    }, operationalDate, "arm final EOD menu capture");
    console.log("Clicking EOD Data > Capture Now for "+operationalDate+".");
    await withHardDeadline(page.locator("#dailyHistoryCaptureBtn").click(), "click EOD Data Capture Now");
    await waitForPageCondition(() => document.body.innerText.includes("Review Capture Now"), 30000, "EOD Capture Now review dialog");
    await withHardDeadline(page.getByRole("button",{name:"Confirm Capture",exact:true}).click(), "confirm EOD Capture Now");
    await waitForPageCondition(() => document.body.innerText.includes("Capture Confirmed"), 120000, "EOD Capture Confirmed result");
    await withHardDeadline(page.getByRole("button",{name:"Close",exact:true}).last().click(), "close EOD capture confirmation");
    const saved=await pageEvalBeforeCutoff(async date => {
      const status=await window.__badocEodStatus(date);
      if(!status || status.exists!==true || status.readinessVerified!==true || status.final!==true || !status.captureId) {
        throw new Error("Capture Now did not produce a final, verified Daily History + CFR pair for "+date+".");
      }
      return {date:date,captureId:status.captureId,final:status.final,verified:status.readinessVerified};
    }, operationalDate, "verify final EOD menu capture");
    console.log("Paired EOD capture verified through EOD Data > Capture Now: "+JSON.stringify(saved));
  } else {
    const kept=await pageEvalBeforeCutoff(async date => {
      const status=await window.__badocEodStatus(date);
      if(!status || status.exists!==true || status.readinessVerified!==true || !status.captureId) {
        throw new Error("Existing EOD pair is no longer verified for "+date+". Clear was blocked.");
      }
      return {date:date,captureId:status.captureId,final:!!status.final,verified:true};
    }, operationalDate, "reverify existing EOD pair");
    if (IS_SCHEDULED && !afterMidnightRecovery && !kept.final) {
      throw new Error("SAFE STOP: a normal 11 PM scheduled reset requires a FINAL EOD capture. The existing snapshot is provisional; operational data remains intact.");
    }
    console.log("Using existing verified EOD pair without recapturing: "+JSON.stringify(kept));
  }

  // Clear only after both cloud snapshots have been saved and read back through EOD Data > Capture Now.
  // Only after the EOD pair is verified, navigate to Settings and use its real Clear All Data button.
  assertBeforeHardCutoff("Settings Clear All Data start");
  if (!clearStartWindowOpen(manilaNow())) {
    throw new Error("SAFE STOP: Settings > Clear All Data must start before 1:30 AM Manila. EOD remains saved and operational data remains intact.");
  }
  await withHardDeadline(page.locator('button[data-page="settings"]').click(), "open Settings menu");
  await waitForPageCondition(() => {
    const pageNode=document.getElementById("settings");
    const button=document.getElementById("clearData");
    return !!(pageNode && pageNode.classList.contains("active") && button && !button.disabled);
  }, 30000, "Settings Clear All Data control");
  await pageEvalBeforeCutoff(() => { window.__BADOC_GITHUB_AUTOMATION_SETTINGS_CLEAR=true; }, undefined, "arm Settings daily clear");
  console.log("Clicking Settings > Maintenance & Reset > Clear All Data.");
  await withHardDeadline(page.locator("#clearData").click(), "click Settings Clear All Data");
  await waitForPageCondition(() => {
    const root=document.getElementById("badocOperationModal");
    return !!(root && !root.hidden && root.classList.contains("is-confirm") &&
      document.getElementById("badocOpTitle")?.textContent.trim()==="Confirm Clear All Data" &&
      document.getElementById("badocOpClose")?.textContent.trim()==="Clear All Data");
  }, 30000, "Settings Clear All Data confirmation");
  await withHardDeadline(page.locator("#badocOpClose").click(), "confirm Settings Clear All Data");
  const resetDeadlineMs=Math.max(1,HARD_CUTOFF_MS-Date.now());
  await waitForPageCondition(() => {
    const root=document.getElementById("badocOperationModal");
    const title=document.getElementById("badocOpTitle")?.textContent.trim()||"";
    return !!(root && !root.hidden && ((root.classList.contains("is-success") && title==="Clear All Data Successful") ||
      (root.classList.contains("is-error") && title==="Clear All Data Incomplete")));
  }, resetDeadlineMs, "Settings Clear All Data result before 2:00 AM Manila");
  const clearResult=await pageEvalBeforeCutoff(() => ({
    title:document.getElementById("badocOpTitle")?.textContent.trim()||"",
    message:document.getElementById("badocOpMessage")?.textContent||"",
    status:JSON.parse(localStorage.getItem("badoc_reset_status")||"null")
  }), undefined, "read Settings Clear All Data result");
  if(clearResult.title!=="Clear All Data Successful") {
    throw new Error("Settings Clear All Data did not complete: "+clearResult.title+" — "+clearResult.message);
  }
  const finalCheck=await pageEvalBeforeCutoff(async resetDay => {
    const cfg=window.BADOC_SHARED_CONFIG||{};
    if(!cfg.url||!cfg.key)throw new Error("Shared cloud configuration is incomplete after clear.");
    const client=window.BadocCloud.createClient(cfg.url,cfg.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const response=await client.storage.from("exported-files").download("current/.badoc-daily-reset.json");
    if(response.error)throw new Error("Could not read the shared daily reset marker: "+(response.error.message||"cloud read failed"));
    const marker=JSON.parse(await response.data.text());
    const local=JSON.parse(localStorage.getItem("badoc_reset_status")||"null");
    if(String(marker?.date||"")!==resetDay || !local || local.date!==resetDay || local.state!=="done") {
      throw new Error("Settings clear did not commit and verify the daily reset marker for "+resetDay+".");
    }
    return {resetDay:resetDay,sharedMarkerVerified:true,localStatus:local.state,method:local.method||"settings-clear-all-data"};
  }, resetDate, "verify Settings clear completion marker");
  console.log("Settings > Clear All Data completed and the reset marker was verified: "+JSON.stringify(finalCheck));
  console.log("Daily History, CFR summary, Pickup Point names, operational data, and CFR1 reset completed for "+resetDate+".");
} catch (error) {
  console.error('GitHub-only automation stopped safely: ' + (error && (error.stack || error)));
  process.exitCode = 1;
} finally {
  await browser.close().catch(() => {});
}
