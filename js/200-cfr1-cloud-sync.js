/* CFR1 daily ledger sync. A compact Firebase control node holds the fenced
   lease, reset generation and active snapshot pointer. Immutable parcel-ledger
   payloads live separately so large membership updates do not contend with lock transactions. */
(function(){
  const KEY="badoc_cfr1_ledger_v5_cagayan_lh_total";
  const PATH="current/cfr1-ledger.json";
  let client=null, busy=false, resetRequested=false, resetInProgress=false, lastCloudStamp="";
  const WRITE_LOCK_TTL=90000;
  const WRITE_LOCK_RENEW=20000;
  const writeOwner=window.__badocDeviceId||(window.__badocDeviceId="cfr1-"+Math.random().toString(36).slice(2,10));
  // Remember the last local ledger snapshot successfully published. CFR1 is
  // recalculated often, so skip cloud reads/writes when its data did not change.
  let lastPublishedSourceSignature="";
  function sourceSignature(ledger){
    try{
      const snapshot={...(ledger||{})};
      // The server timestamp changes on every successful upload and is not a
      // change to the local CFR1 data itself.
      delete snapshot._cloudUpdatedAt;
      return JSON.stringify(snapshot);
    }catch(_){return ""}
  }
  // A same-day CFR1 ledger is already an eligibility snapshot. Do not re-filter
  // its members by receivedMs: Rule A permits prior-date received timestamps
  // and Rule B deliberately has no received timestamp. Union membership by key
  // and retain the freeze if either copy has already frozen.
  function mergeSameDayLedgers(cloud,local){
    const cloudRecords=cloud?.records&&typeof cloud.records==="object"?cloud.records:{};
    const localRecords=local?.records&&typeof local.records==="object"?local.records:{};
    const records={...cloudRecords};
    Object.entries(localRecords).forEach(([key,localRec])=>{
      const cloudRec=records[key];
      if(!cloudRec){records[key]=localRec;return;}
      const localTime=Number(localRec?.latestBatchTime||localRec?.latestRowTime||0);
      const cloudTime=Number(cloudRec?.latestBatchTime||cloudRec?.latestRowTime||0);
      records[key]=localTime>=cloudTime?{...cloudRec,...localRec}:{...localRec,...cloudRec};
    });
    const frozen=cloud?.frozen===true||local?.frozen===true;
    const cloudFrozenAt=Number(cloud?.frozenAt||0),localFrozenAt=Number(local?.frozenAt||0);
    const frozenAt=cloudFrozenAt&&localFrozenAt?Math.min(cloudFrozenAt,localFrozenAt):(cloudFrozenAt||localFrozenAt||0);
    return {
      ...cloud,
      ...local,
      date:String(local?.date||cloud?.date||""),
      cutoff:Number(local?.cutoff||cloud?.cutoff||0),
      records,
      frozen,
      ...(frozenAt?{frozenAt}:{}),
      _cloudUpdatedAt:Number(cloud?._cloudUpdatedAt||local?._cloudUpdatedAt||0)
    };
  }
  function getClient(){
    const cfg=window.BADOC_SHARED_CONFIG||{};
    if(!window.BadocCloud||!cfg.url||!cfg.key)throw Error("Cloud sync configuration unavailable");
    if(!client)client=window.BadocCloud.createClient(cfg.url,cfg.key,{
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
    });
    return client;
  }
  async function withLedgerWriteLease(task){
    const api=window.BadocCloud||{};
    if(typeof api.claimCfr1Lease!=="function"||typeof api.renewCfr1Lease!=="function"||
       typeof api.activateCfr1Lease!=="function"||typeof api.releaseCfr1Lease!=="function")
      throw Error("Isolated fenced CFR1 cloud-write lock is unavailable; ledger write was stopped");
    let lease;
    try{
      lease=await api.claimCfr1Lease(writeOwner,WRITE_LOCK_TTL);
    }catch(error){
      throw Error("Could not acquire the shared CFR1 write lock: "+String(error?.message||error));
    }
    if(!lease)throw Error("CFR1 lease was not returned or ownership could not be confirmed. Check the CFR1 Lock diagnostic before retrying.");
    let lost=false,renewing=false,timer=null;
    const assertLease=()=>{if(resetRequested||resetInProgress)throw Error("CFR1 reset is taking priority; ordinary cloud publishing was stopped");if(lost)throw Error("CFR1 cloud-write lease was lost; refusing to overwrite the ledger")};
    assertLease.fence=lease.fence;
    try{
      try{
        await api.activateCfr1Lease(writeOwner,lease.fence,WRITE_LOCK_TTL);
      }catch(error){
        throw Error("Could not activate the isolated CFR1 writer fence: "+String(error?.message||error));
      }
      timer=setInterval(async()=>{
        if(renewing||lost)return;
        renewing=true;
        try{
          const renewed=await api.renewCfr1Lease(writeOwner,lease.fence,WRITE_LOCK_TTL);
          if(!renewed||Number(renewed.fence)!==Number(lease.fence))lost=true;
        }catch(e){lost=true;console.warn("CFR1 cloud-write lease renewal failed:",e)}
        finally{renewing=false}
      },WRITE_LOCK_RENEW);
      const result=await task(assertLease);
      assertLease();
      return result;
    }finally{
      if(timer)clearInterval(timer);
      try{await api.releaseCfr1Lease(writeOwner,lease.fence)}catch(e){console.warn("CFR1 cloud-write lease release failed:",e)}
    }
  }
  async function withPriorityResetLease(task){
    const api=window.BadocCloud||{};
    if(typeof api.beginCfr1Reset!=="function"||typeof api.renewCfr1Lease!=="function"||
       typeof api.releaseCfr1Lease!=="function")
      throw Error("CFR1 reset-priority lease service is unavailable; reset was stopped");
    let lease;
    try{
      lease=await api.beginCfr1Reset(writeOwner,__badocTime.dayKey(),WRITE_LOCK_TTL);
    }catch(error){
      throw Error("Could not begin the priority CFR1 reset: "+String(error?.message||error));
    }
    if(!lease||!Number.isFinite(Number(lease.fence)))
      throw Error("CFR1 reset marker and priority fencing token were not confirmed");
    let lost=false,renewing=false,timer=null;
    const assertLease=()=>{
      if(lost)throw Error("CFR1 reset-priority lease was lost; refusing to continue reset");
    };
    assertLease.fence=Number(lease.fence);
    timer=setInterval(async()=>{
      if(renewing||lost)return;
      renewing=true;
      try{
        const renewed=await api.renewCfr1Lease(writeOwner,lease.fence,WRITE_LOCK_TTL);
        if(!renewed||Number(renewed.fence)!==Number(lease.fence))lost=true;
      }catch(error){
        lost=true;
        console.warn("CFR1 reset-priority lease renewal failed:",error);
      }finally{renewing=false;}
    },WRITE_LOCK_RENEW);
    try{
      const result=await task(assertLease,lease);
      assertLease();
      return result;
    }finally{
      if(timer)clearInterval(timer);
      // A failed/incomplete reset intentionally retains resetPending and its
      // lease until expiry so no ordinary writer can republish during recovery.
      try{await api.releaseCfr1Lease(writeOwner,lease.fence);}
      catch(error){console.warn("CFR1 reset-priority lease release deferred:",error);}
    }
  }
  function isCurrentManilaDayLedger(ledger,today){
    return !!ledger&&typeof ledger==="object"&&String(ledger.date||"")===String(today||"");
  }
  async function downloadLedger(){
    // Recover an interrupted reset only after its fenced lease is absent or
    // expired. An active reset owner is never bypassed by this recovery.
    if(typeof window.BadocCloud.recoverCfr1Reset==="function"){
      await window.BadocCloud.recoverCfr1Reset();
    }
    const state=await window.BadocCloud.readCfr1LedgerState();
    const generation=Number(state?.resetGeneration||0);
    const previousGeneration=Number(window.__badocCfr1ResetGeneration||0);
    if(generation!==previousGeneration){
      window.__badocCfr1ResetObservedAt=Date.now();
      window.__badocCfr1LastFullSyncReadyAt=0;
      window.__badocCfr1LastFullSyncResetGeneration=-1;
    }
    window.__badocCfr1ResetGeneration=generation;
    window.__badocCfr1ResetPending=state?.resetPending===true;
    if(window.__badocCfr1ResetPending){
      if(generation>0)window.__badocCfr1AwaitingFullSyncGeneration=generation;
      return null;
    }
    if(state?.ledger&&typeof state.ledger==="object"){
      const today=String(__badocTime.dayKey()||"");
      if(!isCurrentManilaDayLedger(state.ledger,today)){
        // A same-generation snapshot from an earlier Manila date must never
        // replace today's in-memory CFR1 rebuild. Treat it like no active ledger
        // and let the current day's successful Sync All rebuild/publish instead.
        if(generation>0)window.__badocCfr1AwaitingFullSyncGeneration=generation;
        console.warn("Ignoring stale CFR1 cloud ledger dated",String(state.ledger.date||"(blank)"),"while current Manila date is",today);
        return null;
      }
      window.__badocCfr1AwaitingFullSyncGeneration=-1;
      return {...state.ledger,_resetGeneration:generation,_ledgerRevision:Number(state.ledgerRevision||0)};
    }
    // A reset deliberately leaves no cloud ledger. Keep CFR1 membership
    // disabled until a complete post-reset Sync All has refreshed every source.
    if(generation>0)window.__badocCfr1AwaitingFullSyncGeneration=generation;
    // A fresh page can render an empty local ledger before this async cloud
    // read finishes. It is safe to advance only an empty ledger to the current
    // generation; never re-stamp a populated pre-reset membership snapshot.
    const local=window.__badocCfr1LedgerMemory;
    if(local&&local.date===__badocTime.dayKey()&&Object.keys(local.records||{}).length===0){
      local._resetGeneration=generation;
    }
    // One-time backward-compatible import. Once the fenced node has been reset,
    // never fall back to the legacy object: it may contain a pre-reset ledger.
    if(generation===0){
      const r=await getClient().storage.from("exported-files").download(PATH);
      if(!r.error)return {...JSON.parse(await r.data.text()),_resetGeneration:0};
      if(!/not found|404|object not found/i.test(r.error.message||""))throw Error(r.error.message||"CFR1 legacy cloud download failed");
    }
    return null;
  }
  async function uploadLedger(ledger,assertLease){
    assertLease();
    const payload={...ledger,_resetGeneration:Number(ledger?._resetGeneration??window.__badocCfr1ResetGeneration??0),_cloudUpdatedAt:Date.now()};
    await window.BadocCloud.writeCfr1Ledger(writeOwner,assertLease.fence,payload);
    assertLease();
    lastCloudStamp=String(payload._cloudUpdatedAt);
    window.__badocCfr1LedgerMemory=payload;
    const status=document.getElementById("cfr1CloudSyncStatus");
    if(status)status.textContent="CFR1 cloud synced";
  }
  async function publish(key,ledger){
    if(key!==KEY||busy)return;
    const sourceSig=sourceSignature(ledger);
    if(sourceSig && sourceSig===lastPublishedSourceSignature)return;
    busy=true;
    try{
      await withLedgerWriteLease(async assertLease=>{
        const cloud=await downloadLedger();
        assertLease();
        // A reset may still be owned by another live process. Defer this
        // publish instead of attempting a write that the fence must reject.
        if(window.__badocCfr1ResetPending===true){
          console.info("CFR1 publish deferred: shared reset is still in progress; next sync will retry.");
          return;
        }
        const generation=Number(window.__badocCfr1ResetGeneration||0);
        const localGeneration=Number(ledger?._resetGeneration??-1);
        if(localGeneration!==generation){
          // Never re-stamp or upload pre-reset membership. Defer until a
          // completed full Sync All after this reset has been observed.
          console.info("CFR1 publish deferred: this device's ledger predates the shared reset. Run Sync All to rebuild it before cloud publishing.");
          const status=document.getElementById("cfr1CloudSyncStatus");
          if(status)status.textContent="CFR1 needs Sync All after reset — cloud publish paused";
          return;
        }
        const publishLedger={...ledger,_resetGeneration:generation};
        const today=String(publishLedger?.date||"");
        const cloudToday=String(cloud?.date||"");
        // Keep the current operational day. For the same day, merge by parcel
        // key so one device's live status updates do not erase other members.
        if(cloud&&cloudToday===today&&cloud.records&&publishLedger.records){
          // The daily ledger is the frozen membership record. Never re-check its
          // members against receivedMs here: prior-date Rule A rows and Rule B
          // transported rows with blank receivedMs are both valid CFR1 members.
          const merged=mergeSameDayLedgers(cloud,publishLedger);
          merged._resetGeneration=generation;
          assertLease();
          await uploadLedger(merged,assertLease);
          lastPublishedSourceSignature=sourceSig;
        }else{
          // Do not upload a blank ledger before parcel batches have loaded.
          // A later dashboard refresh will publish once the data is available.
          if(!publishLedger.records||Object.keys(publishLedger.records).length===0)return;
          assertLease();
          await uploadLedger(publishLedger,assertLease);
          lastPublishedSourceSignature=sourceSig;
        }
      });
    }catch(e){
      console.warn("CFR1 cloud sync failed:",e);
      const status=document.getElementById("cfr1CloudSyncStatus");
      if(status)status.textContent="CFR1 cloud sync failed — cloud not updated";
    }finally{busy=false}
  }
  async function poll(){
    if(busy||resetRequested||resetInProgress)return false;
    busy=true;
    let loaded=false;
    try{
      const cloud=await downloadLedger();
      const generation=Number(window.__badocCfr1ResetGeneration||0);
      const memory=window.__badocCfr1LedgerMemory||null;
      // A reset removes the shared snapshot pointer. Devices that still hold
      // the previous generation must discard it immediately; otherwise their
      // local CFR1 modal can keep showing yesterday's membership after reset.
      if(!cloud||!cloud.date){
        if(memory&&Number(memory._resetGeneration??-1)!==generation){
          window.__badocCfr1LedgerMemory=null;
          lastCloudStamp="";
          lastPublishedSourceSignature="";
          window.dispatchEvent(new CustomEvent("badoc-cfr1-cloud-ledger-updated",{detail:{date:__badocTime.dayKey(),reset:true,generation}}));
        }
        return true;
      }
      const cloudStamp=String(cloud._cloudUpdatedAt||"");
      const memoryGeneration=Number(memory?._resetGeneration??-1);
      const cloudGeneration=Number(cloud._resetGeneration??generation);
      if(!memory||memory.date!==cloud.date||memoryGeneration!==cloudGeneration){
        window.__badocCfr1LedgerMemory=cloud;
        lastPublishedSourceSignature="";
        loaded=true;
      }else if(cloudStamp&&cloudStamp!==lastCloudStamp&&
        Number(cloud._cloudUpdatedAt||0)>Number(memory._cloudUpdatedAt||0)){
        // A cloud refresh and a local refresh can overlap. Merge both same-day
        // snapshots by membership so neither device can shrink a frozen list.
        const merged=mergeSameDayLedgers(cloud,memory);
        window.__badocCfr1LedgerMemory=merged;
        loaded=true;
        if(sourceSignature(merged)!==sourceSignature(cloud)){
          // Repair under a shared writer lease and merge against the latest
          // cloud object while holding it, so another device cannot race this write.
          await withLedgerWriteLease(async assertLease=>{
            const latest=await downloadLedger();
            if(latest&&latest.date===merged.date){
              const repaired=mergeSameDayLedgers(latest,merged);
              assertLease();
              repaired._resetGeneration=Number(window.__badocCfr1ResetGeneration||0);
              await uploadLedger(repaired,assertLease);
            }
          });
        }
      }
      if(cloudStamp)lastCloudStamp=String((window.__badocCfr1LedgerMemory||cloud)._cloudUpdatedAt||cloudStamp);
      if(loaded&&cloud.date===__badocTime.dayKey()){
        window.dispatchEvent(new CustomEvent("badoc-cfr1-cloud-ledger-updated",{detail:{date:cloud.date}}));
      }
      return true;
    }catch(e){
      console.warn("CFR1 cloud poll failed:",e);
      const status=document.getElementById("cfr1CloudSyncStatus");
      if(status)status.textContent="CFR1 cloud sync failed — cloud not updated";
      return false;
    }finally{busy=false}
  }
  async function ensureLoaded(timeoutMs=12000){
    const until=Date.now()+Math.max(1000,Number(timeoutMs)||12000);
    while(busy&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,100));
    if(busy)return false;
    return await poll();
  }
  async function resetCloud(afterDelete){
    // Signal local background sync to stop at its next safe checkpoint. The
    // reset then atomically preempts ordinary writer leases in Firebase, so
    // another tab/device cannot hold the reset behind its 90-second write TTL.
    if(resetInProgress)throw Error("A CFR1 reset is already running in this browser");
    resetInProgress=true;
    resetRequested=true;
    while(busy) await new Promise(resolve=>setTimeout(resolve,50));
    busy=true;
    const status=document.getElementById("cfr1CloudSyncStatus");
    try{
      await withPriorityResetLease(async (assertLease,lease)=>{
        assertLease();
        // beginCfr1Reset returns only after the fenced reset marker committed.
        // Its returned generation is the transaction result, not a cached read.
        window.__badocCfr1ResetGeneration=Number(lease.resetGeneration||0);
        window.__badocCfr1ResetObservedAt=Date.now();
        window.__badocCfr1LastFullSyncReadyAt=0;
        window.__badocCfr1LastFullSyncResetGeneration=-1;
        window.__badocCfr1AwaitingFullSyncGeneration=window.__badocCfr1ResetGeneration;

        // Remove the legacy object as a migration cleanup. The compact RTDB
        // marker is authoritative even if this old object cleanup is deferred.
        const r=await getClient().storage.from("exported-files").remove([PATH]);
        if(r.error)console.warn("Legacy CFR1 object cleanup deferred; fenced ledger reset is already authoritative:",r.error.message||r.error);
        assertLease();
        lastCloudStamp="";
        lastPublishedSourceSignature="";
        window.__badocCfr1LedgerMemory=null;
        if(typeof afterDelete==="function")await afterDelete();
        assertLease();
        try{
          await window.BadocCloud.completeCfr1Reset(writeOwner,assertLease.fence);
        }catch(error){
          throw Error("The CFR1 reset marker was written, but reset finalization failed: "+String(error?.message||error));
        }
      });
      if(status)status.textContent="CFR1 cloud ledger reset; rebuilding from this device's available parcel data";
      return true;
    }catch(e){
      if(status)status.textContent="CFR1 cloud reset did not complete; check the daily reset status";
      throw e;
    }finally{
      busy=false;
      resetRequested=false;
      resetInProgress=false;
    }
  }
  window.__badocCfr1CloudSync={publish,resetCloud,ensureLoaded};
  window.addEventListener("load",()=>{poll();__badocEvery(poll,15000)});
})();
