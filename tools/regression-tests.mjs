#!/usr/bin/env node
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const core=readFileSync(resolve(root,'js/120-app-core.js'),'utf8');

const indexHtml=readFileSync(resolve(root,'index.html'),'utf8');
const settingsCenter=readFileSync(resolve(root,'js/570-settings-center.js'),'utf8');
const operationModal=readFileSync(resolve(root,'js/470-operation-modal-controller.js'),'utf8');
const cloudAdapter=readFileSync(resolve(root,'js/050-cloud-adapter.js'),'utf8');
const cloudSync=readFileSync(resolve(root,'js/210-shared-cloud-sync.js'),'utf8');
const reportsRuntime=readFileSync(resolve(root,'js/090-reports-tabs.js'),'utf8');

const operationRuntime=readFileSync(resolve(root,'js/240-operation-runtime.js'),'utf8');
test('latest inbound SPX snapshot stays separate from merged Parcel Count history',()=>{
  assert.ok(operationRuntime.includes('const forecastSourceRows=Array.isArray(window.__badocVolumeForecastSourceRows)'));
  assert.ok(operationRuntime.includes('forecastSourceRows.forEach(r=>{'));
  assert.ok(operationRuntime.includes('window.__badocSetVolumeForecastSourceRows=function(rows,meta={})'));
  assert.ok(cloudSync.includes('const forecastSource=Array.isArray(newPayload.volumeForecastRows)?newPayload:oldPayload;'));
  assert.ok(cloudSync.includes('parcelPayload.volumeForecastRows=stampedRows;'));
  assert.ok(cloudSync.includes('window.__badocSetVolumeForecastSourceRows?.(volumeForecastRows'));
  assert.ok(cloudSync.includes('window.__badocClearVolumeForecastSourceRows?.();'));
  assert.ok(cloudSync.includes('function queueParcelCloudWrite(text,fileName,source="")'));
  assert.ok(cloudSync.includes('queueParcelCloudWrite(item.text,item.fileName,item.source)'));
  assert.ok(cloudSync.includes('return queueParcelCloudWrite(text,fileName,source)'));
  assert.ok(core.includes('window.__badocSetVolumeForecastSourceRows?.(latestInboundRows'));
});

test('Finance summaries aggregate unremitted driver balances and current Delivering parcels',()=>{
  const start=reportsRuntime.indexOf("function financeSummaryNormalize(value){");
  const end=reportsRuntime.indexOf("async function refreshFinanceSummaryPanels()",start);
  assert.ok(start>=0&&end>start,"Finance summary helper functions exist");
  const helpers=reportsRuntime.slice(start,end);
  const context={};
  vm.createContext(context);
  vm.runInContext(helpers+[
    "globalThis.buildUnremitted=financeSummaryBuildUnremittedRows;",
    "globalThis.buildDelivering=financeSummaryBuildDeliveringRows;"
  ].join("\n"),context);

  const unremitted=context.buildUnremitted([
    {"Driver ID":"100","Driver Name":"Rider A","Collection Status":"Pending Collected","COD Pending Submission":"120.50"},
    {"Driver ID":"100","Driver Name":"Rider A","Collection Status":"Partially Collected","COD Pending Submission":"79.50"},
    {"Driver ID":"200","Driver Name":"Rider B","Collection Status":"Fully Collected","COD Pending Submission":"500.00"},
    {"Driver ID":"300","Driver Name":"Rider C","Collection Status":"Pending Collected","COD Pending Submission":"0"}
  ]);
  assert.equal(unremitted.length,1,"Only positive pending submission amounts in the two requested statuses are included");
  assert.equal(unremitted[0].driverName,"Rider A");
  assert.equal(unremitted[0].amount,200,"Rows for the same driver are combined");

  const delivering=context.buildDelivering([
    {"Parcel Status To":"DELIVERING","Driver ID":"100","Driver Name":"Rider A","COD Amount":"100"},
    {"Parcel Status To":"","Status":"DELIVERING","Driver ID":"100","Driver Name":"","Rider Name":"Rider A","COD Amount":"250"},
    {"Parcel Status To":"DELIVERED","Driver Name":"Rider B","COD Amount":"500"}
  ]);
  assert.equal(delivering.length,1,"Only Planning Board Delivering rows are included");
  assert.equal(delivering[0].riderName,"Rider A","Empty primary fields fall back to populated aliases");
  assert.equal(delivering[0].parcels,2);
  assert.equal(delivering[0].amount,350,"COD Amount is summed across the rider's Delivering parcels");
});
test('Reports Finance shows only EOD, SPP, and SPM and defaults to the Manila date',()=>{
  assert.match(indexHtml,/data-report-tab="finance"/);
  assert.match(indexHtml,/data-report-panel="finance"/);
  assert.doesNotMatch(indexHtml,/financeSpxReportDate|COD Collection Summary|data-report-copy="finance-cod"/);
  assert.match(indexHtml,/Export raw SPX Finance reports\. Badoc Hub applies the Manila date and report-specific filters locally before copying/);
  for(const key of ['eod','spp','spm'])assert.match(indexHtml,new RegExp('data-report-copy="finance-spx-'+key+'"'));
  assert.match(indexHtml,/data-report-copy="finance-spx-eod">⧉ SPM/);
  assert.match(indexHtml,/data-report-copy="finance-spx-spm">⧉ EOD/);
  const financeButtonsHtml=indexHtml.slice(indexHtml.indexOf('data-report-panel="finance"'),indexHtml.indexOf('id="kpi"'));
  assert.ok(financeButtonsHtml.indexOf('data-report-copy="finance-spx-spm">⧉ EOD')<financeButtonsHtml.indexOf('data-report-copy="finance-spx-spp">⧉ SPP'));
  assert.ok(financeButtonsHtml.indexOf('data-report-copy="finance-spx-spp">⧉ SPP')<financeButtonsHtml.indexOf('data-report-copy="finance-spx-eod">⧉ SPM'));
  assert.match(indexHtml,/id="financeUnremittedBody"/);
  assert.match(indexHtml,/id="financeDeliveringBody"/);
  assert.ok(reportsRuntime.includes('sourceRows:reportKey==="spm"?rows:[]'));
  assert.ok(reportsRuntime.includes('"COD Pending Submission"'));
  assert.ok(reportsRuntime.includes('"PARTIALLYCOLLECTED"'));
  assert.ok(reportsRuntime.includes('getParcelCountRows()'));
  assert.ok(reportsRuntime.includes('"COD Amount"'));
  assert.ok(reportsRuntime.includes('badoc:parcel-data-updated'));

  assert.ok(reportsRuntime.includes('{eod:"SPM",spp:"SPP",spm:"EOD"}'));
  assert.ok(reportsRuntime.includes("window.__badocOperationModalDismiss?.();"));
  assert.ok(!reportsRuntime.includes('window.__badocOperationModalFinish?.("SPX "+label+" Copied","",[],"success");'));
  assert.doesNotMatch(reportsRuntime,/financeSpxReportDate|key==="finance-cod"/);
  assert.match(reportsRuntime,/assignmentTaskReportDate\(\)/);
});
const financeChrome=readFileSync(resolve(root,'extension/background.js'),'utf8');
const financeFirefox=readFileSync(resolve(root,'extension-firefox/background.js'),'utf8');
const financeChromeBridge=readFileSync(resolve(root,'extension/content.js'),'utf8');
const financeFirefoxBridge=readFileSync(resolve(root,'extension-firefox/content.js'),'utf8');
const financeChromeSpXContent=readFileSync(resolve(root,'extension/pod-checker/content.js'),'utf8');
const financeFirefoxSpXContent=readFileSync(resolve(root,'extension-firefox/pod-checker/content.js'),'utf8');
const chromeExtensionManifest=JSON.parse(readFileSync(resolve(root,'extension/manifest.json'),'utf8'));
const firefoxExtensionManifest=JSON.parse(readFileSync(resolve(root,'extension-firefox/manifest.json'),'utf8'));
const bridgeInstaller=readFileSync(resolve(root,'js/450-spx-bridge-installer.js'),'utf8');
const embeddedBridgeFilesSource=readFileSync(resolve(root,'js/bridge-files.js'),'utf8');
const embeddedBridgeFilesMatch=embeddedBridgeFilesSource.match(/^window\.BADOC_BRIDGE_FILES=(.*);\s*$/s);
assert.ok(embeddedBridgeFilesMatch,'embedded Chrome bridge files are generated');
const embeddedBridgeFiles=JSON.parse(embeddedBridgeFilesMatch[1]);
const embeddedFinanceBackground=Buffer.from(embeddedBridgeFiles['background.js']||'','base64').toString('utf8');
test('Extension status badge opens the update dialog by click or keyboard',()=>{
  assert.match(bridgeInstaller,/el\.setAttribute\("role","button"\)/);
  assert.match(bridgeInstaller,/el\.addEventListener\("click",\(\)=>\{if\(!isAndroid\)openBridgeInstaller\(\);\}\)/);
  assert.match(bridgeInstaller,/event\.key!=="Enter"&&event\.key!==" "/);
  assert.match(bridgeInstaller,/Click to open update options/);
});
test('Bridge installer remembers the selected folder and reloads Chrome plus the dashboard',()=>{
  assert.match(indexHtml,/id="badocSpxBridgeUpdateFolder"/);
  assert.match(bridgeInstaller,/badocSpxBridgeUpdateFolder.*addEventListener\("click",installBridgeDirectly\)/);
  assert.match(bridgeInstaller,/BADOC_BRIDGE_FOLDER_DB/);
  assert.match(bridgeInstaller,/indexedDB\.open/);
  assert.match(bridgeInstaller,/queryPermission/);
  assert.match(bridgeInstaller,/requestPermission/);
  assert.match(bridgeInstaller,/BADOC_RELOAD_EXTENSION/);
  assert.match(bridgeInstaller,/const reload=await requestBridgeExtensionReload\(\)/);
  const updateFunction=bridgeInstaller.slice(
    bridgeInstaller.indexOf("async function installBridgeDirectly()"),
    bridgeInstaller.indexOf("function buildBadocExtensionZipBytes()")
  );
  assert.doesNotMatch(updateFunction,/compareVersions\(installedPackageVersion,requiredPackageVersion\)<0/);
  assert.match(updateFunction,/const reload=await requestBridgeExtensionReload\(\)/);
  assert.match(bridgeInstaller,/automatic reload was not confirmed\. Opening Chrome Extensions as a fallback/);
  assert.match(bridgeInstaller,/Updated the existing Badoc Hub Extension folder to v/);
  assert.match(financeChromeBridge,/BADOC_RELOAD_EXTENSION/);
  assert.match(financeChrome,/chrome\.runtime\.reload\(\)/);
  assert.equal(chromeExtensionManifest.version,'3.3');
  assert.equal(embeddedFinanceBackground,financeChrome);
  assert.equal(Buffer.from(embeddedBridgeFiles['content.js'],'base64').toString('utf8'),financeChromeBridge);
});
test('All Finance exports always use today\'s Manila date',()=>{
  for(const source of [financeChrome,financeFirefox]){
    const start=source.indexOf("async function runFinanceSpxExportJob(job)");
    const end=source.indexOf("\nasync function ",start+20);
    const runner=source.slice(start,end>start?end:undefined);
    assert.ok(runner.includes("const date=phDateString();"));
    assert.ok(!runner.includes("job.selectedDate"));
    assert.ok(runner.includes("runFinanceSpxFeeListApiExport(job,spec,date,send)"));
    assert.ok(runner.includes("runFinanceSpxDriverAccountApiExport(job,spec,date,send)"));
  }
  const eod=financeChrome.slice(financeChrome.indexOf("async function runFinanceSpxDriverAccountApiExport"),financeChrome.indexOf("async function runFinanceSpxExportJob"));
  assert.ok(eod.includes("start_account_date:date,end_account_date:date"));
  const spp=financeChrome.slice(financeChrome.indexOf("async function runFinanceSpxFeeListApiExport"),financeChrome.indexOf("async function runFinanceSpxDriverAccountApiExport"));
  assert.ok(spp.includes("fetchFinanceSpxFeeListPage(range.date"));
  const spm=financeChrome.slice(financeChrome.indexOf("async function runFinanceSpxFeeTicketApiExport"),financeChrome.indexOf("async function downloadFinanceDriverAccountTaskFile"));
  assert.ok(spm.includes("const range = assignmentTaskDateRange(date)"));
  assert.ok(spm.includes("const startMs = range.startSec * 1000"));
  assert.ok(spm.includes("mtime: [startMs, endMs]"));
});
test('Bridge installer requires the current packaged Chrome and Firefox patch versions',()=>{
  assert.equal(chromeExtensionManifest.version,'3.3');
  assert.equal(firefoxExtensionManifest.version,'4.6');
  assert.match(bridgeInstaller,/REQUIRED_CHROME_VERSION="3\.3"/);
  assert.match(bridgeInstaller,/REQUIRED_FIREFOX_VERSION="69\.5\.48"/);
});
test('Messenger and SeaTalk copy reports use daily rider and dashboard EOD metrics',()=>{
  const start=reportsRuntime.indexOf("function reportLongManilaDate(date){");
  const end=reportsRuntime.indexOf("async function buildMessengerReport(date){",start);
  assert.ok(start>=0&&end>start,"Messenger and SeaTalk pure message formatters exist");
  const context={};vm.createContext(context);
  vm.runInContext(reportsRuntime.slice(start,end)+
    "\nthis.buildMessengerCopyText=buildMessengerCopyText;this.buildSeatalkCopyText=buildSeatalkCopyText;",context);
  const messengerRows=[
    {"RIDER NAME":"Rider Bravo","GRAND TOTAL":100,"Percentage":"99.07%","INVALID POOH":0},
    {"RIDER NAME":"Rider Alpha","GRAND TOTAL":100,"Percentage":"99.12%","INVALID POOH":3},
    {"RIDER NAME":"Rider Charlie","GRAND TOTAL":50,"Percentage":"91.00%","INVALID POOH":2},
    {"RIDER NAME":"No Dispatch","GRAND TOTAL":0,"Percentage":"100.00%","INVALID POOH":9}
  ];
  const messenger=context.buildMessengerCopyText(messengerRows,true);
  assert.match(messenger,/Good evening @all, these are today's top performers:/);
  assert.ok(messenger.indexOf("Rider Alpha- 99.12%")<messenger.indexOf("Rider Bravo- 99.07%"),"top two riders are sorted by success rate");
  assert.match(messenger,/Rider Alpha - 3/);
  assert.match(messenger,/Rider Charlie - 2/);
  assert.doesNotMatch(messenger,/No Dispatch/);
  assert.match(context.buildMessengerCopyText(messengerRows,false),/Invalid POOH data unavailable/);
  assert.match(context.buildMessengerCopyText(messengerRows.map(row=>({...row,"INVALID POOH":0})),true),/None recorded today\./);

  const seatalk=context.buildSeatalkCopyText("2026-12-18",{
    totalAssigned:2041,totalDelivered:1967,onHold:74,rts:37,redelivery:37,volumeForecast:2876
  });
  assert.equal(seatalk,[
    "BADOC HUB EOD: December 18, 2026","Greetings!","",
    "Success Rate: 96.37%","Total Assigned: 2041","Total Delivered: 1967",
    "On Hold: 74","RTS: 37","Redeliver: 37","Volume Forecast: 2876"
  ].join("\n"));
  assert.ok(reportsRuntime.includes("window.updateOperationProgress()"));
  assert.ok(reportsRuntime.includes("window.__badocBuildDashboardParcelDetails"));
  assert.ok(reportsRuntime.includes("applyPerformanceInvalidPoohSheet(result.rows,date)"));
  assert.match(reportsRuntime,/key==="messenger-report"/);
  assert.match(reportsRuntime,/key==="seatalk-report"/);
});

test('Finance uses native SPX Vue export and dashboard-side local filters',()=>{
  assert.match(indexHtml,/Badoc Hub applies the Manila date and report-specific filters locally/);
  assert.match(reportsRuntime,/function filterFinanceRowsLocally\(rows,reportKey,selectedDate\)/);
  assert.ok(reportsRuntime.includes("function financeEodCopyRows(rows,selectedDate)"));
  for(const header of ["Ticket no.","Num of orders","Total amount","Driver ID","Driver","Raised time","Updated time","Operator","Status","Bank Account","Station Name","Fee Type","Intended Date"])assert.ok(reportsRuntime.includes(header));
  assert.match(reportsRuntime,/aName\.localeCompare\(bName,undefined,\{numeric:true,sensitivity:"base"\}\)/);
  assert.ok(reportsRuntime.includes("function financeRowsForCopy(rawRows,reportKey,selectedDate)"));
  assert.ok(reportsRuntime.includes('if(reportKey==="spp"||reportKey==="spm"){'));
  assert.ok(reportsRuntime.includes("All downloaded SPX rows and original columns copied without local filtering."));
  assert.ok(reportsRuntime.includes("no local date or QRPH filtering"));
  assert.ok(reportsRuntime.includes('summary:"All downloaded SPX rows and original columns copied without local filtering."'));
  assert.ok(reportsRuntime.includes("return filterFinanceRowsLocally(rawRows,reportKey,selectedDate);"));
  assert.ok(reportsRuntime.includes('const copyRows=reportKey==="eod"?financeEodCopyRows(rows,String(data.selectedDate||"")):rows;'));
  assert.ok(reportsRuntime.includes('const copyMatrix=reportKey==="spm"?financeEodCopyMatrix(rows,String(data.selectedDate||"")):null;'));
  assert.ok(reportsRuntime.includes('const payload=reportKey==="spm"?financeEodMatrixToTsv(copyMatrix):rowsToTsv(copyRows);'));
  assert.ok(!reportsRuntime.includes("financeSpmCopyRows"));
  assert.match(operationModal,/window\.__badocOperationModalDismiss=function/);
  const financeCopyIndex=reportsRuntime.indexOf("const copied=await copyText(button,payload,copySuccessMessage);");
  const financeDismissIndex=reportsRuntime.indexOf("window.__badocOperationModalDismiss?.();",financeCopyIndex);
  assert.ok(financeCopyIndex>=0&&financeDismissIndex>financeCopyIndex,"SPX Finance completion modal must dismiss only after successful automatic copying");
  const financeSuccessFlow=reportsRuntime.slice(financeCopyIndex,financeDismissIndex);
  assert.doesNotMatch(financeSuccessFlow,/__badocOperationModalSetCopy/,"SPX Finance must not offer a second manual Copy Rows action after auto-copy");
  assert.match(financeSuccessFlow,/const copied=await copyText\(button,payload,copySuccessMessage\);/,"SPX Finance auto-copy remains enabled");
  assert.doesNotMatch(financeSuccessFlow,/Copy "\+rows\.length/,"Finance completion must not expose a second Copy Rows prompt");
  for(const [source,api] of [[financeChrome,"chrome"],[financeFirefox,"extApi"]]){
    const job=source.slice(source.indexOf("async function runFinanceSpxExportJob(job) {"),source.indexOf("async function runParcelSecondaryJob(job) {"));
    assert.match(job,/financeExportRoot=await waitFor/);
    assert.match(job,/dropdownVm\.handleCommand\.call\(dropdownVm,"Export"\)/);
    assert.match(job,/financeExportVm\.confirm\.call\(financeExportVm\)/);
    assert.match(job,/financeExportVm\.exportFunction=async function/);
    assert.match(job,/native-finance-vue-export/);
    assert.match(job,/No filters changed in SPX/);
    assert.match(job,/waitForAssignedTodayExportTask\(taskId/);
    assert.match(job,/waitForAssignmentTaskMediaId\(taskId,completedInfo,job,"Finance "\+spec.label\)/);
    assert.match(job,/getSignedDownloadUrl\(taskId,mediaInfo\.source,mediaInfo\.mediaId\)/);
    assert.doesNotMatch(job,/dispatchPointerActivation|requestTrustedMouseInput|collectExportOptions|progress\("date-filter"/);
    assert.match(job,/restoreRoute=!location\.hash\.includes\(config\.route\)/);
    assert.match(job,/location\.hash=originalHash/);
    assert.doesNotMatch(job,new RegExp(api+"\\.tabs\\.(?:create|remove)"));
  }
  assert.ok(!chromeExtensionManifest.permissions.includes('debugger'));
  const financeChromeRawFeeTicketApi=financeChrome.slice(
    financeChrome.indexOf("async function runFinanceSpxFeeTicketApiExport(job, spec, date, send)"),
    financeChrome.indexOf("async function runFinanceSpxExportJob(job)")
  );
  assert.match(financeChrome,/\/api\/spx\/financev2\/adminapi\/async\/export\/fee_ticket/);
  assert.match(financeChrome,/mtime:\s*\[\s*startMs,\s*endMs\s*\]/);
  assert.match(financeChrome,/FINANCE_FEE_TICKET_PAGE_SIZE = 24/);
  assert.match(financeChrome,/if\(job\.reportKey==="eod"\)/);
  assert.match(financeChrome,/runFinanceSpxFeeTicketApiExport\(job,spec,date,send\)/);
  assert.match(financeChromeRawFeeTicketApi,/waitForAssignedTodayExportTask/);
  assert.match(financeChromeRawFeeTicketApi,/waitForAssignmentTaskMediaId/);
  assert.match(financeChromeRawFeeTicketApi,/getSignedDownloadUrl/);
  assert.match(financeChrome,/async function downloadFinanceFeeTicketTaskFile\(task, taskId/);
  assert.ok(financeChrome.includes("PH_fee_ticket_"),"Fee Ticket native filename pattern is present");
  assert.match(financeChromeRawFeeTicketApi,/completedTask\.media_id/);
  assert.match(financeChromeRawFeeTicketApi,/downloadFinanceFeeTicketTaskFile\(/);
  assert.match(financeChromeRawFeeTicketApi,/neither a recognized direct file_name nor a media_id/);


});
test('SPP reads every Fee Collection list page and rebuilds the exact 70-column Fee List layout',async()=>{
  for(const source of [financeChrome,financeFirefox]){
    assert.ok(source.includes('const FINANCE_SPP_LIST_PATH = "/api/spx/financev2/adminapi/fee/order/list";'));
    assert.match(source,/function financeSppListCondition\(selectedDate,pageNo=1\)/);
    assert.match(source,/cod_collection_method:9/);
    assert.match(source,/cod_settlement_method:9/);
    assert.match(source,/cod_pending_collect_timestamp:String\(range\.startSec\)\+/);
    assert.match(source,/count:FINANCE_SPP_LIST_PAGE_SIZE/);
    assert.match(source,/pageno:Math\.max/);
    assert.match(source,/async function financeSppReadAllPages/);
    assert.match(source,/Math\.ceil\(total\/FINANCE_SPP_LIST_PAGE_SIZE\)/);
    assert.match(source,/SPX Fee Collection order list/);
    assert.match(source,/financeSppApiRowsToCsv\(result\.rows\)/);
    assert.doesNotMatch(source,/FINANCE_SPP_EXPORT_PATH/);
  }

  const range=financeChrome.match(/function assignmentTaskDateRange\(selectedDate\)\s*\{[\s\S]*?\n\}/)?.[0];
  const helperStart=financeChrome.indexOf("const FINANCE_SPP_CSV_COLUMNS = [");
  const helperEnd=financeChrome.indexOf("async function fetchFinanceSpxFeeListPage",helperStart);
  assert.ok(range&&helperStart>=0&&helperEnd>helperStart,'Direct SPP conversion helpers exist');
  const parserStart=financeChrome.indexOf("function parseAssignedExportCsvRows");
  const parserEnd=financeChrome.indexOf("\nfunction extractAssignedParcelOidsFromRows",parserStart);
  const snippet="const FINANCE_SPP_LIST_PAGE_SIZE=24;\n"+range+"\n"+
    financeChrome.slice(helperStart,helperEnd)+"\n"+financeChrome.slice(parserStart,parserEnd)+
    "\nglobalThis.condition=financeSppListCondition('2026-12-20',1);"+
    "\nglobalThis.convert=financeSppApiRowsToCsv;"+
    "\nglobalThis.parse=parseAssignedExportCsvRows;"+
    "\nglobalThis.readAll=financeSppReadAllPages;";
  const context={};vm.createContext(context);vm.runInContext(snippet,context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.condition)),{
    am_station_type:2,cod_collection_method:9,
    cod_pending_collect_end_timestamp:1797782399,
    cod_pending_collect_start_timestamp:1797696000,
    cod_pending_collect_timestamp:"1797696000,1797782399",
    cod_settlement_method:9,count:24,pageno:1
  },'SPP list body exactly matches the captured Fee Collection request');

  const fixture={
    shipment_id:"PH267165133892B",sls_tracking_number:"PH267165133892B",ShopeeOrderSn:"2612187SUNJ1PX",
    fee_ticket_id_list:[],order_account_text:"Marketplace",is_pay_on_pickup:0,
    cod_driver_id:350903,cod_driver_name:"Junfel Ryan Fred Andres Patao",cod_station_name:"Badoc Hub",
    cod_collection_method_text:"QRPH",cod_driver_group_name:"[LM] Delivery",
    cod_contract_type_name:"Subcontractor(Agency)",cod_driver_status_text:"Normal",return_driver_id:0,
    fee_total_amount:35700000,fee_collected_amount:35700000,fee_pending_amount:0,cod_status_text:"Collected",
    cod_payment_amount:35700000,cod_collected_amount:35700000,cod_settlement_method_text:"QRPH",
    cod_collected_timestamp:1797740045,CODReceivedTime:1797621471,Ctime:1797595186,Mtime:1797740046,
    cod_assigned_timestamp:1797723381,forward_driver_id:0,forward_shipping_fee_amount:0,forward_collected_amount:0,
    return_shipping_fee_amount:0,return_collected_amount:0,cod_payee:"SPXPH-Live",cod_payer:"09165975118",
    cod_transaction_sn:"122865756250447495",cod_transaction_time:1797740045
  };
  const serialized=context.convert([fixture]);
  assert.ok(serialized.includes("\\r\\n"),"SPP CSV must contain real CRLF line breaks");
  assert.ok(!serialized.includes("\\\\r\\\\n"),"SPP CSV must not contain literal backslash-r/backslash-n text");
  const parsed=context.parse(serialized);
  assert.equal(parsed.length,2);
  assert.equal(parsed[0].length,70);
  assert.equal(parsed[1].length,70);
  assert.equal(parsed[1][0],"PH267165133892B");
  assert.equal(parsed[1][4],"2026-12-20 12:14:05");
  assert.equal(parsed[1][5],"2026-12-19 03:17:51");
  assert.equal(parsed[1][28],"357");
  assert.equal(parsed[1][35],"357");
  assert.equal(parsed[1][37],"QRPH");
  assert.equal(parsed[1][61],"09165975118\\t");
  assert.equal(parsed[1][62],"122865756250447495\\t");

  const requested=[];
  const fakePage=async pageNo=>{
    requested.push(pageNo);
    const total=129,start=(pageNo-1)*24,count=Math.min(24,total-start);
    return {total,list:Array.from({length:count},(_,i)=>({id:start+i+1}))};
  };
  const progress=[];
  const loaded=await context.readAll(fakePage,(...args)=>progress.push(args));
  assert.equal(loaded.total,129);
  assert.equal(loaded.rows.length,129);
  assert.equal(loaded.pageCount,6);
  assert.deepEqual(requested,[1,2,3,4,5,6]);
  assert.equal(progress.length,6);
  await assert.rejects(context.readAll(async pageNo=>({total:25,list:pageNo===1?Array.from({length:24},()=>({})):[]})),/incomplete/);
});
test('Finance local filters apply Updated time plus Approved for SPM and preserve raw SPP/EOD exports',()=>{
  const start=reportsRuntime.indexOf('function financeLocalNorm(value){');
  const end=reportsRuntime.indexOf('let financeSpXReportButton=null;',start);
  assert.notEqual(start,-1);assert.notEqual(end,-1);
  const context={};vm.createContext(context);
  vm.runInContext(reportsRuntime.slice(start,end)+';globalThis.filterFinanceRowsLocally=filterFinanceRowsLocally;globalThis.financeEodCopyRows=financeEodCopyRows;globalThis.financeRowsForCopy=financeRowsForCopy;globalThis.financeEodCopyMatrix=financeEodCopyMatrix;globalThis.financeEodMatrixToTsv=financeEodMatrixToTsv;',context);
  const eod=context.filterFinanceRowsLocally([
    {'Updated time':'12/20/2026 15:49','Status':'Approved','Ticket no.':'T1','OID':'1'},
    {'Updated time':'12/19/2026 23:59','Status':'Approved','Ticket no.':'T2','OID':'2'},
    {'Updated time':'12/20/2026 12:00','Status':'Pending','Ticket no.':'T3','OID':'3'},
    {'Updated time':'12/20/2026 12:10','Status':'Cancelled','Ticket no.':'T4','OID':'4'}
  ],'eod','2026-12-20');
  assert.deepEqual(Array.from(eod.rows,row=>row.OID),['1'],'EOD requires Updated time on the selected Manila date and Approved status only');
  assert.match(eod.summary,/Updated time|Manila date/);
  assert.match(eod.summary,/Status = Approved/);

  const sourceRows=[
    {'Ticket no.':'T2','Num of orders':'2','Total amount':'200','Driver ID':'22','Driver':'zoe alpha','Raised time':'12/20/2026 10:00','Updated time':'12/20/2026 10:01','Operator':'Ops','Status':'Approved','Bank Account':'B2','Station Name':'Badoc Hub','Fee Type':'COD','Pending Collection Reason':''},
    {'Ticket no.':'T1','Num of orders':'1','Total amount':'100','Driver ID':'11','Driver':'Amy Beta','Raised time':'12/20/2026 09:00','Updated time':'12/20/2026 09:01','Operator':'Ops','Status':'Approved','Bank Account':'B1','Station Name':'Badoc Hub','Fee Type':'COD,ASF','Pending Collection Reason':''}
  ];
  const projected=Array.from(context.financeEodCopyRows(sourceRows,'2026-12-20'),row=>({...row}));
  assert.deepEqual(Object.keys(projected[0]),[
    'Ticket no.','Num of orders','Total amount','Driver ID','Driver',
    'Raised time','Updated time','Operator','Status','Bank Account',
    'Station Name','Fee Type','Intended Date'
  ]);
  assert.deepEqual(projected.map(row=>row.Driver),['Amy Beta','zoe alpha'],'EOD rows sort by Driver A–Z');
  assert.ok(projected.every(row=>row['Intended Date']==='12-20-2026'),'Intended Date uses MM-DD-YYYY');
  assert.equal(projected[0]['Pending Collection Reason'],undefined);
  assert.equal(projected[0]['Total amount'],'100');
  assert.equal(projected[0]['Fee Type'],'COD,ASF');

  const sppRows=[
    {'COD Delivered Time':'2026-12-20 08:00:00','COD Collection Method':'QRPH','COD Settlement Method':'QRPH','OID':'1','Extra source column':' keep 1 '},
    {'COD Delivered Time':'2026-12-20 09:00:00','COD Collection Method':'Cash','COD Settlement Method':'QRPH','OID':'2','Extra source column':'keep,2'},
    {'COD Delivered Time':'2026-12-19 23:00:00','COD Collection Method':'QRPH','COD Settlement Method':'Cash','OID':'3','Extra source column':'keep 3'}
  ];
  const spp=context.financeRowsForCopy(sppRows,'spp','2026-12-20');
  assert.equal(spp.rows,sppRows,'SPP returns the original downloaded row array without filtering or rebuilding rows');
  assert.equal(spp.rawCount,3);
  assert.equal(spp.matchedCount,3,'SPP retains rows outside the selected Manila date and non-QRPH methods');
  assert.match(spp.summary,/without local filtering/);
  assert.deepEqual(Object.keys(spp.rows[0]),['COD Delivered Time','COD Collection Method','COD Settlement Method','OID','Extra source column'],'SPP keeps all original downloaded columns and their order');
  assert.equal(spp.rows[1]['Extra source column'],'keep,2','SPP preserves original cell values');
  assert.throws(()=>context.filterFinanceRowsLocally(sppRows,'spp','2026-12-20'),/Unknown Finance report type/,'SPP must not fall back to the obsolete QRPH/date filter');

  const eodSourceRows=[
    {'Date':'2026-12-20','Collection Status':'Fully Collected','OID':'1'},
    {'Date':'2026-12-20','Collection Status':'Partially Collected','OID':'2'},
    {'Date':'2026-12-19','Collection Status':'Fully Collected','OID':'3'}
  ];
  const eodRaw=context.financeRowsForCopy(eodSourceRows,'spm','2026-12-20');
  assert.equal(eodRaw.rows,eodSourceRows,'The EOD driver-account export retains all downloaded rows before its required nine-column format');
  assert.equal(eodRaw.matchedCount,3);

  const driverAccountHeaders=[
    'Driver Id','Driver Name','Date','Collection Status','COD Orders (Delivered)','COD Collected Orders',
    'COD Collected HUB Orders','COD Pending Submission Orders','COD Pending Approval Orders','COD Amount',
    'COD Collected','COD Collected HUB Amount','COD Pending Submission','COD Pending Approval',
    'ASF Orders (Delivered)','ASF Collected Orders','ASF Collected Hub Orders','ASF Pending Submission Orders',
    'ASF Pending Approval Orders','ASF Amount','ASF Collected','ASF Collected at Hub','ASF Pending Submission',
    'ASF Pending Approval','RSF Orders (Returned)','RSF Collected Orders','RSF Collected at Hub Orders',
    'RSF Pending Submission Orders','RSF Pending Approval Orders','RSF Amount','RSF Collected','RSF Collected Hub',
    'RSF Pending Submission','RSF Pending Approval','Pending Collection Reason'
  ];
  const driverAccountRows=[
    Object.fromEntries(driverAccountHeaders.map((header,index)=>[header,index===0?'379949':index===1?'Mark Andrew Pascion Saludez':index===2?'2026-12-20':index===3?'Fully Collected':index===9?'17628':String(index)])),
    Object.fromEntries(driverAccountHeaders.map((header,index)=>[header,index===0?'384001':index===1?'Roderick Evangelista Valido':index===2?'2026-12-20':index===3?'Partially Collected':index===9?'36187':String(index+100)]))
  ];
  const eodDownload=context.financeRowsForCopy(driverAccountRows,'spm','2026-12-20');
  assert.equal(eodDownload.rawCount,2);
  assert.equal(eodDownload.matchedCount,2,'EOD preserves every row from the downloaded SPX file');
  assert.match(eodDownload.summary,/without local filtering/);
  assert.deepEqual(Array.from(eodDownload.rows,row=>row['Collection Status']),['Fully Collected','Partially Collected'],'EOD must not filter out partially collected drivers');
  assert.deepEqual(Array.from(eodDownload.rows,row=>Object.keys(row)),[driverAccountHeaders,driverAccountHeaders],'EOD preserves every downloaded column in original order');
  assert.deepEqual(Array.from(eodDownload.rows,row=>row['Pending Collection Reason']),['34','134'],'EOD retains trailing source fields until the output projection is built');
  const eodMatrix=context.financeEodCopyMatrix([...driverAccountRows].reverse(),'2026-12-20');
  assert.deepEqual(Array.from(eodMatrix,row=>Array.from(row)),[
    ['12-20-2026','Badoc Hub',1,'12-20-2026','379949','Mark Andrew Pascion Saludez','17628','19','29'],
    ['12-20-2026','Badoc Hub',2,'12-20-2026','384001','Roderick Evangelista Valido','36187','119','129']
  ],'EOD copies nine columns in the requested order, dates and hub label, sorted Rider Name A–Z and numbered after sorting');
  const eodTsv=context.financeEodMatrixToTsv(eodMatrix);
  assert.equal(eodTsv.split('\r\n').length,2,'EOD clipboard payload contains only data rows');
  assert.ok(eodTsv.startsWith('12-20-2026\tBadoc Hub\t1'),'EOD clipboard starts with the first dated data row, without headers');
  assert.ok(!eodTsv.startsWith('Driver Id'),'EOD clipboard does not include a header row');
  assert.equal(eodTsv.split('\r\n')[0].split('\t').length,9,'EOD clipboard rows have exactly nine columns');
  const spmLabelStillUsesExistingPath=context.financeRowsForCopy([
    {'Updated time':'12/20/2026 10:00','Status':'Approved','Ticket no.':'T1','OID':'1'},
    {'Updated time':'12/19/2026 10:00','Status':'Approved','Ticket no.':'T2','OID':'2'}
  ],'eod','2026-12-20');
  assert.deepEqual(Array.from(spmLabelStillUsesExistingPath.rows,row=>row.OID),['1'],'SPM continues using its existing Approved/date filter');
  assert.throws(()=>context.filterFinanceRowsLocally([{'Status':'Approved'}],'eod','2026-12-20'),/missing its date column/);
  assert.throws(()=>context.financeEodCopyRows([{'Ticket no.':'T1'}],'2026-12-20'),/missing the required column/);
});
test('EOD uses the native SPX driver-account task export and downloads the completed file',()=>{
  for(const source of [financeChrome,financeFirefox]){
    assert.ok(source.includes('const FINANCE_DRIVER_ACCOUNT_EXPORT_PATH = "/api/spx/financev2/adminapi/async/export/export_fee_driver_daily_account";'));
    assert.match(source,/async function runFinanceSpxDriverAccountApiExport\(job,spec,date,send\)/);
    assert.match(source,/am_station_type:2,\s*start_account_date:date,\s*end_account_date:date/);
    assert.match(source,/waitForAssignedTodayExportTask\(\s*taskId,waitStartSec,job,"Finance EOD",10\*60\*1000\s*\)/);
    assert.match(source,/waitForAssignmentTaskMediaId\(taskId,completedInfo,job,"Finance EOD driver-account"\)/);
    assert.match(source,/getSignedDownloadUrl\(taskId,source,mediaId\)/);
    assert.match(source,/downloadCsv\(signedUrl\)/);
    assert.match(source,/if\(job\.reportKey==="spm"\)\{await runFinanceSpxDriverAccountApiExport/);
    assert.match(source,/No local filters\. Complete native SPX export_fee_driver_daily_account CSV/);
  }
});
test('Finance EOD, SPP, and SPM retain all native SPX report routes',()=>{
  for(const route of ['shippingFeeReceiptTicket/list','shippingFeeCollection/orderModuleHub','shippingFeeCollection/driverModuleHub']){
    assert.ok(financeChrome.includes(route),'Chrome Finance export route '+route);
    assert.ok(financeFirefox.includes(route),'Firefox Finance export route '+route);
  }
  assert.match(financeChrome,/BADOC_FINANCE_SPX_RESULT_V1/);
  assert.match(financeFirefox,/BADOC_FINANCE_SPX_RESULT_V1/);
});
const cfr1Sync=readFileSync(resolve(root,'js/200-cfr1-cloud-sync.js'),'utf8');
function extract(startMarker,endMarker){
  const start=core.indexOf(startMarker);assert.notEqual(start,-1,`missing ${startMarker}`);
  const end=core.indexOf(endMarker,start);assert.notEqual(end,-1,`missing ${endMarker}`);
  return core.slice(start,end);
}
const sandbox={window:{},norm:value=>String(value??'').trim().replace(/\s+/g,' ').toUpperCase(),spxTN:r=>String(r?.['SLS Tracking Number']??r?.['SPX TN']??r?.['Tracking Number']??'').trim().toUpperCase()};
vm.createContext(sandbox);
vm.runInContext(extract('function parseCSV(text){','\nwindow.__badocParseCSV=parseCSV;'),sandbox);
vm.runInContext(extract('function badocPickupTimeValue(row){','\nwindow.__badocMergeParcelRows=mergeParcelRowsPreservingPickup;'),sandbox);
vm.runInContext(extract('function mergeRowsUnique(rows){','\nfunction mergeAllBatches(){'),sandbox);


function makeParcelImportHarness(){
  const state={
    batches:[],current:null,role:"Admin",window:{},saveCount:0,memoryOnlyStorage:false,
    norm:sandbox.norm,spxTN:sandbox.spxTN,parseCSV:sandbox.parseCSV,
    mergeParcelRowsPreservingPickup:sandbox.mergeParcelRowsPreservingPickup,
    mergeRowsUnique:sandbox.mergeRowsUnique,
    classify(rows){return {valid:rows.map(row=>({...row,_area:"Badoc"})),mis:[]};},
    saveTownSettings(){},
    async saveBatches(){state.saveCount++;return true;},
    render(){},
    showPage(){}
  };
  state.mergeAllBatches=function(){
    const ordered=[...state.batches].sort((a,b)=>(a.time||0)-(b.time||0));
    const rows=state.mergeRowsUnique(ordered.flatMap(batch=>Array.isArray(batch.rows)?batch.rows:[]));
    const classified=state.classify(rows);
    return {name:"Combined uploads",time:Date.now(),rows,valid:classified.valid,mis:classified.mis,combined:true};
  };
  vm.createContext(state);
  vm.runInContext(extract('function parcelRowsEqual(a,b){','\nasync function importParcelCsvText'),state);
  vm.runInContext(extract('async function importParcelCsvText','\nconst EXCEPTION_TN_KEY'),state);
  return state;
}

function makeDashboardStatusHarness(exportRows){
  const state={
    window:{__badocOnholdExportRows:exportRows},
    current:{valid:[],mis:[]},
    norm:value=>String(value??'').trim().replace(/\s+/g,' ').toUpperCase(),
    spxTN:row=>String(row?.['SLS Tracking Number']??row?.['SPX TN']??row?.['Tracking Number']??'').trim().toUpperCase(),
    isExceptionRow:()=>false,
    badocLoadOnholdExportRows:()=>[],
    badocOnholdStatus:row=>String(row?.['Parcel Status To']??'').trim().toUpperCase()==='ONHOLD',
    allowedMap:()=>({BADOC:'Badoc'})
  };
  vm.createContext(state);
  const metaStart=core.indexOf('const BADOC_ROW_META=new WeakMap();');
  const metaEnd=core.indexOf('\nwindow.__badocRowMeta=badocRowMeta;',metaStart);
  assert.notEqual(metaStart,-1,'parcel row metadata helper exists');
  assert.notEqual(metaEnd,-1,'parcel row metadata helper boundary exists');
  vm.runInContext(core.slice(metaStart,metaEnd),state);
  const mergeStart=core.indexOf('function badocPickupTimeValue(row){');
  const mergeEnd=core.indexOf('\nwindow.__badocMergeParcelRows=mergeParcelRowsPreservingPickup;',mergeStart);
  assert.notEqual(mergeStart,-1,'parcel row merge helper exists');
  assert.notEqual(mergeEnd,-1,'parcel row merge helper boundary exists');
  vm.runInContext(core.slice(mergeStart,mergeEnd),state);
  const rowsStart=core.indexOf('function getParcelCountRows(options={}){');
  const rowsEnd=core.indexOf('\n// Parcel Records combines uploaded valid rows',rowsStart);
  assert.notEqual(rowsStart,-1,'dashboard parcel population helper exists');
  assert.notEqual(rowsEnd,-1,'dashboard parcel population helper boundary exists');
  vm.runInContext(core.slice(rowsStart,rowsEnd),state);
  return state;
}

test('Batch Search sends the original ordered source matrix directly to Reports',()=>{
  const extension=readFileSync(resolve(root,'extension/background.js'),'utf8');
  const reports=readFileSync(resolve(root,'js/090-reports-tabs.js'),'utf8');
  assert.ok(extension.includes('const outputRows=downloadedRecords.map(record=>record.sourceValues)'));
  assert.ok(extension.includes('sourceMatrix:[sourceHeaders,...outputRows]'));
  assert.ok(extension.includes('headers:sourceHeaders'));
  assert.ok(extension.includes('function batchSearchFilePayload('));
  assert.ok(extension.includes('async function downloadBatchSearchFile('));
  assert.ok(!extension.includes('csvText:batchSearchCsv(outputRows,sourceHeaders)'));
  assert.ok(!extension.includes('const inputHeader'));
  assert.ok(!extension.includes('row[resultHeader]=result'));
  assert.ok(reports.includes('Array.isArray(data.sourceMatrix)'));
  assert.ok(reports.includes('window.__badocBatchSearchResultMatrix'));
  assert.ok(reports.includes('copyBatchSearchMatrix'));
  assert.ok(!reports.includes('parseBatchSearchCsvMatrix'));
});

test('Batch Search clipboard matrix retains duplicate and blank headers in exact positions',()=>{
  const reports=readFileSync(resolve(root,'js/090-reports-tabs.js'),'utf8');
  const start=reports.indexOf('function batchSearchMatrixToTsv(matrix){');
  const end=reports.indexOf('function batchSearchMatrixToHtml(matrix){',start);
  assert.notEqual(start,-1);assert.notEqual(end,-1);
  const context={};const fn=new Function(reports.slice(start,end)+';return batchSearchMatrixToTsv;');
  const toTsv=fn();
  const matrix=[['Code','Code','','Status'],['001','002','003','OnHold'],['TN,004','005','006','Delivered']];
  assert.equal(toTsv(matrix),'Code\\tCode\\t\\tStatus\\r\\n001\\t002\\t003\\tOnHold\\r\\nTN,004\\t005\\t006\\tDelivered');
});

test('CSV parser handles BOM, quoted commas, escaped quotes and CRLF',()=>{
  const rows=sandbox.parseCSV('\uFEFFSLS Tracking Number,Town Name,Remark\r\nSPEPH123,"BADOC, NORTH","said ""hello"""');
  assert.equal(rows.length,1);assert.equal(rows[0]['Town Name'],'BADOC, NORTH');assert.equal(rows[0].Remark,'said "hello"');
});
test('CSV parser rejects unclosed quotes and duplicate headers',()=>{
  assert.throws(()=>sandbox.parseCSV('TN,Name\n"SPEPH123,John'),/opening quote/);
  assert.throws(()=>sandbox.parseCSV('TN,tn\n1,2'),/duplicate column header/i);
});
test('latest Forward/Return export merge preserves the prior pickup timestamp',()=>{
  assert.match(core,/const merged=mergeParcelRowsPreservingPickup\(existing\|\|\{\},exportRow\);/);
  assert.match(core,/merged\[\"Parcel Status To\"\]=planningStatus;/);
});

test('dashboard uses the latest Assigned Today Status instead of stale Parcel Status To',()=>{
  const app=makeDashboardStatusHarness([
    {
      'SLS Tracking Number':'SPEPHDELIVERED01','Order ID':'OID-DELIVERED01',
      'Town Name':'BADOC','Current Station':'SOC 6','Destination Station':'BADOC HUB',
      'Parcel Status To':'SOC_Staging','Status':'Delivered','_onholdExportSource':'Forward Order'
    },
    {
      'SLS Tracking Number':'SPEPHDELIVERING02','Order ID':'OID-DELIVERING02',
      'Town Name':'BADOC','Current Station':'SOC 6','Destination Station':'BADOC HUB',
      'Parcel Status To':'SOC_LHTransporting','Status':'Delivering','_onholdExportSource':'Forward Order'
    },
    {
      'SLS Tracking Number':'SPEPHONHOLD03','Order ID':'OID-ONHOLD03',
      'Town Name':'BADOC','Current Station':'SOC 6','Destination Station':'BADOC HUB',
      'Parcel Status To':'SOC_LHPacking','Status':'OnHold','_onholdExportSource':'Forward Order'
    }
  ]);
  const rows=app.getParcelCountRows();
  const statusByTn=new Map(rows.map(row=>[row['SLS Tracking Number'],row['Parcel Status To']]));
  assert.equal(statusByTn.get('SPEPHDELIVERED01'),'DELIVERED',
    'Delivered must not be masked by an older SOC_Staging field');
  assert.equal(statusByTn.get('SPEPHDELIVERING02'),'DELIVERING',
    'Delivering must not be masked by an older SOC_LHTransporting field');
  assert.equal(statusByTn.get('SPEPHONHOLD03'),'ONHOLD',
    'OnHold classification must use the Assigned Today status value');
});

test('daily volume snapshot repair detects a partial capture from the same completed Sync All run',()=>{
  const runtime=readFileSync(resolve(root,'js/240-operation-runtime.js'),'utf8');
  const start=runtime.indexOf('function badocVolumeSnapshotNeedsRepair(');
  const end=runtime.indexOf('\nwindow.__badocVolumeSnapshotNeedsRepair=',start);
  assert.notEqual(start,-1,'snapshot repair decision helper exists');
  assert.notEqual(end,-1,'snapshot repair helper boundary exists');
  const isolated={};
  vm.createContext(isolated);
  vm.runInContext(runtime.slice(start,end)+';globalThis.check=badocVolumeSnapshotNeedsRepair;',isolated);
  const partial={cycleKey:'2026-12-15',capturedAt:1200,rows:[{tn:'A'},{tn:'B'}]};
  assert.equal(isolated.check(partial,{startedAt:1000,at:2000,ok:5,skip:0,fail:0},2400),true,
    'a two-row snapshot captured during a successful sync must be repaired when the final population is much larger');
  assert.equal(isolated.check({...partial,syncAllSnapshotReadyAt:1900},{startedAt:1000,at:2000,ok:5,skip:0,fail:0},2400),false,
    'a snapshot marked as captured after Sync All finalization must stay immutable');
  assert.equal(isolated.check(partial,{startedAt:1300,at:2000,ok:5,skip:0,fail:0},2400),false,
    'a valid snapshot captured before a later Sync All run must stay immutable');
  assert.equal(isolated.check(partial,{startedAt:1000,at:2000,ok:4,skip:0,fail:1},2400),false,
    'failed Sync All runs must not authorize snapshot replacement');
  assert.equal(isolated.check(partial,{at:2000,ok:5,skip:0,fail:0},2400),true,
    'legacy sync markers use a narrow completion window plus a large population mismatch');
});

test('3 PM snapshot capture waits for Sync All and Assigned Today readiness and supports safe compare-and-swap repair',()=>{
  const runtime=readFileSync(resolve(root,'js/240-operation-runtime.js'),'utf8');
  const core=readFileSync(resolve(root,'js/120-app-core.js'),'utf8');
  const syncAll=readFileSync(resolve(root,'js/480-sync-all.js'),'utf8');
  const cloud=readFileSync(resolve(root,'js/210-shared-cloud-sync.js'),'utf8');
  const start=runtime.indexOf('// Automatically create one immutable shared snapshot');
  const end=runtime.indexOf('// Volume Forecast:',start);
  assert.notEqual(start,-1);assert.notEqual(end,-1);
  const capture=runtime.slice(start,end);
  assert.ok(capture.includes('window.__badocSyncAllInProgress!==true'));
  assert.ok(capture.includes('window.__badocOnholdExportsLoaded===true'));
  assert.ok(capture.includes('replaceCapturedAt:replaceVolumeSnapshotCapturedAt'));
  assert.ok(core.includes('window.__badocOnholdExportsLoaded=false'));
  assert.ok(core.includes('window.__badocOnholdExportsLoaded=true'));
  assert.ok(syncAll.includes('markCfr1FullSyncReady()'));
  assert.ok(syncAll.includes('window.__badocSyncAllSnapshotReadyAt=readyAt'));
  assert.ok(syncAll.includes('startedAt,ok:nOk,skip:nSkip,fail:nFail'));
  assert.ok(cloud.includes('existingCapture!==expectedOldCapture'));
  assert.ok(cloud.includes('delete payloadData.replaceCapturedAt'));
});

test('row merge preserves known town and pickup data when newer export is blank',()=>{
  const merged=sandbox.mergeParcelRowsPreservingPickup({'SLS Tracking Number':'SPEPH123','Town Name':'BADOC','Pick Up Time':'2026-11-24 06:00','Status':'In Transit'},{'SLS Tracking Number':'SPEPH123','Town Name':'','Status':'Delivered','Pick Up Time':''});
  assert.equal(merged['Town Name'],'BADOC');assert.equal(merged['Pick Up Time'],'2026-11-24 06:00');assert.equal(merged.Status,'Delivered');
});
test('TN-only and OID-only rows reconcile to one parcel when an identifier connects them',()=>{
  const rows=sandbox.mergeRowsUnique([
    {'SLS Tracking Number':'SPEPH123','Town Name':'BADOC'},
    {'Order ID':'OID-9','Town Name':'BADOC'},
    {'SLS Tracking Number':'SPEPH123','Order ID':'OID-9','Status':'Delivered'}
  ]);
  assert.equal(rows.length,1);assert.equal(rows[0]['Order ID'],'OID-9');assert.equal(rows[0].Status,'Delivered');
});

test('CFR1 Rule B uses original per-row upload provenance after cloud synchronization',()=>{
  const runtime=readFileSync(resolve(root,'js/240-operation-runtime.js'),'utf8');
  assert.match(runtime,/btime:Number\(r\?\._badoc_sourceUploadedAt\|\|b\?\.time\|\|0\)/);
  const cloud=readFileSync(resolve(root,'js/210-shared-cloud-sync.js'),'utf8');
  assert.match(cloud,/_badoc_sourceUploadedAt/);
});

test('EOD save uses Dashboard Today Volume and Backlogs in the EOD cards and snapshot',()=>{
  const history=readFileSync(resolve(root,'js/410-cloud-daily-history.js'),'utf8');
  const popup=readFileSync(resolve(root,'js/600-yesterday-summary.js'),'utf8');
  assert.match(history,/const dashboardTotalVolume=readDashboardCount\("opTodayVolume",0\)/,'Total Volume reads the dashboard Today\'s Volume card');
  assert.match(history,/const dashboardBacklogs=readDashboardCount\("opBacklogs",0\)/,'Backlogs reads the dashboard Backlogs card');
  assert.match(history,/totalVolume:dashboardTotalVolume/,'the Daily History snapshot saves Today\'s Volume');
  assert.match(history,/backlogs:dashboardBacklogs/,'the Daily History snapshot saves Backlogs');
  assert.match(history,/card\("Backlogs",m\.backlogs==null\?"—":fmt\(m\.backlogs\)/,'the EOD Data summary includes a Backlogs card');
  assert.match(history,/\["totalVolume","backlogs","delivered"/,'read-back verification includes Backlogs');
  assert.match(history,/backlogs:Number\(m\.backlogs\)\|\|0/,'Capture Now preview includes Backlogs');
  assert.doesNotMatch(history,/card\("Delivery performance"/,'Delivery Performance is removed from the EOD summary cards');
  const css=readFileSync(resolve(root,'css/app.css'),'utf8');
  assert.match(css,/#dailyHistory \.dh2-cards:not\(\.dh2-cards-3\)\{\s*grid-template-columns:repeat\(7,minmax\(0,1fr\)\)!important/,'EOD summary cards use a seven-column single row');
  assert.match(css,/@media\(max-width:1200px\)[\s\S]*?#dailyHistory \.dh2-cards:not\(\.dh2-cards-3\)[\s\S]*?overflow-x:auto!important/,'smaller screens keep one row with horizontal scrolling');
  assert.match(history,/\{label:"Backlogs",value:preview\.backlogs\.toLocaleString\(\)\}/,'Capture Now review displays Backlogs');
  assert.match(popup,/\['Total volume',num\(m\.totalVolume\)\]/,'the Yesterday popup displays the corrected saved Total Volume metric');
});

test('EOD save: Daily History and CFR summary retry, verify read-back, and share one capture ID',()=>{
  const history=readFileSync(resolve(root,'js/410-cloud-daily-history.js'),'utf8');
  assert.match(history,/async function retryEodWrite/);
  assert.match(history,/for\(let attempt=0;attempt<=delays\.length;attempt\+\+\)/);
  assert.match(history,/Daily History read-back verification failed/);
  assert.match(history,/CFR summary read-back verification failed/);
  assert.match(history,/window\.__badocCaptureDailyEod=function/);
  assert.match(history,/capturePairMatches/);
  assert.match(history,/window\.BadocCloud\.claim\(lockName,owner,9\*60\*1000\)/);
  assert.match(history,/await saveSnapshot\(snapshot,finalReason\)/);
  assert.match(history,/await saveCfrSummary\(summary\)/);
});


test('parcel import preserves baseline BOM, JSON/HTML rejection, and empty-export handling',async()=>{
  const app=makeParcelImportHarness();
  const bomCsv='\uFEFFSLS Tracking Number,Town Name,Current Station,Destination Station,Status\nSPEPH800,BADOC,BADOC HUB,BADOC HUB,Received';
  const imported=await app.importParcelCsvText(bomCsv,'bom.csv','spx-inbound');
  assert.equal(imported.added,1);
  assert.equal(app.current.rows.length,1);
  assert.equal(app.current.rows[0]['SLS Tracking Number'],'SPEPH800');
  await assert.rejects(()=>app.importParcelCsvText('{"error":"not a CSV"}','bad.json','spx-inbound'),/JSON or HTML response/);
  await assert.rejects(()=>app.importParcelCsvText('<html><body>error</body></html>','bad.html','spx-inbound'),/JSON or HTML response/);
  const empty=await app.importParcelCsvText('SLS Tracking Number,Town Name,Current Station,Destination Station,Status','onhold.csv','spx-delivery');
  assert.equal(empty.total,0);
  assert.equal(app.batches.length,1,'a valid header-only export must not replace existing parcel data');
  assert.equal(app.current.rows.length,1);
});
test('repeated identical parcel imports do not append duplicate local batches',async()=>{
  const app=makeParcelImportHarness();
  const csv=[
    'SLS Tracking Number,Order ID,Town Name,Current Station,Destination Station,Status,Pick Up Time',
    'SPEPH100,OID-100,BADOC,BADOC HUB,BADOC HUB,Received,2026-12-15 08:00',
    'SPEPH200,OID-200,BADOC,BADOC HUB,BADOC HUB,In Transit,2026-12-15 08:05'
  ].join('\n');
  const first=await app.importParcelCsvText(csv,'received.csv','spx-inbound');
  assert.equal(first.persisted,true);
  assert.equal(first.added,2);
  assert.equal(app.batches.length,1);
  assert.equal(app.saveCount,1);
  const savedRows=JSON.stringify(app.batches[0].rows);
  const second=await app.importParcelCsvText(csv,'received.csv','spx-inbound');
  assert.equal(second.persisted,true);
  assert.equal(second.added,0);
  assert.equal(second.updated,0);
  assert.equal(app.batches.length,1,'an identical repeat must not create another batch');
  assert.equal(app.saveCount,1,'an identical repeat must not rewrite IndexedDB');
  assert.equal(JSON.stringify(app.batches[0].rows),savedRows);
  assert.equal(app.current.rows.length,2);
});

test('parcel imports append only changed rows and preserve pickup and first-seen provenance',async()=>{
  const app=makeParcelImportHarness();
  const original=[
    'SLS Tracking Number,Order ID,Town Name,Current Station,Destination Station,Status,Pick Up Time',
    'SPEPH300,OID-300,BADOC,BADOC HUB,BADOC HUB,Received,2026-12-15 07:45',
    'SPEPH400,OID-400,BADOC,BADOC HUB,BADOC HUB,In Transit,2026-12-15 07:50'
  ].join('\n');
  await app.importParcelCsvText(original,'received.csv','spx-inbound');
  const before=JSON.parse(JSON.stringify(app.batches[0].rows));
  const update=[
    'SLS Tracking Number,Order ID,Town Name,Current Station,Destination Station,Status,Pick Up Time',
    'SPEPH300,OID-300,BADOC,BADOC HUB,BADOC HUB,Delivered,',
    'SPEPH400,OID-400,BADOC,BADOC HUB,BADOC HUB,In Transit,2026-12-15 07:50'
  ].join('\n');
  const result=await app.importParcelCsvText(update,'delivery.csv','spx-delivery');
  assert.equal(result.updated,1);
  assert.equal(result.added,0);
  assert.equal(app.batches.length,2);
  assert.ok(app.batches[0].time>app.batches[1].time,'new delta batches must sort after earlier batches even for same-millisecond imports');
  assert.equal(app.batches[0].rows.length,1,'only the changed parcel is stored in the new delta batch');
  assert.equal(app.batches[0].rows[0].Status,'Delivered');
  assert.equal(app.batches[0].rows[0]['Pick Up Time'],'2026-12-15 07:45','empty incoming pickup data must not erase the saved pickup time');
  assert.equal(app.batches[0].rows[0]._badoc_sourceUploadedAt,before[0]._badoc_sourceUploadedAt);
  assert.equal(app.batches[0].rows[0]._badoc_sourceBatchId,before[0]._badoc_sourceBatchId);
  assert.equal(app.current.rows.length,2,'the merged dashboard dataset keeps both parcels');
  assert.equal(app.current.rows.find(row=>row['SLS Tracking Number']==='SPEPH300').Status,'Delivered');
  await app.importParcelCsvText(update,'delivery.csv','spx-delivery');
  assert.equal(app.batches.length,2,'repeating the same status export must not append a further delta');
  assert.equal(app.batches[0].rows.length,1);
  assert.equal(app.current.rows.length,2);
});

test('a parcel import stores only new records when most of an export already exists',async()=>{
  const app=makeParcelImportHarness();
  const first=[
    'SLS Tracking Number,Order ID,Town Name,Current Station,Destination Station,Status',
    'SPEPH500,OID-500,BADOC,BADOC HUB,BADOC HUB,Received',
    'SPEPH600,OID-600,BADOC,BADOC HUB,BADOC HUB,Received'
  ].join('\n');
  await app.importParcelCsvText(first,'received.csv','spx-inbound');
  const second=[
    'SLS Tracking Number,Order ID,Town Name,Current Station,Destination Station,Status',
    'SPEPH500,OID-500,BADOC,BADOC HUB,BADOC HUB,Received',
    'SPEPH600,OID-600,BADOC,BADOC HUB,BADOC HUB,Received',
    'SPEPH700,OID-700,BADOC,BADOC HUB,BADOC HUB,Received'
  ].join('\n');
  const result=await app.importParcelCsvText(second,'received.csv','spx-inbound');
  assert.equal(result.added,1);
  assert.equal(app.batches.length,2);
  assert.equal(app.batches[0].rows.length,1);
  assert.equal(app.current.rows.length,3);
});


test('CFR1 parcel import status ordering preserves first-upload eligibility time',()=>{
  const runtime=readFileSync(resolve(root,'js/240-operation-runtime.js'),'utf8');
  const start=runtime.indexOf('function cfr1SourceIsNewer(candidate,previous){');
  const end=runtime.indexOf('\n  const cfr1BatchRows=',start);
  assert.notEqual(start,-1,'CFR1 source ordering helper exists');
  assert.notEqual(end,-1,'CFR1 batch source boundary exists');
  const context={};vm.createContext(context);
  vm.runInContext(runtime.slice(start,end),context);
  const older={btime:1760000000000,batchTime:1760000000100,ri:90};
  const newer={btime:1760000000000,batchTime:1760000000200,ri:0};
  assert.equal(context.cfr1SourceIsNewer(newer,older),true,'later batch wins when first-upload times match');
  assert.equal(context.cfr1SourceIsNewer(older,newer),false,'earlier batch cannot replace a later status snapshot');
  assert.match(runtime,/btime:Number\(r\?\._badoc_sourceUploadedAt\|\|b\?\.time\|\|0\),batchTime:Number\(b\?\.time\|\|0\)/);
  assert.match(runtime,/const batchTime=Number\(x\.btime\|\|0\)/,'CFR1 eligibility continues to use first-upload time, not the update batch time');
});
test('storage health and local recovery export are exposed',()=>{
  assert.match(core,/__badocGetStorageHealth/);assert.match(core,/__badocExportLocalParcelBackup/);
  const health=readFileSync(resolve(root,'js/500-health-ui.js'),'utf8');
  assert.match(health,/shExportParcelBackup/);
});
test('parcel batch storage drops derived copies and restores the same in-memory shape',()=>{
  const start=core.indexOf('function serializeParcelBatchForStorage(batch){');
  const end=core.indexOf('\nasync function loadBatches(){',start);
  assert.notEqual(start,-1,'parcel storage serializer exists');
  assert.notEqual(end,-1,'parcel storage hydration boundary exists');
  const context={
    classify(rows){
      return {
        valid:rows.filter(row=>row.scope==='valid').map(row=>({...row,_area:'Badoc'})),
        mis:rows.filter(row=>row.scope==='mis').map(row=>({...row,_area:'Misrouted'}))
      };
    }
  };
  vm.createContext(context);
  vm.runInContext(core.slice(start,end),context);
  const sourceRows=Array.from({length:100},(_,index)=>({
    'SLS Tracking Number':'SPEPH'+String(index).padStart(12,'0'),
    'Order ID':'OID-'+index,
    'Town Name':index%2?'BADOC':'OTHER',
    'Current Station':'BADOC HUB',
    'Destination Station':'BADOC HUB',
    'Status':'In Transit',
    '_badoc_sourceUploadedAt':1760000000000+index,
    '_badoc_sourceBatchId':'batch-source-1',
    'scope':index%2?'valid':'mis',
    'Custom SPX Column':'preserve this original field'
  }));
  const classified=context.classify(sourceRows);
  const input={name:'export.csv',time:1760000000000,rows:sourceRows,valid:classified.valid,mis:classified.mis};
  const stored=context.serializeParcelBatchForStorage(input);
  assert.deepEqual(Object.keys(stored).sort(),['name','rows','time']);
  assert.deepEqual(JSON.parse(JSON.stringify(stored.rows)),sourceRows);
  const legacySize=Buffer.byteLength(JSON.stringify(input));
  const compactSize=Buffer.byteLength(JSON.stringify(stored));
  assert.ok(compactSize<legacySize,'stored batch omits repeated derived parcel arrays');
  const legacyRecord={...stored,valid:[{stale:true}],mis:[{stale:true}]};
  const restored=context.hydrateParcelBatchFromStorage(legacyRecord);
  assert.deepEqual(JSON.parse(JSON.stringify(restored.rows)),sourceRows);
  assert.equal(restored.valid.length,50);
  assert.equal(restored.mis.length,50);
  assert.equal(restored.valid[0]._area,'Badoc');
  assert.equal(restored.mis[0]._area,'Misrouted');
  assert.equal(Object.hasOwn(restored.rows[0],'_area'),false,'classification must not mutate the original parcel rows');
});

test('existing parcel batches are compacted on load and remain backward compatible',()=>{
  assert.match(core,/const needsCompaction=stored\.some\(b=>b&&\([\s\S]*hasOwnProperty\.call\(b,"valid"\)[\s\S]*hasOwnProperty\.call\(b,"mis"\)/);
  assert.match(core,/\.map\(hydrateParcelBatchFromStorage\)/);
  assert.match(core,/if\(needsCompaction\)\{[\s\S]*await saveBatches\(\)/);
  assert.match(core,/const copy=serializeParcelBatchForStorage\(b\)/);
});
test('Chrome and Firefox extension manifests exist and reference their background entrypoints',()=>{
  const chrome=JSON.parse(readFileSync(resolve(root,'extension/manifest.json'),'utf8'));
  const firefox=JSON.parse(readFileSync(resolve(root,'extension-firefox/manifest.json'),'utf8'));
  assert.equal(chrome.manifest_version,3);assert.ok(existsSync(resolve(root,'extension',chrome.background.service_worker)));
  assert.ok(existsSync(resolve(root,'extension-firefox',firefox.background.scripts?.[0]||firefox.background.service_worker||'')));
});
test('cloud uploads and cloud clears share a cross-device writer lease',()=>{
  const cloud=readFileSync(resolve(root,'js/210-shared-cloud-sync.js'),'utf8');
  assert.match(cloud,/badoc-shared-file-writer-v1/);
  assert.match(cloud,/await acquireSharedFileWriterLease\(\);sharedWriterLease=true/);
  assert.match(cloud,/if\(sharedWriterLease\)await releaseSharedFileWriterLease\(\)/);
});
test('Actual Scanned OnHold history is merged and synchronized through the shared cloud snapshot',()=>{
  const cloud=readFileSync(resolve(root,'js/210-shared-cloud-sync.js'),'utf8');
  const history=readFileSync(resolve(root,'js/580-actual-scanned-onhold-history.js'),'utf8');
  assert.match(cloud,/window\.__badocCloudSaveActualScannedOnholdHistory=async function/);
  assert.match(cloud,/window\.__badocCloudLoadActualScannedOnholdHistory=async function/);
  assert.match(cloud,/window\.__badocActualScannedOnholdHistoryCloudRows=mergeOnholdHistoryLedger\(\[\],record\.onholdHistory\)/);
  assert.match(cloud,/onholdHistoryCount:onholdHistory\.length/);
  assert.match(history,/window\.__badocActualScannedOnholdHistoryCloudRows\) \? window\.__badocActualScannedOnholdHistoryCloudRows/);
  assert.doesNotMatch(history,/\.\.\.\(Array\.isArray\(window\.__badocActualScannedOnholdHistoryRows\)/);
  assert.match(cloud,/window\.__badocCloudSaveRidersData=async function/);
  assert.match(cloud,/Riders Data cloud read-back verification failed/);
  assert.match(cloud,/const RIDERS_LOCAL_CACHE_KEY="badoc_riders_data_v1"/);
  assert.match(cloud,/if\(!f\)return;/);
  assert.doesNotMatch(cloud,/const f=e\.target\.files\?\.\[0\];if\(!f\|\|!started\)return/);
  assert.match(cloud,/OnHold history cloud read-back verification failed/);
  assert.match(history,/const loadCloud = window\.__badocCloudLoadActualScannedOnholdHistory/);
  assert.match(history,/const AT_NUMBER_ALIASES = \["AT Number", "AT No"\]/);
  assert.match(history,/refreshSharedHistoryFromCloud/);
  assert.match(cloud,/window\.__badocRidersDataCloudLoaded!==true/);
  assert.match(cloud,/window\.__badocReloadSharedRidersData=async function/);
  assert.match(cloud,/mergeOnholdHistoryLedger\(record\?\.onholdHistory,window\.__badocActualScannedOnholdHistoryRows\)/);
  assert.match(history,/queueCloudHistorySync\(changed\)/);
  assert.match(history,/badoc:actual-scanned-onhold-history-updated/);
  assert.match(history,/pendingSharedHistoryRows/);

  const start=cloud.indexOf('function mergeOnholdHistoryLedger(');
  const end=cloud.indexOf('\n\n  function status(t)',start);
  assert.notEqual(start,-1);assert.notEqual(end,-1);
  const context={};
  vm.createContext(context);
  vm.runInContext(cloud.slice(start,end)+';this.mergeOnholdHistoryLedger=mergeOnholdHistoryLedger;',context);
  const original={key:'2026-11-29|SPEPH123',tn:'SPEPH123',trackingKey:'SPEPH123',onholdDate:'2026-11-29',onholdAt:'first-event',riderId:'1001',riderName:'Rider A'};
  const merged=context.mergeOnholdHistoryLedger([original],[{...original,riderId:'',riderName:'',onholdAt:'later-event',town:'Badoc',vehicle:'3WH'}]);
  assert.equal(merged.length,1);
  assert.equal(merged[0].onholdAt,'first-event');
  assert.equal(merged[0].riderId,'1001');
  assert.equal(merged[0].riderName,'Rider A');
  assert.equal(merged[0].town,'Badoc');
  assert.equal(merged[0].vehicle,'3WH');
});
test('unmatched exemption entries retain the saved identifier in parcel details',()=>{
  const runtime=readFileSync(resolve(root,'js/240-operation-runtime.js'),'utf8');
  assert.match(runtime,/:\{orderId:raw\|\|"—",status:"EXEMPTED · parcel details not loaded",town:"—",scannedTime:"",rider:""\}/);
  assert.match(runtime,/:\{orderId:match\.orderId\|\|raw\|\|""/);
});
test('Actual Scanned resolves common vehicle labels and unique first/last-name roster matches',()=>{
  const actual=readFileSync(resolve(root,'actual-scanned.js'),'utf8');
  const start=actual.indexOf('function norm(v)');
  const end=actual.indexOf('function assignmentMap',start);
  assert.notEqual(start,-1);assert.notEqual(end,-1);
  const factory=new Function('ridersData',actual.slice(start,end)+';return {vehicle,riderNameLooseKey,rosterIndexes};');
  const api=factory([
    {'Driver ID':'298210','Driver Name':'Jian A. Tangonan Taclay','Vehicle Type':'3-Wheeler'},
    {'Driver ID':'266822','Driver Name':'Mark Paul Aganus De Guzman','Vehicle Type':'2W'},
    {'Driver ID':'267929','Driver Name':'Roderick Evangelista Valido','Vehicle Type':'Flexi'}
  ]);
  assert.equal(api.vehicle('3-Wheeler'),'3WH');
  assert.equal(api.vehicle('2 Wheel Vehicle'),'2WH');
  assert.equal(api.vehicle('Motorbike'),'2WH');
  assert.equal(api.vehicle('Flexi Rider'),'FLEXI');
  const roster=api.rosterIndexes();
  assert.equal(roster.count,3);
  assert.equal(roster.byLooseName.get(api.riderNameLooseKey('Jian Anthony Tangonan Taclay'))['Driver ID'],'298210');
});

test('scheduled EOD runner waits for the 11 PM Manila window and tolerates queued schedules',()=>{
  const automation=readFileSync(resolve(root,'tools/auto-reset.mjs'),'utf8');
  const workflow=readFileSync(resolve(root,'.github/workflows/auto-reset.yml'),'utf8');
  assert.ok(automation.includes('async function waitForScheduledResetWindow()'));
  assert.ok(automation.includes('await waitForScheduledResetWindow()'));
  assert.ok(automation.includes('T23:00:00+08:00'));
  assert.ok(automation.includes('startedAt.hour < 2 ? addDays(startedAt.date, -1) : startedAt.date'));
  assert.ok(workflow.includes("cron: '0 13 * * *'"));
  assert.ok(workflow.includes("cron: '10 17 * * *'"));
  assert.ok(workflow.includes('timeout-minutes: 360'));
  assert.ok(automation.includes('function clearStartWindowOpen(t)'));
  assert.ok(automation.includes('if((IS_SCHEDULED||IS_RECOVER)&&!clearStartWindowOpen(windowCheckAt))'));
  assert.ok(automation.includes('CLEAR PRIORITY: EOD snapshot and CFR summary are already verified'));
  assert.ok(automation.includes('if (!skipLiveRefreshForVerifiedEod)'));
  assert.ok(automation.includes('t.hour === 1 && t.minute >= 30'));
  assert.ok(automation.includes('t.hour < 2'));
  assert.ok(!automation.includes('IS_RECOVER || inResetWindow(t)'));
  assert.ok(!workflow.includes("cron: '23 17"));
  assert.ok(!workflow.includes("cron: '40 17"));
  assert.ok(!workflow.includes("cron: '23 18"));
  assert.ok(!workflow.includes("cron: '53 18"));
  assert.ok(!workflow.includes("cron: '23 19"));
  assert.ok(!workflow.includes("cron: '47 19"));
});

test('live EOD banner reports cloud verification instead of claiming Capture Now is required',()=>{
  const eod=readFileSync(resolve(root,'js/410-cloud-daily-history.js'),'utf8');
  assert.ok(eod.includes('async function refreshLiveEodStatus'));
  assert.ok(eod.includes('if(status?.final)'));
  assert.ok(eod.includes('if(status?.exists)'));
  assert.ok(eod.includes('__badocEodAutosaveLast'));
  assert.ok(eod.includes('historyCapturedAt:hasHistory?clean(h.capturedAt):""'));
  assert.ok(!eod.includes('Live view of today — not saved until you tap Capture Now'));
});


test('scheduled and confirmed recovery EOD clears are blocked at 2 AM and start by 1:30 AM',()=>{
  const automation=readFileSync(resolve(root,'tools/auto-reset.mjs'),'utf8');
  const workflow=readFileSync(resolve(root,'.github/workflows/auto-reset.yml'),'utf8');
  const reset=readFileSync(resolve(root,'js/360-daily-operational-reset.js'),'utf8');
  assert.ok(automation.includes('(t.date === resetDate && t.hour < 2)'));
  assert.ok(automation.includes('function clearStartWindowOpen(t)'));
  assert.ok(automation.includes('t.hour === 1 && t.minute >= 30'));
  assert.ok(reset.includes('function resetWindowOpen(resetDay'));
  assert.ok(reset.includes('function resetClearStartOpen(resetDay'));
  assert.ok(reset.includes('if(!resetClearStartOpen(today,beforeClearNow))'));
  assert.ok(reset.includes('2:00 AM Manila hard cutoff passed before the full operational clear completed'));
  assert.ok(!reset.includes('if(!force&&now.getHours()>=4'));
  assert.ok(workflow.includes("cron: '10 17 * * *'"));
  assert.ok(!workflow.includes("cron: '23 18"));
  assert.ok(!workflow.includes("cron: '53 18"));
  assert.ok(!workflow.includes("cron: '23 19"));
  assert.ok(!workflow.includes("cron: '47 19"));
});

test('paired EOD save and reset never continue destructive work after the Manila cutoff',()=>{
  const history=readFileSync(resolve(root,'js/410-cloud-daily-history.js'),'utf8');
  const reset=readFileSync(resolve(root,'js/360-daily-operational-reset.js'),'utf8');
  const automation=readFileSync(resolve(root,'tools/auto-reset.mjs'),'utf8');
  assert.match(history,/function assertEodWriteOpen/);
  assert.match(history,/The 2:00 AM Manila EOD save cutoff has passed/);
  assert.match(history,/captureId/);
  assert.match(reset,/function assertBeforeResetCutoff/);
  assert.match(reset,/assertBeforeResetCutoff\(resetDay,/);
  assert.match(automation,/function assertBeforeHardCutoff/);
  assert.match(automation,/page\.close\(\)\.catch/);
  assert.match(automation,/1:30 AM Manila/);
});

test('daily reset preserves the Assigned Today ledger used by Actual Scanned by Riders',()=>{
  const reset=readFileSync(resolve(root,'js/360-daily-operational-reset.js'),'utf8');
  const cloud=readFileSync(resolve(root,'js/210-shared-cloud-sync.js'),'utf8');
  const actual=readFileSync(resolve(root,'actual-scanned.js'),'utf8');
  const localStart=reset.indexOf('async function clearLocalWorkingData');
  const localEnd=reset.indexOf('\n  async function finishLocalDeviceReset',localStart);
  assert.notEqual(localStart,-1,'daily local working-data clear exists');
  assert.notEqual(localEnd,-1,'local clear block boundary exists');
  const localClear=reset.slice(localStart,localEnd);
  assert.doesNotMatch(localClear,/actualScannedAssignedLedger|badoc_actual_scanned_assigned|assigned-today/i);

  const sharedStart=cloud.indexOf('window.__badocClearAllSharedData=async function(){');
  const sharedEnd=cloud.indexOf('\n  async function clearShared',sharedStart);
  assert.notEqual(sharedStart,-1,'shared operational clear exists');
  assert.notEqual(sharedEnd,-1,'shared clear boundary exists');
  const sharedClear=cloud.slice(sharedStart,sharedEnd);
  assert.match(sharedClear,/clearShared\("upload"\)/);
  assert.match(sharedClear,/clearShared\("linehaul"\)/);
  assert.doesNotMatch(sharedClear,/assignedToday|assigned-today|ActualScanned/i);
  assert.match(actual,/window\.__badocActualScannedAssignedLedgerRows/);
  assert.match(actual,/const rows=all\.filter\(r=>r\.date===today\)/);
});

test('Performance report uses same-day Assignment Task AT Numbers and Actual Scanned rider totals',()=>{
  const reports=readFileSync(resolve(root,'js/090-reports-tabs.js'),'utf8');
  const actualHistory=readFileSync(resolve(root,'js/580-actual-scanned-onhold-history.js'),'utf8');
  const extensionContent=readFileSync(resolve(root,'extension/content.js'),'utf8');
  const extensionManifest=JSON.parse(readFileSync(resolve(root,'extension/manifest.json'),'utf8'));
  const index=readFileSync(resolve(root,'index.html'),'utf8');
  assert.match(reports,/async function ensurePerformanceAssignmentTask/);
  assert.match(reports,/window\.__badocRequestAssignmentTaskExport/);
  assert.match(reports,/badoc:assignment-task-updated/);
  assert.match(reports,/"Task ID","Assignment Task ID","AT Number"/);
  assert.match(reports,/"Driver ID","Rider ID"/);
  assert.match(reports,/"Driver name","Driver Name","Rider Name"/);
  assert.match(reports,/rowsToTsv\(result\.rows,false\)/);
  assert.match(reports,/function performanceBuildSummaryRow\(rows,date\)/);
  assert.match(reports,/function performanceParseCsvRows\(csvText\)/);
  assert.match(reports,/function performanceBuildInvalidPoohIndex\(sheetRows,date\)/);
  assert.match(reports,/function performanceApplyInvalidPoohIndex\(reportRows,index\)/);
  assert.match(reports,/async function fetchPerformanceInvalidPoohSheetCsv\(\)/);
  assert.match(extensionContent,/BADOC_FETCH_PERFORMANCE_INVALID_POOH_SHEET/);
  assert.match(extensionContent,/11heDz_BMJPM9UDXEZ5nF4cyi6t53pbcLk--1cI62-70/);
  assert.match(extensionContent,/gid=2073463893/);
  assert.equal(extensionManifest.version,"3.2");
  assert.match(reports,/"RIDER NAME":Array\.isArray\(rows\)\?rows\.length:0/);
  assert.match(reports,/delivered\/grandTotal\*100/);
  assert.match(reports,/background:#c00000;color:#ffffff;font-family:Arial,sans-serif;font-size:22px;font-weight:700/);
  assert.match(reports,/line-height:26px;text-align:center;vertical-align:middle;height:36px/);
  assert.match(reports,/<tr style=\\"height:36px;\\">/);
  assert.match(reports,/headers\.slice\(3\)/);
  assert.match(reports,/copyPerformanceSummary\(button,summaryRow\)/);
  assert.match(reports,/"INVALID POOH":trackingNumbers\.size\?trackingNumbers\.size:""/);
  assert.match(reports,/"REASON":reasons\.size\?\[\.\.\.reasons\]\.join/);
  assert.match(reports,/Invalid POOH Google Sheet was not loaded/);
  assert.match(reports,/key==="performance-summary"/);
  assert.match(reports,/without headers or dispatched summary/);
  assert.match(index,/data-report-copy="performance-summary"/);
  assert.match(index,/Dispatched Summary/);
  assert.match(index,/2 actions/);
  assert.doesNotMatch(reports,/copyPerformanceReport\(button,result\.rows,summaryRow\)/);
  assert.match(reports,/window\.__badocGetActualScannedByRidersReportRows/);
  assert.match(reports,/"POUCH":grandTotal/);
  assert.match(reports,/"BULKIES":0/);
  assert.match(reports,/"INVALID POOH":""/);
  assert.match(reports,/"REASON":""/);
  assert.match(actualHistory,/window\.__badocGetActualScannedByRidersReportRows/);
});

test('Invalid POOH header-only Google Sheet remains a valid empty data source',()=>{
  const reports=readFileSync(resolve(root,'js/090-reports-tabs.js'),'utf8');
  const parserStart=reports.indexOf('function performanceParseCsvRows(csvText){');
  const parserEnd=reports.indexOf('function performanceDateKey(value){',parserStart);
  const indexStart=reports.indexOf('function performanceBuildInvalidPoohIndex(sheetRows,date){');
  const indexEnd=reports.indexOf('function performanceApplyInvalidPoohIndex(reportRows,index){',indexStart);
  assert.ok(parserStart>=0&&parserEnd>parserStart,'CSV parser is present');
  assert.ok(indexStart>=0&&indexEnd>indexStart,'Invalid POOH index builder is present');
  const helpers=[
    'function performanceResolveHeader(rows,aliases){',
    '  const headers=Object.keys((Array.isArray(rows)?rows:[]).find(row=>row&&typeof row==="object")||{});',
    '  const normalized=value=>String(value??"").trim().toUpperCase().replace(/[^A-Z0-9]/g,"");',
    '  const lookup=new Map(headers.map(header=>[normalized(header),header]));',
    '  for(const alias of aliases){const found=lookup.get(normalized(alias));if(found)return found;}',
    '  return "";',
    '}',
    'function performanceNormalizeKey(value){return String(value??"").trim().toUpperCase().replace(/[^A-Z0-9]/g,"");}',
    'function performanceNormalizeRiderId(value){return performanceNormalizeKey(value).replace(/\\.0+$/,"");}',
    'function performanceDateKey(){return "";}'
  ].join('\n');
  const context={};vm.createContext(context);
  vm.runInContext(helpers+reports.slice(parserStart,parserEnd)+reports.slice(indexStart,indexEnd)+
    '\nthis.parse=performanceParseCsvRows;this.buildIndex=performanceBuildInvalidPoohIndex;',context);
  const rows=context.parse("Date,ID,TRACKING NUMBER,OHP REMARKS,FINDINGS,REMARKS\r\n");
  assert.equal(rows.length,1,'header-only CSV retains one empty schema row');
  assert.deepEqual(Object.keys(rows[0]),["Date","ID","TRACKING NUMBER","OHP REMARKS","FINDINGS","REMARKS"]);
  const index=context.buildIndex(rows,"2026-12-22");
  assert.equal(index.idColumnFound,true);
  assert.equal(index.trackingColumnFound,true);
  assert.equal(index.matchingInvalidRows,0);
  assert.equal(index.byRider.size,0);
});

test('daily reset script recognizes a valid empty parcel dataset',()=>{
  const reset=readFileSync(resolve(root,'tools/auto-reset.mjs'),'utf8');
  assert.match(reset,/Array\.isArray\(current\.valid\).*Array\.isArray\(current\.mis\).*Array\.isArray\(current\.rows\)/s);
});

test('daily reset targets the next Manila day at the 11 PM cutoff',()=>{
  const reset=readFileSync(resolve(root,'js/360-daily-operational-reset.js'),'utf8');
  const start=reset.indexOf('  function dayKey(');
  const end=reset.indexOf('  function localResetDate()',start);
  assert.notEqual(start,-1,'reset date helper exists');
  assert.notEqual(end,-1,'reset date helper section ends');
  const sandbox={__badocTime:{manilaDate:()=>new Date(2026,11,6,23,0,0)}};
  vm.createContext(sandbox);
  vm.runInContext(reset.slice(start,end),sandbox);
  assert.equal(sandbox.resetDayFor(new Date(2026,11,6,22,59,0)),'2026-12-06');
  assert.equal(sandbox.resetDayFor(new Date(2026,11,6,23,0,0)),'2026-12-07');
  assert.equal(sandbox.resetDayFor(new Date(2026,11,7,0,5,0)),'2026-12-07');
  assert.equal(sandbox.shiftDay('2026-12-07',-1),'2026-12-06');
  assert.equal(sandbox.resetWindowOpen('2026-12-07',new Date(2026,11,6,23,0,0)),true);
  assert.equal(sandbox.resetClearStartOpen('2026-12-07',new Date(2026,11,6,23,0,0)),true);
  assert.equal(sandbox.resetWindowOpen('2026-12-07',new Date(2026,11,7,1,29,0)),true);
  assert.equal(sandbox.resetClearStartOpen('2026-12-07',new Date(2026,11,7,1,29,0)),true);
  assert.equal(sandbox.resetWindowOpen('2026-12-07',new Date(2026,11,7,1,30,0)),true);
  assert.equal(sandbox.resetClearStartOpen('2026-12-07',new Date(2026,11,7,1,30,0)),false);
  assert.equal(sandbox.resetWindowOpen('2026-12-07',new Date(2026,11,7,2,0,0)),false);
  assert.equal(sandbox.resetClearStartOpen('2026-12-07',new Date(2026,11,7,2,0,0)),false);
});

test('Pickup yesterday EOD summary popup appears once per Manila day per browser',()=>{
  const popup=readFileSync(resolve(root,'js/600-yesterday-summary.js'),'utf8');
  const index=readFileSync(resolve(root,'index.html'),'utf8');
  assert.match(index,/js\/600-yesterday-summary\.js\?v=/,'dashboard loads the yesterday summary popup');
  assert.match(popup,/if\(window\.__BADOC_GITHUB_AUTOMATION_HOLD_RESET===true\)return/,'popup is suppressed during automated save and clear');
  assert.match(popup,/const KEY='badoc_yesterday_summary_seen'/,'popup uses a per-browser local-storage key');
  assert.match(popup,/localStorage\.getItem\(KEY\)===day\(0\)/,'popup checks whether it has already appeared today in Manila time');
  assert.match(popup,/localStorage\.setItem\(KEY,day\(0\)\)/,'popup records that it has appeared for today');
  assert.match(popup,/__badocLoadDailyHistorySnapshot\(date\)/,'popup reads the saved Daily History snapshot');
  assert.match(popup,/const date=day\(1\)/,'popup displays the previous Manila calendar day');
  assert.doesNotMatch(popup,/\['Redeliver',/,'Redeliver is not shown in the popup');
  assert.doesNotMatch(popup,/\['RTS',/,'RTS is not shown in the popup');
  const pctStart=popup.indexOf('  const pct=');
  const pctEnd=popup.indexOf('  function show(',pctStart);
  const formatPct=vm.runInNewContext(popup.slice(pctStart,pctEnd)+'; pct');
  assert.equal(formatPct('93.35664335664336%'),'93.36%');
  assert.equal(formatPct('97.05882352941177'),'97.06%');
});

test('daily Pickup baseline retention keeps the just-closed date and prunes older Orders/Tasks files',()=>{
  const cloud=readFileSync(resolve(root,'js/520-pickup-cloud-sync.js'),'utf8');
  const reset=readFileSync(resolve(root,'js/360-daily-operational-reset.js'),'utf8');
  const helperStart=cloud.indexOf('  function pickupBaselinePathsToDelete(');
  const helperEnd=cloud.indexOf('  async function pruneCloudBaselines(',helperStart);
  assert.notEqual(helperStart,-1,'Pickup baseline retention selector exists');
  assert.notEqual(helperEnd,-1,'Pickup baseline cloud cleanup follows the selector');
  const sandbox={BASELINE_PREFIX:'current/pickup-baselines'};
  vm.createContext(sandbox);
  vm.runInContext(cloud.slice(helperStart,helperEnd),sandbox);
  const paths=sandbox.pickupBaselinePathsToDelete([
    {name:'2027-01-01-orders.json'},
    {name:'2027-01-01-tasks.json'},
    {name:'2027-01-02-orders.json'},
    {name:'2027-01-02-tasks.json'},
    {name:'2027-01-03-orders.json'},
    {name:'2027-01-01-other.json'},
    {name:'folder'}
  ],'2027-01-02');
  assert.deepEqual(Array.from(paths),[
    'current/pickup-baselines/2027-01-01-orders.json',
    'current/pickup-baselines/2027-01-01-tasks.json'
  ]);
  assert.match(cloud,/storage\(\)\.list\(BASELINE_PREFIX,\{limit,offset/,'cloud cleanup lists baseline files with pagination');
  assert.match(cloud,/storage\(\)\.remove\(batch\)/,'old baseline files are deleted from shared cloud');
  assert.match(reset,/const BASELINE_PRUNE_LOCAL=/,'successful cleanup is remembered per reset day');
  assert.match(reset,/const retainFromDate=shiftDay\(resetDay,-1\)/,'the operational date is retained for Copy for Sheet');
  assert.match(reset,/await pruneOldPickupBaselines\(today\)/,'daily reset retries cleanup after the reset is already complete');
  assert.match(reset,/await pruneOldPickupBaselines\(resetDay\)/,'peer-device reset recovery also runs cleanup');
  assert.match(reset,/await pruneOldPickupBaselines\(resetDay\);\s*setResetStatus\("done",\{method:"settings-clear-all-data"/,'Settings Clear All Data also runs cleanup after the verified EOD marker');
  const index=readFileSync(resolve(root,'index.html'),'utf8');
  assert.match(index,/Historical cloud First Mile baselines keep the just-closed operational date for Copy for Sheet and the next reset date/,'Settings explains the two-date retention window');
  assert.match(index,/Older Orders\/Tasks baseline files are automatically removed during daily reset/,'Settings explains automatic deletion of older baselines');
});

test('daily reset verifies one paired EOD capture before clearing operational sources',()=>{
  const reset=readFileSync(resolve(root,'js/360-daily-operational-reset.js'),'utf8');
  const pairedSave=reset.indexOf('await window.__badocCaptureDailyEod("pre-reset",operationalDate)');
  const sharedClear=reset.indexOf('await window.__badocClearAllSharedData()');
  const cfrClear=reset.indexOf('await window.__badocCfr1CloudSync.resetCloud');
  assert.ok(pairedSave!==-1,'one paired EOD capture is required');
  assert.ok(sharedClear>pairedSave,'shared operational files clear only after the paired EOD capture');
  assert.ok(cfrClear>pairedSave,'CFR1 clears only after the paired EOD capture');
  assert.match(reset,/await hasVerifiedEod\(operationalDate\)/,'paired cloud read-back is mandatory before clear');
  assert.match(reset,/await window\.__badocSharedPullNow\(\)/,'capture refreshes already-synced shared cloud data first');
  assert.match(reset,/await markCloudReset\(client,today\)/,'shared reset marker is committed after cloud clears');
});

test('GitHub automation performs one final refresh and a paired EOD save before clearing',()=>{
  const automation=readFileSync(resolve(root,'tools/auto-reset.mjs'),'utf8');
  assert.match(automation,/shared-cloud refresh/);
  assert.match(automation,/Paired EOD capture verified/);
  assert.match(automation,/Clear only after both cloud snapshots have been saved and read back/i);
  assert.doesNotMatch(automation,/Performing the final 11 PM Manila cloud refresh and EOD capture/);
  assert.doesNotMatch(automation,/Waiting until 12:00 AM Manila/);
  assert.equal((automation.match(/window\.__badocSharedPullNow\(\)/g)||[]).length,1,'only one final shared refresh is performed');
  assert.match(automation,/HARD_CUTOFF_MS/);
});

test('first scheduled reset upgrades a verified provisional EOD pair to final before clearing',()=>{
  const automation=readFileSync(resolve(root,'tools/auto-reset.mjs'),'utf8');
  const helperStart=automation.indexOf('function shouldCaptureFinalEod({');
  const helperEnd=automation.indexOf('\n}\n',helperStart)+2;
  assert.ok(helperStart!==-1&&helperEnd>helperStart,'EOD capture decision helper exists');
  const sandbox={};
  vm.createContext(sandbox);
  vm.runInContext(automation.slice(helperStart,helperEnd)+'\nthis.decide=shouldCaptureFinalEod;',sandbox);
  const decide=sandbox.decide;
  const operationalDate='2026-12-15';
  const firstRunProvisional={
    isRecover:false,afterMidnightRecovery:false,markerDate:null,operationalDate,
    existingEod:true,existingFinal:false,readinessVerified:true
  };
  assert.equal(decide(firstRunProvisional),true,'first scheduled run finalizes a same-date verified provisional pair when the marker is missing');
  assert.equal(decide({...firstRunProvisional,readinessVerified:false}),false,'unverified provisional data cannot be promoted');
  assert.equal(decide({...firstRunProvisional,markerDate:'2026-12-14'}),false,'a dated stale marker remains fail-closed');
  assert.equal(decide({...firstRunProvisional,markerDate:operationalDate}),true,'a normal 11 PM run upgrades a provisional pair with a matching marker');
  assert.equal(decide({...firstRunProvisional,existingFinal:true}),false,'an already-final capture is reused');
  assert.equal(decide({...firstRunProvisional,afterMidnightRecovery:true}),false,'after-midnight recovery never rebuilds yesterday from a provisional pair');
  assert.equal(decide({...firstRunProvisional,afterMidnightRecovery:true,markerDate:operationalDate,existingEod:false}),true,'after-midnight scheduled recovery can capture only when the marker matches and no EOD exists');
  assert.equal(decide({...firstRunProvisional,isRecover:true}),false,'confirmed recovery preserves an existing provisional pair');
  assert.equal(decide({...firstRunProvisional,isRecover:true,existingEod:false}),true,'confirmed recovery may build a pair only when none exists');
  assert.match(automation,/if \(IS_SCHEDULED && !afterMidnightRecovery && !kept\.final\)/,'normal 11 PM clear refuses a reused provisional pair');
  assert.match(automation,/normal 11 PM scheduled reset requires a FINAL EOD capture/,'the safe-stop reason is explicit');
  assert.match(automation,/status\.final!==true/,'a newly captured EOD pair must read back as final');
});

test('daily reset loads EOD Data, captures through its menu, then clears through Settings',()=>{
  const automation=readFileSync(resolve(root,'tools/auto-reset.mjs'),'utf8');
  const eod=readFileSync(resolve(root,'js/410-cloud-daily-history.js'),'utf8');
  const reset=readFileSync(resolve(root,'js/360-daily-operational-reset.js'),'utf8');
  const clear=core.slice(core.indexOf('$("clearData").onclick=async()=>{'),core.indexOf('V1.10 KPI CONNECTION'));
  const openEod=automation.indexOf('button[data-page="dailyHistory"]');
  const capture=automation.indexOf('#dailyHistoryCaptureBtn');
  const confirm=automation.indexOf('Confirm Capture');
  const captureVerified=automation.indexOf('Capture Confirmed');
  const openSettings=automation.indexOf('button[data-page="settings"]');
  const clearButton=automation.indexOf('#clearData');
  const clearConfirmed=automation.indexOf('Confirm Clear All Data');
  assert.ok(openEod!==-1&&capture>openEod,'EOD Data is opened before Capture Now is clicked');
  assert.ok(confirm>capture&&captureVerified>confirm,'Capture Now is confirmed and its success is awaited');
  assert.ok(openSettings>captureVerified&&clearButton>openSettings,'Settings is opened only after EOD capture');
  assert.ok(clearConfirmed>clearButton,'Settings Clear All Data confirmation is required');
  assert.match(automation,/__badocCheckEodReadiness/,'the loaded EOD page must pass readiness before Capture Now');
  assert.match(automation,/Clear All Data Successful/,'automation waits for the Settings clear success result');
  assert.match(eod,/BADOC_GITHUB_AUTOMATION_EOD_DATE/,'Capture Now can target the prior operational date during after-midnight recovery');
  assert.match(eod,/BADOC_GITHUB_AUTOMATION_CAPTURE===true\?"github-cloud-automation":"manual"/,'scheduled menu capture is marked final');
  assert.match(reset,/window\.__badocWithSettingsDailyResetLock/,'Settings clear is protected by the cross-device reset lock');
  assert.match(clear,/window\.__badocWithSettingsDailyResetLock\(performClear\)/,'scheduled automation invokes the actual Settings clear handler');
  assert.match(clear,/__badocClearAllSharedData\(\{includePickupNames:true\}\)/,'Pickup Point names are cleared from shared cloud');
  assert.match(reset,/badoc_first_mile_point_names_v1/,'Pickup Point names are also cleared from local devices');
});
test('EOD save is blocked unless every required source is verified and reset preserves data otherwise',()=>{
  const eod=readFileSync(resolve(root,'js/410-cloud-daily-history.js'),'utf8');
  const cloud=readFileSync(resolve(root,'js/210-shared-cloud-sync.js'),'utf8');
  const reset=readFileSync(resolve(root,'js/360-daily-operational-reset.js'),'utf8');
  const auto=readFileSync(resolve(root,'tools/auto-reset.mjs'),'utf8');
  const history=readFileSync(resolve(root,'js/580-actual-scanned-onhold-history.js'),'utf8');

  assert.match(eod,/async function checkEodReadiness/);
  for(const source of ['parcelCount','assignedToday','ridersData','onHoldHistory','actualScanned','cfr1','linehaul']){
    assert.ok(eod.includes('"'+source+'"')||eod.includes(source+'Ready'),source+' is part of readiness verification');
  }
  assert.match(eod,/actualAttributedRecords\.length>0/,'EOD must wait for date-matched rider-attributed records');
  assert.match(eod,/assignedReady&&Array\.isArray\(window\.__badocActualScannedAssignedLedgerRows\)/,'EOD requires the loaded Assigned Today ledger');
  assert.match(eod,/const maxWaitMs=8\*60\*1000/,'EOD readiness has a bounded eight-minute wait for cloud sources to finish loading');
  assert.match(eod,/setTimeout\(resolve,pollIntervalMs\)/,'EOD rechecks live source readiness while waiting');
  assert.match(eod,/await requireEodReadiness\(date(?:,onProgress)?\)/);
  assert.match(eod,/eodReadiness\?\.complete===true/);
  assert.match(cloud,/window\.__badocEodSharedCloudSources/);
  assert.match(cloud,/setEodCloudSource\("parcelCount"/);
  assert.match(cloud,/setEodCloudSource\("assignedToday"/);
  assert.match(history,/__badocActualScannedOnholdHistoryReadiness/);
  assert.match(reset,/history\.eodReadiness\?\.complete===true/);
  assert.match(reset,/await hasVerifiedEod\(operationalDate\)/);
  assert.match(auto,/waitForEodSourceChecks/);
  assert.match(auto,/window\.__badocCheckEodReadiness/);
  assert.match(auto,/function shouldCaptureFinalEod\(/);
  assert.match(auto,/if \(afterMidnightRecovery\) return !markerIsStale && !existingEod/);
});


test('cloud row insert is atomic and cannot overwrite a concurrent existing row',async()=>{
  const adapter=readFileSync(resolve(root,'js/050-cloud-adapter.js'),'utf8');
  const start=adapter.indexOf('async function insertRowAtomically(table, payload) {');
  assert.notEqual(start,-1,'atomic insert helper exists');
  const end=adapter.indexOf('\n\n  function Query(table)',start);
  assert.notEqual(end,-1,'atomic insert helper boundary exists');
  const store={};
  const isolated={
    getDb:async()=>({}),
    enc:value=>encodeURIComponent(String(value)).replace(/\./g,'%2E')||'_',
    ref:(_db,path)=>({transaction:async update=>{
      const current=Object.prototype.hasOwnProperty.call(store,path)?store[path]:null;
      const next=update(current);
      if(next===undefined)return {committed:false,snapshot:{val:()=>current}};
      store[path]=next;
      return {committed:true,snapshot:{val:()=>next}};
    }}),
    parseRow:node=>node&&typeof node.j==='string'?JSON.parse(node.j):null
  };
  vm.createContext(isolated);
  vm.runInContext(adapter.slice(start,end),isolated);
  const first=await isolated.insertRowAtomically('settings',{id:'global',value:'first'});
  const second=await isolated.insertRowAtomically('settings',{id:'global',value:'second'});
  assert.equal(first.duplicate,false);
  assert.equal(first.row.value,'first');
  assert.equal(second.duplicate,true);
  assert.equal(second.row.value,'first');
});


test('menu navigation defers heavy page rendering and avoids duplicate forecast recalculation',()=>{
  const start=core.indexOf('function showPage(p){');assert.notEqual(start,-1);
  const end=core.indexOf('\n$("parcelIncomingVolumeBtn")',start);assert.notEqual(end,-1);
  const nav=core.slice(start,end);
  assert.match(nav,/requestAnimationFrame/);
  assert.match(nav,/badocMenuRenderToken/);
  assert.doesNotMatch(nav,/updateOperationProgress/);
});

test('Linehaul rendering shares parcel indexes across tasks and clears its detail cache',()=>{
  const start=core.indexOf('function renderLinehaulCore(){');assert.notEqual(start,-1);
  const end=core.indexOf('\nfunction renderLinehaul(){',start);assert.notEqual(end,-1);
  const block=core.slice(start,end);
  const taskLoop=block.indexOf('linehaulTasks.forEach((task,taskIndex)=>{');
  assert.notEqual(taskLoop,-1);
  assert.ok(block.indexOf('const taskMisMap=new Map();')<taskLoop);
  assert.ok(block.indexOf('const parcelOrderIndex=new Set();')<taskLoop);
  const inner=block.slice(taskLoop);
  assert.doesNotMatch(inner,/const taskMisMap=new Map\(\)/);
  assert.doesNotMatch(inner,/const parcelOrderIndex=new Set\(\)/);
  assert.match(block,/detailStore\.clear\(\)/);
});

test('KPI menu reuses fresh sheet data and deduplicates concurrent pulls',()=>{
  assert.match(core,/__badocKpiLastSuccessAt/);
  assert.match(core,/__badocKpiLoadPromise/);
  assert.match(core,/now-lastSuccess<REFRESH_MS/);
});


test('Volume Forecast maps parcel rows once per source dataset and reuses them for filtering',()=>{
  const forecast=readFileSync(resolve(root,'js/510-volume-forecast-board.js'),'utf8');
  assert.match(forecast,/sourceRowsDetailsCache!==d\|\|sourceRowsArrayCache!==boardRows/);
  assert.match(forecast,/sourceRowsCache\.push\(/);
  assert.match(forecast,/selectedRows\(rows\)/);
  assert.doesNotMatch(forecast,/var shown=selectedRows\(\)/);
});

test('Volume Forecast town cards use a single town aggregation instead of filtering the full list per town',()=>{
  const forecast=readFileSync(resolve(root,'js/510-volume-forecast-board.js'),'utf8');
  assert.match(forecast,/function buildTownStats\(rows\)/);
  assert.match(forecast,/var townStats=buildTownStats\(shown\)/);
  const start=forecast.indexOf('function renderTownGroups(');
  const end=forecast.indexOf('function csvCell(',start);
  assert.notEqual(start,-1);assert.notEqual(end,-1);
  const renderer=forecast.slice(start,end);
  assert.doesNotMatch(renderer,/rows\.filter\(/);
  assert.match(renderer,/townStats\.get\(normText\(name\)\)/);
});

test('Volume Forecast skips full rendering while its page is hidden at startup',()=>{
  const forecast=readFileSync(resolve(root,'js/510-volume-forecast-board.js'),'utf8');
  assert.match(forecast,/function init\(\)\{\s*bind\(\);\s*if\(el\("volumeForecastBoard"\)\?\.classList\.contains\("active"\)\)render\(\);/);
});


test('Pickup results hide Record Type and sort assigned rider names ascending',()=>{
  const marker='const columns=[';
  const start=core.indexOf(marker);assert.notEqual(start,-1);
  const end=core.indexOf('if(table&&$("firstMile")',start);assert.notEqual(end,-1);
  const columns=core.slice(start,end);
  assert.doesNotMatch(columns,/Record Type/);
  assert.match(core,/new Intl\.Collator\("en",\{sensitivity:"base",numeric:true\}\)/);
  assert.match(core,/riderCollator\.compare\(a\.rider,b\.rider\)/);
  assert.match(core,/aUnassigned\?1:-1/);
});

test('Pickup results render every filtered row without virtual scrolling or a 2000-row cap',()=>{
  const start=core.indexOf('if(table&&$("firstMile")',core.indexOf('function renderFirstMileCombined'));
  const end=core.indexOf('if(downloadBtn)downloadBtn.disabled=!filtered.length;',start);
  assert.notEqual(start,-1);assert.notEqual(end,-1);
  const render=core.slice(start,end);
  assert.match(render,/visibleGroups\.map\(rowHtml\)\.join\(''\)/);
  assert.doesNotMatch(render,/renderWindow|virtualStart|virtualEnd|maxRows|2000/);
  assert.match(readFileSync(resolve(root,'css/app.css'),'utf8'),/\.first-mile-combined-table\{[\s\S]*?max-height:none!important;[\s\S]*?overflow-y:visible!important;/);
});


test('Pickup CSV export also omits the Record Type field',()=>{
  const start=core.indexOf('$("downloadFirstMileCombined")?.addEventListener("click"');
  const end=core.indexOf('$("downloadFirstMileOrders")',start);
  assert.notEqual(start,-1);assert.notEqual(end,-1);
  const exporter=core.slice(start,end);
  assert.match(exporter,/const headers=\["Order Number","Pickup Task Number"/);
  assert.doesNotMatch(exporter,/Record Type|g\.taskOnly\?"Pickup Task"/);
});


test('Light theme has readable colors for Planning Board, Collapse Menu and Linehaul sync',()=>{
  const css=readFileSync(resolve(root,'css/app.css'),'utf8');
  assert.match(css,/html\[data-theme="light"\] \.side \.planning-board-nav\.open \.planning-board-primary[\s\S]*?background:#e8f2ff!important;[\s\S]*?color:#17436b!important;/);
  assert.match(css,/html\[data-theme="light"\] \.side > \.sidebar-footer > #sideCollapseBtn[\s\S]*?background:#edf5fc!important;[\s\S]*?color:#234967!important;/);
  assert.match(css,/html\[data-theme="light"\] #linehaul #syncLinehaulFromSPX[\s\S]*?background:#1d63bd!important;[\s\S]*?color:#fff!important;/);
});


test('Light mode keeps an expanded non-active Planning Board neutral',()=>{
  const css=readFileSync(resolve(root,'css/app.css'),'utf8');
  assert.match(css,/\.planning-board-nav\.open \.planning-board-primary:not\(\.active\)[\s\S]*?background:transparent!important;[\s\S]*?box-shadow:none!important;/);
  assert.match(css,/\.planning-board-primary\.active\{[\s\S]*?background:#e8f2ff!important;/);
});

test('Light mode recolors the entire sidebar footer and theme switch row',()=>{
  const css=readFileSync(resolve(root,'css/app.css'),'utf8');
  assert.match(css,/html\[data-theme="light"\] \.side > \.sidebar-footer\{[\s\S]*?background:#f4f7fb!important;/);
  assert.match(css,/html\[data-theme="light"\] \.side > \.sidebar-footer > \.theme-switch-row\{[\s\S]*?background:#edf4fa!important;/);
  assert.match(css,/html\[data-theme="light"\] \.side > \.sidebar-footer \.theme-switch-label,[\s\S]*?color:#40566b!important;/);
});


test('Actual Scanned builds its large table only while its page is active',()=>{
  const actual=readFileSync(resolve(root,'actual-scanned.js'),'utf8');
  const history=readFileSync(resolve(root,'js/580-actual-scanned-onhold-history.js'),'utf8');
  const core=readFileSync(resolve(root,'js/120-app-core.js'),'utf8');
  assert.match(actual,/if\(!root\|\|!root\.classList\.contains\("active"\)\)return;/);
  assert.match(history,/if\(!actualPage\|\|!actualPage\.classList\.contains\("active"\)\)return;/);
  const start=core.indexOf('function showPage(p){');
  const end=core.indexOf('\n$("parcelIncomingVolumeBtn")',start);
  assert.notEqual(start,-1);assert.notEqual(end,-1);
  assert.match(core.slice(start,end),/p==="actualScannedByRiders"\)window\.__badocRenderActualScannedByRiders\?\./);
});

test('Dashboard KPI and EOD display do not run unnecessary rapid polling loops',()=>{
  const kpi=readFileSync(resolve(root,'js/270-kpi-tone-sync.js'),'utf8');
  const eod=readFileSync(resolve(root,'js/540-eod-summary-sync.js'),'utf8');
  assert.match(kpi,/addEventListener\("badoc-kpi-data-ready",updateDashboardKpiSummary\)/);
  assert.doesNotMatch(kpi,/__badocEvery\(updateDashboardKpiSummary,5000\)|setInterval\(updateDashboardKpiSummary,5000\)/);
  assert.match(eod,/__badocEvery\(sync,30000\)/);
  assert.match(eod,/if\(e&&e\.textContent!==next\)e\.textContent=next/);
});


test('Pickup task Accepted status is displayed as Assigned, including standalone tasks',()=>{
  const statusStart=core.indexOf('function fmCombinedPickupStatus(group)');
  const statusEnd=core.indexOf('function fmOrderLinksHtml(group)',statusStart);
  assert.notEqual(statusStart,-1);assert.notEqual(statusEnd,-1);
  const status=core.slice(statusStart,statusEnd);
  assert.doesNotMatch(status,/if\(key===\"accepted\"\)return \"Accepted\"/);
  assert.match(status,/return fmTaskStatusLabel\(raw\)\|\|\"Unknown\"/);
  assert.match(core,/accepted\",\"assigned\"/);
  assert.match(core,/\[assignedTaskCount,\"Assigned Tasks\"\]/);
});

test('Pickup Orders with SPX status Created are unassigned and trigger the existing alert system',()=>{
  const riderStart=core.indexOf('function fmAssignedRiderDisplay(group)');
  const riderEnd=core.indexOf('function fmOrderId(row)',riderStart);
  assert.notEqual(riderStart,-1);assert.notEqual(riderEnd,-1);
  const rider=core.slice(riderStart,riderEnd);
  assert.match(rider,/if\(order&&fmNorm\(fmPickupOrderStatus\(order\)\)==="created"\)return "Unassigned"/);

  const statusStart=core.indexOf('function fmCombinedPickupStatus(group)');
  const statusEnd=core.indexOf('function fmOrderLinksHtml(group)',statusStart);
  assert.notEqual(statusStart,-1);assert.notEqual(statusEnd,-1);
  const status=core.slice(statusStart,statusEnd);
  assert.match(status,/if\(fmNorm\(fmPickupOrderStatus\(order\)\)==="created"\)return fmPickupOrderStatus\(order\)\|\|"Created"/);

  const matchStart=core.indexOf('const orderGroups=orderRows.map(order=>{');
  const matchEnd=core.indexOf('// Preserve the existing order-cancellation rule',matchStart);
  assert.notEqual(matchStart,-1);assert.notEqual(matchEnd,-1);
  const matching=core.slice(matchStart,matchEnd);
  assert.match(matching,/const orderStatusKey=fmNorm\(fmPickupOrderStatus\(order\)\)/);
  assert.match(matching,/if\(orderStatusKey==="created"\)\{\s*candidates=\[\]/);
  assert.match(core,/unassigned:"unassigned"/);

  // Created orders enter the same existing new-unassigned detection path,
  // which reuses the configured sound and browser-notification preferences.
  assert.match(core,/\.filter\(g=>fmAssignedRiderDisplay\(g\)==="Unassigned"\)/);
  assert.match(core,/if\(added\)startAlarm\(added\)/);
  assert.match(core,/if\(soundEnabled\)beep\(\)/);
  assert.match(core,/new Notification\("New Unassigned Pickup Detected!"/);
  assert.match(core,/const SOUND_PREF_KEY="badoc_first_mile_alarm_sound_enabled_v1"/);
  assert.match(core,/const BROWSER_NOTIF_PREF_KEY="badoc_first_mile_browser_notifications_enabled_v1"/);
});

test('Standalone pickup tasks explicitly show when no matching order exists',()=>{
  assert.match(core,/group\?\.taskOnly\?\'<span class=\"fm-no-matching-order\">No matching order<\/span>\':\"—\"/);
});


test('Pickup Orders without a task number match by Pickup Point ID and use the latest named rider',()=>{
  const start=core.indexOf('const orderGroups=orderRows.map(order=>{');
  const end=core.indexOf('// Preserve the existing order-cancellation rule',start);
  assert.notEqual(start,-1);assert.notEqual(end,-1);
  const matching=core.slice(start,end);
  assert.match(matching,/\}else if\(pointKey\)\{/);
  assert.match(matching,/const namedCandidates=candidates\.filter\(task=>fmTaskDriverName\(task\)\)/);
  assert.match(matching,/fmLatestTask\(\{tasks:namedCandidates\.length\?namedCandidates:candidates\}\)/);
  assert.match(matching,/else if\(candidates\.length===1\)/);
});

test('Pickup Copy for Sheet restores cancelled order IDs while unmatched task rows keep defaults and a blank order ID',()=>{
  assert.match(core,/let firstMileCancelledOrderGroups=\[\]/);
  assert.match(core,/firstMileCancelledOrderGroups=orderGroups\.filter\(group=>\{/);
  const start=core.indexOf('$("copyFirstMileForSheet")?.addEventListener("click",async()=>{');
  const end=core.indexOf('$("downloadFirstMileCombined")?.addEventListener',start);
  assert.notEqual(start,-1);assert.notEqual(end,-1);
  const copier=core.slice(start,end);
  assert.match(copier,/const sourceGroupsForSheet=sourceGroups\.map\(group=>\{/);
  assert.match(copier,/return matches\.length===1\?matches\[0\]:group/);
  assert.match(copier,/\"\",\s*\/\/ No verified pickup Order ID in SPX Tasks export/);
  assert.match(copier,/const useDefaultPackaging=true/);
  assert.match(copier,/useDefaultPackaging \? \"Non-bulky\" : \"\"/);
  assert.match(copier,/useDefaultPackaging \? \"TRUE\" : \"\"/);
  assert.match(copier,/useDefaultPackaging \? \"Pouch - M\" : \"\"/);
});

test('Pickup task cancellation labels Disabled, Cancelled, and Canceled retain cancelled order associations',()=>{
  const helper=extract('function fmIsDisabledPickupTask(task){','function fmHasPickupTaskNumber(value){');
  const sandbox={
    fmNorm:value=>String(value??"").normalize("NFKC").trim().toLowerCase().replace(/[^a-z0-9]/g,""),
    fmTaskStatusRaw:task=>String(task?.Status??"")
  };
  vm.createContext(sandbox);
  vm.runInContext(helper+String.fromCharCode(10)+"this.check=fmIsDisabledPickupTask;",sandbox);
  assert.equal(sandbox.check({Status:"Disabled"}),true);
  assert.equal(sandbox.check({Status:"Cancelled"}),true);
  assert.equal(sandbox.check({Status:"Canceled"}),true);
  assert.equal(sandbox.check({Status:"Assigned"}),false);
});

test('Pickup combined list excludes cancelled and disabled orders even when a task is disabled',()=>{
  const start=core.indexOf('const eligibleOrderGroups=orderGroups.filter(group=>{');
  const end=core.indexOf('const excludedCancelledWithoutDisabled',start);
  assert.notEqual(start,-1);assert.notEqual(end,-1);
  assert.match(core.slice(start,end),/return !fmIsCancelledPickupOrder\(order\);/);
  assert.doesNotMatch(core.slice(start,end),/taskDisabled/);
});


test('daily reset Clear All Data also resets shared CFR1 and preserves historical/settings data',()=>{
  const start=core.indexOf('$("clearData").onclick=async()=>{');
  const end=core.indexOf('\n};\n\n/*',start);
  assert.notEqual(start,-1,'Clear All Data handler exists');
  assert.notEqual(end,-1,'Clear All Data handler boundary exists');
  const handler=core.slice(start,end);
  assert.match(handler,/__badocClearAllSharedData/);
  assert.match(handler,/await cfr1\.resetCloud\(\)/);
  assert.match(handler,/window\.__badocCfr1LedgerMemory=null/);
  assert.match(handler,/window\.location\.reload\(\)/);
  assert.match(handler,/shared CFR1 ledger/);
  assert.match(handler,/Daily History.*kept/);
  assert.match(handler,/Town\/station settings.*kept/);
});


test('daily reset CFR1 recovery aborts idle no-op transactions to reduce shared-node contention',()=>{
  const start=cloudAdapter.indexOf('function recoverCfr1Reset() {');
  const end=cloudAdapter.indexOf('window.BadocCloud = {',start);
  assert.notEqual(start,-1,'CFR1 recovery function exists');
  assert.notEqual(end,-1,'CFR1 cloud API boundary exists');
  const recovery=cloudAdapter.slice(start,end);
  assert.match(recovery,/if \(!cur \|\| cur\.schema !== "snapshot-v1" \|\| cur\.resetPending !== true\) return;/);
  assert.match(recovery,/if \(cur\.lease && Number\(cur\.lease\.until \|\| 0\) > now\) return;/);
  assert.doesNotMatch(recovery,/return cur;/);
});

test('daily reset CFR1 lease acquisition retries transient maxretry contention with bounded backoff',()=>{
  const start=cloudAdapter.indexOf('function claimCfr1Lease(owner, ttlMs) {');
  const end=cloudAdapter.indexOf('function releaseCfr1Lease',start);
  assert.notEqual(start,-1,'CFR1 lease claim function exists');
  assert.notEqual(end,-1,'CFR1 lease release boundary exists');
  const claim=cloudAdapter.slice(start,end);
  assert.match(claim,/cfr1TransactionWithRetry/);
  assert.match(claim,/CFR1 control lease acquisition/);
  assert.match(cloudAdapter,/attempt < 5/);
  assert.match(cloudAdapter,/maxretry/);
  assert.match(cloudAdapter,/Math\.pow\(2, attempt\)/);
  assert.match(claim,/sameLiveOwner/);
});


test('daily reset CFR1 and Clear All Data use the shared confirmation, loading, result and reload modal',()=>{
  const resetStart=core.indexOf('$("resetCfr1").onclick=async()=>{');
  const clearStart=core.indexOf('$("clearData").onclick=async()=>{',resetStart);
  const clearEnd=core.indexOf('\n};\n\n/*\n V1.10 KPI CONNECTION',clearStart);
  assert.notEqual(resetStart,-1,'Reset CFR1 handler exists');
  assert.notEqual(clearStart,-1,'Clear All Data handler exists');
  assert.notEqual(clearEnd,-1,'Clear All Data handler boundary exists');
  const reset=core.slice(resetStart,clearStart);
  const clear=core.slice(clearStart,clearEnd);
  for(const handler of [reset,clear]){
    assert.match(handler,/badocMaintenanceAsk\(/);
    assert.match(handler,/__badocOperationModalStart/);
    assert.match(handler,/__badocOperationModalUpdate/);
    assert.match(handler,/__badocOperationModalFinish/);
    assert.match(handler,/"success"/);
    assert.match(handler,/"error"/);
    assert.match(handler,/window\.location\.reload\(\)/);
  }
  assert.match(clear,/Step 1 of 4/);
  assert.match(clear,/Step 4 of 4/);
  assert.match(clear,/Some local or shared data may already have been cleared/);
  assert.match(operationModal,/finishCloseAction/);
  assert.match(operationModal,/Reload Dashboard/);
});


test('daily reset Clear All Data removes the separate daily volume snapshot before publishing the cleared parcel version',()=>{
  const start=cloudSync.indexOf('async function clearShared(kind){');
  const end=cloudSync.indexOf('// Capture phase makes sure this layer sees the user\'s action',start);
  assert.notEqual(start,-1,'shared clear function exists');
  assert.notEqual(end,-1,'shared clear function boundary exists');
  const clear=cloudSync.slice(start,end);
  const uploadDelete=clear.indexOf('await remove(path);');
  const snapshotDelete=clear.indexOf('await remove(P.volumeSnapshot);');
  const publish=clear.indexOf('await setState({[field+"_exists"]:false,[field+"_version"]:version});');
  assert.ok(uploadDelete!==-1&&snapshotDelete>uploadDelete,'daily volume snapshot is removed after the parcel upload');
  assert.ok(publish>snapshotDelete,'the cleared parcel version is published only after the snapshot is removed');
  assert.ok(clear.includes('window.__badocVolumeSnapshot=null;'),'the in-memory snapshot is cleared');
  assert.ok(clear.includes('localStorage.removeItem("badoc_daily_volume_snapshot_v1")'),'the local snapshot cache is cleared');
  const applyStart=cloudSync.indexOf('async function applyVolumeSnapshot(){');
  const applyEnd=cloudSync.indexOf('async function applyOnholdExports',applyStart);
  const apply=cloudSync.slice(applyStart,applyEnd);
  assert.ok(apply.includes('if(!b){'));
  assert.ok(apply.includes('window.__badocVolumeSnapshot=null;'));
  assert.ok(apply.includes('localStorage.removeItem("badoc_daily_volume_snapshot_v1")'));
});

test('Reset CFR1 and Clear All Data buttons are displayed side by side in the maintenance row',()=>{
  const panelStart=indexHtml.indexOf('<div class="section settings-panel" id="settingsMaintenancePanel">');
  const panelEnd=indexHtml.indexOf('<div class="section settings-panel" id="settingsAppInfoPanel">',panelStart);
  assert.notEqual(panelStart,-1,'maintenance panel exists');
  assert.notEqual(panelEnd,-1,'maintenance panel boundary exists');
  const panel=indexHtml.slice(panelStart,panelEnd);
  const rowStart=panel.indexOf('<div class="settings-maintenance-buttons">');
  const rowEnd=panel.indexOf('</div>',rowStart);
  assert.notEqual(rowStart,-1,'maintenance button row exists');
  const buttons=panel.slice(rowStart,rowEnd);
  assert.ok(buttons.indexOf('id="resetCfr1"')!==-1,'Reset CFR1 button is in the row');
  assert.ok(buttons.indexOf('id="clearData"')!==-1,'Clear All Data button is in the same row');
  assert.ok(buttons.indexOf('id="resetCfr1"')<buttons.indexOf('id="clearData"'),'Reset CFR1 appears first');
  assert.equal((panel.match(/id="clearData"/g)||[]).length,1,'Clear All Data button appears only once');
});

test('Clear All Data requires only a popup confirmation, not a typed phrase',()=>{
  const start=core.indexOf('$("clearData").onclick=async()=>{');
  const end=core.indexOf("V1.10 KPI CONNECTION",start);
  assert.notEqual(start,-1,'Clear All Data handler exists');
  assert.notEqual(end,-1,'Clear All Data handler boundary exists');
  const handler=core.slice(start,end);
  assert.doesNotMatch(indexHtml,/settingsClearDataWord|Type <strong>CLEAR DATA|placeholder="Type CLEAR DATA"/);
  assert.ok(indexHtml.includes('<button class="btn danger" id="clearData" type="button">Clear all data</button>'));
  assert.doesNotMatch(settingsCenter,/settingsClearDataWord/);
  assert.doesNotMatch(core,/settingsClearDataWord/);
  assert.ok(handler.includes("badocMaintenanceAsk("));
  assert.ok(handler.includes("__badocOperationModalStart"));
  assert.ok(handler.includes("__badocOperationModalFinish"));
  assert.ok(handler.includes("if(clearBtn)clearBtn.disabled=false;"));
});

test('daily reset CFR1 lease is isolated from the frequently updated ledger node',()=>{
  const claimStart=cloudAdapter.indexOf('function claimCfr1Lease(owner, ttlMs) {');
  const claimEnd=cloudAdapter.indexOf('async function renewCfr1Lease',claimStart);
  assert.notEqual(claimStart,-1);assert.notEqual(claimEnd,-1);
  const claim=cloudAdapter.slice(claimStart,claimEnd);
  assert.match(claim,/cfr1LedgerLease/);
  assert.match(claim,/CFR1 control lease acquisition/);
  const renewStart=cloudAdapter.indexOf('async function renewCfr1Lease');
  const renewEnd=cloudAdapter.indexOf('async function activateCfr1Lease',renewStart);
  const renew=cloudAdapter.slice(renewStart,renewEnd);
  assert.match(renew,/cfr1LedgerLease/);
  assert.doesNotMatch(renew,/cfr1LedgerState/);
});

test('daily reset CFR1 fence activation and ledger mutations require the active monotonic fence',()=>{
  assert.match(cloudAdapter,/async function activateCfr1Lease/);
  assert.match(cloudAdapter,/activeOwner: owner/);
  assert.match(cloudAdapter,/activeFence: fence/);
  for(const name of ['writeCfr1Ledger','resetCfr1Ledger','completeCfr1Reset']){
    const start=cloudAdapter.indexOf('function '+name+'(');
    const end=cloudAdapter.indexOf('\n  function ',start+12);
    assert.notEqual(start,-1,name+' exists');
    const body=cloudAdapter.slice(start,end<0?cloudAdapter.length:end);
    assert.match(body,/cur\.activeOwner !== owner/);
    assert.match(body,/cur\.activeFence \|\| 0/);
  }
  assert.match(cfr1Sync,/activateCfr1Lease\(writeOwner,lease\.fence,WRITE_LOCK_TTL\)/);
  assert.match(cfr1Sync,/renewCfr1Lease\(writeOwner,lease\.fence,WRITE_LOCK_TTL\)/);
});

test('daily reset CFR1 keeps a legacy lease mirror to block older app clients during migration',()=>{
  assert.match(cloudAdapter,/schema: "split-v1"/);
  assert.match(cloudAdapter,/legacyLease\.schema !== "split-v1"/);
  assert.match(cloudAdapter,/30 \* 24 \* 60 \* 60 \* 1000/);
});


test('daily reset CFR1 stores only a snapshot pointer in its compact control node',()=>{
  assert.match(cloudAdapter,/cfr1LedgerSnapshots/);
  assert.match(cloudAdapter,/schema: "snapshot-v1"/);
  assert.match(cloudAdapter,/ledgerSnapshot: snapshotKey/);
  assert.match(cloudAdapter,/CFR1 snapshot-pointer publish/);
  assert.match(cloudAdapter,/CFR1 reset marker on compact control node/);
  assert.match(cloudAdapter,/CFR1 reset finalization on compact control node/);
});

test('daily reset CFR1 control transactions no longer activate or mutate the legacy large ledger node',()=>{
  const activateStart=cloudAdapter.indexOf('async function activateCfr1Lease');
  const activateEnd=cloudAdapter.indexOf('function releaseCfr1Lease',activateStart);
  assert.notEqual(activateStart,-1);assert.notEqual(activateEnd,-1);
  const activate=cloudAdapter.slice(activateStart,activateEnd);
  assert.match(activate,/cfr1LedgerLease/);
  assert.doesNotMatch(activate,/cfr1TransactionWithRetry/);
  assert.match(activate,/cfr1LedgerState\/lease/);
  const resetStart=cloudAdapter.indexOf('async function resetCfr1Ledger');
  const resetEnd=cloudAdapter.indexOf('function completeCfr1Reset',resetStart);
  const reset=cloudAdapter.slice(resetStart,resetEnd);
  assert.match(reset,/ref\(db, "cfr1LedgerLease"\)/);
  assert.doesNotMatch(reset,/ref\(db, "cfr1LedgerState"\)/);
});

test('CFR1 permits one-time post-reset Rule A recovery after a fully successful Sync All while preserving Rule B upload cutoff',()=>{
  const runtime=readFileSync(resolve(root,'js/240-operation-runtime.js'),'utf8');
  const start=runtime.indexOf('function badocCfr1MayRestoreFrozenMember(');
  const end=runtime.indexOf('\nwindow.__badocCfr1MayRestoreFrozenMember=',start);
  assert.notEqual(start,-1,'frozen-member recovery helper exists');
  assert.notEqual(end,-1,'frozen-member recovery helper boundary exists');
  const isolated={};
  vm.createContext(isolated);
  vm.runInContext(runtime.slice(start,end)+';globalThis.mayRestore=badocCfr1MayRestoreFrozenMember;',isolated);
  assert.equal(isolated.mayRestore({frozen:true,batchTime:Date.UTC(2026,11,15,16),frozenAt:Date.UTC(2026,11,15,7),fullSyncRebuildReady:true,isRuleA:true}),true,
    'Rule A may recover from a late materialization when the first full post-reset Sync All is ready');
  assert.equal(isolated.mayRestore({frozen:true,batchTime:Date.UTC(2026,11,15,16),frozenAt:Date.UTC(2026,11,15,7),fullSyncRebuildReady:false,isRuleA:true}),false,
    'ordinary later syncs must preserve the 7 AM membership freeze');
  assert.equal(isolated.mayRestore({frozen:true,batchTime:Date.UTC(2026,11,15,16),frozenAt:Date.UTC(2026,11,15,7),fullSyncRebuildReady:true,isRuleA:false}),false,
    'Rule B must not bypass its original upload-time cutoff');
  assert.equal(isolated.mayRestore({frozen:true,batchTime:Date.UTC(2026,11,15,3),frozenAt:Date.UTC(2026,11,15,7),fullSyncRebuildReady:false,isRuleA:false}),true,
    'Rule B rows uploaded by the 7 AM freeze remain restorable');
  assert.equal(isolated.mayRestore({frozen:false,batchTime:0,frozenAt:0,fullSyncRebuildReady:false,isRuleA:true}),true,
    'an unfrozen ledger continues normal eligibility evaluation');
});


test('CFR1 cloud sync ignores an older Manila-date ledger instead of replacing today\'s rebuilt membership',()=>{
  const cloud=readFileSync(resolve(root,'js/200-cfr1-cloud-sync.js'),'utf8');
  const start=cloud.indexOf('  function isCurrentManilaDayLedger(');
  const end=cloud.indexOf('\n  async function downloadLedger()',start);
  assert.notEqual(start,-1);assert.notEqual(end,-1);
  const helperContext={};vm.createContext(helperContext);
  vm.runInContext(cloud.slice(start,end)+';globalThis.isCurrentDay=isCurrentManilaDayLedger;',helperContext);
  assert.equal(helperContext.isCurrentDay({date:'2027-01-02',records:{a:{}}},'2027-01-02'),true);
  assert.equal(helperContext.isCurrentDay({date:'2027-01-01',records:{a:{}}},'2027-01-02'),false);
  assert.equal(helperContext.isCurrentDay({date:'',records:{a:{}}},'2027-01-02'),false);
  assert.match(cloud,/if\(!isCurrentManilaDayLedger\(state\.ledger,today\)\)\{/,'old cloud dates are rejected before hydration');
  assert.match(cloud,/Ignoring stale CFR1 cloud ledger dated/,'the ignored stale ledger is visible in diagnostics');
  assert.match(cloud,/window\.__badocCfr1AwaitingFullSyncGeneration=generation/,'a stale ledger still leaves the current generation awaiting a full Sync All');
});

test('CFR1 cloud sync defers pre-reset device ledgers and only hydrates reset generation before post-reset rebuild',()=>{
  const cloud=readFileSync(resolve(root,'js/200-cfr1-cloud-sync.js'),'utf8');
  assert.match(cloud,/window\.__badocCfr1ResetObservedAt=Date\.now\(\)/);
  assert.match(cloud,/const localGeneration=Number\(ledger\?\._resetGeneration\?\?-1\)/);
  assert.match(cloud,/if\(localGeneration!==generation\)\{/);
  assert.match(cloud,/memoryGeneration!==cloudGeneration/);
  assert.match(cloud,/window\.__badocCfr1LedgerMemory=null/);
  assert.match(cloud,/window\.__badocCfr1AwaitingFullSyncGeneration=generation/);
  assert.match(cloud,/window\.__badocCfr1ResetObservedAt=Date\.now\(\)/);
  assert.match(cloud,/CFR1 publish deferred: this device's ledger predates the shared reset/);
  assert.doesNotMatch(cloud,/if\(localGeneration!==generation\)throw Error\("This device has a pre-reset CFR1 ledger/);
});

test('CFR1 reset barrier blocks stale source rows until a successful post-reset Sync All',()=>{
  const runtime=readFileSync(resolve(root,'js/240-operation-runtime.js'),'utf8');
  assert.match(runtime,/cfr1AwaitingFreshFullSync=.*&&!cfr1FreshFullSyncAfterReset/);
  assert.match(runtime,/if\(!cfr1AwaitingFreshFullSync\)cfr1Rows\.forEach/);
  assert.match(runtime,/Object\.keys\(cfr1Ledger\.records\)\.length===0 && !cfr1AwaitingFreshFullSync/);
  assert.match(runtime,/if\(cfr1FreshFullSyncAfterReset\)window\.__badocCfr1AwaitingFullSyncGeneration=-1/);
});

test('CFR1 full post-reset rebuild is one-time, generation-bound, and requires all Sync All tasks to succeed',()=>{
  const runtime=readFileSync(resolve(root,'js/240-operation-runtime.js'),'utf8');
  const syncAll=readFileSync(resolve(root,'js/480-sync-all.js'),'utf8');
  const helperStart=runtime.indexOf('function badocCfr1CanRebuildAfterFullSync(');
  const helperEnd=runtime.indexOf('window.__badocCfr1CanRebuildAfterFullSync=',helperStart);
  assert.notEqual(helperStart,-1);assert.notEqual(helperEnd,-1);
  const helperContext={};vm.createContext(helperContext);
  vm.runInContext(runtime.slice(helperStart,helperEnd)+';globalThis.canRebuild=badocCfr1CanRebuildAfterFullSync;',helperContext);
  assert.equal(helperContext.canRebuild({resetGeneration:4,resetObservedAt:100,readyAt:200,readyGeneration:4,dashboardRows:1576}),true,
    'a successful Sync All rebuilds from merged dashboard rows without requiring a local batch or local restore flag');
  assert.equal(helperContext.canRebuild({resetGeneration:4,resetObservedAt:100,readyAt:200,readyGeneration:3,dashboardRows:1576}),false,
    'a completion marker from another reset generation cannot rebuild CFR1');
  assert.equal(helperContext.canRebuild({resetGeneration:4,resetObservedAt:100,readyAt:90,readyGeneration:4,dashboardRows:1576}),false,
    'a Sync All completed before the reset cannot rebuild CFR1');
  assert.equal(helperContext.canRebuild({resetGeneration:4,resetObservedAt:100,readyAt:200,readyGeneration:4,dashboardRows:0}),false,
    'an empty merged dashboard population cannot rebuild CFR1');
  const townStart=runtime.indexOf('function badocCfr1NormalizeTown(');
  const townEnd=runtime.indexOf('window.__badocCfr1NormalizeTown=',townStart);
  const townContext={};vm.createContext(townContext);
  vm.runInContext(runtime.slice(townStart,townEnd)+';globalThis.normalizeTown=badocCfr1NormalizeTown;',townContext);
  assert.equal(townContext.normalizeTown('Alay-Nangbabaan (Alay 15-B)'),townContext.normalizeTown('ALAY-NANGBABAAAN (ALAY 15-B)'),
    'SPX and configured Alay 15-B spellings resolve to the same town');
  assert.match(runtime,/cfr1SyncAllReadyAt=Number\(window\.__badocCfr1LastFullSyncReadyAt\|\|0\)/);
  assert.doesNotMatch(runtime,/window\.__badocOnholdExportsLoaded===true&&cfr1BatchRows\.length>0/,
    'local restore state and an original upload batch are not prerequisites for Rule A recovery');
  assert.match(syncAll,/window\.__badocCfr1LastFullSyncReadyAt=readyAt/);
  assert.match(syncAll,/window\.__badocCfr1LastFullSyncResetGeneration=Number\(window\.__badocCfr1ResetGeneration\|\|0\)/);
  assert.match(runtime,/if\(cfr1FreshFullSyncAfterReset\)window\.__badocCfr1AwaitingFullSyncGeneration=-1/);
  assert.match(runtime,/if\(cfr1FreshFullSyncAfterReset&&Number\(cfr1Ledger\._resetGeneration\?\?0\)!==cfr1CloudResetGeneration\)/);
  assert.match(runtime,/cfr1FullSyncRebuildReady=cfr1FreshFullSyncAfterReset&&/);
  assert.match(runtime,/Number\(cfr1Ledger\._fullSyncRebuildGeneration\?\?-1\)!==cfr1ResetGeneration/);
  assert.match(runtime,/cfr1Ledger\._fullSyncRebuildGeneration=cfr1ResetGeneration/);
  assert.match(runtime,/fullSyncRebuiltCount:cfr1FullSyncRebuiltKeys\.size/);
  assert.match(syncAll,/const allSyncStepsSucceeded=states\.every\(state=>state\?\.state==="ok"\)/);
  assert.match(syncAll,/if\(allSyncStepsSucceeded\)\{/);
});

test('daily reset CFR1 read verifies snapshot pointer and revision before returning payload',()=>{
  const start=cloudAdapter.indexOf('async function readCfr1LedgerState');
  const end=cloudAdapter.indexOf('async function ensureCfr1Control',start);
  const reader=cloudAdapter.slice(start,end);
  assert.match(reader,/cfr1LedgerSnapshots/);
  assert.match(reader,/ledgerSnapshot/);
  assert.match(reader,/ledgerRevision/);
  assert.match(reader,/verifySnap/);
});

test('daily reset CFR1 stores ledger payload outside the compact fenced control node',()=>{
  assert.match(cloudAdapter,/cfr1LedgerSnapshots/);
  assert.match(cloudAdapter,/schema: "snapshot-v1"/);
  assert.match(cloudAdapter,/ledgerSnapshot: snapshotKey/);
  assert.match(cloudAdapter,/CFR1 snapshot-pointer publish/);
  assert.match(cloudAdapter,/CFR1 reset marker on compact control node/);
  assert.match(cloudAdapter,/CFR1 reset finalization on compact control node/);
});

test('daily reset CFR1 reset and publish transactions operate only on the compact control node',()=>{
  const resetStart=cloudAdapter.indexOf('async function resetCfr1Ledger');
  const resetEnd=cloudAdapter.indexOf('function completeCfr1Reset',resetStart);
  assert.notEqual(resetStart,-1);assert.notEqual(resetEnd,-1);
  const reset=cloudAdapter.slice(resetStart,resetEnd);
  assert.match(reset,/ref\(db, "cfr1LedgerLease"\)/);
  assert.doesNotMatch(reset,/ref\(db, "cfr1LedgerState"\)/);
  const writeStart=cloudAdapter.indexOf('async function writeCfr1Ledger');
  const writeEnd=cloudAdapter.indexOf('async function resetCfr1Ledger',writeStart);
  const write=cloudAdapter.slice(writeStart,writeEnd);
  assert.match(write,/cfr1LedgerSnapshots/);
  assert.match(write,/ref\(db, "cfr1LedgerLease"\)/);
  assert.doesNotMatch(write,/ref\(db, "cfr1LedgerState"\)/);
});

test('daily reset CFR1 snapshot reader verifies pointer and revision before returning payload',()=>{
  const start=cloudAdapter.indexOf('async function readCfr1LedgerState');
  const end=cloudAdapter.indexOf('async function ensureCfr1Control',start);
  const reader=cloudAdapter.slice(start,end);
  assert.match(reader,/cfr1LedgerSnapshots/);
  assert.match(reader,/ledgerSnapshot/);
  assert.match(reader,/ledgerRevision/);
  assert.match(reader,/verifySnap/);
});


test('daily reset CFR1 failure popup reports read-only compact and legacy lease diagnostics',()=>{
  assert.match(cloudAdapter,/async function getCfr1LeaseDiagnostics\(owner\)/);
  assert.match(cloudAdapter,/controlLeaseRemainingMs/);
  assert.match(cloudAdapter,/legacyLeaseUntil/);
  assert.match(cloudAdapter,/getCfr1LeaseDiagnostics: getCfr1LeaseDiagnostics/);
  assert.match(core,/badocCfr1LeaseDiagnosticRows/);
  assert.match(core,/Compact lock expiry \(Manila\)/);
  assert.match(core,/no lock was forcibly removed/);
});


test('daily reset Settings removes the standalone CFR1 lock-check action but retains reset diagnostics',()=>{
  const settingsHtml=readFileSync(resolve(root,'index.html'),'utf8');
  assert.doesNotMatch(settingsHtml,/id="checkCfr1Lock"/);
  assert.doesNotMatch(settingsHtml,/Check CFR1 Lock/);
  assert.match(settingsHtml,/id="resetCfr1"/);
  assert.doesNotMatch(core,/\$\("checkCfr1Lock"\)/);
  assert.doesNotMatch(core,/Checking CFR1 Lock/);
  assert.match(core,/async function badocCfr1LeaseDiagnosticRows\(\)/);
  assert.match(core,/badocCfr1LeaseDiagnosticRows\(\):\[\]/);
});


test('daily reset CFR1 null-cache seed is fail-closed and never resurrects a prior snapshot',()=>{
  const seedStart=cloudAdapter.indexOf('function cfr1BuildMissingCacheSeed(observed) {');
  const seedEnd=cloudAdapter.indexOf('function cfr1SnapshotKey',seedStart);
  assert.notEqual(seedStart,-1,'CFR1 null-cache seed helper exists');
  assert.notEqual(seedEnd,-1,'CFR1 snapshot-key helper boundary exists');
  const seedSource=cloudAdapter.slice(seedStart,seedEnd);
  const isolated={cfr1Now:()=>1765752185000};
  vm.createContext(isolated);
  vm.runInContext(seedSource+'; this.buildSeed=cfr1BuildMissingCacheSeed;',isolated);
  const seed=isolated.buildSeed({
    fenceCounter:7,activeFence:7,resetGeneration:3,ledgerRevision:22,
    ledgerSnapshot:'old-snapshot-must-not-be-restored',resetPending:false
  });
  assert.equal(seed.schema,'snapshot-v1');
  assert.equal(seed.fenceCounter,7);
  assert.equal(seed.resetGeneration,3);
  assert.equal(seed.resetPending,true);
  assert.equal(seed.ledgerRevision,23);
  assert.equal(seed.ledgerSnapshot,null,'missing control node must not restore an old payload pointer');

  const retryStart=cloudAdapter.indexOf('async function cfr1TransactionWithRetry(reference, updater, label, nullCacheSeed) {');
  const retryEnd=cloudAdapter.indexOf('async function readCfr1ServerSnapshot',retryStart);
  assert.notEqual(retryStart,-1,'shared CFR1 transaction helper exists');
  assert.notEqual(retryEnd,-1,'server-read helper boundary exists');
  const retry=cloudAdapter.slice(retryStart,retryEnd);
  assert.match(retry,/if \(cur == null\)/);
  assert.match(retry,/if \(usedNullCacheSeed\) return;/);
  assert.match(retry,/return nullCacheSeed/);
  assert.match(retry,/var usedNullCacheSeed = false/);

  const claimStart=cloudAdapter.indexOf('function claimCfr1Lease(owner, ttlMs) {');
  const claimEnd=cloudAdapter.indexOf('async function renewCfr1Lease',claimStart);
  const claim=cloudAdapter.slice(claimStart,claimEnd);
  assert.match(claim,/cfr1BuildMissingCacheSeed\(observed\)/);
  assert.doesNotMatch(claim,/cur = cfr1BuildMissingCacheSeed/);
  assert.match(claim,/server-confirmed attempts/);
});



test('daily reset CFR1 reset marker survives an initial null transaction cache and commits against the remote lease',async()=>{
  const retryStart=cloudAdapter.indexOf('async function cfr1TransactionWithRetry(reference, updater, label, nullCacheSeed) {');
  const retryEnd=cloudAdapter.indexOf('async function readCfr1ServerSnapshot',retryStart);
  const seedStart=cloudAdapter.indexOf('function cfr1BuildMissingCacheSeed(observed) {');
  const seedEnd=cloudAdapter.indexOf('function cfr1SnapshotKey',seedStart);
  const resetStart=cloudAdapter.indexOf('async function resetCfr1Ledger(owner, fence, resetDate) {');
  const resetEnd=cloudAdapter.indexOf('function completeCfr1Reset',resetStart);
  assert.notEqual(retryStart,-1,'null-cache transaction wrapper exists');
  assert.notEqual(retryEnd,-1,'server-read helper boundary exists');
  assert.notEqual(seedStart,-1,'fail-closed seed helper exists');
  assert.notEqual(seedEnd,-1,'snapshot key helper boundary exists');
  assert.notEqual(resetStart,-1,'CFR1 reset marker function exists');
  assert.notEqual(resetEnd,-1,'reset completion boundary exists');

  const now=1765752737000;
  let remote={
    schema:'snapshot-v1',fenceCounter:12,activeOwner:'device-test',activeFence:12,
    lease:{owner:'device-test',fence:12,until:now+90000},
    resetGeneration:4,resetPending:false,ledgerRevision:31,
    ledgerSnapshot:'snapshot-before-reset'
  };
  let transactionCalls=0, updaterCalls=0, removedSnapshot='';
  const controlRef={
    transaction:async update=>{
      transactionCalls++;
      // Model the compat SDK's first local callback before its server value is cached.
      let next=update(null);updaterCalls++;
      assert.ok(next && next.schema==='snapshot-v1','null callback must submit a probe seed');
      // The server rejects the null hash because the remote node already exists,
      // then replays the updater with its actual value.
      next=update(remote);updaterCalls++;
      if(next===undefined)return {committed:false,snapshot:{val:()=>remote}};
      remote=next;
      return {committed:true,snapshot:{val:()=>remote}};
    },
    get:async()=>({val:()=>remote})
  };
  const sandbox={
    cfr1Now:()=>now,
    getDb:async()=>({}),
    ref:(_db,path)=>path==='cfr1LedgerLease'?controlRef:{remove:async()=>{removedSnapshot=path;}},
    waitForConnection:async()=>true,
    withTimeout:promise=>promise,
    rememberCloudSuccess:()=>{},
    rememberCloudError:()=>{},
    readCfr1ServerSnapshot:async()=>({val:()=>remote}),
    console
  };
  vm.createContext(sandbox);
  const code=cloudAdapter.slice(retryStart,retryEnd)+
    cloudAdapter.slice(seedStart,seedEnd)+
    cloudAdapter.slice(resetStart,resetEnd)+
    '\nthis.runReset=resetCfr1Ledger;';
  vm.runInContext(code,sandbox);
  const result=await sandbox.runReset('device-test',12,'2026-12-14');
  assert.equal(transactionCalls,1);
  assert.equal(updaterCalls,2);
  assert.equal(result.resetPending,true);
  assert.equal(result.resetGeneration,5);
  assert.equal(result.ledgerSnapshot,null);
  assert.equal(remote.activeOwner,'device-test');
  assert.equal(remote.activeFence,12);
  assert.equal(removedSnapshot,'cfr1LedgerSnapshots/snapshot-before-reset');
});

test('daily reset CFR1 reset marker rejects a fence changed after preflight without clearing the snapshot pointer',async()=>{
  const retryStart=cloudAdapter.indexOf('async function cfr1TransactionWithRetry(reference, updater, label, nullCacheSeed) {');
  const retryEnd=cloudAdapter.indexOf('async function readCfr1ServerSnapshot',retryStart);
  const seedStart=cloudAdapter.indexOf('function cfr1BuildMissingCacheSeed(observed) {');
  const seedEnd=cloudAdapter.indexOf('function cfr1SnapshotKey',seedStart);
  const resetStart=cloudAdapter.indexOf('async function resetCfr1Ledger(owner, fence, resetDate) {');
  const resetEnd=cloudAdapter.indexOf('function completeCfr1Reset',resetStart);
  const now=1765752737000;
  let remote={
    schema:'snapshot-v1',fenceCounter:12,activeOwner:'device-test',activeFence:12,
    lease:{owner:'device-test',fence:12,until:now+90000},
    resetGeneration:4,resetPending:false,ledgerRevision:31,
    ledgerSnapshot:'snapshot-before-reset'
  };
  const controlRef={transaction:async update=>{
    const probe=update(null);
    assert.ok(probe && probe.resetPending===true);
    // Simulate a competing control-node change after the fresh preflight read
    // but before Firebase replays the transaction with its authoritative value.
    remote={...remote,fenceCounter:13,activeFence:13};
    const next=update(remote);
    if(next===undefined)return {committed:false,snapshot:{val:()=>remote}};
    remote=next;
    return {committed:true,snapshot:{val:()=>remote}};
  },get:async()=>({val:()=>remote})};
  const sandbox={
    cfr1Now:()=>now,getDb:async()=>({}),
    ref:(_db,path)=>path==='cfr1LedgerLease'?controlRef:{remove:async()=>{}},
    waitForConnection:async()=>true,withTimeout:promise=>promise,
    rememberCloudSuccess:()=>{},rememberCloudError:()=>{},
    readCfr1ServerSnapshot:async()=>({val:()=>remote}),console
  };
  vm.createContext(sandbox);
  const code=cloudAdapter.slice(retryStart,retryEnd)+
    cloudAdapter.slice(seedStart,seedEnd)+
    cloudAdapter.slice(resetStart,resetEnd)+
    '\nthis.runReset=resetCfr1Ledger;';
  vm.runInContext(code,sandbox);
  await assert.rejects(()=>sandbox.runReset('device-test',12,'2026-12-14'),/cloud lease owner\/fence/);
  assert.equal(remote.ledgerSnapshot,'snapshot-before-reset');
  assert.equal(remote.resetGeneration,4);
});



test('daily reset priority atomically preempts an active ordinary CFR1 writer and fences it out',async()=>{
  const retryStart=cloudAdapter.indexOf('async function cfr1TransactionWithRetry(reference, updater, label, nullCacheSeed) {');
  const retryEnd=cloudAdapter.indexOf('async function readCfr1ServerSnapshot',retryStart);
  const seedStart=cloudAdapter.indexOf('function cfr1BuildMissingCacheSeed(observed) {');
  const seedEnd=cloudAdapter.indexOf('function cfr1SnapshotKey',seedStart);
  const beginStart=cloudAdapter.indexOf('async function beginCfr1Reset(owner, resetDate, ttlMs) {');
  const beginEnd=cloudAdapter.indexOf('async function resetCfr1Ledger',beginStart);
  assert.notEqual(retryStart,-1);assert.notEqual(retryEnd,-1);
  assert.notEqual(seedStart,-1);assert.notEqual(seedEnd,-1);
  assert.notEqual(beginStart,-1);assert.notEqual(beginEnd,-1);

  const now=1765752930000;
  let remote={
    schema:'snapshot-v1',fenceCounter:22,activeOwner:'cfr1-dvp',activeFence:22,
    lease:{owner:'cfr1-dvp',fence:22,until:now+71000,purpose:'write'},
    resetGeneration:8,resetPending:false,ledgerRevision:44,
    ledgerSnapshot:'current-cfr1-snapshot'
  };
  let transactionCalls=0,updaterCalls=0,removed='';
  const controlRef={
    get:async()=>({val:()=>remote}),
    transaction:async update=>{
      transactionCalls++;
      const probe=update(null);updaterCalls++;
      assert.ok(probe&&probe.resetPending===true,'null-cache probe must fail closed');
      const next=update(remote);updaterCalls++;
      if(next===undefined)return {committed:false,snapshot:{val:()=>remote}};
      remote=next;
      return {committed:true,snapshot:{val:()=>remote}};
    }
  };
  const sandbox={
    cfr1Now:()=>now,getDb:async()=>({}),
    ref:(_db,path)=>path==='cfr1LedgerLease'?controlRef:{remove:async()=>{removed=path;}},
    waitForConnection:async()=>true,withTimeout:promise=>promise,
    rememberCloudSuccess:()=>{},rememberCloudError:()=>{},
    readCfr1ServerSnapshot:async()=>({val:()=>remote}),
    ensureCfr1Control:async()=>remote,
    console
  };
  vm.createContext(sandbox);
  const code=cloudAdapter.slice(retryStart,retryEnd)+
    cloudAdapter.slice(seedStart,seedEnd)+
    cloudAdapter.slice(beginStart,beginEnd)+
    '\nthis.begin=beginCfr1Reset;';
  vm.runInContext(code,sandbox);
  const lease=await sandbox.begin('cfr1-reset-owner','2026-12-14',90000);
  assert.equal(transactionCalls,1);
  assert.equal(updaterCalls,2);
  assert.equal(lease.fence,23);
  assert.equal(lease.resetGeneration,9);
  assert.equal(remote.lease.owner,'cfr1-reset-owner');
  assert.equal(remote.lease.purpose,'reset');
  assert.equal(remote.activeOwner,'cfr1-reset-owner');
  assert.equal(remote.activeFence,23);
  assert.equal(remote.resetOwner,'cfr1-reset-owner');
  assert.equal(remote.resetFence,23);
  assert.equal(remote.resetPending,true);
  assert.equal(remote.ledgerSnapshot,null);
  assert.equal(removed,'cfr1LedgerSnapshots/current-cfr1-snapshot');
});

test('daily reset priority refuses to preempt another active reset owner',async()=>{
  const retryStart=cloudAdapter.indexOf('async function cfr1TransactionWithRetry(reference, updater, label, nullCacheSeed) {');
  const retryEnd=cloudAdapter.indexOf('async function readCfr1ServerSnapshot',retryStart);
  const seedStart=cloudAdapter.indexOf('function cfr1BuildMissingCacheSeed(observed) {');
  const seedEnd=cloudAdapter.indexOf('function cfr1SnapshotKey',seedStart);
  const beginStart=cloudAdapter.indexOf('async function beginCfr1Reset(owner, resetDate, ttlMs) {');
  const beginEnd=cloudAdapter.indexOf('async function resetCfr1Ledger',beginStart);
  const now=1765752930000;
  let remote={
    schema:'snapshot-v1',fenceCounter:23,activeOwner:'other-reset',activeFence:23,
    lease:{owner:'other-reset',fence:23,until:now+50000,purpose:'reset'},
    resetGeneration:9,resetPending:true,resetOwner:'other-reset',resetFence:23,
    ledgerRevision:45,ledgerSnapshot:null
  };
  const controlRef={
    get:async()=>({val:()=>remote}),
    transaction:async update=>{
      const probe=update(null);assert.ok(probe&&probe.resetPending===true);
      const next=update(remote);
      if(next===undefined)return {committed:false,snapshot:{val:()=>remote}};
      remote=next;return {committed:true,snapshot:{val:()=>remote}};
    }
  };
  const sandbox={
    cfr1Now:()=>now,getDb:async()=>({}),
    ref:(_db,path)=>path==='cfr1LedgerLease'?controlRef:{remove:async()=>{}},
    waitForConnection:async()=>true,withTimeout:promise=>promise,
    rememberCloudSuccess:()=>{},rememberCloudError:()=>{},
    readCfr1ServerSnapshot:async()=>({val:()=>remote}),
    ensureCfr1Control:async()=>remote,console
  };
  vm.createContext(sandbox);
  const code=cloudAdapter.slice(retryStart,retryEnd)+
    cloudAdapter.slice(seedStart,seedEnd)+
    cloudAdapter.slice(beginStart,beginEnd)+
    '\nthis.begin=beginCfr1Reset;';
  vm.runInContext(code,sandbox);
  await assert.rejects(()=>sandbox.begin('new-reset','2026-12-14',90000),/Another CFR1 reset is already active/);
  assert.equal(remote.lease.owner,'other-reset');
  assert.equal(remote.resetOwner,'other-reset');
  assert.equal(remote.resetPending,true);
  assert.equal(remote.ledgerSnapshot,null);
});

test('ordinary CFR1 claims, renewals and activation stop while a priority reset marker is pending',()=>{
  const claimStart=cloudAdapter.indexOf('function claimCfr1Lease(owner, ttlMs) {');
  const claimEnd=cloudAdapter.indexOf('async function renewCfr1Lease',claimStart);
  const claim=cloudAdapter.slice(claimStart,claimEnd);
  const renewStart=cloudAdapter.indexOf('async function renewCfr1Lease');
  const activateStart=cloudAdapter.indexOf('async function activateCfr1Lease',renewStart);
  const renew=cloudAdapter.slice(renewStart,activateStart);
  const activateEnd=cloudAdapter.indexOf('function releaseCfr1Lease',activateStart);
  const activate=cloudAdapter.slice(activateStart,activateEnd);
  assert.match(claim,/observed\.resetPending === true/);
  assert.match(claim,/cur\.resetPending === true/);
  assert.match(claim,/purpose: "write"/);
  assert.match(renew,/cur\.resetPending === true/);
  assert.match(activate,/state\.resetPending === true/);
  assert.match(activate,/lease\.purpose === "reset"/);
});

test('CFR1 resetCloud uses reset-priority acquisition instead of waiting for an ordinary writer lease',()=>{
  assert.match(cfr1Sync,/async function withPriorityResetLease/);
  assert.match(cfr1Sync,/api\.beginCfr1Reset\(writeOwner,__badocTime\.dayKey\(\),WRITE_LOCK_TTL\)/);
  const start=cfr1Sync.indexOf('async function resetCloud(afterDelete)');
  const end=cfr1Sync.indexOf('window\.__badocCfr1CloudSync=',start);
  const reset=cfr1Sync.slice(start,end);
  assert.match(reset,/await withPriorityResetLease/);
  assert.doesNotMatch(reset,/await withLedgerWriteLease/);
  assert.match(reset,/resetRequested=true/);
  assert.match(reset,/while\(busy\)/);
  assert.match(cfr1Sync,/if\(busy\|\|resetRequested\|\|resetInProgress\)return false/);
});

test('daily reset CFR1 diagnostics identify whether a compact lease belongs to this browser session',()=>{
  assert.match(core,/Compact lease owner/);
  assert.match(core,/This browser session/);
  assert.match(core,/Different browser\/session/);
});

test('free GitHub Actions EOD schedule starts independent early standby runners and keeps guarded retry slots',()=>{
  const workflow=readFileSync(resolve(root,'.github/workflows/auto-reset.yml'),'utf8');
  const expectedCrons=[
    "cron: '0 12 * * *'",
    "cron: '30 12 * * *'",
    "cron: '0 13 * * *'",
    "cron: '30 13 * * *'",
    "cron: '0 14 * * *'",
    "cron: '30 14 * * *'",
    "cron: '5 15 * * *'",
    "cron: '25 15 * * *'",
    "cron: '45 15 * * *'",
    "cron: '55 15 * * *'",
    "cron: '7 16 * * *'",
    "cron: '23 16 * * *'",
    "cron: '53 16 * * *'",
    "cron: '10 17 * * *'"
  ];
  for(const cron of expectedCrons)assert.ok(workflow.includes(cron),'missing scheduled standby/retry '+cron);
  assert.match(workflow,/workflow_dispatch:/,'manual preflight and recovery remain available');
  assert.ok(workflow.includes('MODE: ${{ github.event.inputs.mode }}'));
  assert.ok(workflow.includes('node tools/auto-reset.mjs'));
  assert.ok(workflow.includes('GITHUB_EVENT_NAME: ${{ github.event_name }}'));
  assert.match(workflow,/timeout-minutes: 420/,'standby runner has enough time for setup, wait and reset window');
  assert.doesNotMatch(workflow,/^concurrency:/m,'Firebase shared reset locks arbitrate independent runners');
});

test('Pickup Sync Now removes the 3:59 AM slot and coalesces missed runs into one latest catch-up',()=>{
  const syncAll=readFileSync(resolve(root,'js/480-sync-all.js'),'utf8');
  const schedule=syncAll.match(/const SCHEDULE=\[([\s\S]*?)\];/);
  assert.ok(schedule,'Sync Now schedule exists');
  assert.match(schedule[1],/planning-0355/);
  assert.doesNotMatch(schedule[1],/cfr1-0359|03:59/,'the 3:59 AM slot is removed');
  assert.match(syncAll,/const dueSlots=SCHEDULE\.filter\(slot=>/,'missed schedule slots are identified together');
  assert.match(syncAll,/dueSlots\.slice\(0,-1\)\.forEach/,'older missed slots are skipped');
  assert.match(syncAll,/Superseded by later scheduled Sync Now run/,'the catch-up skip reason is recorded');
});



test('CFR1 scanned classification uses Pick Up Time and enforces the 7 AM Manila cutoff',()=>{
  const runtime=readFileSync(resolve(root,'js/240-operation-runtime.js'),'utf8');
  const start=runtime.indexOf('const cfr1PickUpTime=r=>');
  const end=runtime.indexOf('\n\n  // CFR1 ledger is memory-only',start);
  assert.notEqual(start,-1,'CFR1 pickup-time parser exists');
  assert.notEqual(end,-1,'CFR1 scan classification block boundary exists');
  const sandbox={
    cfr1DateKey:'2027-01-01',
    cfr1Status:row=>String(row?.Status||'').trim().toUpperCase(),
    cfr1ParseTime:value=>new Date(value)
  };
  vm.createContext(sandbox);
  vm.runInContext(runtime.slice(start,end)+'\nthis.isScanned=cfr1IsScannedStatus;',sandbox);
  const scanned=row=>sandbox.isScanned(row);
  assert.equal(scanned({Status:'DELIVERED','Pick Up Time':'2027-01-01 06:59:59'}),true);
  assert.equal(scanned({Status:'DELIVERED','Pick Up Time':'2027-01-01 07:00:00'}),true);
  assert.equal(scanned({Status:'DELIVERED','Pick Up Time':'2027-01-01 07:00:01'}),false);
  assert.equal(scanned({Status:'DELIVERED','Pick Up Time':'2027-01-01 09:12:58'}),false);
  assert.equal(scanned({Status:'DELIVERING'}),false,'status alone must not imply scanned');
  assert.equal(scanned({Status:'LMHUB RECEIVED','Pick Up Time':'2027-01-01 06:30:00'}),true,
    'an on-time scan timestamp counts even while the SPX status is not delivered');
  assert.equal(scanned({Status:'DELIVERED','Pick Up Time':'2026-12-31 06:30:00'}),false,
    'a previous-day scan timestamp does not count for this CFR1 date');
  assert.equal(scanned({Status:'DELIVERED','Pick Up Time':'2027-01-01 06:30:00',ruleBUnscanned:true}),false,
    'Rule B remains unscanned');
  assert.equal(scanned({Status:'DELIVERED','Pick Up Time':'2026-12-31T23:00:00Z'}),true,
    'explicitly zoned timestamps are evaluated in Manila time');
});
