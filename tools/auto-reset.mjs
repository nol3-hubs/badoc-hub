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

const startedAt = manilaNow();
// Manual preflight checks today's data; scheduled recovery after midnight captures yesterday's operations.
const operationalDate = IS_RECOVER
  ? addDays(startedAt.date, -1)
  : IS_SCHEDULED
    ? (startedAt.hour < 2 ? addDays(startedAt.date, -1) : startedAt.date)
    : startedAt.date;
const resetDate = addDays(operationalDate, 1);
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
  if(EVENT==="schedule"&&startedAt.date===operationalDate&&startedAt.hour>=20&&startedAt.hour<23){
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

// Use CSP-compatible polling instead of Playwright's page.waitForFunction.
async function waitForPageCondition(predicate, timeout, description, arg) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.evaluate(predicate, arg)) return true;
    await sleep(POLL_MS);
  }
  throw new Error('Timed out waiting for ' + description + '.');
}

page.on('console', msg => {
  if (msg.type() === 'warning' || msg.type() === 'error') console.log('[app]', msg.text().slice(0, 300));
});
page.on('pageerror', error => console.log('[pageerror]', error.message));

try {
  // Hold the dashboard's own reset timer until this job explicitly releases it.
  await page.addInitScript(() => { window.__BADOC_GITHUB_AUTOMATION_HOLD_RESET = true; });
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });

  await waitForPageCondition(() =>
    typeof window.__badocSharedPullNow === 'function' &&
    typeof window.__badocCaptureDailyHistory === 'function' &&
    typeof window.__badocPreviewDailyCapture === 'function' &&
    typeof window.__badocCaptureCfrSummary === 'function' &&
    typeof window.__badocCheckEodReadiness === 'function' &&
    typeof window.__badocRunDailyReset === 'function' &&
    !!window.BadocCloud,
    60000, 'Badoc Hub automation functions'
  );

  const markerDate = await page.evaluate(async () => {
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
    ? await page.evaluate(async date => {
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
  const waitForEodSourceChecks = async timeout => waitForPageCondition(() => {
    const shared = window.__badocEodSharedCloudSources || {};
    return shared.parcelCount?.checked === true && shared.assignedToday?.checked === true &&
      window.__badocRidersDataCloudLoaded === true &&
      window.__badocActualScannedOnholdHistoryReadiness?.checked === true;
  }, timeout, 'Parcel Count, Assigned Today, Riders Data, and OnHold history source checks');

  if (!skipLiveRefreshForVerifiedEod) {
    console.log('Refreshing data already saved in the shared cloud. This does not import fresh SPX data.');
    await page.evaluate(async () => { await window.__badocSharedPullNow(); });
    await waitForParcelData(90000);
    await waitForPageCondition(() => !!window.__badocCfr1Details, 60000, 'CFR1 details');
    await waitForEodSourceChecks(60000);

    // Current Badoc Hub EOD data is built from the Daily History preview/capture APIs.
    const firstPreview = await page.evaluate(async date => {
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
    const firstStats = await page.evaluate(() => ({
      valid: Array.isArray(current && current.valid) ? current.valid.length : 0,
      misrouted: Array.isArray(current && current.mis) ? current.mis.length : 0,
      batches: Array.isArray(batches) ? batches.length : 0
    }));
    console.log('Initial shared-cloud preflight passed: ' + JSON.stringify(firstStats));
    console.log('Initial Daily History preview passed: ' + JSON.stringify(firstPreview));
  }

  const verificationDate = (IS_SCHEDULED || IS_RECOVER) ? operationalDate : addDays(startedAt.date, -1);
  const previousEod = await page.evaluate(async date => {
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
  const eodState = await page.evaluate(async date => {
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
  // Normal run: capture a fresh FINAL snapshot unless one already exists (retry after a partial
  // failure) or the marker is stale (live data may mix days). Recovery: keep any existing
  // snapshot, and only capture from live data when none exists.
  // At 11 PM, refresh a provisional snapshot into a FINAL capture. After
  // midnight, keep an already readiness-verified provisional snapshot instead
  // of rebuilding the prior day from the new day's live CFR1 ledger.
  const afterMidnightRecovery = startedAt.hour < 2;
  const shouldCapture = IS_RECOVER ? !existingEod
    : (!markerIsStale && (afterMidnightRecovery ? !existingEod : !existingFinal));
  if (markerIsStale && !existingEod && !IS_RECOVER) {
    throw new Error(
      'SAFE SKIP: reset marker is ' + (markerDate || 'missing') + ' instead of ' + operationalDate +
      ', and there is no verified Daily History + CFR snapshot for that date. ' +
      'Current shared uploads were preserved; do not overwrite or reset until the historical data is reviewed. ' +
      'If you have checked the numbers, run this workflow manually with mode=recover-reset and confirm=RESET.'
    );
  }
  if (markerIsStale && existingEod) {
    console.log('RECOVERY: date-specific Daily History and CFR snapshots are already verified for ' + operationalDate +
      '; preserve those snapshots and continue to the guarded reset without recapturing mixed working data.');
  }

  if (!windowOk(manilaNow())) throw new Error('SAFE STOP: cloud preflight finished outside the 11 PM operational reset window.');

  // The first successful scheduled run after 11:00 PM captures the latest
  // data already synchronized to shared cloud and then performs the guarded
  // operational clear immediately. No SPX import or scan is triggered.
  if (!skipLiveRefreshForVerifiedEod) {
    console.log('Performing the final 11 PM Manila cloud refresh and EOD capture.');
    if (!windowOk(manilaNow())) throw new Error('SAFE STOP: outside the 11 PM EOD window.');

    await page.evaluate(async () => { await window.__badocSharedPullNow(); });
    await waitForParcelData(60000);
    await waitForEodSourceChecks(60000);

    await waitForPageCondition(() => !!window.__badocCfr1Details, 30000, 'refreshed CFR1 details');

    // Rebuild the current EOD preview from live dashboard data before saving.
    const finalPreview = await page.evaluate(async date => {
      const preview = await window.__badocPreviewDailyCapture(date);
      if (!preview || preview.date !== date) throw new Error('Final Daily History preview returned an invalid date.');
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
    const finalStats = await page.evaluate(() => ({
      valid: Array.isArray(current && current.valid) ? current.valid.length : 0,
      misrouted: Array.isArray(current && current.mis) ? current.mis.length : 0,
      cfr1: Number(window.__badocCfr1Details && window.__badocCfr1Details.totalCount || 0)
    }));
    console.log('Final pre-capture refresh passed: ' + JSON.stringify(finalStats));
    console.log('Final Daily History preview passed: ' + JSON.stringify(finalPreview));
    if (!windowOk(manilaNow())) throw new Error('SAFE STOP: final cloud refresh completed outside the 11 PM operational reset window.');
  } else {
    console.log('CLEAR PRIORITY: no new capture is required; the date-specific Daily History and CFR summary have already passed cloud read-back and readiness verification.');
  }

  if (shouldCapture) {
    console.log('Saving Daily History for ' + operationalDate + '.');
    const snapshot = await page.evaluate(async ({ date, reason }) => {
      const saved = await window.__badocCaptureDailyHistory(reason, date);
      const verify = await window.__badocLoadDailyHistorySnapshot(date);
      if (!verify || verify.date !== date || !verify.metrics) throw new Error('Daily History verification failed.');
      return { date: saved.date, verified: true };
    }, { date: operationalDate, reason: IS_RECOVER ? 'pre-reset-recovery' : 'github-cloud-automation' });
    console.log('Daily History verified: ' + JSON.stringify(snapshot));

    const cfr = await page.evaluate(async date => {
      if (typeof window.__badocCaptureCfrSummary !== 'function') throw new Error('CFR summary function is unavailable.');
      const saved = await window.__badocCaptureCfrSummary(date);
      const verify = await window.__badocLoadCfrSummary(date);
      if (!saved || saved.date !== date || !verify || verify.date !== date) throw new Error('CFR summary verification failed.');
      return { date: saved.date, saved: true };
    }, operationalDate);
    console.log('CFR summary saved: ' + JSON.stringify(cfr));
  } else {
    console.log('EOD kept: existing Daily History and CFR snapshots for ' + operationalDate + ' (' + JSON.stringify(eodState) + ') are not overwritten with live data that may be mixed or already partly cleared.');
  }

  // CFR1 is included in the verified cloud Daily History and CFR summary.
  // The current workflow does not require a separate Google Sheets export.

  // Clear only after both cloud snapshots have been saved and read back.
  // At 11 PM the reset targets tomorrow's operational start date; a delayed
  // recovery after midnight uses that same target date.
  const beforeReset = manilaNow();
  const resetTimeOk = clearStartWindowOpen(beforeReset);
  if (!resetTimeOk) {
    throw new Error('SAFE STOP: final operational clear must start before 1:30 AM Manila so the clear has 30 minutes to finish before the 2:00 AM hard stop. EOD files remain saved and operational sources remain preserved.');
  }
  const resetDeadlineMs = Math.max(1000,Date.parse(resetDate+'T02:00:00+08:00')-Date.now());
  await page.evaluate(forced => {
    window.__BADOC_GITHUB_AUTOMATION_HOLD_RESET = false;
    const entry = forced ? window.__badocRunDailyResetForced : window.__badocRunDailyReset;
    if (typeof entry !== 'function') throw new Error('Guarded reset entry point is unavailable.');
    entry();
  }, IS_RECOVER);

  await waitForPageCondition(date => {
    try {
      const status = JSON.parse(localStorage.getItem('badoc_reset_status') || 'null');
      return status && status.date === date && (status.state === 'done' || status.state === 'already-done');
    } catch (_) { return false; }
  }, resetDeadlineMs, 'daily reset completion before 2:00 AM Manila', resetDate);
  console.log('Daily History, CFR summary, and guarded operational reset completed for ' + resetDate + '.');
} catch (error) {
  console.error('GitHub-only automation stopped safely: ' + (error && (error.stack || error)));
  process.exitCode = 1;
} finally {
  await browser.close().catch(() => {});
}
