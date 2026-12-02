import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=path=>readFileSync(resolve(root,path),'utf8');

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
