(function(){
  if(window.__badocV206DailyHistory)return;
  window.__badocV206DailyHistory=true;

  const BUCKET="exported-files";
  const PREFIX="daily-history/";
  const SNAPSHOT_VERSION="v238";;;;;;;
  let historyClient=null;

  function cfg(){
    return window.BADOC_SHARED_CONFIG||{};
  }
  function client(){
    if(historyClient)return historyClient;
    const c=cfg();
    if(!window.BadocCloud||!c.url||!c.key)throw new Error("Cloud sync is not configured");
    historyClient=window.BadocCloud.createClient(c.url,c.key,{
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
    });
    return historyClient;
  }
  function storage(){return client().storage.from(BUCKET)}
  // Return an unambiguous ISO timestamp in Philippines time (UTC+08:00).
  // Store it as text so the browser and Apps Script server timezone cannot shift it.
  function phTimestamp(date=new Date()){
    const parts=new Intl.DateTimeFormat("en-CA",{
      timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit",
      hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"
    }).formatToParts(date);
    const p={};
    parts.forEach(part=>{if(part.type!=="literal")p[part.type]=part.value;});
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+08:00`;
  }
  function dayKey(d=__badocTime.manilaDate()){
    return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
  }
  function clean(v){return String(v??"").trim()}
  function n(v){const x=Number(v);return Number.isFinite(x)?x:0}
  function pct(a,b){return b?n(a)/n(b)*100:0}
  function escH(v){return clean(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
  function statusOf(r){
    const keys=["Parcel Status To","Status To","TO Status","To Status","Status To (Current)","Status","Parcel Status","Delivery Status","Current Status"];
    for(const k of keys)if(r&&Object.prototype.hasOwnProperty.call(r,k)&&clean(r[k]))return clean(r[k]);
    const k=Object.keys(r||{}).find(x=>/status/i.test(x));
    return k?clean(r[k]):"";
  }
  function statusNorm(v){return clean(v).toUpperCase().replace(/[_-]+/g," ").replace(/\s+/g," ")}
  function statusCounts(rows){
    const out={received:0,delivered:0,delivering:0,hold:0};
    const onholdKeys=new Set(badocGetOnholdRows(rows).map(r=>badocOnholdKey(spxTN(r))).filter(Boolean));
    (rows||[]).forEach(r=>{
      const s=statusNorm(statusOf(r));
      const tn=clean(typeof spxTN==="function"?spxTN(r):r?.["SPX TN"]||r?.["SLS Tracking Number"]||"");
      const isOnhold=!!tn&&onholdKeys.has(badocOnholdKey(tn));
      if(isOnhold)out.hold++;
      else if(s==="RECEIVED"||s==="LMHUB RECEIVED")out.received++;
      else if(s==="DELIVERED")out.delivered++;
      else if(s==="DELIVERING")out.delivering++;
    });
    return out;
  }
  function selectedRider(key,index){
    try{return clean((typeof getTownNotes==="function"?getTownNotes(key):[])[index]||"")}catch(e){return ""}
  }
  function layoutSnapshot(){
    const out=[];
    [["badoc","BADOC"],["pinili","PINILI"]].forEach(([key,label])=>{
      let groups=[];
      try{groups=typeof getTownLayout==="function"?getTownLayout(key):[]}catch(e){}
      groups.forEach((group,index)=>{
        const rider=selectedRider(key,index);
        let riderRecord=null;
        try{
          const rk=r=>clean(r["Driver Name"]).toUpperCase().replace(/[\s_-]+/g,"");
          const target=rider.toUpperCase().replace(/[\s_-]+/g,"");
          riderRecord=(Array.isArray(ridersData)?ridersData:[]).find(r=>rk(r)===target)||null;
        }catch(e){}
        const vehicle=clean(riderRecord?.["Vehicle Type"]);
        const is3wc=vehicle.toUpperCase().replace(/[\s_-]+/g,"")==="3WC";
        const is2wh=vehicle.toUpperCase().replace(/[\s_-]+/g,"")==="2WH";
        const isFlex=/FLEXI|FLEX/i.test(vehicle);
        out.push({area:key.toUpperCase(),label,position:index+1,towns:(group||[]).map(clean).filter(Boolean),rider,riderId:clean(riderRecord?.["Rider ID"]||riderRecord?.["ID"]),vehicleType:vehicle,is3wc,is2wh,isFlex});
      });
    });
    return out;
  }
  function buildSnapshot(date,refreshOperational=false,readiness=null){
    // Refresh Dashboard's live operational metrics first. Data must use the
    // same SPX TN deduplication, date, status and exception rules as Dashboard.
    try{
      if(refreshOperational&&typeof window.updateOperationProgress==="function")window.updateOperationProgress();
    }catch(error){
      console.warn("Daily History could not refresh Dashboard operational metrics:",error);
    }
    const readDashboardCount=(id,fallback)=>{
      const node=document.getElementById(id);
      const raw=clean(node&&node.textContent).replace(/,/g,"");
      if(!/^\d+(?:\.\d+)?$/.test(raw))return fallback;
      const value=Number(raw);
      return Number.isFinite(value)?value:fallback;
    };
    const readDashboardPercent=(id,fallback)=>{
      const node=document.getElementById(id);
      const raw=clean(node&&node.textContent).replace(/,/g,"").replace(/%/g,"").trim();
      if(!/^\d+(?:\.\d+)?$/.test(raw))return fallback;
      const value=Number(raw);
      return Number.isFinite(value)?value:fallback;
    };
    const rows=typeof getParcelCountRows==="function"?getParcelCountRows():[];
    const liveCfr1=window.__badocCfr1Details||{};
    const cfr1HistoryScanned=Array.isArray(liveCfr1.scanned)?liveCfr1.scanned.map(r=>({
      orderId:clean(r?.orderId||""),town:clean(r?.town||""),status:clean(r?.status||""),
      receivedTime:clean(r?.receivedTime||""),scannedTime:clean(r?.scannedTime||"")
    })):[];
    const cfr1HistoryUnscanned=Array.isArray(liveCfr1.unscanned)?liveCfr1.unscanned.map(r=>({
      orderId:clean(r?.orderId||""),town:clean(r?.town||""),status:clean(r?.status||""),
      receivedTime:clean(r?.receivedTime||""),scannedTime:""
    })):[];
    const cfr1HistoryScannedCount=Math.max(0,n(liveCfr1.scannedCount??cfr1HistoryScanned.length));
    const cfr1HistoryTotalCount=Math.max(cfr1HistoryScannedCount,n(liveCfr1.totalCount??(cfr1HistoryScanned.length+cfr1HistoryUnscanned.length)));
    const cfr1HistoryUnscannedCount=Math.max(0,cfr1HistoryTotalCount-cfr1HistoryScannedCount);
    const mis=Array.isArray(current?.mis)?current.mis:[];
    const exemptionLookupRows=[
      ...(Array.isArray(current?.valid)?current.valid:[]),
      ...(Array.isArray(current?.mis)?current.mis:[]),
      ...(Array.isArray(window.__badocOnholdExportRows)?window.__badocOnholdExportRows:[]),
      ...(typeof getParcelCountRows==="function"?getParcelCountRows({includeExemptions:true}):[])
    ];
    const exemptionRowsByTn=new Map();
    exemptionLookupRows.forEach(row=>{
      const tn=clean(typeof spxTN==="function"?spxTN(row):"");
      const key=tn.toUpperCase().replace(/[\\s\\-_.]/g,"");
      if(key)exemptionRowsByTn.set(key,row);
    });
    const exemptionDetails=(Array.isArray(exceptionTrackingNumbers)?exceptionTrackingNumbers:[]).map(value=>{
      const tracking=clean(value);
      const key=tracking.toUpperCase().replace(/[\\s\\-_.]/g,"");
      const row=exemptionRowsByTn.get(key)||null;
      return {tracking,orderId:clean(row?.["Order ID"]||row?.["Shopee Order SN"]||row?.["Order SN"]||""),
        town:clean(row?.["Town Name"]||row?.["Town"]||row?.["town"]||""),
        currentStation:clean(row?.["Current Station"]||""),status:row?statusOf(row):""};
    });
    const incomingEnabled=typeof parcelIncomingEnabled==="function"&&parcelIncomingEnabled();
    const incoming= incomingEnabled&&typeof getParcelIncomingLinehaul==="function"
      ? getParcelIncomingLinehaul()
      : {total:0,townCounts:{}};

    const areaRows={
      Badoc:rows.filter(r=>r?._area==="Badoc"),
      Pinili:rows.filter(r=>r?._area==="Pinili")
    };
    const allStatus=statusCounts(rows);
    const delivered=allStatus.delivered;
    const onHold=allStatus.hold;
    const statusDen=allStatus.received+allStatus.delivered+allStatus.delivering+allStatus.hold;
    // EOD totals mirror Dashboard operational cards after the live refresh above.
    // Total Volume is the full qualifying daily population, not Dispatched.
    const dashboardTotalVolume=readDashboardCount("opTodayVolume",0);
    const dashboardBacklogs=readDashboardCount("opBacklogs",0);
    const dashboardSuccessRate=readDashboardPercent("opSuccessRate",0);
    const riderGroups=layoutSnapshot();

    // EOD Riders and Leaderboard share the same deduplicated actual-scanner data as the dashboard page.
    const actualScanData=typeof window.__badocGetActualScannedByRidersData==="function"
      ?window.__badocGetActualScannedByRidersData():{records:[],sourceCount:0};
    const actualParcelRecords=Array.isArray(actualScanData?.records)?actualScanData.records:[];
    // Match the Actual Scanned by Riders page: only the selected snapshot date
    // and records with an identified actual rider contribute to rider metrics.
    const actualDateRecords=actualParcelRecords.filter(r=>r&&clean(r.date)===clean(date));
    const actualRecords=actualDateRecords.filter(r=>r.hasScanner);
    const normRiderName=v=>clean(v).toUpperCase().replace(/[\s_-]+/g,"");
    const layoutByRiderArea=new Map();
    riderGroups.forEach(g=>{if(clean(g.rider)){const k=normRiderName(g.rider)+"|"+clean(g.area).toUpperCase();if(!layoutByRiderArea.has(k))layoutByRiderArea.set(k,g);}});
    const actualRiderGroups=new Map(),leaderboardGroups=new Map(),uniqueActualRiders=new Map();
    actualRecords.forEach(r=>{
      const riderKey=clean(r.riderKey)||(r.actualId?"ID:"+normRiderName(r.actualId):"NAME:"+normRiderName(r.actualName));
      const name=clean(r.actualName)||(riderKey||"Unidentified");
      if(!riderKey)return;
      const rowArea=clean(r.area).toUpperCase();
      const fallbackLayout=[...layoutByRiderArea.values()].find(g=>normRiderName(g.rider)===normRiderName(name));
      const area=(rowArea==="BADOC"||rowArea==="PINILI")?rowArea:(fallbackLayout?.area||"UNASSIGNED");
      const layout=layoutByRiderArea.get(normRiderName(name)+"|"+area)||fallbackLayout||null;
      const vehicle=clean(r.vehicle||layout?.vehicleType||"UNKNOWN").toUpperCase();
      const groupKey=riderKey+"|"+area;
      if(!actualRiderGroups.has(groupKey))actualRiderGroups.set(groupKey,{key:groupKey,riderKey,name,area,vehicle,scannedCount:0,delivered:0,delivering:0,onHold:0,townBreakdown:new Map()});
      const g=actualRiderGroups.get(groupKey);g.scannedCount++;
      if(r.delivered)g.delivered++;if(r.delivering)g.delivering++;if(r.onhold)g.onHold++;
      if(g.vehicle==="UNKNOWN"&&vehicle!=="UNKNOWN")g.vehicle=vehicle;
      const town=clean(r.town);
      if(town){const townKey=normRiderName(town);if(!g.townBreakdown.has(townKey))g.townBreakdown.set(townKey,{town,count:0,delivered:0,delivering:0,onHold:0});
        const t=g.townBreakdown.get(townKey);t.count++;if(r.delivered)t.delivered++;if(r.delivering)t.delivering++;if(r.onhold)t.onHold++;}
      if(!uniqueActualRiders.has(riderKey))uniqueActualRiders.set(riderKey,{name,vehicle});
      else if(uniqueActualRiders.get(riderKey).vehicle==="UNKNOWN"&&vehicle!=="UNKNOWN")uniqueActualRiders.get(riderKey).vehicle=vehicle;
      if(!leaderboardGroups.has(riderKey))leaderboardGroups.set(riderKey,{riderKey,name,vehicle,scanned:0,delivered:0,delivering:0,onHold:0});
      const leader=leaderboardGroups.get(riderKey);leader.scanned++;
      if(r.delivered)leader.delivered++;if(r.delivering)leader.delivering++;if(r.onhold)leader.onHold++;
      if(leader.vehicle==="UNKNOWN"&&vehicle!=="UNKNOWN")leader.vehicle=vehicle;
    });
    const actualRiderPerformance=[...actualRiderGroups.values()].map(g=>{
      const layout=layoutByRiderArea.get(normRiderName(g.name)+"|"+g.area)||null;
      const townDetails=[...g.townBreakdown.values()].sort((a,b)=>b.count-a.count||a.town.localeCompare(b.town)).map(t=>({
        town:t.town,delivered:t.delivered,delivering:t.delivering,onHold:t.onHold,total:t.count,
        successRate:pct(t.delivered,t.count)
      }));
      const label=g.area==="BADOC"?"BADOC":g.area==="PINILI"?"PINILI":(layout?.label||"UNASSIGNED");
      return {area:g.area,label,position:Number(layout?.position)||0,rider:g.name,riderId:clean(layout?.riderId),vehicleType:g.vehicle,
        towns:townDetails.map(t=>t.town),townDetails,delivered:g.delivered,delivering:g.delivering,onHold:g.onHold,
        total:g.scannedCount,scanned:g.scannedCount,successRate:pct(g.delivered,g.scannedCount)};
    }).sort((a,b)=>a.area.localeCompare(b.area)||a.position-b.position||a.rider.localeCompare(b.rider));
    let three=0,two=0,flex=0;
    uniqueActualRiders.forEach(r=>{const v=clean(r.vehicle).toUpperCase().replace(/[\s_-]+/g,"");
      if(v==="3WH"||v==="3WC"||v==="3W")three++;else if(v==="2WH"||v==="2W")two++;else if(v==="FLEXI"||v==="FLEX")flex++;});
    const leaderboardTotals=[...leaderboardGroups.values()].reduce((totals,r)=>{
      totals.scanned+=n(r.scanned);totals.delivered+=n(r.delivered);return totals;
    },{scanned:0,delivered:0});
    const deliveryPerformance=pct(leaderboardTotals.delivered,leaderboardTotals.scanned);
    const eodLeaderboard=[...leaderboardGroups.values()].sort((a,b)=>
      (n(b.delivered)*n(a.scanned))-(n(a.delivered)*n(b.scanned))||
      n(b.delivered)-n(a.delivered)||
      clean(a.name).localeCompare(clean(b.name),undefined,{sensitivity:"base"})
    ).map((r,index)=>({rank:index+1,service:r.vehicle,name:r.name,scanned:r.scanned,delivered:r.delivered,delivering:r.delivering,
        onHold:r.onHold,successRate:pct(r.delivered,r.scanned)}));
    const historyDelivered=allStatus.delivered;
    const historyOnhold=allStatus.hold;
    const historyRedelivery=readDashboardCount("opRedelivery",0);
    const historyRts=readDashboardCount("opRts",0);

    const groupDetails=actualRiderPerformance;


    // Town performance uses the same eligible, date-filtered, rider-attributed
    // parcel records as the Actual Scanned by Riders page.
    const townAreaLookup=new Map();
    riderGroups.forEach(group=>{
      (Array.isArray(group.towns)?group.towns:[]).forEach(town=>{
        const key=normRiderName(town);
        if(key&&!townAreaLookup.has(key))townAreaLookup.set(key,clean(group.area).toUpperCase());
      });
    });
    const actualTownGroups=new Map();
    actualRecords.forEach(record=>{
      const town=clean(record.town);
      const townKey=normRiderName(town);
      if(!townKey)return;
      const recordArea=clean(record.area).toUpperCase();
      const area=(recordArea==="BADOC"||recordArea==="PINILI")
        ?recordArea:(townAreaLookup.get(townKey)||"UNASSIGNED");
      const groupKey=area+"|"+townKey;
      if(!actualTownGroups.has(groupKey)){
        actualTownGroups.set(groupKey,{
          area,town,delivered:0,onHold:0,delivering:0,received:0,total:0
        });
      }
      const group=actualTownGroups.get(groupKey);
      group.total++;
      if(record.delivered)group.delivered++;
      if(record.delivering)group.delivering++;
      if(record.onhold)group.onHold++;
      const currentStatus=statusNorm(record.status);
      if(!record.delivered&&!record.delivering&&!record.onhold&&
         (currentStatus==="RECEIVED"||currentStatus==="LMHUB RECEIVED"))group.received++;
    });
    const actualTownPerformance=[...actualTownGroups.values()].map(group=>({
      area:group.area,
      town:group.town,
      delivered:group.delivered,
      onHold:group.onHold,
      delivering:group.delivering,
      received:group.received,
      total:group.total,
      successRate:pct(group.delivered,group.total)
    })).sort((a,b)=>a.area.localeCompare(b.area)||a.town.localeCompare(b.town));

    return {
      version:SNAPSHOT_VERSION,
      date,
      capturedAt:phTimestamp(),
      captureReason:"pre-reset",
      eodReadiness:readiness?JSON.parse(JSON.stringify(readiness)):null,
      source:{
        topTotals:"Dashboard menu → Dispatched (opDispatched)",
        successRate:"Dashboard menu → Success Rate (opSuccessRate)",
        parcelCount:"Current Parcel Count dataset (merged uploaded parcel CSVs), deduplicated by SPX TN",
        linehaul:incomingEnabled?"Current Linehaul Task dataset":"Not included (incoming linehaul disabled)",
        riders:"Actual Scanned by Riders module: shared records from __badocGetActualScannedByRidersData, filtered to snapshot date and hasScanner=true",
        townCounts:"Actual Scanned by Riders: date-filtered parcels with identifiable rider attribution, grouped by town",
        onHold:"Uploaded Parcel Count On-Hold status + latest SPX Forward/Return exports, deduplicated by SPX TN",
        riderPositions:"Current Town Counts rider selections/positions",
        misrouted:"Current Parcel Count misrouted rows",
        exemptions:"Current exception/exemption tracking list",
        cfr1:"Current CFR1 ledger and scanned/unscanned details, including source Received Time and first Scanned Time"
      },
      metrics:{
        totalVolume:dashboardTotalVolume,
        backlogs:dashboardBacklogs,
        delivered:historyDelivered,
        onHold:historyOnhold,
        redelivery:historyRedelivery,
        rts:historyRts,
        successRate:dashboardSuccessRate,
        deliveryPerformance,
        threeWcRiders:three,
        twoWhRiders:two,
        flexiRiders:flex,
        totalRiders:uniqueActualRiders.size,
        misrouted:mis.length,
        exemptions:Array.isArray(exceptionTrackingNumbers)?exceptionTrackingNumbers.length:0,
        cfr1Total:cfr1HistoryTotalCount,
        cfr1Scanned:cfr1HistoryScannedCount,
        cfr1Unscanned:cfr1HistoryUnscannedCount
      },
      cfr1:{
        totalCount:cfr1HistoryTotalCount,
        scannedCount:cfr1HistoryScannedCount,
        unscannedCount:cfr1HistoryUnscannedCount,
        scanned:cfr1HistoryScanned,
        unscanned:cfr1HistoryUnscanned
      },
      eodLeaderboard,
      misroutedDetails:mis.map(r=>({
        tracking:clean(r?.["SLS Tracking Number"]||r?.["SLS Tracking"]||r?.["SPX TN"]||r?.["Tracking Number"]||r?.["Order ID"]||""),
        orderId:clean(r?.["Order ID"]||""),
        town:clean(r?.["Town Name"]||r?.["Town"]||""),
        currentStation:clean(r?.["Current Station"]||""),
        status:statusOf(r)
      })),
      exemptionDetails,
      riderPerformance:groupDetails,
      townPerformance:actualTownPerformance,
      townCounts:{
        Badoc:actualTownPerformance.filter(t=>t.area==="BADOC").reduce((m,t)=>(m[t.town]=t.total,m),{}),
        Pinili:actualTownPerformance.filter(t=>t.area==="PINILI").reduce((m,t)=>(m[t.town]=t.total,m),{})
      },
      rawState:{
        linehaulIncluded:incomingEnabled,
        incomingTotal:n(incoming.total),
        incomingTownCounts:incoming.townCounts||{}
      }
    };
  }

  // ───────── Firebase storage for Daily History ─────────
  // /badoc/blobs/exported-files/daily-history/<date>.json  full snapshot (gzip)
  // /badoc/rows/daily_history_index/<date>                 small metrics row for lists/trends
  // /badoc/blobs/exported-files/cfr-summary/<date>.json    CFR daily summary
  const INDEX_TABLE="daily_history_index";
  const CFR_PREFIX="cfr-summary/";
  const isDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(clean(d));
  function indexRow(s){
    const m=s.metrics||{};
    return {id:s.date,date:s.date,capturedAt:s.capturedAt||"",reason:s.captureReason||"",
      totalVolume:n(m.totalVolume),delivered:n(m.delivered),onHold:n(m.onHold),redelivery:n(m.redelivery),rts:n(m.rts),
      successRate:n(m.successRate),deliveryPerformance:n(m.deliveryPerformance),totalRiders:n(m.totalRiders),cfr1Total:n(m.cfr1Total),cfr1Scanned:n(m.cfr1Scanned),
      misrouted:n(m.misrouted),exemptions:n(m.exemptions)};
  }
  async function listIndex(){
    const r=await client().from(INDEX_TABLE).select("*");
    if(r.error)throw new Error(r.error.message||"Daily History index failed");
    const rows=(r.data||[]).filter(x=>x&&isDate(x.date)).sort((a,b)=>a.date<b.date?1:-1);
    window.__badocDailyHistoryIndex=rows;
    return rows;
  }
  function eodWriteDeadline(date){
    if(!isDate(date))throw new Error("EOD save date must use YYYY-MM-DD.");
    // An operational date may be saved through 1:59:59 AM Manila the next day.
    return Date.parse(date+"T00:00:00+08:00")+26*60*60*1000;
  }
  function assertEodWriteOpen(date){
    if(Date.now()>=eodWriteDeadline(date)){
      throw new Error("The 2:00 AM Manila EOD save cutoff has passed for "+date+". No further save retries were started.");
    }
  }
  async function retryEodWrite(label,date,operation){
    const delays=[700,1400,2800];
    let lastError=null;
    for(let attempt=0;attempt<=delays.length;attempt++){
      assertEodWriteOpen(date);
      try{
        const result=await operation(attempt+1);
        assertEodWriteOpen(date);
        return result;
      }
      catch(error){
        lastError=error;
        if(attempt>=delays.length)break;
        assertEodWriteOpen(date);
        console.warn(label+" attempt "+(attempt+1)+" failed; retrying:",error);
        await new Promise(resolve=>setTimeout(resolve,delays[attempt]));
      }
    }
    throw new Error(label+" failed after "+(delays.length+1)+" attempts: "+String(lastError?.message||lastError||"Unknown cloud error"));
  }
  async function saveSnapshot(snapshot,markFinal=false){
    if(!snapshot||!isDate(snapshot.date))throw new Error("Daily History snapshot is missing its date.");
    if(!snapshot.metrics||typeof snapshot.metrics!=="object")throw new Error("Daily History snapshot has no metrics object.");
    return retryEodWrite("Daily History cloud save",snapshot.date,async()=>{
      const blob=new Blob([JSON.stringify(snapshot)],{type:"application/json"});
      const up=await storage().upload(PREFIX+snapshot.date+".json",blob,{contentType:"application/json",upsert:true});
      if(up.error)throw new Error(up.error.message||"Daily History cloud save failed");

      const expectedIndex=indexRow(snapshot);
      const ix=await client().from(INDEX_TABLE).upsert(expectedIndex,{onConflict:"id"});
      if(ix.error)throw new Error("Daily History snapshot file saved, but index upsert failed: "+String(ix.error.message||ix.error));

      // Verify the exact date row as well as the blob; the date index powers
      // Daily History on other devices and must not point at an older save.
      const indexCheck=await client().from(INDEX_TABLE).select("*").eq("id",snapshot.date).maybeSingle();
      if(indexCheck.error)throw new Error("Daily History index read-back failed: "+String(indexCheck.error.message||indexCheck.error));
      const savedIndex=indexCheck.data;
      if(!savedIndex||clean(savedIndex.id)!==snapshot.date||clean(savedIndex.date)!==snapshot.date){
        throw new Error("Daily History index row is missing after upload for "+snapshot.date+".");
      }
      ["capturedAt","totalVolume","delivered","onHold","redelivery","rts","successRate","deliveryPerformance","totalRiders","cfr1Total","cfr1Scanned"].forEach(key=>{
        const expected=expectedIndex[key],actual=savedIndex[key];
        const matches=key==="capturedAt"
          ?Number.isFinite(Date.parse(String(actual??"")))&&Date.parse(String(actual))===Date.parse(String(expected))
          :String(actual??"")===String(expected??"");
        if(!matches){
          throw new Error("Daily History index verification mismatch for "+snapshot.date+" ("+key+").");
        }
      });

      const verified=await loadSnapshot(snapshot.date);
      if(!verified||verified.date!==snapshot.date||!verified.metrics){
        throw new Error("Daily History read-back verification failed for "+snapshot.date);
      }
      if(clean(verified.capturedAt)!==clean(snapshot.capturedAt)){
        throw new Error("Daily History read-back returned an older capture for "+snapshot.date+".");
      }
      if(snapshot.captureId&&clean(verified.captureId)!==clean(snapshot.captureId)){
        throw new Error("Daily History capture ID verification failed for "+snapshot.date+".");
      }
      ["totalVolume","backlogs","delivered","onHold","redelivery","rts","successRate","deliveryPerformance","totalRiders","cfr1Total","cfr1Scanned"].forEach(key=>{
        if(Number(verified.metrics[key]||0)!==Number(snapshot.metrics[key]||0)){
          throw new Error("Daily History blob verification mismatch for "+snapshot.date+" ("+key+").");
        }
      });
      if(markFinal){try{localStorage.setItem("badoc_daily_history_last_saved_v210",snapshot.date)}catch(e){}}
      return true;
    });
  }
  async function listSnapshots(){
    let dates=[];
    const errors=[];
    try{dates=(await listIndex()).map(r=>r.date)}catch(e){errors.push("index: "+String(e&&e.message||e));}
    try{
      const r=await storage().list(PREFIX,{limit:1000});
      if(r&&r.error)throw new Error(r.error.message||"Cloud snapshot list failed");
      (r.data||[]).map(x=>clean(x.name)).filter(x=>x.endsWith(".json")&&isDate(x.slice(0,-5))).forEach(x=>dates.push(x.slice(0,-5)));
    }catch(e){errors.push("snapshot files: "+String(e&&e.message||e));}
    window.__badocDailyHistoryListWarning=errors.join(" | ");
    if(errors.length===2)throw new Error("Could not load saved EOD dates. "+errors.join("; "));
    if(errors.length)console.warn("Daily History partial list:",errors.join("; "));
    return [...new Set(dates.filter(isDate))].sort().reverse();
  }
  async function loadSnapshot(date){
    if(!date)return null;
    const r=await storage().download(PREFIX+date+".json");
    if(r.error){
      if(/not found|404|object not found/i.test(r.error.message||""))return null;
      throw new Error(r.error.message||"Daily History download failed");
    }
    return JSON.parse(await r.data.text());
  }
  // Public read-only bridge for the separate 12 AM reset IIFE. The function
  // lives inside this module, so reset recovery must not call loadSnapshot by
  // its private name from another script scope.
  window.__badocLoadDailyHistorySnapshot=loadSnapshot;

    // ───────── Daily History UI (v7) ─────────
  const ui={tab:"board",area:"all",q:"",below:false,sort:"name",cfr:"unscanned",open:new Set()};
  const snapCache=new Map();
  let curDate=null,lastHtml="",loadSeq=0;
  const srClass=p=>{p=n(p);return p<=0?"":p>=95?"good":p>=90?"warn":"low"};
  const fmt=v=>n(v).toLocaleString();
  const fmt1=v=>n(v).toFixed(1);
  const prettyDate=d=>{
    if(!isDate(d))return clean(d);
    const t=new Date(d+"T00:00:00");
    return t.toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric",year:"numeric"});
  };
  const shortDate=d=>isDate(d)?new Date(d+"T00:00:00").toLocaleDateString(undefined,{month:"short",day:"numeric"}):clean(d);
  const timeOf=iso=>{const m=/T(\d{2}:\d{2})/.exec(clean(iso));return m?m[1]:""};

  function prevRow(date){
    const rows=Array.isArray(window.__badocDailyHistoryIndex)?window.__badocDailyHistoryIndex:[];
    return rows.find(r=>r.date<date)||null;
  }
  function delta(cur,prev,lowerIsBetter){
    if(prev==null||!Number.isFinite(Number(prev)))return "";
    const d=n(cur)-n(prev);
    if(Math.abs(d)<0.05)return '<em class="dh2-d">no change</em>';
    const up=d>0,good=lowerIsBetter?!up:up;
    return `<em class="dh2-d ${good?"is-good":"is-bad"}">${up?"▲":"▼"} ${Math.abs(d).toLocaleString(undefined,{maximumFractionDigits:1})}</em>`;
  }
  function card(label,value,sub,cls,attrs){
    return `<div class="dh2-card ${cls||""}" ${attrs||""}><span class="dh2-card-l">${escH(label)}</span><strong>${escH(value)}</strong>${sub||""}</div>`;
  }

  // ── trend charts (inline SVG) ──
  function trendPoints(s){
    const rows=(Array.isArray(window.__badocDailyHistoryIndex)?window.__badocDailyHistoryIndex:[]).filter(r=>r.date!==s.date);
    const m=s.metrics||{};
    rows.push({date:s.date,totalVolume:n(m.totalVolume),successRate:n(m.successRate),delivered:n(m.delivered)});
    return rows.sort((a,b)=>a.date<b.date?-1:1).slice(-14);
  }
  function chart(points,key,title,kind,selDate,suffix){
    if(points.length<2)return `<div class="dh2-chart"><div class="dh2-chart-t">${escH(title)}</div><div class="dh2-chart-empty">Capture a few days to see the trend.</div></div>`;
    const W=300,H=96,pad=6,vals=points.map(p=>n(p[key]));
    let lo=kind==="line"?Math.max(0,Math.min(...vals)-5):0,hi=Math.max(...vals,1);
    if(kind==="line"){hi=Math.min(100,Math.max(hi+2,lo+10));}
    const step=(W-pad*2)/points.length,y=v=>H-pad-((v-lo)/(hi-lo||1))*(H-pad*2-10);
    let g="";
    if(kind==="bars"){
      g=points.map((p,i)=>{const h=Math.max(2,H-pad-y(n(p[key]))),x=pad+i*step+step*.15,sel=p.date===selDate;
        return `<g class="dh2-pt${sel?" is-sel":""}" data-dh-date="${escH(p.date)}"><rect x="${x.toFixed(1)}" y="${(H-pad-h).toFixed(1)}" width="${(step*.7).toFixed(1)}" height="${h.toFixed(1)}" rx="2"/><rect class="dh2-hit" x="${(pad+i*step).toFixed(1)}" y="0" width="${step.toFixed(1)}" height="${H}"/><title>${escH(shortDate(p.date))}: ${escH(fmt(p[key])+(suffix||""))}</title></g>`}).join("");
    }else{
      const xy=points.map((p,i)=>[pad+i*step+step/2,y(n(p[key]))]);
      g=`<polyline class="dh2-line" points="${xy.map(a=>a[0].toFixed(1)+","+a[1].toFixed(1)).join(" ")}"/>`+
        points.map((p,i)=>`<g class="dh2-pt${p.date===selDate?" is-sel":""}" data-dh-date="${escH(p.date)}"><circle cx="${xy[i][0].toFixed(1)}" cy="${xy[i][1].toFixed(1)}" r="${p.date===selDate?4.5:3}"/><rect class="dh2-hit" x="${(pad+i*step).toFixed(1)}" y="0" width="${step.toFixed(1)}" height="${H}"/><title>${escH(shortDate(p.date))}: ${escH(fmt1(p[key])+(suffix||""))}</title></g>`).join("");
    }
    const last=points[points.length-1];
    return `<div class="dh2-chart"><div class="dh2-chart-t"><span>${escH(title)}</span><b>${escH(kind==="line"?fmt1(last[key]):fmt(last[key]))}${escH(suffix||"")}</b></div>
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${escH(title)}">${g}</svg>
      <div class="dh2-chart-x"><span>${escH(shortDate(points[0].date))}</span><span>${escH(shortDate(last.date))}</span></div></div>`;
  }

  // ── tabs ──
  function matchQ(...parts){const q=ui.q.trim().toLowerCase();return !q||parts.join(" ").toLowerCase().includes(q)}
  function toolbar(withRiderControls){
    return `<div class="dh2-tools"><input type="search" class="dh2-search" data-dh-q placeholder="${withRiderControls?"Search rider or town…":"Search town…"}" value="${escH(ui.q)}" autocomplete="off">
      <select data-dh-area aria-label="Area"><option value="all"${ui.area==="all"?" selected":""}>All areas</option><option value="BADOC"${ui.area==="BADOC"?" selected":""}>Badoc</option><option value="PINILI"${ui.area==="PINILI"?" selected":""}>Pinili</option></select>
      ${withRiderControls?`<select data-dh-sort aria-label="Sort"><option value="name"${ui.sort==="name"?" selected":""}>Name A–Z</option><option value="low"${ui.sort==="low"?" selected":""}>Lowest success first</option><option value="high"${ui.sort==="high"?" selected":""}>Highest success first</option></select>`:""}
      <button type="button" class="dh2-pill${ui.below?" is-on":""}" data-dh-below>Below 90%</button></div>`;
  }
  function statRow(o){
    return `<div class="dh2-stats"><span><b>${fmt(o.delivered)}</b>Delivered</span><span><b>${fmt(o.onHold)}</b>On hold</span><span><b>${fmt(o.total)}</b>Total</span></div>`;
  }
  function tabRiders(s){
    let g=(Array.isArray(s.riderPerformance)?s.riderPerformance:[]).filter(x=>ui.area==="all"||clean(x.area).toUpperCase()===ui.area);
    g=g.filter(x=>matchQ(x.rider,(x.towns||[]).join(" ")));
    if(ui.below)g=g.filter(x=>clean(x.rider)&&n(x.successRate)<90);
    if(ui.sort==="low")g=g.slice().sort((a,b)=>(clean(a.rider)?0:1)-(clean(b.rider)?0:1)||n(a.successRate)-n(b.successRate));
    else if(ui.sort==="high")g=g.slice().sort((a,b)=>n(b.successRate)-n(a.successRate));
    else g=g.slice().sort((a,b)=>(clean(a.rider)?0:1)-(clean(b.rider)?0:1)||clean(a.rider).localeCompare(clean(b.rider),undefined,{sensitivity:"base"}));
    const cards=g.map(x=>{
      const key=clean(x.area)+"|"+x.position,sr=n(x.successRate),name=clean(x.rider),cls=name?srClass(sr):"";
      const towns=Array.isArray(x.townDetails)?x.townDetails:[];
      return `<article class="dh2-rider sr-${cls||"none"}" data-rider-name="${escH(name)}">
        <header><div><strong>${name?escH(name):'<i>No rider assigned</i>'}</strong><small>${escH(clean(x.label||x.area))}${n(x.position)>0?" · Group "+n(x.position):""}${x.vehicleType?" · "+escH(x.vehicleType):""}</small></div><div class="dh2-sr">${name?fmt1(sr)+"%":"—"}</div></header>
        <div class="dh2-bar"><i style="width:${Math.min(100,Math.max(0,sr)).toFixed(1)}%"></i></div>
        ${statRow(x)}
        <div class="dh2-chips-sm">${(x.towns||[]).map(t=>`<span>${escH(t)}</span>`).join("")}</div>
        ${towns.length?`<details data-dh-open="${escH(key)}"${ui.open.has(key)?" open":""}><summary>Town breakdown</summary><div class="dh2-mini">${towns.map(t=>`<div><span>${escH(t.town)}</span><span>${fmt(t.delivered)}/${fmt(t.total)}</span><b class="sr-${srClass(t.successRate)||"none"}">${fmt1(t.successRate)}%</b></div>`).join("")}</div></details>`:""}
      </article>`}).join("");
    return toolbar(true)+(cards?'<div class="dh2-grid">'+cards+'</div>':'<div class="dh2-empty">No riders match these filters.</div>');
  }
  function tabTowns(s){
    let t=(Array.isArray(s.townPerformance)?s.townPerformance:[]).filter(x=>x&&clean(x.town)&&(ui.area==="all"||clean(x.area).toUpperCase()===ui.area));
    t=t.filter(x=>matchQ(x.town));
    if(ui.below)t=t.filter(x=>n(x.successRate)<90);
    // Town names always display alphabetically, with area as the tie-breaker.
    t=t.slice().sort((a,b)=>String(a.town).localeCompare(String(b.town),undefined,{sensitivity:"base"})||String(a.area).localeCompare(String(b.area),undefined,{sensitivity:"base"}));
    // Town-only color thresholds: <90 red, 90–94.9 orange, >=95 green.
    const townRateColor=value=>n(value)>=95?"#16a34a":n(value)>=90?"#f59e0b":"#ef4444";
    const rows=t.map(x=>'<tr>'+
      '<td style="text-align:left!important"><div class="dh2-town-cell"><strong>'+escH(x.town)+'</strong><small class="dh2-area-label">'+escH(x.area)+'</small></div></td>'+
      '<td style="text-align:right!important">'+fmt(x.delivered)+'</td>'+
      '<td style="text-align:right!important">'+fmt(x.onHold)+'</td>'+
      '<td style="text-align:right!important"><b style="color:'+townRateColor(x.successRate)+'!important">'+fmt1(x.successRate)+'%</b></td>'+
      '</tr>').join("");
    return toolbar(false)+(rows?'<div class="dh2-tablewrap"><table class="dh2-table" style="width:100%!important;min-width:620px!important;table-layout:fixed!important"><thead><tr>'+
      '<th scope="col" style="width:48%!important;text-align:left!important">Town</th>'+
      '<th scope="col" style="width:16%!important;text-align:right!important">Delivered</th>'+
      '<th scope="col" style="width:16%!important;text-align:right!important">On Hold</th>'+
      '<th scope="col" style="width:20%!important;text-align:right!important">Success Rate</th>'+
      '</tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="dh2-empty">No towns match these filters.</div>');
  }
  function tabCfr1(s){
    const c=s.cfr1&&typeof s.cfr1==="object"?s.cfr1:null,m=s.metrics||{};
    if(!c)return '<div class="dh2-empty">This snapshot was captured before CFR1 history existed, so CFR1 details are not available.</div>';
    const sc=Array.isArray(c.scanned)?c.scanned:[],un=Array.isArray(c.unscanned)?c.unscanned:[];
    const total=n(c.totalCount??m.cfr1Total),scn=n(c.scannedCount??m.cfr1Scanned??sc.length),unc=n(c.unscannedCount??Math.max(0,total-scn));
    const list=ui.cfr==="scanned"?sc:un,LIM=500,showScan=ui.cfr==="scanned";
    const rows=list.slice(0,LIM).map(r=>`<tr><td>${escH(r.orderId||"—")}</td><td>${escH(r.town||"—")}</td><td>${escH(r.status||"—")}</td><td>${escH(r.receivedTime||"—")}</td>${showScan?`<td>${escH(r.scannedTime||"—")}</td>`:""}</tr>`).join("");
    return `<div class="dh2-cards dh2-cards-3">${card("CFR1 total",fmt(total))}${card("Scanned",fmt(scn),"","is-good")}${card("Unscanned",fmt(unc),"",unc?"is-bad":"")}</div>
      <div class="dh2-tools"><div class="dh2-seg"><button type="button" data-dh-cfr="unscanned" class="${ui.cfr==="unscanned"?"is-on":""}" aria-pressed="${ui.cfr==="unscanned"?"true":"false"}">Unscanned (${fmt(un.length)})</button><button type="button" data-dh-cfr="scanned" class="${ui.cfr==="scanned"?"is-on":""}" aria-pressed="${ui.cfr==="scanned"?"true":"false"}">Scanned (${fmt(sc.length)})</button></div>
      <button type="button" class="dh2-pill" data-action="daily-history-copy-cfr1-ids">Copy Order IDs</button></div>
      ${rows?`<div class="dh2-tablewrap dh2-tall"><table class="dh2-table"><thead><tr><th>Order ID</th><th>Town</th><th>Status</th><th>Received</th>${showScan?"<th>Scanned</th>":""}</tr></thead><tbody>${rows}</tbody></table></div>${list.length>LIM?`<div class="dh2-note">Showing first ${LIM} of ${fmt(list.length)}. Use Copy Order IDs for the full list.</div>`:""}`:`<div class="dh2-empty">No ${ui.cfr} CFR1 parcels saved for this date.</div>`}`;
  }
  function tabBoard(s){
    const l=Array.isArray(s.eodLeaderboard)?s.eodLeaderboard:[];
    if(!l.length)return '<div class="dh2-empty">No riders with recognized actual scans for this date.</div>';
    const ranked=l.slice().sort((a,b)=>
      (n(b.delivered)*n(a.scanned))-(n(a.delivered)*n(b.scanned))||
      n(b.delivered)-n(a.delivered)||
      clean(a.name).localeCompare(clean(b.name),undefined,{sensitivity:"base"})
    );
    const rateColor=value=>n(value)>=95?"#16a34a":n(value)>=90?"#f59e0b":"#ef4444";
    const rows=ranked.map((r,index)=>'<tr>'+
      '<td style="text-align:center!important">'+(index+1)+'</td>'+
      '<td style="text-align:left!important"><strong>'+escH(r.name)+'</strong></td>'+
      '<td style="text-align:left!important">'+escH(r.service||"—")+'</td>'+
      '<td style="text-align:right!important">'+fmt(r.scanned)+'</td>'+
      '<td style="text-align:right!important">'+fmt(r.delivered)+'</td>'+
      '<td style="text-align:right!important">'+fmt(r.onHold)+'</td>'+
      '<td style="text-align:right!important"><b style="color:'+rateColor(r.successRate)+'!important">'+fmt1(r.successRate)+'%</b></td>'+
      '</tr>').join("");
    return '<div class="dh2-tablewrap"><table class="dh2-table" style="width:100%!important;min-width:860px!important;table-layout:fixed!important"><thead><tr>'+
      '<th scope="col" style="width:6%!important;text-align:center!important">Rank</th>'+
      '<th scope="col" style="width:28%!important;text-align:left!important">Rider</th>'+
      '<th scope="col" style="width:12%!important;text-align:left!important">Vehicle</th>'+
      '<th scope="col" style="width:12%!important;text-align:right!important">Scanned</th>'+
      '<th scope="col" style="width:14%!important;text-align:right!important">Delivered</th>'+
      '<th scope="col" style="width:12%!important;text-align:right!important">On Hold</th>'+
      '<th scope="col" style="width:16%!important;text-align:right!important">Success Rate</th>'+
      '</tr></thead><tbody>'+rows+'</tbody></table></div>';
  }
  function tabExceptions(s){
    const mis=Array.isArray(s.misroutedDetails)?s.misroutedDetails:[];
    const rawEx=Array.isArray(s.exemptionDetails)?s.exemptionDetails:[];
    const ex=rawEx.map(r=>typeof r==="string"?({tracking:r,orderId:"",town:"",currentStation:"",status:""}):(r||{}));
    const parcelTable=rows=>rows.length?'<div class="dh2-tablewrap"><table class="dh2-table dh2-exception-table"><thead><tr><th>Tracking</th><th>Order ID</th><th>Town</th><th>Current station</th><th>Status</th></tr></thead><tbody>'+rows.map(r=>
      '<tr><td>'+escH(r.tracking||"—")+'</td><td>'+escH(r.orderId||"—")+'</td><td>'+escH(r.town||"—")+'</td><td>'+escH(r.currentStation||"—")+'</td><td>'+escH(r.status||"—")+'</td></tr>').join("")+
      '</tbody></table></div>':'<div class="dh2-empty">No matching parcels.</div>';
    return '<h4 class="dh2-h">Exemptions <span>'+fmt(ex.length)+'</span></h4>'+
      (ex.length?parcelTable(ex):'<div class="dh2-empty">No exemptions.</div>')+
      '<h4 class="dh2-h">Misrouted parcels <span>'+fmt(mis.length)+'</span></h4>'+
      (mis.length?parcelTable(mis):'<div class="dh2-empty">No misrouted parcels.</div>');
  }

  let liveEodStatus=null,liveEodStatusDate="",liveEodStatusAt=0,liveEodStatusError="",liveEodStatusPromise=null;
  function liveEodMetaText(date){
    const status=liveEodStatusDate===date?liveEodStatus:null;
    const captured=clean(status?.historyCapturedAt||"");
    const capturedTime=captured?" · "+captured.slice(11,19)+" PHT":"";
    if(status?.final)return "Final EOD snapshot and CFR summary verified in cloud"+capturedTime;
    if(status?.exists)return "EOD snapshot and CFR summary saved and verified in cloud (provisional)"+capturedTime+" · final capture is pending";
    if(liveEodStatusError)return "Cloud save verification unavailable: "+liveEodStatusError+" · automatic retries continue";
    const last=window.__badocEodAutosaveLast||{};
    if(last.error)return "Auto-save failed: "+String(last.error)+" · checking again automatically";
    if(last.skipped)return "Auto-save waiting: "+String(last.skipped);
    if(last.ok===true)return "Auto-save completed; verifying the cloud snapshot and CFR summary";
    return "Live view of today · automatic cloud save runs every 10 minutes after source checks pass";
  }
  async function refreshLiveEodStatus(date,force=false){
    if(date!==todayDate()||typeof window.__badocEodStatus!=="function")return null;
    if(!force&&liveEodStatusDate===date&&Date.now()-liveEodStatusAt<45000)return liveEodStatus;
    if(liveEodStatusPromise)return liveEodStatusPromise;
    liveEodStatusPromise=(async()=>{
      try{
        liveEodStatus=await window.__badocEodStatus(date);
        liveEodStatusError="";
        liveEodStatusDate=date;
      }catch(error){
        liveEodStatus=null;
        liveEodStatusError=String(error&&error.message||error);
        liveEodStatusDate=date;
      }
      liveEodStatusAt=Date.now();
      const page=document.getElementById("dailyHistory");
      if(page?.classList.contains("active")&&curDate===date){
        lastHtml="";
        renderSnapshot(buildSnapshot(date),date);
      }
      return liveEodStatus;
    })();
    try{return await liveEodStatusPromise}
    finally{liveEodStatusPromise=null}
  }

      function buildHtml(s,date,live){
    const m=s.metrics||{},prev=prevRow(date),groups=Array.isArray(s.riderPerformance)?s.riderPerformance:[],towns=Array.isArray(s.townPerformance)?s.townPerformance:[];
    const riderBelow=groups.filter(g=>clean(g.rider)&&n(g.successRate)<90).length,townBelow=towns.filter(t=>clean(t.town)&&n(t.successRate)<90).length;
    const sr=n(m.successRate);
    const cfr=n(m.cfr1Total);
    const leaderboardRows=Array.isArray(s.eodLeaderboard)?s.eodLeaderboard:[];
    const leaderboardScanned=leaderboardRows.reduce((sum,r)=>sum+n(r.scanned),0);
    const leaderboardDelivered=leaderboardRows.reduce((sum,r)=>sum+n(r.delivered),0);
    const deliveryPerformance=m.deliveryPerformance!=null?n(m.deliveryPerformance):(leaderboardScanned?leaderboardDelivered/leaderboardScanned*100:0);
    const deliveryClass=deliveryPerformance>=95?"sr-good":deliveryPerformance>=90?"sr-warn":"sr-low";
    const cards=[
      card("Total volume",fmt(m.totalVolume),delta(m.totalVolume,prev&&prev.totalVolume)),
      card("Delivered",fmt(m.delivered),delta(m.delivered,prev&&prev.delivered),"is-good"),
      card("On hold",fmt(m.onHold),delta(m.onHold,prev&&prev.onHold,true),"is-warn"),
      card("Backlogs",m.backlogs==null?"—":fmt(m.backlogs),null,"is-warn"),
      card("Success rate",fmt1(sr)+"%",delta(sr,prev&&prev.successRate),"sr-"+(srClass(sr)||"none")),
      card("Delivery performance",fmt1(deliveryPerformance)+"%",delta(deliveryPerformance,prev&&prev.deliveryPerformance),deliveryClass),
      card("Redeliver",fmt(m.redelivery),delta(m.redelivery,prev&&prev.redelivery,true)),
      card("RTS",fmt(m.rts),delta(m.rts,prev&&prev.rts,true))
    ].join("");
    const fleet=`<div class="dh2-fleet"><span><b>${fmt(m.threeWcRiders)}</b>3WC</span><span><b>${fmt(m.twoWhRiders)}</b>2WH</span><span><b>${fmt(m.flexiRiders)}</b>Flexi</span><span><b>${fmt(m.totalRiders)}</b>Total riders</span><span><b>${fmt(cfr)}</b>CFR1</span>
      <button type="button" class="dh2-alert${riderBelow?"":" is-disabled"}" data-action="daily-history-below90">${fmt(riderBelow)} riders below 90%</button>
      <button type="button" class="dh2-alert${townBelow?"":" is-disabled"}" data-action="daily-history-below90-towns">${fmt(townBelow)} towns below 90%</button></div>`;
    const pts=trendPoints(s);
    const charts=`<div class="dh2-charts">${chart(pts,"totalVolume","Volume · last "+pts.length+" days","bars",date)}${chart(pts,"successRate","Success rate","line",date,"%")}</div>`;
    const tabs=[["board","Leaderboard",null],["riders","Riders",null],["towns","Towns",null],["cfr1","CFR1",null],["exceptions","Exemptions",n(m.misrouted)+n(m.exemptions)]];
    const bar=`<nav class="dh2-tabs" role="tablist">${tabs.map(t=>`<button type="button" role="tab" data-dh-tab="${t[0]}" class="${ui.tab===t[0]?"is-on":""}" aria-selected="${ui.tab===t[0]}">${t[1]}${t[2]?`<em>${fmt(t[2])}</em>`:""}</button>`).join("")}</nav>`;
    const body={riders:tabRiders,towns:tabTowns,cfr1:tabCfr1,board:tabBoard,exceptions:tabExceptions}[ui.tab](s);
    const meta=live?`<div class="dh2-meta is-live"><i></i>${escH(liveEodMetaText(date))}</div>`:`<div class="dh2-meta">Saved snapshot${s.capturedAt?" · captured "+escH(prettyDate(String(s.capturedAt).slice(0,10)))+" "+escH(timeOf(s.capturedAt)):""}${s.captureReason?" · "+escH(s.captureReason):""}</div>`;
    return `${meta}<div class="dh2-cards">${cards}</div>${fleet}${charts}${bar}<div class="dh2-tab-body" id="dh2TabBody">${body}</div>`;
  }

  function renderSnapshot(s,dateArg){
    const host=document.getElementById("dailyHistoryDashboard");
    if(!host)return;
    if(!s){
      window.__badocDailyHistoryCurrentSnapshot=null;
      host.innerHTML='<div class="dh2-empty dh2-empty-big"><strong>No snapshot for this date</strong><span>Days are saved when you tap Capture Now (or automatically at the 12 AM reset).</span></div>';
      lastHtml="";return;
    }
    window.__badocDailyHistoryCurrentSnapshot=s;
    const date=dateArg||s.date,live=date===todayDate()&&!s.__saved;
    const html=buildHtml(s,date,live);
    if(html===lastHtml)return;
    const ae=document.activeElement,keepQ=ae&&ae.matches&&ae.matches("[data-dh-q]"),pos=keepQ?[ae.selectionStart,ae.selectionEnd]:null;
    const scrollers=[...host.querySelectorAll(".dh2-tablewrap")].map(e=>[e.scrollTop,e.scrollLeft]);
    host.innerHTML=html;lastHtml=html;
    host.querySelectorAll(".dh2-tablewrap").forEach((e,i)=>{if(scrollers[i]){e.scrollTop=scrollers[i][0];e.scrollLeft=scrollers[i][1]}});
    if(keepQ){const q=host.querySelector("[data-dh-q]");if(q){q.focus();try{q.setSelectionRange(pos[0],pos[1])}catch(e){}}}
  }
  function renderLoading(){
    const host=document.getElementById("dailyHistoryDashboard");
    if(host){host.innerHTML='<div class="dh2-skel"><i></i><i></i><i></i><i></i></div>';lastHtml=""}
  }

  // ── dates / controller ──
  function todayDate(){return dayKey()}
  function knownDates(){
    const d=Array.isArray(window.__badocDailyHistoryDates)?window.__badocDailyHistoryDates:[];
    return [...new Set([todayDate(),...d.filter(isDate)])].sort().reverse();
  }
  function setInput(date){
    const input=document.getElementById("dailyHistoryDate");
    if(input){input.max=todayDate();if(input.value!==date)input.value=date}
    const dates=knownDates(),i=dates.indexOf(date);
    const prev=document.getElementById("dh2Prev"),next=document.getElementById("dh2Next");
    if(prev)prev.disabled=!(i>=0&&i<dates.length-1);
    if(next)next.disabled=!(i>0);
    const chips=document.getElementById("dh2Chips");
    if(chips){
      chips.innerHTML=dates.slice(0,12).map(d=>`<button type="button" data-dh-date="${d}" class="${d===date?"is-on":""}">${d===todayDate()?"Today":shortDate(d)}</button>`).join("");
      const on=chips.querySelector(".is-on");if(on&&on.scrollIntoView)try{on.scrollIntoView({block:"nearest",inline:"center"})}catch(e){}
    }
    const label=document.getElementById("dh2DateLabel");if(label)label.textContent=prettyDate(date);
    const badge=document.getElementById("dh2Mode");
    if(badge){const live=date===todayDate();badge.textContent=live?"LIVE":"SAVED";badge.className="dh2-badge "+(live?"is-live":"is-saved")}
  }
  async function refreshDates(){
    const dates=await listSnapshots();
    window.__badocDailyHistoryDates=[...new Set([todayDate(),...dates])].sort().reverse();
    setInput(curDate||todayDate());
    return window.__badocDailyHistoryDates;
  }
  function showDailyHistoryError(e){
    const host=document.getElementById("dailyHistoryDashboard");
    if(host){host.innerHTML='<div class="dh2-empty dh2-empty-big"><strong>Could not load this date</strong><span>'+escH(e&&e.message?e.message:"Unknown error")+'</span></div>';lastHtml=""}
  }
  async function show(date,force){
    date=isDate(date)?date:todayDate();
    const changed=date!==curDate;curDate=date;setInput(date);
    const seq=++loadSeq;
    try{
      if(date===todayDate()){renderSnapshot(buildSnapshot(date),date);refreshLiveEodStatus(date).catch(()=>{});return}
      let s=!force&&snapCache.get(date);
      if(!s){
        if(changed)renderLoading();
        s=await loadSnapshot(date);
        if(seq!==loadSeq)return;
        if(s){s.__saved=true;snapCache.set(date,s)}
      }
      renderSnapshot(s,date);
    }catch(e){console.warn("Daily History load:",e);if(seq===loadSeq)showDailyHistoryError(e)}
  }
  async function refreshSelected(){await show(curDate||todayDate(),true)}

  let dailyHistoryRefreshInFlight=null;
  window.__badocRefreshDailyHistory=async function(){
    if(dailyHistoryRefreshInFlight)return dailyHistoryRefreshInFlight;
    dailyHistoryRefreshInFlight=(async()=>{
      snapCache.clear();
      await refreshDates();
      await show(curDate||todayDate(),true);
    })();
    try{return await dailyHistoryRefreshInFlight}
    finally{dailyHistoryRefreshInFlight=null}
  };
  window.renderDailyHistory=function(date){return show(date||curDate||todayDate())};
  window.addEventListener("badoc:parcel-data-updated",function(){
    const page=document.getElementById("dailyHistory");
    if(page?.classList.contains("active")&&(curDate||todayDate())===todayDate()){
      snapCache.delete(todayDate());lastHtml="";renderSnapshot(buildSnapshot(todayDate()),todayDate());
    }
  });

  // EOD is allowed only when every required source has completed a verified
  // load. Zero rows are valid when the source file itself was found and parsed.
  async function checkEodReadiness(date=dayKey()){
    const sources={},missing=[];
    const add=(key,label,ready,detail,extra={})=>{
      sources[key]={label,ready:ready===true,detail:String(detail||""),...extra};
      if(ready!==true)missing.push(label+": "+String(detail||"not ready"));
    };
    const shared=window.__badocEodSharedCloudSources||{};
    const parcel=shared.parcelCount||{};
    const currentReady=typeof current!=="undefined"&&!!current&&
      Array.isArray(current.valid)&&Array.isArray(current.mis)&&Array.isArray(current.rows)&&
      typeof getParcelCountRows==="function";
    const parcelReady=currentReady&&parcel.checked===true&&parcel.loaded===true&&parcel.found===true&&parcel.pending!==true;
    add("parcelCount","Parcel Count",parcelReady,
      parcelReady?(Number(parcel.rowCount||0).toLocaleString()+" source row(s) loaded"):(parcel.pending?"cloud upload is still pending":!parcel.found?"shared Parcel Count file is missing":"cloud file or parsed dataset has not finished loading"),
      {rowCount:Number(parcel.rowCount||0),validCount:Array.isArray(current?.valid)?current.valid.length:0});

    const assigned=shared.assignedToday||{};
    const assignedReady=assigned.checked===true&&assigned.loaded===true&&assigned.found===true&&assigned.pending!==true&&
      Array.isArray(window.__badocActualScannedAssignedLedgerRows)&&Array.isArray(window.__badocOnholdExportRows);
    add("assignedToday","Assigned Today rider ledger",assignedReady,
      assignedReady?(Number(assigned.ledgerCount||0).toLocaleString()+" rider-attributed parcel(s) loaded"):(assigned.pending?"shared Assigned Today write is pending":!assigned.found?"shared Assigned Today export is missing":"Assigned Today cloud record or rider ledger is not verified"),
      {rowCount:Number(assigned.rowCount||0),ledgerCount:Number(assigned.ledgerCount||0)});

    const rosterReady=window.__badocRidersDataCloudLoaded===true&&window.__badocRidersDataCloudFound===true;
    add("ridersData","Riders Data roster",rosterReady,
      rosterReady?(Number(window.__badocRidersDataCloudCount||0).toLocaleString()+" roster row(s) loaded"):"shared Riders Data file has not been found and verified",
      {rowCount:Number(window.__badocRidersDataCloudCount||0)});

    const history=window.__badocActualScannedOnholdHistoryReadiness||{};
    const historyReady=history.checked===true&&history.loaded===true&&history.cloudLoaded===true&&history.historyFieldPresent===true;
    add("onHoldHistory","Actual Scanned OnHold history",historyReady,
      historyReady?(Number(history.count||0).toLocaleString()+" history event(s) loaded"):(history.error||"shared OnHold history is missing, incomplete, or still loading"),
      {count:Number(history.count||0)});

    let actualScanData=null,actualScanError="";
    try{
      if(typeof window.__badocGetActualScannedByRidersData!=="function")throw Error("Actual Scanned data builder is not loaded");
      actualScanData=window.__badocGetActualScannedByRidersData();
      if(!actualScanData||!Array.isArray(actualScanData.records))throw Error("Actual Scanned data builder returned an invalid record set");
    }catch(error){actualScanError=String(error?.message||error)}
    const actualDateRecords=actualScanData&&Array.isArray(actualScanData.records)
      ?actualScanData.records.filter(record=>record&&String(record.date||"")===String(date)):[];
    const actualAttributedRecords=actualDateRecords.filter(record=>record.hasScanner===true);
    const actualSourceCount=Number(actualScanData?.sourceCount||0);
    // A returned array only proves that the builder ran. It does not prove that
    // the Assigned Today ledger has loaded or that this EOD date has rider data.
    const actualScanReady=!!actualScanData&&Array.isArray(actualScanData.records)&&
      actualSourceCount>0&&actualDateRecords.length>0&&actualAttributedRecords.length>0&&
      assignedReady&&Array.isArray(window.__badocActualScannedAssignedLedgerRows)&&
      window.__badocActualScannedAssignedLedgerRows.length>0;
    add("actualScanned","Actual Scanned by Riders data",actualScanReady,
      actualScanReady?(actualAttributedRecords.length.toLocaleString()+" rider-attributed record(s) for "+date+" verified"):
        (actualScanError||"waiting for the Assigned Today ledger and date-matched rider records to finish loading"),
      {recordCount:actualScanReady?actualDateRecords.length:0,attributedCount:actualAttributedRecords.length,
       sourceCount:actualSourceCount,date});

    let cfrCloudReady=false,cfrCloudError="";
    try{
      const cfrCloud=window.__badocCfr1CloudSync;
      if(!cfrCloud||typeof cfrCloud.ensureLoaded!=="function")throw Error("CFR1 shared-cloud loader is unavailable");
      cfrCloudReady=(await cfrCloud.ensureLoaded(15000))===true;
      if(!cfrCloudReady)cfrCloudError="CFR1 shared ledger could not be verified from cloud";
    }catch(error){cfrCloudError=String(error?.message||error)}
    if(cfrCloudReady&&typeof window.updateOperationProgress==="function"){
      try{window.updateOperationProgress()}catch(error){cfrCloudReady=false;cfrCloudError=String(error?.message||error)}
    }
    const cfr=window.__badocCfr1Details;
    const cfrDebug=window.__badocCfr1Debug;
    const cfrShape=!!cfr&&Array.isArray(cfr.scanned)&&Array.isArray(cfr.unscanned)&&
      Number(cfr.scannedCount)===cfr.scanned.length&&
      Number(cfr.totalCount)===cfr.scanned.length+cfr.unscanned.length;
    const cfrDateReady=!!cfrDebug&&String(cfrDebug.date||"")===String(date);
    const cfrReady=cfrCloudReady&&cfrShape&&cfrDateReady;
    add("cfr1","CFR1 ledger and details",cfrReady,
      cfrReady?(Number(cfr.totalCount||0).toLocaleString()+" parcel(s) · scanned "+cfr.scanned.length+" · unscanned "+cfr.unscanned.length):
        (cfrCloudError||(!cfrShape?"CFR1 scanned/unscanned details are missing or inconsistent":"CFR1 operational date does not match "+date)),
      {totalCount:Number(cfr?.totalCount||0),scannedCount:Array.isArray(cfr?.scanned)?cfr.scanned.length:0,
       unscannedCount:Array.isArray(cfr?.unscanned)?cfr.unscanned.length:0});

    let linehaulRequired=false;
    try{linehaulRequired=typeof parcelIncomingEnabled==="function"&&parcelIncomingEnabled()}catch(_){}
    if(linehaulRequired){
      const linehaul=shared.linehaul||{};
      const linehaulReady=linehaul.checked===true&&linehaul.loaded===true&&linehaul.found===true&&linehaul.pending!==true&&
        typeof linehaulTasks!=="undefined"&&Array.isArray(linehaulTasks);
      add("linehaul","Linehaul Task data",linehaulReady,
        linehaulReady?(Number(linehaul.rowCount||0).toLocaleString()+" task(s) loaded"):(linehaul.pending?"Linehaul cloud upload is still pending":!linehaul.found?"shared Linehaul file is missing":"Linehaul data has not finished loading"),
        {required:true,rowCount:Number(linehaul.rowCount||0)});
    }else{
      sources.linehaul={label:"Linehaul Task data",ready:true,required:false,detail:"not required while incoming linehaul is disabled"};
    }

    return {version:1,date,checkedAt:phTimestamp(),complete:missing.length===0,sources,missing};
  }
  window.__badocCheckEodReadiness=checkEodReadiness;
  async function requireEodReadiness(date,onProgress){
    // Test mode (GitHub simple save): record the check results but do not block.
    if(window.__BADOC_SKIP_EOD_CHECKS===true)return await checkEodReadiness(date);
    const startedAt=Date.now();
    const maxWaitMs=8*60*1000;
    const pollIntervalMs=2500;
    let readiness=null;
    while(Date.now()-startedAt<=maxWaitMs){
      readiness=await checkEodReadiness(date);
      window.__badocLastEodReadiness=readiness;
      if(readiness.complete){
        if(typeof onProgress==="function")onProgress({complete:true,date,missing:[],elapsedMs:Date.now()-startedAt});
        return readiness;
      }
      const elapsedMs=Date.now()-startedAt;
      if(typeof onProgress==="function")onProgress({complete:false,date,missing:readiness.missing||[],elapsedMs,sources:readiness.sources||{}});
      // Wait for the actual EOD menu data sources to finish loading. This does
      // not trigger Sync All or any external import; it only rechecks live state.
      await new Promise(resolve=>setTimeout(resolve,pollIntervalMs));
    }
    const missing=readiness?.missing||["EOD data sources did not become ready"];
    throw new Error("EOD save blocked after waiting 8 minutes. Actual dashboard data is still incomplete; no EOD file should be saved and no operational reset may run.\\n"+missing.map(item=>"• "+item).join("\\n"));
  }

  // v40: preflight preview for manual Capture Now. Existing date records are updated in place (upsert), not stacked.
  window.__badocPreviewDailyCapture=async function(date=dayKey(),onProgress){
    const readiness=await requireEodReadiness(date,onProgress);
    const snapshot=buildSnapshot(date,true,readiness);
    const existing=await loadSnapshot(date);
    const m=snapshot.metrics||{};
    return {
      date,
      existing:!!existing,
      capturedAt:snapshot.capturedAt||"",
      totalVolume:Number(m.totalVolume)||0,
      delivered:Number(m.delivered)||0,
      onHold:Number(m.onHold)||0,
      backlogs:Number(m.backlogs)||0,
      cfr1Total:Number(m.cfr1Total)||0,
      cfr1Scanned:Number(m.cfr1Scanned)||0,
      cfr1Unscanned:Number(m.cfr1Unscanned)||0,
      eodReadiness:readiness
    };
  };

  window.__badocCaptureDailyHistory=async function(reason="pre-reset",date=dayKey()){
    try{
      const readiness=await requireEodReadiness(date);
      const snapshot=buildSnapshot(date,reason!=="manual",readiness);
      snapshot.captureReason=reason;
      await saveSnapshot(snapshot,reason==="pre-reset");
      await refreshDates();
      const input=document.getElementById("dailyHistoryDate");
      if(input)input.value=date;
      // Mark this in-memory view as saved only after the blob and index are verified.
      snapshot.__saved=true;
      snapCache.set(date,snapshot);
      curDate=date;
      lastHtml="";
      renderSnapshot(snapshot,date);
      console.log("BADOC Daily History captured and verified in cloud:",date);
      return snapshot;
    }catch(e){
      console.warn("BADOC Daily History capture failed:",e);
      throw e;
    }
  };

  // CFR Daily Summary: separate daily row written by the same Capture button.
  // The time buckets are based on Current Station Received Time; one TN can only
  // appear in one bucket. Qualifying CAGAYAN DC -> BADOC HUB transported parcels
  // are included in As of 4AM under the existing CFR1 transported rule.
  // Parse SPX wall-clock timestamps as Manila time regardless of the device
  // timezone. Explicitly zoned ISO values are instants and are converted to
  // Asia/Manila before assigning their operational date/time bucket.
  function cfrSummaryManilaParts(value){
    const raw=String(value??"").trim();
    if(!raw)return null;
    const pad=v=>String(v).padStart(2,"0");
    const validDate=(year,month,day)=>{const d=new Date(Date.UTC(Number(year),Number(month)-1,Number(day)));return d.getUTCFullYear()===Number(year)&&d.getUTCMonth()+1===Number(month)&&d.getUTCDate()===Number(day)};
    let m=raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/);
    if(m){
      const hour=Number(m[4]||0),minute=Number(m[5]||0),second=Number(m[6]||0);
      if(!validDate(m[1],m[2],m[3])||hour>23||minute>59||second>59)return null;
      return {dateKey:m[1]+"-"+pad(m[2])+"-"+pad(m[3]),minutes:hour*60+minute+second/60};
    }
    m=raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i);
    if(m){
      let year=Number(m[3]);if(year<100)year+=2000;
      let hour=Number(m[4]||0),minute=Number(m[5]||0),second=Number(m[6]||0);
      const ap=String(m[7]||"").toUpperCase();
      if(ap==="AM"&&hour===12)hour=0;else if(ap==="PM"&&hour<12)hour+=12;
      if(!validDate(year,m[1],m[2])||hour>23||minute>59||second>59)return null;
      return {dateKey:String(year)+"-"+pad(m[1])+"-"+pad(m[2]),minutes:hour*60+minute+second/60};
    }
    // A date-only string is a Manila calendar date, not a UTC instant.
    m=raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if(m&&validDate(m[1],m[2],m[3]))return {dateKey:m[1]+"-"+m[2]+"-"+m[3],minutes:0};
    const parsed=new Date(raw);
    if(Number.isNaN(parsed.getTime()))return null;
    const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(parsed);
    const p={};parts.forEach(x=>{if(x.type!=="literal")p[x.type]=x.value;});
    if(!p.year||!p.month||!p.day||!p.hour)return null;
    return {dateKey:p.year+"-"+p.month+"-"+p.day,minutes:Number(p.hour)*60+Number(p.minute||0)+Number(p.second||0)/60};
  }
  function cfrSummaryParseReceivedTime(row){
    const raw=row?.["Current Station Received Time"] ?? row?.["Current Station Received time"] ??
      row?.["Current station received time"] ?? row?.["Received Time"] ?? row?.["Received time"] ?? "";
    return cfrSummaryManilaParts(raw);
  }
  function cfrSummaryTN(row){
    try{return clean(typeof spxTN==="function"?spxTN(row):row?.["SPX TN"]||row?.["SLS Tracking Number"]||row?.["Tracking Number"]||"");}catch(e){return clean(row?.["SPX TN"]||row?.["SLS Tracking Number"]||row?.["Tracking Number"]||"");}
  }
  function cfrSummaryTNKey(value){
    try{return typeof window.__badocOnholdKey==="function"?String(window.__badocOnholdKey(value)||""):clean(value).toUpperCase().replace(/[\s\-_.]/g,"");}catch(e){return clean(value).toUpperCase().replace(/[\s\-_.]/g,"");}
  }
  function cfrSummaryNorm(value){return clean(value).toUpperCase().replace(/[_-]+/g," ").replace(/\s+/g," ").trim();}
  function cfrSummaryStatus(row){return cfrSummaryNorm(statusOf(row));}
  function cfrSummaryMeta(row){
    try{if(typeof window.__badocRowMeta==="function")return window.__badocRowMeta(row)||{};}catch(e){}
    return {station:row?.["Current Station"]||"",destination:row?.["Destination Station"]||"",status:statusOf(row)};
  }
  function cfrSummaryNumber(value){const v=parseFloat(String(value??"").replace(/,/g,"").replace(/%/g,""));return Number.isFinite(v)?v:0;}
  function buildCfrDailySummary(date){
    const targetDate=String(date||dayKey()).trim();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(targetDate))throw new Error("CFR summary date must use YYYY-MM-DD.");
    const todayRows=typeof getParcelCountRows==="function"?getParcelCountRows():[];
    const allParcelRows=[
      ...(Array.isArray(current?.valid)?current.valid:[]),
      ...(Array.isArray(current?.mis)?current.mis:[])
    ];
    const specialTransported=new Map();
    allParcelRows.forEach(row=>{
      if(typeof isExceptionRow==="function"&&isExceptionRow(row))return;
      const meta=cfrSummaryMeta(row);
      const st=cfrSummaryStatus(row);
      if(!st.includes("TRANSPORTED"))return;
      if(cfrSummaryNorm(meta.station||row?.["Current Station"])!=="CAGAYAN DC")return;
      if(cfrSummaryNorm(meta.destination||row?.["Destination Station"])!=="BADOC HUB")return;
      const tn=cfrSummaryTN(row),key=cfrSummaryTNKey(tn);
      if(key&&!specialTransported.has(key))specialTransported.set(key,row);
    });
    // Exact same Today\'s Volume denominator and linehaul toggle as the dashboard.
    const TV_LINEHAUL_KEY=typeof PARCEL_INCOMING_KEY!=="undefined"?PARCEL_INCOMING_KEY:"badoc_parcel_incoming_linehaul_v1";
    let linehaulEnabled=false;try{linehaulEnabled=localStorage.getItem(TV_LINEHAUL_KEY)==="1";}catch(e){}
    const incoming=linehaulEnabled&&typeof getParcelIncomingLinehaul==="function"?getParcelIncomingLinehaul():{total:0};
    const todayVolume=todayRows.length+(Number(incoming?.total)||0);

    let asOf4am=0,from4to11=0,from11to3=0;
    const bucketSeen=new Set();
    const specialKeys=new Set(specialTransported.keys());
    todayRows.forEach(row=>{
      const tn=cfrSummaryTN(row),key=cfrSummaryTNKey(tn);
      if(key&&specialKeys.has(key))return; // the transported TN belongs only in As of 4AM
      if(!key)return;
      if(bucketSeen.has(key))return;
      const received=cfrSummaryParseReceivedTime(row);
      if(!received||received.dateKey!==targetDate)return;
      const minutes=received.minutes;
      if(minutes<4*60){asOf4am++;bucketSeen.add(key);}
      else if(minutes<11*60){from4to11++;bucketSeen.add(key);}
      else if(minutes<=15*60){from11to3++;bucketSeen.add(key);}
    });
    specialTransported.forEach((row,key)=>{
      if(bucketSeen.has(key))return;
      asOf4am++;bucketSeen.add(key);
    });

    // Status-based CFR uses the same unique Today's Volume rows and the
    // dashboard's optional incoming-linehaul volume. No KPI card totals are added.
    const onholdTnKeys=window.__badocOnholdTnKeys instanceof Set?window.__badocOnholdTnKeys:new Set();
    const clearedStatuses=new Set(["ASSIGNING","LMHUB ASSIGNING","ASSIGNED","LMHUB ASSIGNED","DELIVERING","DELIVERED","ONHOLD","ON HOLD","LMHUB ONHOLD","LMHUB ON HOLD"]);
    const statusSeen=new Set();let clearedParcels=0;
    todayRows.forEach(row=>{
      const tn=cfrSummaryTN(row),key=cfrSummaryTNKey(tn);
      const status=cfrSummaryStatus(row);
      // A row without a TN cannot be de-duplicated; treat it as an individual
      // parcel row so the cleared numerator still follows Today's Volume rows.
      if(!key){if(clearedStatuses.has(status))clearedParcels++;return;}
      if(statusSeen.has(key))return;
      statusSeen.add(key);
      const isHold=onholdTnKeys.has(key);
      if(clearedStatuses.has(status)||isHold)clearedParcels++;
    });
    const unclearedParcels=Math.max(0,todayVolume-clearedParcels);
    const cfrRate=todayVolume?clearedParcels/todayVolume*100:0;
    // Redelivery is counted directly from the currently loaded Forward Order
    // parcel rows: OnHold Time must be yesterday (relative to the summary date)
    // and status must be LMHub_Received. Count each tracking number only once.
    const yesterdayDate=(()=>{
      const parts=targetDate.split("-").map(Number);
      const d=new Date(Date.UTC(parts[0],parts[1]-1,parts[2]-1));
      return [d.getUTCFullYear(),String(d.getUTCMonth()+1).padStart(2,"0"),String(d.getUTCDate()).padStart(2,"0")].join("-");
    })();
    const cfrSummaryDateOnly=value=>{
      const raw=String(value??"").trim();
      if(!raw)return "";
      const iso=raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if(iso)return iso[1]+"-"+iso[2]+"-"+iso[3];
      const parsed=cfrSummaryManilaParts(raw);
      return parsed?.dateKey||"";
    };
    const redeliverySeen=new Set();
    let redelivery=0;
    allParcelRows.forEach(row=>{
      // Exclude exception tracking numbers before calculating Redelivery too.
      if(typeof isExceptionRow==="function"&&isExceptionRow(row))return;
      const tn=cfrSummaryTN(row),key=cfrSummaryTNKey(tn);
      if(!key||redeliverySeen.has(key))return;
      const status=cfrSummaryStatus(row);
      if(status!=="LMHUB RECEIVED")return;
      const onHoldTime=row?.["OnHold Time"]??row?.["On Hold Time"]??row?.["Onhold Time"]??row?.["On hold time"]??"";
      if(cfrSummaryDateOnly(onHoldTime)!==yesterdayDate)return;
      redeliverySeen.add(key);
      redelivery++;
    });
    // No official Backlog field is exposed by the loaded EOD dashboard. Keep
    // the agreed CFR-derived backlog: volume not currently in a cleared status.
    const backlogs=unclearedParcels;
    // For today's capture, AS OF 4AM must reflect the actual eligible CFR1
    // parcel membership shown by the CFR1 card, not a separate received-time bucket.
    // The CFR1 ledger already enforces Rule A and the transported-before-4AM Rule B.
    // Historical dates retain the existing time-bucket calculation because the
    // live CFR1 ledger only represents the current day's membership.
    const liveCfr1Total=Number(window.__badocCfr1Details?.totalCount);
    const cfr1AsOf4am=(targetDate===dayKey() && Number.isFinite(liveCfr1Total))
      ? liveCfr1Total
      : asOf4am;
    return {
      date:targetDate,
      asOf4am:cfr1AsOf4am,
      from4to11:from4to11,
      from11to3:from11to3,
      redelivery:redelivery,
      backlogs:backlogs,
      cfrRate:cfrRate,
      totalVolume:todayVolume,
      linehaulIncluded:linehaulEnabled,
      incomingLinehaul:Number(incoming?.total)||0,
      clearedParcels:clearedParcels,
      unclearedParcels:unclearedParcels,
      capturedAt:phTimestamp()
    };
  }
  window.__badocBuildCfrDailySummary=buildCfrDailySummary;
  window.__badocLoadCfrSummary=async function(date){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||"")))return null;
    const r=await storage().download(CFR_PREFIX+date+".json");
    if(r.error){
      if(/not found|404|object not found/i.test(r.error.message||""))return null;
      throw new Error(r.error.message||"CFR summary download failed");
    }
    return JSON.parse(await r.data.text());
  };
  async function saveCfrSummary(summary){
    if(!summary||!isDate(summary.date))throw new Error("CFR summary has an invalid operational date.");
    return retryEodWrite("CFR summary cloud save",summary.date,async()=>{
      const blob=new Blob([JSON.stringify(summary)],{type:"application/json"});
      const uploaded=await storage().upload(CFR_PREFIX+summary.date+".json",blob,{contentType:"application/json",upsert:true});
      if(uploaded.error)throw new Error(uploaded.error.message||"CFR summary cloud save failed");
      const verify=await window.__badocLoadCfrSummary(summary.date);
      if(!verify||verify.date!==summary.date)throw new Error("CFR summary read-back verification failed for "+summary.date);
      if(clean(verify.capturedAt)!==clean(summary.capturedAt))throw new Error("CFR summary read-back returned an older capture for "+summary.date+".");
      if(summary.captureId&&clean(verify.captureId)!==clean(summary.captureId))throw new Error("CFR summary capture ID verification failed for "+summary.date+".");
      ["asOf4am","from4to11","from11to3","redelivery","backlogs","cfrRate","totalVolume","clearedParcels","unclearedParcels"].forEach(key=>{
        if(Number(verify[key]||0)!==Number(summary[key]||0)){
          throw new Error("CFR summary read-back verification mismatch for "+summary.date+" ("+key+").");
        }
      });
      return true;
    });
  }
  window.__badocCaptureCfrSummary=async function(date=dayKey(),reason="final"){
    const readiness=await requireEodReadiness(date);
    const summary=buildCfrDailySummary(date);
    if(!summary||!isDate(summary.date))throw new Error("CFR summary has an invalid operational date.");
    summary.captureReason=reason;
    summary.eodReadiness=readiness;
    await saveCfrSummary(summary);
    console.log("BADOC CFR Daily Summary saved:",summary.date);
    return summary;
  };

  // One coordinated save owns both date-specific files. Both files carry the
  // same captureId, so a fresh Daily History snapshot can never be paired with
  // an older CFR summary and reported as a complete EOD save.
  let dailyEodCaptureQueue=Promise.resolve();
  window.__badocCaptureDailyEod=function(reason="manual",date=dayKey()){
    const run=dailyEodCaptureQueue.then(async()=>{
      const lockName="eod-capture-"+date;
      const owner=window.__badocDeviceId||(window.__badocDeviceId="eod-"+Math.random().toString(36).slice(2,12));
      if(!window.BadocCloud||typeof window.BadocCloud.claim!=="function"||typeof window.BadocCloud.release!=="function"){
        throw new Error("Shared EOD capture lock is unavailable; no EOD files were written.");
      }
      if(!(await window.BadocCloud.claim(lockName,owner,9*60*1000))){
        throw new Error("Another device is saving the EOD data for "+date+". This attempt stopped without overwriting its capture; the next scheduled retry can try again.");
      }
      try{
      const readiness=await requireEodReadiness(date);
      const captureId=date+"-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,10);
      const snapshot=buildSnapshot(date,reason!=="manual",readiness);
      snapshot.captureReason=reason;
      snapshot.captureId=captureId;
      const summary=buildCfrDailySummary(date);
      summary.captureReason=reason;
      summary.captureId=captureId;
      summary.eodReadiness=readiness;

      const finalReason=["pre-reset","pre-reset-recovery","github-cloud-automation"].includes(reason);
      await saveSnapshot(snapshot,finalReason);
      await saveCfrSummary(summary);

      const status=await window.__badocEodStatus(date);
      if(window.__BADOC_SKIP_EOD_CHECKS!==true&&(!status||status.exists!==true||status.captureId!==captureId)){
        throw new Error("The Daily History and CFR files were written, but their shared EOD capture could not be verified for "+date+".");
      }
      snapshot.__saved=true;
      snapCache.set(date,snapshot);
      curDate=date;
      lastHtml="";
      const input=document.getElementById("dailyHistoryDate");
      if(input)input.value=date;
      if(reason!=="autosave")renderSnapshot(snapshot,date);
      console.log("BADOC complete EOD save verified:",date,captureId);
      return {date,captureId,capturedAt:snapshot.capturedAt,historySaved:true,cfrSaved:true,status};
      }finally{
        try{await window.BadocCloud.release(lockName,owner)}
        catch(error){console.warn("EOD capture lock release failed; the lease will expire:",error)}
      }
    });
    dailyEodCaptureQueue=run.then(()=>undefined,()=>undefined);
    return run;
  };

  // ───────── EOD finality + provisional autosave ─────────
  // Before this block the EOD snapshot was written ONLY by the 12 AM reset or by
  // Capture Now. If the reset ran late or not at all, no EOD was saved.
  // Now: an "autosave" snapshot is refreshed every ~10 minutes while the day's data
  // is live. It is PROVISIONAL: the reset still writes a fresh FINAL snapshot over it,
  // but if the reset is missed, the provisional one is the EOD record (and it lets the
  // guarded reset recover instead of deadlocking on "no verified snapshot").
  const FINAL_HISTORY_REASONS=new Set(["pre-reset","pre-reset-recovery","github-cloud-automation"]);
  const PROVISIONAL_CFR_REASONS=new Set(["autosave","manual"]);
  window.__badocEodStatus=async function(date){
    const [h,c]=await Promise.all([loadSnapshot(date),window.__badocLoadCfrSummary(date)]);
    const hasHistory=!!(h&&h.date===date&&h.metrics),hasCfr=!!(c&&c.date===date);
    const idsPresent=!!(clean(h?.captureId)||clean(c?.captureId));
    const capturePairMatches=idsPresent
      ?!!clean(h?.captureId)&&clean(h.captureId)===clean(c?.captureId)
      :true; // Legacy snapshots created before coordinated capture remain readable.
    const readinessVerified=hasHistory&&hasCfr&&capturePairMatches&&h.eodReadiness?.complete===true&&c.eodReadiness?.complete===true&&
      h.eodReadiness?.date===date&&c.eodReadiness?.date===date;
    const historyFinal=readinessVerified&&FINAL_HISTORY_REASONS.has(clean(h.captureReason));
    const cfrFinal=readinessVerified&&!PROVISIONAL_CFR_REASONS.has(clean(c.captureReason));
    return {date,exists:readinessVerified,final:historyFinal&&cfrFinal,readinessVerified,
      captureId:capturePairMatches?clean(h?.captureId):"",
      readiness:h?.eodReadiness||null,
      historyCapturedAt:hasHistory?clean(h.capturedAt):"",cfrCapturedAt:hasCfr?clean(c.capturedAt):"",
      historyReason:hasHistory?clean(h.captureReason):"",cfrReason:hasCfr?clean(c.captureReason):""};
  };
  const AUTOSAVE_EVERY_MS=10*60*1000,AUTOSAVE_LOCK_TTL_MS=9*60*1000;
  async function readSharedResetMarkerDate(){
    const r=await storage().download("current/.badoc-daily-reset.json");
    if(r.error)return "";
    try{return String(JSON.parse(await r.data.text())?.date||"")}catch(e){return ""}
  }
  function autosaveOwner(){
    try{return window.__badocDeviceId||(window.__badocDeviceId="d"+Math.random().toString(36).slice(2,10))}catch(e){return "d0"}
  }
  async function autosaveEod(){
    if(window.__badocEodAutosaveBusy||window.__badocCaptureInFlight)return false;
    // The GitHub automation page controls its own capture timing.
    if(window.__BADOC_GITHUB_AUTOMATION_HOLD_RESET===true)return false;
    window.__badocEodAutosaveBusy=true;
    try{
      if(!window.BadocCloud||typeof window.BadocCloud.claim!=="function")return false;
      if(typeof current==="undefined"||!current||!Array.isArray(current.valid)||!Array.isArray(current.mis)||!Array.isArray(current.rows))return false;
      let st=null;try{st=JSON.parse(localStorage.getItem("badoc_reset_status")||"null")}catch(e){}
      if(st&&st.state==="running"&&Date.now()-Number(st.at||0)<20*60*1000)return false;
      const date=dayKey();
      // Only save while the shared data provably belongs to TODAY (the 12 AM reset
      // already ran for today). A stale marker means uploads may still hold the
      // previous day; saving them under today's date would corrupt Daily History.
      const sharedResetDate=await readSharedResetMarkerDate();
      if(sharedResetDate!==date){
        window.__badocEodAutosaveLast={at:Date.now(),ok:false,skipped:"shared reset marker is "+(sharedResetDate||"missing")+"; expected "+date};
        return false;
      }
      if(!(await window.BadocCloud.claim("eod-autosave-"+date,autosaveOwner(),AUTOSAVE_LOCK_TTL_MS)))return false;
      const existing=await loadSnapshot(date);
      if(existing&&FINAL_HISTORY_REASONS.has(clean(existing.captureReason)))return false;
      const saved=await window.__badocCaptureDailyEod("autosave",date);
      window.__badocEodAutosaveLast={date,at:Date.now(),ok:true,captureId:saved.captureId};
      return true;
    }catch(e){
      window.__badocEodAutosaveLast={at:Date.now(),ok:false,error:String(e&&e.message||e)};
      console.warn("EOD autosave failed:",e);
      return false;
    }finally{window.__badocEodAutosaveBusy=false}
  }
  window.__badocAutosaveEod=autosaveEod;
  setTimeout(autosaveEod,90*1000);
  __badocEvery(autosaveEod,AUTOSAVE_EVERY_MS);

  
    function closeBadocDetailPopup(){
    const x=document.getElementById("badocDetailOverlay"); if(x)x.remove();
  }
  function showBadocDetailPopup(type){
    const s=window.__badocDailyHistoryCurrentSnapshot||{};
    const rows=type==="misrouted"?(Array.isArray(s.misroutedDetails)?s.misroutedDetails:[]):(Array.isArray(s.exemptionDetails)?s.exemptionDetails:[]);
    closeBadocDetailPopup();
    const overlay=document.createElement("div"); overlay.id="badocDetailOverlay"; overlay.className="badoc-detail-overlay";
    const title=type==="misrouted"?"Misrouted Parcels":"Exemptions";
    let body="";
    if(type==="misrouted") body=rows.length?`<table class="badoc-detail-table"><thead><tr><th>Tracking</th><th>Order ID</th><th>Town</th><th>Current Station</th><th>Status</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${escH(r.tracking)}</td><td>${escH(r.orderId)}</td><td>${escH(r.town)}</td><td>${escH(r.currentStation)}</td><td>${escH(r.status)}</td></tr>`).join("")}</tbody></table>`:`<div class="badoc-detail-empty">No misrouted parcels.</div>`;
    else {const items=rows.map(r=>typeof r==="string"?({tracking:r}):(r||{}));body=items.length?`<table class="badoc-detail-table"><thead><tr><th>Tracking</th><th>Order ID</th><th>Town</th><th>Current Station</th><th>Status</th></tr></thead><tbody>${items.map(r=>`<tr><td>${escH(r.tracking||"—")}</td><td>${escH(r.orderId||"—")}</td><td>${escH(r.town||"—")}</td><td>${escH(r.currentStation||"—")}</td><td>${escH(r.status||"—")}</td></tr>`).join("")}</tbody></table>`:`<div class="badoc-detail-empty">No exemptions.</div>`;}
    overlay.innerHTML=`<div class="badoc-detail-modal" role="dialog" aria-modal="true" aria-label="${title}"><div class="badoc-detail-head"><h3>${title}</h3><button type="button" class="badoc-detail-close" aria-label="Close">×</button></div><div class="badoc-detail-body"><div class="badoc-detail-count">${rows.length.toLocaleString()} item${rows.length===1?"":"s"}</div>${body}</div></div>`;
    document.body.appendChild(overlay);
    overlay.querySelector(".badoc-detail-close").onclick=closeBadocDetailPopup;
    overlay.addEventListener("click",e=>{if(e.target===overlay)closeBadocDetailPopup()});
    document.addEventListener("keydown",function escClose(e){if(e.key==="Escape"){closeBadocDetailPopup();document.removeEventListener("keydown",escClose)}});
  }

  function goToDailyHistoryRider(riderName){
    const name=String(riderName||"").trim();
    if(!name)return;
    ui.tab="riders";ui.q="";ui.below=false;ui.area="all";
    const s=window.__badocDailyHistoryCurrentSnapshot;
    if(s)renderSnapshot(s,curDate||todayDate());
    const card=[...document.querySelectorAll("#dailyHistory .dh2-rider[data-rider-name]")].find(el=>String(el.getAttribute("data-rider-name")||"").trim().toLowerCase()===name.toLowerCase());
    if(card){
      card.scrollIntoView({behavior:"smooth",block:"center"});
      card.classList.add("daily-history-below90-target");
      setTimeout(()=>card.classList.remove("daily-history-below90-target"),1800);
    }
  }

    function showBelow90TownsPopup(){
    const s=window.__badocDailyHistoryCurrentSnapshot||{};
    const towns=Array.isArray(s.townPerformance)?s.townPerformance:[];
    const below=towns.filter(t=>String(t.town||"").trim() && n(t.successRate)<90).sort((a,b)=>n(a.successRate)-n(b.successRate));
    const old=document.getElementById("badocBelow90TownOverlay"); if(old)old.remove();
    const overlay=document.createElement("div"); overlay.id="badocBelow90TownOverlay"; overlay.className="badoc-detail-overlay";
    const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':'&quot;',"'":'&#39;'}[c]));
    const body=below.length?`<div class="daily-history-below90-list">${below.map(t=>`<div class="daily-history-below90-row"><div><strong>${esc(t.town)}</strong><span class="daily-history-town-area">${esc(t.area||"")}</span></div><strong class="daily-history-rider-name--low">${n(t.successRate).toFixed(1)}%</strong></div>`).join("")}</div>`:`<div class="badoc-detail-empty">No towns below 90% success rate.</div>`;
    overlay.innerHTML=`<div class="badoc-detail-modal" role="dialog" aria-modal="true" aria-label="Towns below 90 percent success rate"><div class="badoc-detail-head"><h3>Towns Below 90% Success Rate</h3><button type="button" class="badoc-detail-close" aria-label="Close">×</button></div><div class="badoc-detail-body"><div class="badoc-detail-count">${below.length} town${below.length===1?"":"s"}</div>${body}</div></div>`;
    document.body.appendChild(overlay);
    const close=()=>{overlay.classList.remove("open");overlay.setAttribute("aria-hidden","true");setTimeout(()=>overlay.remove(),120)};
    overlay.querySelector(".badoc-detail-close").onclick=close; overlay.addEventListener("click",e=>{if(e.target===overlay)close()});
    overlay.classList.add("open"); overlay.setAttribute("aria-hidden","false");
  }

  function showBelow90RidersPopupLive(){
    const s=window.__badocDailyHistoryCurrentSnapshot||{};
    const groups=Array.isArray(s.riderPerformance)?s.riderPerformance:[];
    const num=v=>{const x=Number(v);return Number.isFinite(x)?x:0};
    const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;", "'":"&#39;"}[c]));
    const rateClass=v=>{const p=num(v);if(p<=0)return "";if(p>=95)return "daily-history-rider-name--good";if(p>=90)return "daily-history-rider-name--warn";return "daily-history-rider-name--low"};
    const below=groups.filter(g=>String(g.rider||"").trim() && num(g.successRate)<90);
    const old=document.getElementById("badocBelow90Overlay"); if(old)old.remove();
    const overlay=document.createElement("div");
    overlay.id="badocBelow90Overlay";
    overlay.className="badoc-detail-overlay";
    const body=below.length?`<div class="daily-history-below90-list">${below.map(g=>{
      const rider=esc(String(g.rider||"").trim());
      const area=esc(String(g.area||g.label||"").trim());
      const sr=num(g.successRate).toFixed(1);
      const vehicle=esc(String(g.vehicleType||"—"));
      const towns=Array.isArray(g.townDetails)?g.townDetails.map(t=>esc(t.town||"")).filter(Boolean):[];
      return `<div class="daily-history-below90-row"><button type="button" class="daily-history-below90-rider-link" data-below90-rider="${rider}">${rider}</button><strong class="${rateClass(g.successRate)}">${sr}%</strong></div>`;
    }).join("")}</div>`:`<div class="badoc-detail-empty">No riders below 90% success rate.</div>`;
    overlay.innerHTML=`<div class="badoc-detail-modal" role="dialog" aria-modal="true" aria-label="Riders below 90 percent success rate"><div class="badoc-detail-head"><h3>Riders Below 90% Success Rate</h3><button type="button" class="badoc-detail-close" aria-label="Close">×</button></div><div class="badoc-detail-body"><div class="badoc-detail-count">${below.length} rider${below.length===1?"":"s"}</div>${body}</div></div>`;
    document.body.appendChild(overlay);
    const close=()=>{overlay.classList.remove("open");overlay.setAttribute("aria-hidden","true");setTimeout(()=>overlay.remove(),120)};
    overlay.querySelector(".badoc-detail-close").onclick=close;
    overlay.addEventListener("click",e=>{if(e.target===overlay)close()});
    overlay.classList.add("open");overlay.setAttribute("aria-hidden","false");
  }

  document.addEventListener("click",e=>{
    const copyCfr1Button=e.target?.closest?.('[data-action="daily-history-copy-cfr1-ids"]');
    if(copyCfr1Button){
      e.preventDefault();
      e.stopPropagation();
      if(copyCfr1Button.disabled)return;
      const snap=window.__badocDailyHistoryCurrentSnapshot;
      const savedCfr1=snap&&snap.cfr1&&typeof snap.cfr1==="object"?snap.cfr1:{};
      const seen=new Set();
      const ids=[];
      [...(Array.isArray(savedCfr1.scanned)?savedCfr1.scanned:[]),...(Array.isArray(savedCfr1.unscanned)?savedCfr1.unscanned:[])].forEach(row=>{
        const id=String(row&&row.orderId!==undefined?row.orderId:"").trim();
        if(id && id!=="—" && !seen.has(id)){seen.add(id);ids.push(id);}
      });
      if(!ids.length){
        const original=copyCfr1Button.dataset.originalLabel||copyCfr1Button.textContent;
        copyCfr1Button.dataset.originalLabel=original;
        copyCfr1Button.textContent="No Order IDs";
        setTimeout(()=>{if(copyCfr1Button.isConnected)copyCfr1Button.textContent=original;},1800);
        return;
      }
      const copyText=ids.join("\n");
      const fallbackCopy=()=>{
        const ta=document.createElement("textarea");
        ta.value=copyText;
        ta.setAttribute("readonly","");
        ta.style.position="fixed";
        ta.style.left="-9999px";
        ta.style.top="0";
        ta.style.opacity="0";
        document.body.appendChild(ta);
        ta.focus();ta.select();ta.setSelectionRange(0,ta.value.length);
        let ok=false;
        try{ok=document.execCommand("copy");}catch(err){}
        ta.remove();
        if(!ok)throw new Error("Clipboard access was blocked by the browser.");
      };
      const original=copyCfr1Button.dataset.originalLabel||copyCfr1Button.textContent;
      copyCfr1Button.dataset.originalLabel=original;
      (async()=>{
        try{
          if(navigator.clipboard&&typeof navigator.clipboard.writeText==="function"){
            try{await navigator.clipboard.writeText(copyText);}
            catch(err){fallbackCopy();}
          }else fallbackCopy();
          copyCfr1Button.textContent="Copied "+ids.length.toLocaleString()+" IDs";
        }catch(err){
          copyCfr1Button.textContent="Copy Failed";
          console.warn("CFR1 Order ID copy failed:",err);
        }
        setTimeout(()=>{if(copyCfr1Button.isConnected)copyCfr1Button.textContent=original;},2200);
      })();
      return;
    }
    const riderLink=e.target?.closest?.("[data-below90-rider]");
    if(riderLink){
      e.preventDefault();
      const name=riderLink.getAttribute("data-below90-rider")||"";
      const overlay=document.getElementById("badocBelow90Overlay");
      if(overlay)overlay.remove();
      goToDailyHistoryRider(name);
      return;
    }
    const detail=e.target?.closest?.('[data-action="daily-history-misrouted"],[data-action="daily-history-exemptions"]');
    if(detail){showBadocDetailPopup(detail.dataset.action.endsWith("misrouted")?"misrouted":"exemptions");return;}
    const townCard=e.target?.closest?.('[data-action="daily-history-below90-towns"]');
    if(townCard && !townCard.classList.contains("is-disabled")){showBelow90TownsPopup();return;}
    const card=e.target?.closest?.('[data-action="daily-history-below90"]');
    if(!card || card.classList.contains("is-disabled"))return;
    showBelow90RidersPopupLive();
  });
  document.addEventListener("keydown",e=>{
    const detail=e.target?.closest?.('[data-action="daily-history-misrouted"],[data-action="daily-history-exemptions"]');
    if(detail && (e.key==="Enter"||e.key===" ")){e.preventDefault();showBadocDetailPopup(detail.dataset.action.endsWith("misrouted")?"misrouted":"exemptions");return;}
    const townCard=e.target?.closest?.('[data-action="daily-history-below90-towns"]');
    if(townCard && (e.key==="Enter"||e.key===" ") && !townCard.classList.contains("is-disabled")){e.preventDefault();showBelow90TownsPopup();return;}
    if((e.key!=="Enter"&&e.key!==" ")||!e.target?.matches?.('[data-action="daily-history-below90"]'))return;
    e.preventDefault();
    e.target.click();
  });

  // Patch the existing 12:00 AM reset so the snapshot is saved FIRST.
  // If the app was closed at 12:00 AM, this still captures the shared/local
  // state when the reset routine runs after the app is opened.
  const patchReset=()=>{
    if(window.__badocV206ResetPatched)return true;
    const script=document.getElementById("badoc-daily-operational-reset");
    if(!script)return false;
    // The original reset is enclosed in an IIFE, so use a capture-phase hook
    // on the reset marker upload instead of relying on an inaccessible function.
    if(window.__badocV206StorageHook)return true;
    window.__badocV206StorageHook=true;
    return true;
  };
  patchReset();

  // Intercept the reset marker upload: this occurs only after shared data has
  // been cleared in v205, so it cannot be used as the pre-reset hook. Instead,
  // install a beforeunload-safe timer that captures once the midnight window opens.
  // The actual v206 reset patch below is injected by replacing the original
  // clear call when the script text is loaded.
  const originalText=scriptText();
  function scriptText(){
    try{return document.getElementById("badoc-daily-operational-reset")?.textContent||""}catch(e){return ""}
  }

  // ───────── events ─────────
  function onChange(){const s=window.__badocDailyHistoryCurrentSnapshot;if(s)renderSnapshot(s,curDate||todayDate())}
  // Capture CFR1 button presses before global click handlers can intercept them.
  document.addEventListener("click",e=>{
    const button=e.target&&e.target.closest?e.target.closest("#dailyHistory [data-dh-cfr]"):null;
    if(!button)return;
    e.preventDefault();e.stopPropagation();
    ui.cfr=button.getAttribute("data-dh-cfr")==="scanned"?"scanned":"unscanned";
    lastHtml="";
    const snapshot=window.__badocDailyHistoryCurrentSnapshot;
    if(snapshot)renderSnapshot(snapshot,curDate||todayDate());
  },true);
  document.addEventListener("click",e=>{
    const root=e.target&&e.target.closest?e.target.closest("#dailyHistory"):null;
    if(!root)return;
    const t=e.target;
    const dateBtn=t.closest("[data-dh-date]");if(dateBtn&&!dateBtn.matches("input")){show(dateBtn.getAttribute("data-dh-date"));return}
    const tab=t.closest("[data-dh-tab]");if(tab){ui.tab=tab.getAttribute("data-dh-tab");onChange();return}
    const cfr=t.closest("[data-dh-cfr]");if(cfr){ui.cfr=cfr.getAttribute("data-dh-cfr");onChange();return}
    if(t.closest("[data-dh-below]")){ui.below=!ui.below;onChange();return}
    if(t.closest("#dh2Prev")||t.closest("#dh2Next")){
      const dates=knownDates(),i=dates.indexOf(curDate||todayDate()),j=t.closest("#dh2Prev")?i+1:i-1;
      if(dates[j])show(dates[j]);return;
    }
  });
  document.addEventListener("input",e=>{
    if(e.target&&e.target.matches&&e.target.matches("#dailyHistory [data-dh-q]")){ui.q=e.target.value;onChange()}
    else if(e.target&&e.target.id==="dailyHistoryDate"){const d=String(e.target.value||"").trim();if(isDate(d))show(d)}
  });
  document.addEventListener("change",e=>{
    const t=e.target;if(!t||!t.matches)return;
    if(t.matches("#dailyHistory [data-dh-area]")){ui.area=t.value;onChange()}
    else if(t.matches("#dailyHistory [data-dh-sort]")){ui.sort=t.value;onChange()}
    else if(t.id==="dailyHistoryDate"){const d=String(t.value||"").trim();if(isDate(d))show(d)}
  });
  document.addEventListener("toggle",e=>{
    const d=e.target;if(!d||!d.matches||!d.matches("details[data-dh-open]"))return;
    const k=d.getAttribute("data-dh-open");if(d.open)ui.open.add(k);else ui.open.delete(k);
  },true);

  // v40.1: branded in-page Capture Now dialog.
  function showCaptureDialog(config={}){
    return new Promise(resolve=>{
      const overlay=document.createElement("div");
      overlay.style.cssText="position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(10,18,32,.72)";
      const panel=document.createElement("div");
      panel.style.cssText="width:min(560px,100%);max-height:82vh;overflow:auto;background:#fff!important;color:#172033!important;color-scheme:light;border:1px solid #dbe2ea;border-radius:20px;box-shadow:0 24px 80px rgba(0,0,0,.28);padding:22px;font:inherit";
      const head=document.createElement("div");head.style.cssText="display:flex;gap:12px;align-items:center;margin-bottom:16px";
      const mark=document.createElement("div");mark.textContent=config.tone==="error"?"!":config.tone==="success"?"✓":"↥";mark.style.cssText="width:42px;height:42px;flex:0 0 42px;border-radius:13px;display:grid;place-items:center;background:"+(config.tone==="error"?"#fee2e2":config.tone==="success"?"#dcfce7":"#dbeafe")+";color:"+(config.tone==="error"?"#b91c1c":config.tone==="success"?"#15803d":"#1d4ed8")+";font-size:22px;font-weight:800";
      const titles=document.createElement("div");const title=document.createElement("div");title.textContent=config.title||"Capture Now";title.style.cssText="font-size:19px;font-weight:800;color:#172033!important";
      const sub=document.createElement("div");sub.textContent=config.subtitle||"Review the information below.";sub.style.cssText="font-size:13px;color:#475569!important;opacity:1;margin-top:4px";
      titles.append(title,sub);head.append(mark,titles);panel.append(head);
      if(config.rows){const list=document.createElement("div");list.style.cssText="display:grid;gap:8px;margin:14px 0";config.rows.forEach(row=>{const item=document.createElement("div");item.style.cssText="display:flex;justify-content:space-between;gap:14px;padding:11px 12px;border:1px solid #dbe2ea;border-radius:11px;background:#f8fafc";const l=document.createElement("span");l.textContent=row.label;l.style.cssText="font-size:13px;color:#475569!important;opacity:1";const v=document.createElement("strong");v.textContent=row.value;v.style.cssText="font-size:13px;color:#111827!important;text-align:right;max-width:65%;overflow-wrap:anywhere";item.append(l,v);list.append(item)});panel.append(list)}
      if(config.message){const msg=document.createElement("div");msg.textContent=config.message;msg.style.cssText="white-space:pre-line;font-size:13px;line-height:1.55;color:#334155!important;margin:14px 0;padding:13px;border-radius:12px;background:#f8fafc;border:1px solid #dbe2ea";panel.append(msg)}
      const footer=document.createElement("div");footer.style.cssText="display:flex;justify-content:flex-end;gap:10px;margin-top:20px";
      const finish=value=>{overlay.remove();document.removeEventListener("keydown",onKey);resolve(value)};
      const onKey=e=>{if(e.key==="Escape"&&config.confirm)finish(false)};document.addEventListener("keydown",onKey);
      if(config.confirm){const cancel=document.createElement("button");cancel.textContent=config.cancelLabel||"Cancel";cancel.style.cssText="border:1px solid #cbd5e1;background:#fff;color:#334155!important;border-radius:11px;padding:11px 17px;font:inherit;font-weight:700;cursor:pointer";cancel.onclick=()=>finish(false);footer.append(cancel)}
      const ok=document.createElement("button");ok.textContent=config.confirm?(config.confirmLabel||"Confirm Capture"):"Close";ok.style.cssText="border:0;background:#185abd;color:white;border-radius:11px;padding:11px 19px;font:inherit;font-weight:750;cursor:pointer";ok.onclick=()=>finish(true);footer.append(ok);
      panel.append(footer);overlay.append(panel);overlay.addEventListener("click",e=>{if(e.target===overlay&&config.confirm)finish(false)});document.body.append(overlay);ok.focus();
    });
  }

  // ───────── page wiring ─────────
  function init(){
    const page=document.getElementById("dailyHistory");
    if(!page||page.__dh2)return;page.__dh2=true;
    const input=document.getElementById("dailyHistoryDate");if(input)input.max=todayDate();
    const refreshBtn=document.getElementById("dailyHistoryRefreshBtn");
    refreshBtn&&refreshBtn.addEventListener("click",async()=>{
      if(refreshBtn.disabled)return;
      const old=refreshBtn.textContent;
      refreshBtn.disabled=true;
      refreshBtn.textContent="↻ Refreshing…";
      refreshBtn.title="Loading saved EOD dates from shared cloud storage.";
      try{
        await window.__badocRefreshDailyHistory();
        const warning=String(window.__badocDailyHistoryListWarning||"");
        const savedCount=Math.max(0,(window.__badocDailyHistoryDates||[]).filter(d=>d!==todayDate()).length);
        refreshBtn.textContent=warning?"⚠ Partial Refresh":"✓ Refreshed";
        refreshBtn.title=warning
          ?"Some EOD date sources could not be read: "+warning
          :"Cloud refresh completed. "+savedCount+" saved past-day snapshot(s) found.";
        if(warning)await showCaptureDialog({title:"Refresh Partially Completed",subtitle:"Some cloud sources could not be read.",tone:"error",message:warning});
        setTimeout(()=>{if(refreshBtn.isConnected){refreshBtn.textContent=old;refreshBtn.title="Reload saved days";}},6000);
      }catch(e){
        const message=String(e&&e.message||e||"Unknown cloud refresh error");
        console.error("Daily History refresh failed:",e);
        refreshBtn.textContent="✕ Refresh Failed";
        refreshBtn.title=message;
        showDailyHistoryError(new Error("Refresh failed: "+message));
        await showCaptureDialog({title:"Refresh Failed",subtitle:"Saved EOD dates could not be loaded.",tone:"error",message});
        setTimeout(()=>{if(refreshBtn.isConnected){refreshBtn.textContent=old;refreshBtn.title="Reload saved days";}},6000);
      }finally{
        refreshBtn.disabled=false;
      }
    });
    const captureBtn=document.getElementById("dailyHistoryCaptureBtn");
    captureBtn&&captureBtn.addEventListener("click",async()=>{
      if(captureBtn.disabled||window.__badocCaptureInFlight)return;
      window.__badocCaptureInFlight=true;
      const old=captureBtn.textContent;
      captureBtn.disabled=true;
      captureBtn.textContent="Preparing preview…";
      const automationDate=String(window.__BADOC_GITHUB_AUTOMATION_EOD_DATE||"").trim();
      const d=isDate(automationDate)?automationDate:todayDate();
      try{
        const preview=await window.__badocPreviewDailyCapture(d,state=>{
          if(state.complete){
            captureBtn.textContent="✓ Sources ready — preparing review…";
            captureBtn.title="All required EOD sources passed verification.";
            return;
          }
          const missing=Array.isArray(state.missing)?state.missing:[];
          const first=missing[0]||"Waiting for source verification";
          const extra=Math.max(0,missing.length-1);
          captureBtn.textContent="Waiting: "+first.split(":")[0]+(extra?" +"+extra:"");
          captureBtn.title="EOD readiness check for "+d+" ("+Math.floor(state.elapsedMs/1000)+"s elapsed):\n"+(missing.length?missing.join("\n"):"Waiting for required data sources.");
        });
        captureBtn.textContent="Reviewing verified preview…";
        const approved=await showCaptureDialog({
          title:"Review Capture Now",subtitle:"Check today\'s figures before saving anything.",
          confirm:true,confirmLabel:"Confirm Capture",cancelLabel:"Cancel",
          rows:[
            {label:"Date",value:preview.date},
            {label:"Daily History",value:preview.existing?"Existing record will be UPDATED":"New daily record will be CREATED"},
            {label:"Total Volume",value:preview.totalVolume.toLocaleString()},
            {label:"Delivered",value:preview.delivered.toLocaleString()},
            {label:"On Hold",value:preview.onHold.toLocaleString()},
            {label:"Backlogs",value:preview.backlogs.toLocaleString()},
            {label:"CFR1 Total",value:preview.cfr1Total.toLocaleString()},
            {label:"CFR1 Scanned",value:preview.cfr1Scanned.toLocaleString()},
            {label:"CFR1 Unscanned",value:preview.cfr1Unscanned.toLocaleString()}
          ],
          message:"This saves the EOD snapshot and CFR daily summary to shared cloud storage. No Google Sheets source or export is required."
        });
        if(!approved){captureBtn.textContent=old;captureBtn.title="Capture cancelled. No save was started.";return;}
        captureBtn.textContent="Saving EOD snapshot + CFR summary…";
        const captureReason=window.__BADOC_GITHUB_AUTOMATION_CAPTURE===true?"github-cloud-automation":"manual";
        const saved=await window.__badocCaptureDailyEod(captureReason,d);
        const verified=await window.__badocEodStatus(d);
        if(!verified||verified.exists!==true||verified.captureId!==saved.captureId){
          throw new Error("Daily History and CFR summary did not pass the final paired cloud verification.");
        }
        const detail=[
          "Capture result for "+d,
          "Daily History snapshot + date index: SAVED and verified",
          "CFR daily summary: SAVED and verified",
          "Shared capture ID: "+saved.captureId,
          "Captured at: "+(saved.capturedAt||"timestamp recorded")
        ].join("\n");
        captureBtn.textContent="✓ EOD Captured";
        captureBtn.title="Daily History and CFR files share the same verified capture ID. "+detail;
        await showCaptureDialog({title:"Capture Confirmed",subtitle:"Both EOD files were saved and verified as one capture.",tone:"success",message:detail});
        snapCache.delete(d);
        liveEodStatusDate="";liveEodStatusAt=0;
        await refreshLiveEodStatus(d,true);
      }catch(e){
        console.warn("Capture Now preflight failed:",e);captureBtn.textContent="✕ Not Captured";
        await showCaptureDialog({title:"Capture Not Completed",subtitle:"The capture could not be started or completed.",tone:"error",message:String(e&&e.message||e)});
      }finally{
        window.__badocCaptureInFlight=false;
        setTimeout(()=>{captureBtn.textContent=old;captureBtn.disabled=false;captureBtn.title="Review today\'s operational data, then save the EOD snapshot and CFR summary to cloud storage.";},6000);
      }
    });
    // refresh whenever the page is opened, and every 20s while viewing today
    page.__wasActive=page.classList.contains("active");
    const obs=new MutationObserver(()=>{
      if(page.classList.contains("active")){
        if(!page.__wasActive){page.__wasActive=true;window.__badocRefreshDailyHistory()}
      }else page.__wasActive=false;
    });
    obs.observe(page,{attributes:true,attributeFilter:["class"]});
    __badocEvery(()=>{if(page.classList.contains("active")&&(curDate||todayDate())===todayDate())show(todayDate())},60000);
    // Only load snapshots at startup if Data is already the visible page.
    if(page.classList.contains("active"))window.__badocRefreshDailyHistory();
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
