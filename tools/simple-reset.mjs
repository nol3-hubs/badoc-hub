// TEST MODE (no data checks). "save" stores the EOD records.
// "save-clear" saves, then clears. If the save worked, it clears right away.
// If the save failed, it clears anyway at 1:00 AM Manila, with a 2:00 AM stop.
import { chromium } from 'playwright';

const MODE = process.env.MODE;
const APP_URL = process.env.APP_URL;
const manila = () => new Date(Date.now() + 8 * 3600e3).toISOString();
if (!['save', 'save-clear'].includes(MODE)) throw new Error('MODE must be save or save-clear.');

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.on('console', m => { if (['warning', 'error'].includes(m.type())) console.log('[app]', m.text().slice(0, 300)); });
await page.addInitScript(() => { window.__BADOC_GITHUB_AUTOMATION_HOLD_RESET = true; });
await page.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(30000);

const date = manila().slice(0, 10);
// A save that fails or hangs (10 minutes) is reported, but does not stop the clear.
let saveTimer;
const saving = page.evaluate(async date => {
  window.__BADOC_SKIP_EOD_CHECKS = true;
  await window.__badocSharedPullNow();
  await new Promise(r => setTimeout(r, 30000));
  const capture = await window.__badocCaptureDailyEod('manual', date);
  // Read both records back from the cloud before anything is cleared.
  const history = (await window.__badocLoadDailyHistorySnapshot(date));
  const cfr = await window.__badocLoadCfrSummary(date);
  return {
    confirmed: !!capture.captureId && history?.captureId === capture.captureId && cfr?.captureId === capture.captureId,
    totalVolume: Number(history?.metrics?.totalVolume) || 0
  };
}, date);
try {
  const saved = await Promise.race([saving, new Promise((_, reject) => {
    saveTimer = setTimeout(() => reject(new Error('Save timed out.')), 600000);
  })]);
  console.log('Save check for ' + date + ': ' + JSON.stringify(saved));
  if (!saved.confirmed) throw new Error('Save not confirmed.');
} catch (error) {
  console.log('SAVE FAILED for ' + date + ': ' + error.message);
  process.exitCode = 1;   // the run shows red
} finally {
  clearTimeout(saveTimer);
}

let clearNow = MODE === 'save-clear';
if (clearNow && process.exitCode === 1) {
  const now = manila();
  const hour = Number(now.slice(11, 13));
  // 1 AM of the night that is in progress: tomorrow if it is still evening.
  const day = hour >= 22 ? new Date(Date.parse(now) + 86400e3).toISOString() : now;
  const startAt = Date.parse(day.slice(0, 10) + 'T01:00:00+08:00');
  const stopAt = startAt + 3600e3;
  const wait = startAt - Date.now();
  if (wait > 3 * 3600e3 || Date.now() >= stopAt) {
    console.log('Save failed outside the 10 PM to 2 AM window. Nothing was cleared.');
    clearNow = false;
  } else {
    console.log('Save failed. Clearing at 1:00 AM Manila.');
    await new Promise(r => setTimeout(r, Math.max(0, wait)));
    setTimeout(() => { console.error('2:00 AM full stop.'); process.exit(1); }, stopAt - Date.now());
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(30000);
  }
}

if (clearNow) {
  await page.locator('button[data-page="settings"]').click();
  await page.locator('#clearData').click();
  await page.locator('#badocOpClose', { hasText: 'Clear All Data' }).click({ timeout: 30000 });
  // Do not use waitForFunction here: the site's Content Security Policy blocks it.
  await page.locator('#badocOpTitle', { hasText: /Clear All Data (Successful|Incomplete)/ }).waitFor({ timeout: 300000 });
  await page.waitForTimeout(30000);   // let queued cloud writes finish before closing
  const title = await page.locator('#badocOpTitle').textContent();
  console.log(title);
  if (!title.includes('Successful')) process.exitCode = 1;
}
await browser.close();
process.exit(process.exitCode || 0);
