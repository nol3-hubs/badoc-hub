/* SYNC ALL — runs existing app sync actions in sequence, including Pickup / First Mile. */
/* Cache-stamp trigger: keep all Sync All dependency URLs regenerated after the shared fix. */
/* Bridge-ready event now wakes overdue scheduled syncs immediately. */
(function(){
  "use strict";
  if(window.__badocSyncAll)return;
  const $=id=>document.getElementById(id);
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const LAST_KEY="badoc_sync_all_last_v1";
  let running=false,cancelled=false,lastRunStates=null;
  const operationEvents=Object.create(null);
  function operationStepId(title){
    const value=String(title||"").toLowerCase();
    if(/linehaul/.test(value))return "linehaul";
    if(/first mile|pickup/.test(value))return "firstMile";
    if(/assigned/.test(value))return "assignedToday";
    if(/received|transport|parcel count/.test(value))return "inbound";
    if(/cloud|shared/.test(value))return "cloud";
    return "";
  }
  function markCfr1FullSyncReady(){
    const readyAt=Date.now();
    window.__badocSyncAllSnapshotReadyAt=readyAt;
    window.__badocCfr1LastFullSyncReadyAt=readyAt;
    window.__badocCfr1LastFullSyncResetGeneration=Number(window.__badocCfr1ResetGeneration||0);
    return readyAt;
  }
  function captureOperationFinish(title,message,details,type){
    const stepId=operationStepId(title);
    if(!stepId)return;
    const detailText=Array.isArray(details)?details.map(item=>Array.isArray(item)?item.map(value=>String(value??"")).join(": "):String(item??"")).filter(Boolean).join(" · "):"";
    const note=[String(message||"").trim(),detailText].filter(Boolean).join(" · ");
    (operationEvents[stepId]||(operationEvents[stepId]=[])).push({title:String(title||""),message:note,type:String(type||""),at:Date.now()});
    if(operationEvents[stepId].length>8)operationEvents[stepId].shift();
  }
  function latestOperationError(stepId){
    const events=operationEvents[stepId]||[];
    for(let i=events.length-1;i>=0;i--){
      const event=events[i];
      if(/error|fail/i.test(event.type+" "+event.title))return event.message||event.title;
    }
    return "";
  }

  async function waitFor(fn,timeout,step){
    const t0=Date.now();
    while(Date.now()-t0<timeout){
      let value=false;
      try{value=fn()}catch(error){}
      if(value)return value;
      await sleep(step||250);
    }
    return null;
  }
  const ok=note=>({state:"ok",note:note||"Done"});
  const skip=note=>({state:"skip",note:note||"Skipped"});
  const fail=note=>({state:"fail",note:note||"Failed"});
  const bridgeHelp=()=>location.protocol==="file:"
    ? "SPX Bridge not connected. In Chrome, open chrome://extensions, open Badoc Hub Extension > Details, enable Allow access to file URLs, then reload this page."
    : "SPX Bridge not connected. Make sure the Badoc Hub Extension is installed and enabled, then reload this page.";
  const bridgeReady=()=>{try{return !!(window.__badocSpxBridgeReady&&window.__badocSpxBridgeReady())}catch(error){return false}};
  let bridgePreflightPromise=null;
  async function ensureBridgeForSyncAll(){
    if(bridgePreflightPromise)return bridgePreflightPromise;
    bridgePreflightPromise=(async()=>{
      if(bridgeReady())return true;
      const ensure=window.__badocEnsureSpxBridge;
      if(typeof ensure!=="function")return false;
      try{return !!(await ensure())}
      catch(error){console.warn("Sync All bridge handshake failed:",error);return false}
    })();
    return bridgePreflightPromise;
  }

  function spxButtonStep(btnId,statusId,timeoutMs=6*60*1000){
    return async()=>{
      if(!(await ensureBridgeForSyncAll()))return skip(bridgeHelp());
      if(cancelled)return skip("Stopped");
      const btn=$(btnId);
      if(!btn)return skip("Not available");
      if(btn.disabled||btn.dataset.busy==="1")return skip("Already running");
      btn.click();
      const started=await waitFor(()=>btn.disabled||btn.dataset.busy==="1",15000,100);
      if(!started){
        const status=statusId&&$(statusId);
        const message=((status&&status.textContent)||"").trim();
        if(status&&status.classList.contains("is-error"))return fail(message||"Failed to start");
        return fail(message||"The sync action did not start. Try its individual sync button to see the error.");
      }
      const done=await waitFor(()=>!btn.disabled&&btn.dataset.busy!=="1",timeoutMs,250);
      if(cancelled)return skip("Stopped");
      if(!done)return fail("Timed out waiting for SPX.");
      const status=statusId&&$(statusId),message=((status&&status.textContent)||"").trim();
      if(status&&status.classList.contains("is-error"))return fail(message||"Sync failed");
      return ok(message||"Done");
    };
  }

  // This existing button requests Orders first; the app automatically requests
  // Tasks only after the Orders export has been imported and saved locally.
  function firstMileButtonStep(){
    return async()=>{
      if(!(await ensureBridgeForSyncAll()))return skip(bridgeHelp());
      if(cancelled)return skip("Stopped");
      const btn=$("syncFirstMileAll");
      if(!btn)return skip("Pickup sync button is not available");
      if(btn.disabled||btn.dataset.busy==="1")return skip("Already running");
      const status=$("firstMileOverallStatus");
      btn.click();
      const started=await waitFor(()=>btn.disabled||btn.dataset.busy==="1",15000,100);
      if(!started){
        const message=((status&&status.textContent)||"").trim();
        return fail(message||"First Mile sync did not start.");
      }
      // First Mile consists of two sequential SPX exports (Orders, then Tasks).
      const done=await waitFor(()=>!btn.disabled&&btn.dataset.busy!=="1",12*60*1000,250);
      if(cancelled)return skip("Stopped");
      if(!done)return fail("Timed out waiting for First Mile Orders and Tasks.");
      const message=((status&&status.textContent)||"").trim();
      if(/sync stopped|failed|import failed|error|cloud upload pending/i.test(message))return fail(message);
      if(/sync completed/i.test(message))return ok(message);
      return fail(message||"First Mile sequence ended without a completion confirmation.");
    };
  }

  function assignedTodayStep(){
    return async()=>{
      if(!(await ensureBridgeForSyncAll()))return skip(bridgeHelp());
      if(cancelled)return skip("Stopped");
      const btn=$("syncAssignedOnholdToday");
      if(!btn)return fail("Assigned Today button is not available.");
      if(btn.disabled||btn.dataset.busy==="1")return skip("Assigned Today is already running.");
      const status=$("assignedOnholdTodayStatus");
      btn.click();
      const started=await waitFor(()=>btn.disabled||btn.dataset.busy==="1",15000,100);
      if(!started){
        const message=((status&&status.textContent)||"").trim();
        if(status&&status.classList.contains("is-error"))return fail(message||"Assigned Today failed to start.");
        return fail(message||"Assigned Today export did not start.");
      }
      const done=await waitFor(()=>!btn.disabled&&btn.dataset.busy!=="1",13*60*1000,250);
      if(cancelled)return skip("Stopped");
      if(!done)return fail("Timed out waiting for the Assigned Today Forward and Return exports.");
      const message=((status&&status.textContent)||"").trim();
      if(status&&status.classList.contains("is-error"))return fail(message||"Assigned Today sync failed.");
      if(!status||!status.classList.contains("is-success"))return fail(message||"Assigned Today ended without a successful cloud-save confirmation.");
      return ok(message||"Assigned Today synced.");
    };
  }

  const STEPS=[
    {id:"cloud",label:"Shared cloud data",run:async()=>{
      if(typeof window.__badocSharedPullNow!=="function")return skip("Cloud sync not ready");
      await Promise.race([window.__badocSharedPullNow(),new Promise((_,reject)=>setTimeout(()=>reject(new Error("Shared cloud pull timed out after 90 seconds. Check the Firebase connection and retry.")),90000))]);
      return ok("Shared settings and lists loaded; final shared-data refresh will run after all uploads finish.");
    }},
    {id:"inbound",label:"Received / Transported / Transporting",run:spxButtonStep("syncParcelInboundFromSPX","parcelInboundSpxSyncStatus")},
    {id:"assignedToday",label:"Assigned Today",run:assignedTodayStep()},
    {id:"linehaul",label:"Incoming linehaul",run:spxButtonStep("syncLinehaulFromSPX","linehaulSpxSyncStatus")},
    {id:"firstMile",label:"Pickup",run:firstMileButtonStep()}
  ];

  const ICON={wait:"○",run:"↻",ok:"✓",skip:"–",fail:"✕"};
  const STATE_LABEL={wait:"Waiting",run:"In progress",ok:"Complete",skip:"Skipped",fail:"Failed"};
  function renderSteps(states){
    const list=$("syncAllSteps"),panel=$("syncAll"),progress=$("syncAllProgress");
    if(!list||!progress)return;
    list.hidden=false;progress.hidden=false;
    const completed=states.filter(state=>["ok","skip","fail"].includes(state&&state.state)).length;
    const active=states.filter(state=>state&&state.state==="run").length;
    const failed=states.filter(state=>state&&state.state==="fail").length;
    const skipped=states.filter(state=>state&&state.state==="skip").length;
    const percent=Math.round(completed/STEPS.length*100);
    const label=$("syncAllProgressLabel"),detail=$("syncAllProgressDetail");
    const count=$("syncAllProgressCount"),track=$("syncAllProgressTrack"),fill=$("syncAllProgressFill");
    if(label)label.textContent=completed===STEPS.length?(failed?"Sync finished with errors":skipped?"Sync finished with skipped tasks":"All synchronization steps complete"):active===1?"Synchronizing SPX data":active>1?"Synchronizing "+active+" tasks in parallel":"Preparing synchronization";
    if(detail)detail.textContent=completed===STEPS.length?(failed?failed+" failed"+(skipped?" · "+skipped+" skipped":""):"All requested tasks have finished"):active?active+" active · "+(STEPS.length-completed)+" remaining":"Waiting for the SPX tasks to start";
    if(count)count.textContent=completed+" / "+STEPS.length+" complete";
    if(fill)fill.style.width=percent+"%";
    if(track)track.setAttribute("aria-valuenow",String(percent));
    if(panel)panel.dataset.syncState=completed===STEPS.length?(failed?"error":skipped?"warning":"done"):active?"running":"waiting";
    list.innerHTML=STEPS.map((step,index)=>{
      const state=states[index]||{state:"wait"};
      const safeNote=state.note?String(state.note).replace(/[&<>]/g,function(char){return {"&":"&amp;","<":"&lt;",">":"&gt;"}[char];}):(state.state==="wait"?"Waiting to start":state.state==="run"?"Working…":STATE_LABEL[state.state]||"");
      const retryButton=state.state==="fail"
        ?'<button type="button" class="syncall-retry-btn" data-retry-step="'+index+'"'+(running?' disabled':'')+' style="display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;margin:0;padding:6px 10px;border:1px solid #fecaca;border-radius:8px;background:#fff1f2;color:#b91c1c;font-size:10px;font-weight:800;line-height:1.2;white-space:nowrap;cursor:pointer">↻ Retry</button>'
        :'';
      const stateActions='<span class="sa-heading-actions" style="display:inline-flex;align-items:center;justify-content:flex-end;gap:7px;flex:0 0 auto;white-space:nowrap"><span class="sa-state-pill">'+(STATE_LABEL[state.state]||"Waiting")+'</span>'+retryButton+'</span>';
      return '<li class="syncall-step sa-'+state.state+'" data-step="'+(index+1)+'"><span class="sa-ico" aria-hidden="true">'+(ICON[state.state]||"○")+'</span><div class="sa-content"><div class="sa-heading"><strong>'+step.label+'</strong>'+stateActions+'</div><small>'+safeNote+'</small></div></li>';
    }).join("");
  }
  function lastText(){
    try{
      const value=JSON.parse(localStorage.getItem(LAST_KEY)||"null");
      if(!value)return "Not synced on this device yet";
      const time=new Date(value.at);
      return "Last full sync "+time.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})+(value.fail?" · "+value.fail+" failed":value.skip?" · "+value.skip+" skipped":" · all done");
    }catch(error){return ""}
  }
  function setBtn(label,disabled,mode){
    const button=$("syncAllBtn");if(!button)return;
    button.textContent=label;button.disabled=!!disabled;button.dataset.mode=mode||"";
    const panel=$("syncAll");
    if(panel)panel.dataset.syncState=mode==="run"?"running":mode==="done"?"done":mode==="warn"?"warning":"idle";
  }
  async function runStep(index,states,last){
    if(cancelled){states[index]=skip("Stopped");renderSteps(states);return states[index]}
    states[index]={state:"run",note:"Working…"};renderSteps(states);
    const updateRunningText=()=>{
      if(!last)return;
      const active=STEPS.filter((step,i)=>states[i]?.state==="run").map(step=>step.label);
      last.textContent=active.length?"Syncing "+active.join(" · ")+"…":"Sync steps updating…";
    };
    updateRunningText();
    try{states[index]=await STEPS[index].run()}
    catch(error){console.warn("Sync All step failed:",STEPS[index].id,error);states[index]=fail(error&&error.message||"Failed")}
    if(states[index]?.state==="fail"){
      const diagnostic=latestOperationError(STEPS[index].id);
      if(diagnostic&&!String(states[index].note||"").includes(diagnostic)){
        states[index]=fail([states[index].note,diagnostic].filter(Boolean).join(" · "));
      }
    }
    renderSteps(states);
    updateRunningText();
    return states[index];
  }

  async function retryFailedStep(index){
    const states=lastRunStates;
    if(running||!Array.isArray(states)||!Number.isInteger(index)||!STEPS[index]||states[index]?.state!=="fail")return false;

    running=true;
    cancelled=false;
    bridgePreflightPromise=null;
    const last=$("syncAllLast"),startedAt=Date.now(),stepId=STEPS[index].id;
    const syncPanel=$("syncAll");
    if(syncPanel)syncPanel.classList.remove("syncall-success-collapsed");
    const modalKeys=["__badocOperationModalStart","__badocOperationModalUpdate","__badocOperationModalFinish"],saved={};
    modalKeys.forEach(key=>{saved[key]=window[key]});
    window.__badocOperationModalStart=(title,message)=>{
      const capturedStepId=operationStepId(title);
      if(capturedStepId)(operationEvents[capturedStepId]||(operationEvents[capturedStepId]=[])).push({title:String(title||""),message:String(message||""),type:"start",at:Date.now()});
    };
    window.__badocOperationModalUpdate=()=>{};
    window.__badocOperationModalFinish=(title,message,details,type)=>captureOperationFinish(title,message,details,type);
    delete operationEvents[stepId];
    setBtn("■ Stop",false,"run");
    window.__badocSyncAllSnapshotReadyAt=0;
    window.__badocSyncAllInProgress=true;
    let parcelCloudBufferStarted=false;
    if(last)last.textContent="Retrying "+STEPS[index].label+"…";

    try{
      if(index===1&&typeof window.__badocBeginSyncAllParcelCloudBuffer==="function"){
        window.__badocBeginSyncAllParcelCloudBuffer();
        parcelCloudBufferStarted=true;
      }
      await runStep(index,states,last);
      if(parcelCloudBufferStarted&&typeof window.__badocFlushSyncAllParcelCloudBuffer==="function"){
        try{
          const flushed=await window.__badocFlushSyncAllParcelCloudBuffer();
          parcelCloudBufferStarted=false;
          if(flushed&&flushed.uploaded){
            states[index]={state:states[index]?.state||"ok",note:(states[index]?.note||"Received / Transported synced")+"; "+flushed.uploaded+" inbound parcel export saved to shared cloud"};
          }
        }catch(error){
          states[index]=fail("Inbound parcel data imported locally, but saving it to shared cloud failed: "+(error&&error.message||"Unknown error"));
        }
        renderSteps(states);
      }
    }catch(error){
      console.warn("Sync All retry failed:",STEPS[index].id,error);
      states[index]=fail(error&&error.message||"Retry failed");
      renderSteps(states);
    }finally{
      if(parcelCloudBufferStarted&&typeof window.__badocFlushSyncAllParcelCloudBuffer==="function"){
        try{await window.__badocFlushSyncAllParcelCloudBuffer()}
        catch(error){
          console.warn("Retry parcel cloud flush failed:",error);
          if(states[index]?.state==="ok")states[index]=fail("Inbound parcel data could not be saved to shared cloud: "+(error&&error.message||"Unknown error"));
        }
      }
      window.__badocSyncAllInProgress=false;
      modalKeys.forEach(key=>{window[key]=saved[key]});
    }

    if(!cancelled&&typeof window.__badocSharedPullNow==="function"){
      try{
        await Promise.race([
          window.__badocSharedPullNow(),
          new Promise((_,reject)=>setTimeout(()=>reject(new Error("Final shared cloud refresh timed out after 90 seconds. Check the Firebase connection and retry.")),90000))
        ]);
        if(!cancelled){
          const allSyncStepsSucceeded=states.every(state=>state?.state==="ok");
          if(allSyncStepsSucceeded){
            markCfr1FullSyncReady();
            try{window.updateOperationProgress?.()}
            finally{window.__badocSyncAllSnapshotReadyAt=0}
            states[0]=ok("Shared cloud data refreshed after retry; dashboard recalculated.");
          }else{
            window.updateOperationProgress?.();
          }
        }
      }catch(error){
        if(!cancelled){
          console.warn("Sync All final shared cloud refresh after retry failed:",error);
          states[0]=fail("Final shared cloud refresh failed: "+(error&&error.message||"Unknown error"));
        }
      }
    }

    const wasCancelled=cancelled;
    running=false;
    const nOk=states.filter(state=>state.state==="ok").length;
    const nSkip=states.filter(state=>state.state==="skip").length;
    const nFail=states.filter(state=>state.state==="fail").length;
    try{localStorage.setItem(LAST_KEY,JSON.stringify({at:Date.now(),startedAt,ok:nOk,skip:nSkip,fail:nFail}))}catch(error){}
    if(last)last.textContent=wasCancelled
      ?"Retry stopped · "+nOk+" done"
      :"Retry finished · "+nOk+" done"+(nSkip?" · "+nSkip+" skipped":"")+(nFail?" · "+nFail+" failed":"");
    cancelled=false;
    setBtn("⟳ Sync Now",false,nFail?"warn":"done");
    setTimeout(()=>{const button=$("syncAllBtn");if(button&&!running)button.dataset.mode=""},4000);
    const success=!wasCancelled&&nFail===0&&nSkip===0;
    const completedPanel=$("syncAll");
    if(completedPanel)completedPanel.classList.toggle("syncall-success-collapsed",success);
    renderSteps(states);
    return success;
  }

  async function run(scheduleSlot){
    if(running){
      if(scheduleSlot)return false;
      cancelled=true;
      setBtn("Stopping…",true,"run");
      try{postBadocSpxMessage("BADOC_ABORT_SYNC")}catch(error){console.warn("Could not request SPX sync cancellation:",error)}
      return false;
    }
    running=true;cancelled=false;bridgePreflightPromise=null;
    const syncPanel=$("syncAll");
    if(syncPanel)syncPanel.classList.remove("syncall-success-collapsed");
    const states=STEPS.map(()=>({state:"wait"}));
    lastRunStates=states;
    const last=$("syncAllLast"),startedAt=Date.now();
    window.__badocSyncAllStartedAt=startedAt;
    window.__badocSyncAllSnapshotReadyAt=0;
    Object.keys(operationEvents).forEach(key=>delete operationEvents[key]);
    const modalKeys=["__badocOperationModalStart","__badocOperationModalUpdate","__badocOperationModalFinish"],saved={};
    modalKeys.forEach(key=>{saved[key]=window[key];});
    // Keep the large modal from racing between parallel SPX tasks, but capture
    // each task's actual failure title/message/details for the Sync All report.
    window.__badocOperationModalStart=(title,message)=>{const stepId=operationStepId(title);if(stepId)(operationEvents[stepId]||(operationEvents[stepId]=[])).push({title:String(title||""),message:String(message||""),type:"start",at:Date.now()});};
    window.__badocOperationModalUpdate=()=>{};
    window.__badocOperationModalFinish=(title,message,details,type)=>captureOperationFinish(title,message,details,type);
    setBtn("■ Stop",false,"run");
    let parcelCloudBufferStarted=false;
    // Avoid cloud pulls overwriting the datasets being refreshed by the parallel SPX steps.
    window.__badocSyncAllInProgress=true;
    try{
      // Load the authoritative shared CFR1 membership before importing new SPX statuses.
      try{
        const cfr1Cloud=window.__badocCfr1CloudSync;
        if(cfr1Cloud&&typeof cfr1Cloud.ensureLoaded==="function"){
          const ready=await cfr1Cloud.ensureLoaded(12000);
          if(!ready)console.warn("Sync All: CFR1 cloud ledger could not be verified before SPX sync.");
          window.updateOperationProgress?.();
        }
      }catch(error){console.warn("Sync All: CFR1 cloud preflight failed:",error)}

      if(!cancelled&&typeof window.__badocBeginSyncAllParcelCloudBuffer==="function"){
        window.__badocBeginSyncAllParcelCloudBuffer();
        parcelCloudBufferStarted=true;
      }

      if(cancelled){
        for(let index=0;index<STEPS.length;index++)states[index]=skip("Stopped before this step");
        renderSteps(states);
      }else{
        // Shared cloud pull, inbound, Assigned Today and Pickup begin together.
        // Assigned Today is the Forward + Return export for all assigned parcel
        // statuses, including Delivering, Delivered and OnHold; do not launch a
        // second, redundant delivery-status export.
        const sharedCloudPromise=runStep(0,states,last);
        const inboundPromise=runStep(1,states,last);
        const assignedTodayPromise=runStep(2,states,last);
        const firstMilePromise=runStep(4,states,last);

        // Incoming Linehaul starts as soon as the inbound export completes.
        await inboundPromise;
        if(!cancelled){
          if(last)last.textContent="Received / Transported finished. Starting Incoming Linehaul…";
          await runStep(3,states,last);
        }else{
          states[3]=skip("Stopped before Incoming Linehaul");
          renderSteps(states);
        }

        await Promise.all([sharedCloudPromise,assignedTodayPromise,firstMilePromise]);

        // Publish the inbound parcel export only after the other syncs are complete.
        if(parcelCloudBufferStarted&&typeof window.__badocFlushSyncAllParcelCloudBuffer==="function"){
          try{
            const flushed=await window.__badocFlushSyncAllParcelCloudBuffer();
            parcelCloudBufferStarted=false;
            if(flushed&&flushed.uploaded){
              const prior=states[0]?.note||"Shared cloud data loaded";
              states[0]={state:states[0]?.state||"ok",note:prior+"; "+flushed.uploaded+" inbound parcel export saved to shared cloud"};
              renderSteps(states);
            }
          }catch(error){
            console.warn("Sync All parcel cloud upload failed:",error);
            states[0]=fail("Inbound parcel data imported locally, but saving it to shared cloud failed: "+(error&&error.message||"Unknown error"));
            renderSteps(states);
          }
        }

        if(cancelled){
          for(let index=0;index<STEPS.length;index++){
            if(states[index].state==="wait")states[index]=skip("Stopped");
          }
          renderSteps(states);
        }
      }
    }finally{
      if(parcelCloudBufferStarted&&typeof window.__badocFlushSyncAllParcelCloudBuffer==="function"){
        try{await window.__badocFlushSyncAllParcelCloudBuffer()}catch(error){console.warn("Final parcel cloud flush failed:",error)}
      }
      window.__badocSyncAllInProgress=false;
      modalKeys.forEach(key=>{window[key]=saved[key]});
      running=false;
    }

    // Apply the authoritative cloud state only after all SPX imports and cloud
    // writes have finished. The earlier preflight runs while writes are paused.
    if(!cancelled&&typeof window.__badocSharedPullNow==="function"){
      try{
        await Promise.race([
          window.__badocSharedPullNow(),
          new Promise((_,reject)=>setTimeout(()=>reject(new Error("Final shared cloud refresh timed out after 90 seconds. Check the Firebase connection and retry.")),90000))
        ]);
        // Only a fully successful run is allowed to complete the one-time
        // post-reset CFR1 membership rebuild and capture/repair the 3 PM snapshot.
        const allSyncStepsSucceeded=states.every(state=>state?.state==="ok");
        if(allSyncStepsSucceeded){
          markCfr1FullSyncReady();
          window.updateOperationProgress?.();
          window.__badocSyncAllSnapshotReadyAt=0;
          states[0]=ok("Shared cloud data refreshed after all uploads; dashboard recalculated.");
        }else{
          // Refresh ordinary dashboard status, but do not mark CFR1's full
          // post-reset rebuild as complete when any required task failed/skipped.
          window.updateOperationProgress?.();
        }
      }catch(error){
        console.warn("Sync All final shared cloud refresh failed:",error);
        states[0]=fail("SPX sync steps finished, but shared cloud refresh failed: "+(error&&error.message||"Unknown error"));
      }
      renderSteps(states);
    }
    const nOk=states.filter(state=>state.state==="ok").length;
    const nSkip=states.filter(state=>state.state==="skip").length;
    const nFail=states.filter(state=>state.state==="fail").length;
    try{localStorage.setItem(LAST_KEY,JSON.stringify({at:Date.now(),startedAt,ok:nOk,skip:nSkip,fail:nFail}))}catch(error){}
    if(last)last.textContent=cancelled?"Stopped · "+nOk+" done":"Finished in "+Math.round((Date.now()-startedAt)/1000)+"s · "+nOk+" done"+(nSkip?" · "+nSkip+" skipped":"")+(nFail?" · "+nFail+" failed":"");
    cancelled=false;
    setBtn("⟳ Sync Now",false,nFail?"warn":"done");
    setTimeout(()=>{const button=$("syncAllBtn");if(button&&!running)button.dataset.mode=""},4000);
    const success=!cancelled&&nFail===0&&nSkip===0;
    const completedPanel=$("syncAll");
    if(completedPanel)completedPanel.classList.toggle("syncall-success-collapsed",success);
    renderSteps(states);
    return success;
  }

  const SCHEDULE_KEY="badoc_sync_all_schedule_v1";
  const SCHEDULE=[
    {id:"planning-0355",time:"03:55",label:"3:55 AM · Planning"},
    {id:"after-dispatch",time:"10:00",label:"10:00 AM · After Dispatch"},
    {id:"afternoon",time:"14:00",label:"2:00 PM · Additional sync"},
    {id:"eod",time:"21:00",label:"9:00 PM · EOD"},
    {id:"eod-backup",time:"21:30",label:"9:30 PM · EOD backup"}
  ];
  let scheduleProcessing=false,scheduleTimer=null;
  function manilaNow(){
    const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
    const v={};parts.forEach(p=>{v[p.type]=p.value});
    return {date:v.year+"-"+v.month+"-"+v.day,minute:Number(v.hour)*60+Number(v.minute)};
  }
  function readScheduleLog(){try{return JSON.parse(localStorage.getItem(SCHEDULE_KEY)||"{}")}catch(e){return {}}}
  function writeScheduleLog(log){try{localStorage.setItem(SCHEDULE_KEY,JSON.stringify(log))}catch(e){}}
  async function processSchedule(){
    if(scheduleProcessing||running)return;
    scheduleProcessing=true;
    try{
      const now=manilaNow(),log=readScheduleLog(),today=log[now.date]||(log[now.date]={});
      // If the dashboard opens late (or the bridge reconnects late), do not
      // replay every missed Sync Now slot in sequence. Keep only the latest
      // due slot for one catch-up run and record older due slots as superseded.
      const dueSlots=SCHEDULE.filter(slot=>{
        const [hour,minute]=slot.time.split(":").map(Number);
        return now.minute>=hour*60+minute&&!today[slot.id];
      });
      if(dueSlots.length>1){
        const latestDue=dueSlots[dueSlots.length-1];
        const skippedAt=Date.now();
        dueSlots.slice(0,-1).forEach(slot=>{
          today[slot.id]={
            attemptedAt:skippedAt,success:true,skipped:true,
            reason:"Superseded by later scheduled Sync Now run ("+latestDue.label+")"
          };
        });
        writeScheduleLog(log);
      }
      for(const slot of SCHEDULE){
        const parts=slot.time.split(":").map(Number),due=parts[0]*60+parts[1];
        if(now.minute<due||today[slot.id])continue;
        if(slot.id==="eod-backup"&&today.eod&&today.eod.success===true){
          today[slot.id]={attemptedAt:Date.now(),success:true,skipped:true,reason:"EOD already succeeded"};
          writeScheduleLog(log);continue;
        }
        if(!bridgeReady()){
          const last=$("syncAllLast");
          if(last)last.textContent="Scheduled sync due: "+slot.label+" · waiting for extension connection";
          break;
        }
        const last=$("syncAllLast");
        if(last)last.textContent="Starting scheduled sync: "+slot.label;
        const success=await run(slot.id);
        today[slot.id]={attemptedAt:Date.now(),success:!!success};
        writeScheduleLog(log);
        if(!success)break;
      }
    }finally{scheduleProcessing=false}
  }
  function startSchedule(){
    processSchedule();
    scheduleTimer=setInterval(processSchedule,30000);
    // The first Sync All check can run before the extension finishes its
    // startup handshake. Wake the due schedule as soon as the bridge reports
    // READY instead of leaving the status stale until the next 30-second poll.
    window.addEventListener("message",event=>{
      if(event.source!==window)return;
      const data=event.data||{};
      if(data.source!==(window.BADOC_SPX_BRIDGE_SOURCE||"BADOC_SPX_BRIDGE"))return;
      if(data.type==="BADOC_BRIDGE_READY"&&data.connected!==false&&bridgeReady()){
        setTimeout(()=>processSchedule(),0);
      }else if(data.type==="BADOC_BRIDGE_DISCONNECTED"&&!running){
        const last=$("syncAllLast");
        if(last)last.textContent="Extension disconnected · scheduled sync will resume when the bridge reconnects";
      }
    });
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)processSchedule()});
  }

  function init(){
    const button=$("syncAllBtn");if(!button||button.dataset.bound)return;
    button.dataset.bound="1";
    button.addEventListener("click",()=>run());
    button.title="Sync shared cloud data, Received / Transported / Transporting, Assigned Today (all delivery statuses), Incoming linehaul, and Pickup.";
    const last=$("syncAllLast");if(last)last.textContent=lastText();
    const stepsList=$("syncAllSteps");
    if(stepsList&&!stepsList.dataset.retryBound){
      stepsList.dataset.retryBound="1";
      stepsList.addEventListener("click",event=>{
        const target=event.target;
        const retryButton=target&&typeof target.closest==="function"?target.closest("button[data-retry-step]"):null;
        if(!retryButton)return;
        const index=Number(retryButton.getAttribute("data-retry-step"));
        if(Number.isInteger(index))retryFailedStep(index);
      });
    }
    startSchedule();
  }
  window.__badocSyncAll=run;
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
