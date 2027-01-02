/*
  BADOC daily operational reset
  - Uploaded Parcel + Linehaul working data: resets after the 11:00 PM Asia/Manila EOD capture.
  - CFR1 cloud ledger: resets after Daily History and CFR summary are verified.
  - One device performs the shared reset; every other device clears only its
    own local working copy after it sees the verified shared completion marker.

  Safety rules:
  - Cloud read/lock/write errors fail closed; they never authorize a reset.
  - The shared completion marker is written and verified before local cleanup.
  - A device records its local marker only after its own local cleanup succeeds.
*/
(function(){
  "use strict";
  const RESET_MARKER_PATH="current/.badoc-daily-reset.json";
  const RESET_MARKER_LOCAL="badoc_daily_reset_marker_v1";
  const BASELINE_PRUNE_LOCAL="badoc_pickup_baseline_prune_reset_day_v1";
  const RESET_LOCK_TTL_MS=15*60*1000;
  const RESET_LOCK_RENEW_MS=60*1000;
  let busy=false;
  let activeResetDay="";

  function setResetStatus(state,extra){
    try{localStorage.setItem("badoc_reset_status",JSON.stringify(Object.assign({date:activeResetDay||dayKey(),state:state,at:Date.now()},extra||{})))}catch(e){}
  }
  function resetOwner(){
    try{return window.__badocDeviceId||(window.__badocDeviceId="d"+Math.random().toString(36).slice(2,10))}catch(e){return "d0"}
  }
  function dayKey(d=__badocTime.manilaDate()){
    return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
  }
  function shiftDay(key,amount){
    const parts=String(key||"").split("-").map(Number);
    if(parts.length!==3||parts.some(value=>!Number.isFinite(value)))throw Error("Invalid reset date: "+key);
    const date=new Date(Date.UTC(parts[0],parts[1]-1,parts[2]+amount));
    return date.getUTCFullYear()+"-"+String(date.getUTCMonth()+1).padStart(2,"0")+"-"+String(date.getUTCDate()).padStart(2,"0");
  }
  function resetDayFor(date){
    const calendarDay=dayKey(date);
    return date.getHours()>=23?shiftDay(calendarDay,1):calendarDay;
  }
  function resetWindowOpen(resetDay,date=__badocTime.manilaDate()){
    const hour=date.getHours();
    return resetDayFor(date)===resetDay&&(hour===23||hour<2);
  }
  function resetClearStartOpen(resetDay,date=__badocTime.manilaDate()){
    const hour=date.getHours(),minute=date.getMinutes();
    return resetWindowOpen(resetDay,date)&&!(hour===1&&minute>=30);
  }
  function assertBeforeResetCutoff(resetDay,stage){
    if(!resetWindowOpen(resetDay,__badocTime.manilaDate())){
      throw Error("2:00 AM Manila hard cutoff passed during "+stage+"; remaining local working data was preserved");
    }
  }
  function localResetDate(){
    try{return localStorage.getItem(RESET_MARKER_LOCAL)||""}catch(e){return ""}
  }
  function rememberLocalReset(today){
    window.__badocDailyResetLocalDone=today;
    try{localStorage.setItem(RESET_MARKER_LOCAL,today);return true}
    catch(e){console.warn("Daily reset completed locally, but its local marker could not be saved:",e);return false}
  }

  // Keep the just-closed operational date because Copy for Sheet reads that date's baseline.
  async function pruneOldPickupBaselines(resetDay){
    const retainFromDate=shiftDay(resetDay,-1);
    try{
      if(localStorage.getItem(BASELINE_PRUNE_LOCAL)===resetDay)return {ok:true,skipped:true,retainFromDate:retainFromDate};
    }catch(e){}
    try{
      if(typeof window.__badocPickupPruneBaselines!=="function")throw Error("Pickup baseline cloud cleanup is unavailable.");
      const result=await window.__badocPickupPruneBaselines(retainFromDate);
      if(!result||result.ok!==true)throw Error("Pickup baseline cloud cleanup was not verified.");
      localStorage.setItem(BASELINE_PRUNE_LOCAL,resetDay);
      console.log("BADOC Pickup baselines retained from",retainFromDate,"; deleted",Number(result.deletedCount||0),"older file(s).");
      return result;
    }catch(error){
      console.warn("BADOC Pickup baseline cleanup is pending and will retry:",error);
      return {ok:false,retainFromDate:retainFromDate,error:String(error&&error.message||error)};
    }
  }

  function cloudClient(){
    const cfg=window.BADOC_SHARED_CONFIG;
    if(!cfg||!cfg.url||!cfg.key||!window.BadocCloud)throw Error("Shared cloud configuration is unavailable; daily reset was not started");
    return window.BadocCloud.createClient(cfg.url,cfg.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  }
  async function ensureCloudReady(){
    if(!window.BadocCloud||typeof window.BadocCloud.ready!=="function")throw Error("Shared cloud lock service is unavailable; daily reset was not started");
    await window.BadocCloud.ready();
  }
  async function getCloudResetDate(client){
    const r=await client.storage.from("exported-files").download(RESET_MARKER_PATH);
    if(r.error){
      if(String(r.error.code||"")==="404"||/not found|object not found/i.test(String(r.error.message||"")))return null;
      throw Error("Could not read shared daily reset marker: "+String(r.error.message||"cloud read failed"));
    }
    if(!r.data)throw Error("Shared daily reset marker returned no data");
    let marker;
    try{marker=JSON.parse(await r.data.text())}catch(e){throw Error("Shared daily reset marker is invalid JSON")}
    const date=String(marker?.date||"");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error("Shared daily reset marker has no valid Manila date");
    return date;
  }
  async function markCloudReset(client,today){
    const blob=new Blob([JSON.stringify({date:today,timezone:"Asia/Manila",completedAt:new Date().toISOString()})],{type:"application/json"});
    const result=await client.storage.from("exported-files").upload(RESET_MARKER_PATH,blob,{contentType:"application/json",upsert:true,cacheControl:"0"});
    if(result.error)throw Error(result.error.message||"Daily reset marker upload failed");
    const verified=await getCloudResetDate(client);
    if(verified!==today)throw Error("Shared daily reset marker verification failed");
  }

  async function hasVerifiedEod(date){
    try{
      if(typeof window.__badocEodStatus==="function"){
        const status=await window.__badocEodStatus(date);
        return !!(status&&status.exists===true&&status.readinessVerified===true);
      }
      if(typeof window.__badocLoadDailyHistorySnapshot!=="function"||typeof window.__badocLoadCfrSummary!=="function")return false;
      const [history,cfr]=await Promise.all([
        window.__badocLoadDailyHistorySnapshot(date),
        window.__badocLoadCfrSummary(date)
      ]);
      const idsMatch=(!history?.captureId&&!cfr?.captureId)||(!!history?.captureId&&history.captureId===cfr?.captureId);
      return !!(idsMatch&&history&&history.date===date&&history.metrics&&cfr&&cfr.date===date&&
        history.eodReadiness?.complete===true&&cfr.eodReadiness?.complete===true&&
        history.eodReadiness?.date===date&&cfr.eodReadiness?.date===date);
    }catch(e){
      console.warn("Existing EOD verification failed for "+date+":",e);
      return false;
    }
  }

  // Run Settings > Clear All Data under the cross-device daily-reset lock.
  // The paired EOD capture must already be saved and verified before this callback runs.
  window.__badocWithSettingsDailyResetLock=async function(operation){
    if(typeof operation!=="function")throw Error("Settings clear callback is unavailable");
    const now=__badocTime.manilaDate(),resetDay=resetDayFor(now);
    const operationalDate=shiftDay(resetDay,-1);
    activeResetDay=resetDay;
    if(!resetClearStartOpen(resetDay,now))throw Error("Settings clear must start before 1:30 AM Manila and finish before 2:00 AM; no clear was started");
    if(!(await hasVerifiedEod(operationalDate)))throw Error("Daily History and CFR summary are not verified for "+operationalDate+"; Clear All Data was blocked");
    await ensureCloudReady();
    const client=cloudClient();
    const lockName="daily-reset-"+resetDay,owner=resetOwner();
    let lockClaimed=false,leaseLost=false,renewTimer=null,renewing=false;
    const assertLease=()=>{if(leaseLost)throw Error("Daily reset lock lease was lost; Settings clear cannot be committed")};
    const markerBefore=await getCloudResetDate(client);
    if(markerBefore===resetDay)throw Error("The shared daily reset is already marked complete for "+resetDay);
    if(markerBefore&&markerBefore>operationalDate)throw Error("Shared reset marker "+markerBefore+" is newer than the EOD date "+operationalDate+"; clear was blocked");
    if(typeof window.BadocCloud?.claim!=="function"||typeof window.BadocCloud?.release!=="function")throw Error("Atomic daily reset lock is unavailable");
    if(!(await window.BadocCloud.claim(lockName,owner,RESET_LOCK_TTL_MS)))throw Error("Another device owns the daily reset lock; Settings clear was not started");
    lockClaimed=true;
    renewTimer=setInterval(async()=>{
      if(renewing||leaseLost)return;
      renewing=true;
      try{const renewed=await window.BadocCloud.claim(lockName,owner,RESET_LOCK_TTL_MS);if(!renewed)leaseLost=true}
      catch(error){leaseLost=true;console.warn("Settings daily-reset lock renewal failed:",error)}
      finally{renewing=false}
    },RESET_LOCK_RENEW_MS);
    try{
      assertBeforeResetCutoff(resetDay,"Settings clear start");
      const lockedMarker=await getCloudResetDate(client);
      if(lockedMarker===resetDay)throw Error("Another device completed the daily reset before Settings clear started");
      if(lockedMarker&&lockedMarker>operationalDate)throw Error("Shared reset marker changed to a newer date; Settings clear was blocked");
      if(!resetClearStartOpen(resetDay,__badocTime.manilaDate()))throw Error("Settings clear must begin before 1:30 AM Manila; operational data was preserved");
      assertLease();
      const result=await operation();
      assertLease();
      assertBeforeResetCutoff(resetDay,"Settings clear completion");
      if(!(await hasVerifiedEod(operationalDate)))throw Error("EOD pair verification failed after Settings clear; completion marker was not written");
      await markCloudReset(client,resetDay);
      assertBeforeResetCutoff(resetDay,"shared reset marker verification");
      const persisted=rememberLocalReset(resetDay);
      await pruneOldPickupBaselines(resetDay);
      setResetStatus("done",{method:"settings-clear-all-data",operationalDate:operationalDate,localMarkerPersisted:persisted});
      return {result:result,resetDay:resetDay,operationalDate:operationalDate,markerVerified:true,localMarkerPersisted:persisted};
    }finally{
      if(renewTimer)clearInterval(renewTimer);
      if(lockClaimed){try{await window.BadocCloud.release(lockName,owner)}catch(error){console.warn("Settings daily-reset lock release failed:",error)}}
    }
  };

  // A FINAL snapshot (written by a reset attempt) must never be overwritten by live data that
  // may already be partly cleared. Provisional autosave/manual snapshots do not count.
  async function hasFinalEod(date){
    try{
      if(typeof window.__badocEodStatus!=="function")return false;
      const status=await window.__badocEodStatus(date);
      return !!(status&&status.final);
    }catch(e){
      console.warn("Final EOD verification failed for "+date+":",e);
      return false;
    }
  }

  // First Mile Pickup exports are separate from the main parcel database.
  function clearLocalPickupData(){
    const keys=[
      "badoc_first_mile_orders_csv_local_v1",
      "badoc_first_mile_tasks_csv_local_v1",
      "badoc_first_mile_orders_baseline_v1",
      "badoc_first_mile_tasks_baseline_v1"
    ];
    keys.forEach(key=>{try{localStorage.removeItem(key)}catch(e){}});
    window.__badocUpdateFirstMileLastUpdated?.();
    [
      ["firstMileOrdersStatus","Not synced yet"],
      ["firstMileOrdersResult","No export stored on this device."],
      ["firstMileTasksStatus","Not synced yet"],
      ["firstMileTasksResult","No export stored on this device."]
    ].forEach(([id,value])=>{const el=document.getElementById(id);if(el)el.textContent=value;});
    ["downloadFirstMileOrders","downloadFirstMileTasks"].forEach(id=>{const el=document.getElementById(id);if(el)el.disabled=true;});
    const search=document.getElementById("firstMileCombinedSearch");if(search)search.value="";
    const status=document.getElementById("firstMileTaskStatusFilter");if(status)status.value="all";
    const overall=document.getElementById("firstMileOverallStatus");if(overall)overall.textContent="Ready to sync. Orders will run before Tasks.";
    try{window.__badocRenderFirstMileCombined?.()}catch(e){console.warn("Pickup reset render:",e)}
    return true;
  }
  window.__badocClearLocalPickupData=clearLocalPickupData;

  async function clearLocalExemptions({syncCloud=true}={}){
    if(typeof exceptionTrackingNumbers!=="undefined")exceptionTrackingNumbers=[];
    try{
      if(typeof saveExceptionTrackingNumbers==="function")saveExceptionTrackingNumbers();
      else localStorage.setItem("badoc_exception_tracking_numbers_v1","[]");
    }catch(e){throw Error("Could not clear local exemptions: "+String(e?.message||e))}
    if(typeof renderExceptionTracking==="function")renderExceptionTracking();
    if(typeof syncExemptionsToReceivedChecking==="function")syncExemptionsToReceivedChecking();
    if(typeof window.updateOperationProgress==="function")window.updateOperationProgress();
    if(typeof updateRecordExportButton==="function")updateRecordExportButton();
    if(syncCloud){
      if(typeof cloudExceptionWrite!=="function")throw Error("Exemption cloud writer is unavailable; reset cannot be committed");
      await cloudExceptionWrite("clear","");
    }
    return true;
  }

  async function clearLocalWorkingData({syncCloudExemptions=true}={}){
    if(typeof openDB==="function"){
      const db=await openDB();
      if(window.indexedDB&&!db)throw Error("IndexedDB could not be opened; local parcel data was not cleared");
      if(db)await new Promise((resolve,reject)=>{
        let tx;
        try{tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).clear()}
        catch(e){reject(e);return}
        tx.oncomplete=resolve;
        tx.onerror=()=>reject(tx.error||new Error("IndexedDB clear failed"));
        tx.onabort=()=>reject(tx.error||new Error("IndexedDB clear was aborted"));
      });
    }
    if(typeof batches!=="undefined")batches=[];
    if(typeof current!=="undefined")current=null;
    if(typeof linehaulTasks!=="undefined")linehaulTasks=[];
    clearLocalPickupData();
    ["batches","currentBatch","current",
     "badoc_linehaul_tasks_town_v1","badoc_linehaul_packed_rows_v1",
     "badoc_linehaul_blank_packed_rows_v1","badoc_linehaul_export_total_v1",
     "badoc_linehaul_export_unique_v1","badoc_first_mile_point_names_v1"].forEach(k=>{try{localStorage.removeItem(k)}catch(e){}});
    await clearLocalExemptions({syncCloud:syncCloudExemptions});
    const lf=document.getElementById("linehaulCsvFile");if(lf)lf.value="";
    if(typeof renderLinehaul==="function")renderLinehaul();
    if(typeof renderLinehaulKpis==="function")renderLinehaulKpis();
    if(typeof render==="function")render();
    return true;
  }

  async function finishLocalDeviceReset(resetDay){
    // Shared data was already cleared by the first device. Recover/verify the
    // paired EOD files before clearing this device's stale local working copy.
    const operationalDate=shiftDay(resetDay,-1);
    assertBeforeResetCutoff(resetDay,"local reset recovery start");
    if(typeof window.__badocLoadDailyHistorySnapshot!=="function")throw Error("Daily History recovery reader is unavailable; local reset was stopped");

    let eodStatus=typeof window.__badocEodStatus==="function"
      ?await window.__badocEodStatus(operationalDate):null;
    let existingReady=!!(eodStatus&&eodStatus.exists===true&&eodStatus.readinessVerified===true);
    if(!existingReady){
      if(typeof window.__badocCaptureDailyEod==="function"){
        await window.__badocCaptureDailyEod("pre-reset-recovery",operationalDate);
      }else if(typeof window.__badocCaptureDailyHistory==="function"&&typeof window.__badocCaptureCfrSummary==="function"&&Array.isArray(current?.valid)){
        await window.__badocCaptureDailyHistory("pre-reset-recovery",operationalDate);
        await window.__badocCaptureCfrSummary(operationalDate,"pre-reset-recovery");
      }else{
        throw Error("A readiness-verified paired EOD capture is missing and cannot be recovered; local data was preserved");
      }
      assertBeforeResetCutoff(resetDay,"paired EOD recovery");
      eodStatus=typeof window.__badocEodStatus==="function"?await window.__badocEodStatus(operationalDate):null;
      existingReady=!!(eodStatus&&eodStatus.exists===true&&eodStatus.readinessVerified===true);
    }
    if(!existingReady||!(await hasVerifiedEod(operationalDate))){
      throw Error("Daily History and CFR summary could not be verified as the same complete EOD capture; local data was preserved");
    }

    // If the first reset device stopped after writing the shared reset marker
    // but before completing its fenced CFR1 reset, recover only while there is
    // still time before the hard cutoff. Never bypass an active reset owner.
    if(typeof window.BadocCloud?.recoverCfr1Reset==="function"){
      const recoveryDeadline=Math.min(Date.now()+RESET_LOCK_TTL_MS+5000,Date.now()+Math.max(0,Date.parse(resetDay+"T02:00:00+08:00")-Date.now()));
      let recovered=false;
      while(Date.now()<recoveryDeadline){
        assertBeforeResetCutoff(resetDay,"CFR1 reset recovery");
        recovered=await window.BadocCloud.recoverCfr1Reset();
        if(recovered)break;
        await new Promise(resolve=>setTimeout(resolve,1000));
      }
      if(!recovered)throw Error("CFR1 reset is still owned by another device or the 2:00 AM cutoff was reached; local reset was stopped safely");
    }

    assertBeforeResetCutoff(resetDay,"local working-data clear");
    window.__badocCfr1LedgerMemory=null;
    await clearLocalWorkingData({syncCloudExemptions:false});
    assertBeforeResetCutoff(resetDay,"post-clear cloud verification");
    if(typeof syncExceptionsFromCloud!=="function")throw Error("Exemption cloud reader is unavailable after shared reset");
    await syncExceptionsFromCloud({silent:true});
    assertBeforeResetCutoff(resetDay,"local reset completion");
    const persisted=rememberLocalReset(resetDay);
    await pruneOldPickupBaselines(resetDay);
    setResetStatus("already-done");
    if(persisted){try{window.location.reload()}catch(e){}}
    return true;
  }

  async function resetAtMidnight(force){
    if(busy)return;
    const now=__badocTime.manilaDate(),today=resetDayFor(now);
    activeResetDay=today;
    busy=true;
    let lockClaimed=false,leaseLost=false,leaseTimer=null,renewing=false;
    const owner=resetOwner();
    const assertLease=()=>{if(leaseLost)throw Error("Daily reset lock lease was lost; stopping before the next destructive step")};
    const lockName="daily-reset-"+today;
    try{
      if(!resetClearStartOpen(today,now)){
        setResetStatus("outside-window",{reason:"The 1:30 AM clear-start cutoff or 2:00 AM hard reset cutoff has passed. This device's operational data was preserved."});
        return;
      }
      const localMarker=localResetDate();
      if(!force&&(localMarker===today||window.__badocDailyResetLocalDone===today)){
        await pruneOldPickupBaselines(today);
        setResetStatus("already-done");
        return;
      }

      await ensureCloudReady();
      const client=cloudClient();
      const operationalDate=shiftDay(today,-1);
      let cloudMarker=await getCloudResetDate(client);
      let verifiedExistingEod=false;
      // Confirmed recovery keeps any existing snapshot (including a provisional autosave)
      // rather than re-capturing live uploads that may now mix two days. Recovery may bypass
      // marker/finality checks, but it never bypasses the 2:00 AM reset cutoff.
      if(force)verifiedExistingEod=await hasVerifiedEod(operationalDate);
      else if(cloudMarker===operationalDate){
        // After midnight, prefer an already verified provisional EOD over
        // rebuilding yesterday from today's live CFR1 ledger. At 11 PM still
        // require a fresh FINAL capture when the only record is provisional.
        verifiedExistingEod=now.getHours()<2
          ?await hasVerifiedEod(operationalDate)
          :await hasFinalEod(operationalDate);
      }
      if(!force&&cloudMarker!==operationalDate&&cloudMarker!==today){
        verifiedExistingEod=await hasVerifiedEod(operationalDate);
        if(!verifiedExistingEod){
          setResetStatus("recovery-required",{reason:"Shared reset marker is "+(cloudMarker||"missing")+"; expected "+operationalDate+". No verified Daily History + CFR snapshot exists for "+operationalDate+". Shared uploads were preserved."});
          return;
        }
      }
      if(!force&&cloudMarker===today){
        await finishLocalDeviceReset(today);
        return;
      }

      // Hard stop applies to every entry point, including confirmed recovery.
      // Do not begin a reset after 1:29 AM or outside the 11 PM–2 AM window.
      if(!resetClearStartOpen(today,now)){
        setResetStatus("outside-window",{reason:"Daily EOD reset/clear must start by 1:29 AM Manila to reserve 30 minutes for completion. The hard cutoff is 2:00 AM. Shared uploads were preserved."});
        return;
      }
      // The marker must prove that yesterday was already closed. A missing or
      // older marker means one or more days may be mixed in the uploads; fail
      // closed instead of saving them under the wrong date or deleting them.
      if(!force&&cloudMarker!==operationalDate&&!verifiedExistingEod){
        setResetStatus("recovery-required",{reason:"Shared reset marker is "+(cloudMarker||"missing")+"; expected "+operationalDate+". No verified Daily History + CFR snapshot exists for "+operationalDate+". Shared uploads were preserved."});
        return;
      }

      // A cloud lock is mandatory. Lock read/write failures must never fall
      // through to a multi-device destructive reset.
      if(typeof window.BadocCloud.claim!=="function")throw Error("Atomic daily reset lock is unavailable");
      const won=await window.BadocCloud.claim(lockName,owner,RESET_LOCK_TTL_MS);
      if(!won){
        console.warn("11:00 PM daily reset: another device owns the reset lock.");
        setResetStatus("other-device");
        return;
      }
      lockClaimed=true;
      leaseTimer=setInterval(async()=>{
        if(renewing||leaseLost)return;
        renewing=true;
        try{const renewed=await window.BadocCloud.claim(lockName,owner,RESET_LOCK_TTL_MS);if(!renewed)leaseLost=true}
        catch(e){leaseLost=true;console.warn("Daily reset lock renewal failed:",e)}
        finally{renewing=false}
      },RESET_LOCK_RENEW_MS);

      // Re-read the marker after acquiring the lock. Another device may have
      // completed the reset between our first marker read and lock acquisition.
      cloudMarker=await getCloudResetDate(client);
      if(!force&&cloudMarker===today){
        await finishLocalDeviceReset(today);
        return;
      }
      const lockNow=__badocTime.manilaDate();
      if(!resetWindowOpen(today,lockNow)){
        setResetStatus("outside-window",{reason:"The reset lock was acquired outside the 11:00 PM–2:00 AM Manila window. Shared uploads were preserved."});
        return;
      }
      if(!force&&cloudMarker!==operationalDate){
        verifiedExistingEod=await hasVerifiedEod(operationalDate);
        if(!verifiedExistingEod){
          setResetStatus("recovery-required",{reason:"Shared reset marker changed or is not the expected previous operational date "+operationalDate+", and no verified Daily History + CFR snapshot exists. Shared uploads were preserved."});
          return;
        }
      }

      assertLease();
      setResetStatus("running");
      if(!verifiedExistingEod){
        // Build the 11 PM snapshot from the latest records already synced to shared cloud.
        // If the refresh fails, keep every operational source intact.
        if(typeof window.__badocSharedPullNow!=="function")throw Error("Shared cloud refresh is unavailable; reset was stopped before capturing or clearing data");
        try{await window.__badocSharedPullNow()}catch(error){throw Error("Latest shared-cloud data could not be refreshed; operational data was preserved: "+String(error?.message||error))}
        const beforeCapture=__badocTime.manilaDate();
        if(!resetWindowOpen(today,beforeCapture)){
          setResetStatus("outside-window",{reason:"The 2:00 AM Manila reset cutoff passed before capture began. Shared uploads were preserved."});
          return;
        }
        if(typeof window.__badocCaptureDailyEod==="function"){
          try{await window.__badocCaptureDailyEod("pre-reset",operationalDate)}
          catch(e){throw Error("Paired EOD pre-reset capture failed: "+String(e?.message||e))}
        }else{
          if(typeof window.__badocCaptureDailyHistory!=="function"||typeof window.__badocCaptureCfrSummary!=="function"){
            throw Error("Paired EOD capture is unavailable; reset was stopped before clearing data");
          }
          try{
            await window.__badocCaptureDailyHistory("pre-reset",operationalDate);
            await window.__badocCaptureCfrSummary(operationalDate,"pre-reset");
          }catch(e){throw Error("EOD pre-reset capture failed: "+String(e?.message||e))}
        }
      }else{
        console.warn("Daily reset recovery: existing Daily History and CFR snapshots verified for",operationalDate,"; preserving them and continuing guarded reset.");
      }
      if(!(await hasVerifiedEod(operationalDate)))throw Error("EOD source-readiness metadata or cloud read-back verification is missing; operational data was preserved");
      assertLease();

      // Final safety check immediately before the first destructive cloud action.
      // Start the destructive clear at least 10 minutes before the hard 2 AM stop.
      // If preflight/capture runs late, leave all operational sources untouched.
      const beforeClearNow=__badocTime.manilaDate();
      if(!resetClearStartOpen(today,beforeClearNow)){
        setResetStatus("outside-window",{reason:"Daily History was captured, but the final clear cutoff (1:30 AM Manila) was reached. Shared operational data was preserved."});
        return;
      }
      // Clear authoritative shared uploads and linehaul first.
      assertLease();
      if(typeof window.__badocClearAllSharedData==="function"){
        await window.__badocClearAllSharedData();
      }else{
        const bucket=client.storage.from("exported-files");
        const removed=await bucket.remove([
          "current/uploaded.csv","current/linehaul.csv",
          "current/pickup-orders.json","current/pickup-tasks.json"
        ]);
        if(removed.error)throw Error(removed.error.message||"Shared parcel/linehaul clear failed");
        const state=await client.from("badoc_shared_state").select("*").eq("id",1).maybeSingle();
        if(state.error)throw Error(state.error.message||"Shared state read failed");
        const old=state.data||{};
        const resetVersion=Date.now();
        const patch={id:1,upload_exists:false,upload_version:resetVersion,linehaul_exists:false,linehaul_version:resetVersion,
          pickup_orders_exists:false,pickup_orders_version:resetVersion,
          pickup_tasks_exists:false,pickup_tasks_version:resetVersion,
          settings_version:Number(old.settings_version||0),updated_at:new Date().toISOString()};
        const up=await client.from("badoc_shared_state").upsert(patch,{onConflict:"id"});
        if(up.error)throw Error(up.error.message||"Shared state reset failed");
      }

      assertLease();
      if(!resetWindowOpen(today,__badocTime.manilaDate()))throw Error("2:00 AM Manila reset cutoff passed before CFR1 clear; remaining operational data was preserved");
      if(!window.__badocCfr1CloudSync||typeof window.__badocCfr1CloudSync.resetCloud!=="function"){
        throw Error("CFR1 cloud reset service is unavailable");
      }
      // Keep the CFR1 writer lease held through the reset marker and local
      // cleanup. This prevents another open device from publishing its stale
      // same-day ledger in the gap immediately after the cloud ledger is deleted.
      await window.__badocCfr1CloudSync.resetCloud(async()=>{
        assertLease();
        if(!resetWindowOpen(today,__badocTime.manilaDate()))throw Error("2:00 AM Manila reset cutoff passed before CFR1 cleanup; remaining operational data was preserved");
        window.__badocCfr1LedgerMemory=null;
        // Clear shared exemptions before publishing completion. Local cleanup
        // below does not perform a second shared write.
        await clearLocalExemptions({syncCloud:true});
        assertLease();
        if(!resetWindowOpen(today,__badocTime.manilaDate()))throw Error("2:00 AM Manila reset cutoff passed before reset marker commit; remaining operational data was preserved");
        const stillOwnsLock=await window.BadocCloud.claim(lockName,owner,RESET_LOCK_TTL_MS);
        if(!stillOwnsLock){leaseLost=true;assertLease()}
        // Commit and verify the shared marker BEFORE local cleanup. If local
        // cleanup is interrupted, peers can resume local cleanup without
        // clearing shared cloud state again.
        await markCloudReset(client,today);
        assertLease();
        if(!resetWindowOpen(today,__badocTime.manilaDate()))throw Error("2:00 AM Manila reset cutoff passed before local cleanup; local working data was preserved for this device");
        await clearLocalWorkingData({syncCloudExemptions:false});
      });
      if(!resetWindowOpen(today,__badocTime.manilaDate()))throw Error("2:00 AM Manila hard cutoff passed before the full operational clear completed; reset was not reported as done");
      const persisted=rememberLocalReset(today);
      await pruneOldPickupBaselines(today);
      console.log("BADOC daily upload/linehaul/exemption/CFR1 reset completed for",today);
      setResetStatus("done");
      if(persisted){try{window.location.reload()}catch(e){}}
    }catch(e){
      console.warn("BADOC 11:00 PM daily reset failed; will retry safely:",e);
      setResetStatus("failed",{reason:String(e&&e.message||e)});
    }finally{
      if(leaseTimer)clearInterval(leaseTimer);
      if(lockClaimed&&window.BadocCloud&&typeof window.BadocCloud.release==="function"){
        try{await window.BadocCloud.release(lockName,owner)}catch(e){console.warn("Daily reset lock release failed:",e)}
      }
      busy=false;
    }
  }

  window.__badocRunDailyReset=function(){return resetAtMidnight(false)};
  // Manual recovery only (GitHub "recover-reset" mode): may bypass stale-marker checks,
  // but it still obeys the 1:30 AM clear-start and 2:00 AM hard cutoffs. Never called by the timer.
  window.__badocRunDailyResetForced=function(){return resetAtMidnight(true)};
  function tick(){
    if(window.__BADOC_GITHUB_AUTOMATION_HOLD_RESET===true)return;
    resetAtMidnight(false);
  }
  // Check on startup and every 30 seconds. The daily cutoff is 11:00 PM Manila time.
  setTimeout(tick,1500);
  __badocEvery(tick,30000);
})();
