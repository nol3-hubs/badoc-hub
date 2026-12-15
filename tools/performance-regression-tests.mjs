import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=path=>readFileSync(resolve(root,path),'utf8');

test('Parcel batch local persistence stores source rows only and rebuilds runtime classifications',()=>{
  const core=read('js/120-app-core.js');
  const helperStart=core.indexOf('function parcelBatchForStorage(batch){');
  const helperEnd=core.indexOf('\\nasync function loadBatches(){',helperStart);
  assert.notEqual(helperStart,-1,'parcel storage helper exists');
  assert.notEqual(helperEnd,-1,'parcel storage helper boundary exists');

  const sandbox={
    classify:rows=>({
      valid:rows.filter(row=>row.route==='valid').map(row=>({...row,_area:'Badoc'})),
      mis:rows.filter(row=>row.route==='mis').map(row=>({...row,_area:'Misrouted'}))
    })
  };
  vm.createContext(sandbox);
  vm.runInContext(core.slice(helperStart,helperEnd),sandbox);

  const rows=[
    {'SLS Tracking Number':'SPX-001',route:'valid',_badoc_sourceUploadedAt:1760000000000,_badoc_sourceBatchId:'batch-a',extra:'kept'},
    {'SLS Tracking Number':'SPX-002',route:'mis',_badoc_sourceUploadedAt:1760000000000,_badoc_sourceBatchId:'batch-a',extra:'also kept'},
    {'SLS Tracking Number':'SPX-003',route:'outside',_badoc_sourceUploadedAt:1760000000000,_badoc_sourceBatchId:'batch-a',extra:'untouched'}
  ];
  const original={name:'parcel.csv',time:1760000000000,rows,duplicates:1,valid:[{old:'derived'}],mis:[{old:'derived'}]};
  const compact=JSON.parse(JSON.stringify(sandbox.parcelBatchForStorage(original)));
  assert.deepEqual(Object.keys(compact).sort(),['name','rows','time']);
  assert.deepEqual(compact.rows,rows,'every original source field is preserved');

  const hydrated=JSON.parse(JSON.stringify(sandbox.hydrateParcelBatch(compact)));
  assert.deepEqual(hydrated.rows,rows,'rehydration does not alter source rows');
  assert.deepEqual(hydrated.valid,[{...rows[0],_area:'Badoc'}]);
  assert.deepEqual(hydrated.mis,[{...rows[1],_area:'Misrouted'}]);

  const oldBytes=Buffer.byteLength(JSON.stringify({...original,valid:sandbox.classify(rows).valid,mis:sandbox.classify(rows).mis}));
  const newBytes=Buffer.byteLength(JSON.stringify(compact));
  assert.ok(newBytes<oldBytes,'removing persisted derived arrays reduces stored JSON size');

  const loadStart=core.indexOf('async function loadBatches(){');
  const saveStart=core.indexOf('async function saveBatches(){',loadStart);
  const saveEnd=core.indexOf('\\nwindow.__badocExportLocalParcelBackup',saveStart);
  assert.ok(loadStart!==-1&&saveStart>loadStart&&saveEnd>saveStart,'load and save routines exist');
  const loadCode=core.slice(loadStart,saveStart);
  const saveCode=core.slice(saveStart,saveEnd);
  assert.match(loadCode,/storedBatches\.map\(hydrateParcelBatch\)/);
  assert.match(loadCode,/needsCompactMigration/);
  assert.match(loadCode,/await saveBatches\(\)/);
  assert.match(saveCode,/parcelBatchForStorage\(b\)/);
  assert.doesNotMatch(saveCode,/valid:b\.valid|mis:b\.mis/);
});


test('Actual Scanned defers the large table render until its page is active',()=>{
  const actual=read('actual-scanned.js');
  const history=read('js/580-actual-scanned-onhold-history.js');
  const core=read('js/120-app-core.js');
  const eod=read('js/410-cloud-daily-history.js');

  assert.match(actual,/if\(!root\|\|!root\.classList\.contains\("active"\)\)return;/);
  assert.match(history,/if\(!actualPage\|\|!actualPage\.classList\.contains\("active"\)\)return;/);
  assert.match(core,/if\(p==="actualScannedByRiders"\)window\.__badocRenderActualScannedByRiders\?\.\(\)/);
  // EOD still reads the data contract directly; it does not need the hidden table rendered.
  assert.match(actual,/window\.__badocGetActualScannedByRidersData=function\(\)\{return build\(\)\}/);
  assert.match(eod,/window\.__badocGetActualScannedByRidersData/);
});

test('Dashboard KPI and EOD displays avoid high-frequency redundant polling and DOM writes',()=>{
  const kpi=read('js/270-kpi-tone-sync.js');
  const eod=read('js/540-eod-summary-sync.js');

  assert.match(kpi,/addEventListener\("badoc-kpi-data-ready",updateDashboardKpiSummary\)/);
  assert.doesNotMatch(kpi,/__badocEvery\(updateDashboardKpiSummary,5000\)|setInterval\(updateDashboardKpiSummary,5000\)/);
  assert.match(eod,/__badocEvery\(sync,30000\)/);
  assert.match(eod,/if\(e&&e\.textContent!==next\)e\.textContent=next/);
});


test('Parcel Count avoids duplicate calculations and defers hidden large tables',()=>{
  const core=read('js/120-app-core.js');
  const filterCounts=core.match(/function refreshRecordFilterCounts\(\)\{[\s\S]*?\n\}/)?.[0]||'';
  const renderRecords=core.match(/function renderRecords\([\s\S]*?\n\}/)?.[0]||'';
  const renderRecordPage=core.match(/function renderRecordPage\(\)\{[\s\S]*?\n\}/)?.[0]||'';
  const renderMis=core.match(/function renderMis\(\)\{[\s\S]*?\n\}/)?.[0]||'';
  const dashboardFilters=core.match(/function updateDashboardFromParcelFilters\([\s\S]*?\n\}/)?.[0]||'';
  const mainRender=core.match(/function render\(\)\{[\s\S]*?\n\}/)?.[0]||'';
  const showPage=core.match(/function showPage\(p\)\{[\s\S]*?\n\}/)?.[0]||'';
  assert.match(filterCounts,/for\(const r of rows\)/);
  assert.doesNotMatch(filterCounts,/recordMatches\(rows,q,filters/);
  assert.match(dashboardFilters,/incomingOverride/);
  assert.match(renderRecords,/updateDashboardFromParcelFilters\(incomingOverride\)/);
  assert.match(mainRender,/renderRecords\(false,incoming\)/);
  assert.doesNotMatch(mainRender,/renderTownGrid\("badocGrid"/);
  assert.doesNotMatch(mainRender,/renderTownGrid\("piniliGrid"/);
  assert.match(renderRecords,/recordsPage&&!recordsPage\.classList\.contains\("active"\)/);
  assert.match(renderRecordPage,/recordsPage&&!recordsPage\.classList\.contains\("active"\)/);
  assert.match(renderMis,/page&&!page\.classList\.contains\("active"\)/);
  assert.match(showPage,/p==="records"&&window\.__badocRecordTableRenderDirty/);
  assert.match(showPage,/p==="misrouted"&&window\.__badocMisTableRenderDirty/);
});


test('Actual Scanned uses one cached parcel build and indexed repeated lookups',()=>{
  const actual=read('actual-scanned.js');
  const history=read('js/580-actual-scanned-onhold-history.js');

  assert.match(actual,/const ROW_HEADER_INDEX_CACHE=new WeakMap\(\)/);
  assert.match(actual,/window\.__badocActualScannedLastBuiltData=data/);
  assert.match(actual,/window\.__badocActualScannedHistoryOwnsRender===true/);
  assert.match(history,/function ensureHistoryTrackingIndex\(\)/);
  assert.match(history,/function ensureAssignedLedgerIndex\(\)/);
  assert.match(history,/function ensureRiderRosterIndex\(\)/);
  assert.match(history,/requestAnimationFrame\(\(\)=>/);
  assert.match(history,/const data = applyHistory\(snapshot\)/);
  assert.doesNotMatch(history,/return \[\.\.\.historyByKey\.values\(\)\][\s\S]{0,120}\.filter\(record => key\(record\.tn\) === tnKey\)/);
});


test('PWA service-worker updates do not force a second dashboard reload',()=>{
  const pwa=read('js/230-pwa-register.js');
  const sw=read('sw.js');

  assert.match(pwa,/navigator\.serviceWorker\.register\("\.\/sw\.js"/);
  assert.match(pwa,/reg\.update\(\)/);
  assert.doesNotMatch(pwa,/addEventListener\(["']controllerchange/);
  assert.doesNotMatch(pwa,/window\.location\.reload\(/);
  assert.match(sw,/self\.skipWaiting\(\)/);
  assert.match(sw,/self\.clients\.claim\(\)/);
  assert.equal((pwa.match(/startSharedFilterSync,\s*1200/g)||[]).length,1);
});


test('Assigned Today is the single SPX export source for all assigned delivery statuses',()=>{
  const sync=read('js/480-sync-all.js');
  const background=read('extension/background.js');
  const core=read('js/120-app-core.js');
  const html=read('index.html');
  const schedule=sync.slice(sync.indexOf('const STEPS='),sync.indexOf('const ICON='));

  assert.match(schedule,/\{id:"assignedToday",label:"Assigned Today",run:assignedTodayStep\(\)\}/);
  assert.doesNotMatch(schedule,/id:"delivery"|Delivering \/ Delivered \/ OnHold/);
  assert.match(background,/const forward = await runAssignedTodayExportSource/);
  assert.match(background,/const returned = await runAssignedTodayExportSource/);
  assert.match(background,/collectOnholdRows\(forward\);[\s\S]*?collectOnholdRows\(returned\)/);
  assert.match(background,/excludedStatuses: \["all exported statuses"\]/);
  assert.match(core,/window\.__badocCloudSaveOnholdToday\(merged/);
  assert.match(sync,/const assignedTodayPromise=runStep\(2,states,last\)/);
  assert.match(html,/0 \/ 5 complete/);
});


test('Forward Order POST exports use the authenticated SPX page fetch layer',()=>{
  const background=read('extension/background.js');
  const manifest=JSON.parse(read('extension/manifest.json'));
  const helper=background.match(/async function fetchSpxRequestFromAuthenticatedPage\([\s\S]*?\n\}/)?.[0]||'';
  const assigned=background.match(/async function runAssignedTodayExportSource\([\s\S]*?\n\}/)?.[0]||'';
  const delivery=background.match(/async function submitParcelDeliveryExport\([\s\S]*?\n\}/)?.[0]||'';

  assert.equal(manifest.version,'1.7.5');
  assert.match(helper,/chrome\.scripting\.executeScript/);
  assert.match(helper,/world: "MAIN"/);
  assert.match(helper,/window\.fetch\(path/);
  assert.match(helper,/credentials: "include"/);
  assert.match(assigned,/fetchSpxRequestFromAuthenticatedPage\(SPX_ORIGIN \+ endpoint/);
  assert.match(delivery,/fetchSpxRequestFromAuthenticatedPage\(/);
  assert.doesNotMatch(assigned,/extensionFetchText\(SPX_ORIGIN \+ endpoint/);
});


test('First Mile export and direct file mode use the signed-in SPX page session',()=>{
  const background=read('extension/background.js');
  const manifest=JSON.parse(read('extension/manifest.json'));
  const helper=background.match(/async function fetchSpxBufferFromAuthenticatedPage\([\s\S]*?\n\}/)?.[0]||'';
  const firstMile=background.match(/async function runFirstMileExportJob\(job\)\s*\{[\s\S]*?\n\}/)?.[0]||'';

  assert.equal(manifest.version,'1.7.5');
  assert.match(helper,/chrome\.scripting\.executeScript/);
  assert.match(helper,/world: "MAIN"/);
  assert.match(helper,/window\.fetch\(path/);
  assert.match(helper,/credentials: "include"/);
  assert.match(helper,/response\.arrayBuffer\(\)/);
  assert.match(firstMile,/fetchSpxBufferFromAuthenticatedPage\(/);
  assert.match(firstMile,/Accept: "\*\/\*"/);
  assert.doesNotMatch(firstMile,/extensionFetchBuffer\(url/);
});


test('Sync All collapses progress details only after all five steps succeed',()=>{
  const sync=read('js/480-sync-all.js');
  const css=read('css/app.css');

  assert.match(sync,/if\(syncPanel\)syncPanel\.classList\.remove\("syncall-success-collapsed"\)/);
  assert.match(sync,/const success=!cancelled&&nFail===0&&nSkip===0/);
  assert.match(sync,/completedPanel\.classList\.toggle\("syncall-success-collapsed",success\)/);
  assert.match(css,/#homeDashboard #syncAll\.syncall-success-collapsed > \.syncall-progress/);
  assert.match(css,/#homeDashboard #syncAll\.syncall-success-collapsed > \.syncall-steps/);
});

test('Sidebar scrollbar appears only during active scrolling and hides after idle',()=>{
  const sidebar=read('js/420-sidebar-collapse-button.js');
  const css=read('css/app.css');

  assert.match(sidebar,/side\.addEventListener\('scroll',showScrollbarWhileScrolling/);
  assert.match(sidebar,/side\.classList\.add\('is-scrolling'\)/);
  assert.match(sidebar,/setTimeout\(\(\)=>\{/);
  assert.match(sidebar,/side\.classList\.remove\('is-scrolling'\)/);
  assert.match(css,/\.side\{\s*scrollbar-width:thin!important;\s*scrollbar-color:transparent transparent!important/);
  assert.match(css,/\.side\.is-scrolling\{\s*scrollbar-color:rgba\(77,163,255,\.72\) transparent!important/);
  assert.match(css,/\.side\.is-scrolling::-webkit-scrollbar-thumb/);
  assert.match(css,/\.side::-webkit-scrollbar-button[\s\S]*?display:none!important/);
});


test('Sidebar scrollport is viewport-bounded and has no bottom arrow controls',()=>{
  const css=read('css/app.css');
  const boundedHeightRule=css.match(/\/\* The fixed sidebar must match the viewport[\s\S]*?\/\* ===== light-mode-control-contrast-fix-v1/);
  assert.ok(boundedHeightRule);
  assert.doesNotMatch(boundedHeightRule[0],/125vh/);
  assert.match(boundedHeightRule[0],/top:0!important/);
  assert.match(boundedHeightRule[0],/bottom:0!important/);
  assert.match(boundedHeightRule[0],/height:auto!important/);
  assert.match(css,/\.side::-webkit-scrollbar-button[\s\S]*?display:none!important/);
  assert.match(css,/scrollbar-gutter:stable!important/);
  assert.match(css,/overscroll-behavior-y:contain!important/);
});

test('Instructions navigation page and styles are removed',()=>{
  const html=read('index.html');
  const core=read('js/120-app-core.js');
  const css=read('css/app.css');

  assert.doesNotMatch(html,/data-page="instructions"/);
  assert.doesNotMatch(html,/<section id="instructions"/);
  assert.doesNotMatch(html,/instructionsContent/);
  assert.doesNotMatch(core,/instructions:"Instructions"/);
  assert.doesNotMatch(core,/instructionsContent/);
  assert.doesNotMatch(css,/#instructions(?:\.page|\s)/);
});
