(function(){
  async function probeFirebaseHttps(databaseUrl){
    const base=String(databaseUrl||"").replace(/\/+$/g,"");
    if(!/^https:\/\//i.test(base))throw Error("Firebase databaseURL must use HTTPS.");
    const endpoint=base+"/badoc/__connection_probe__.json?shallow=true&_="+Date.now();
    let response;
    try{
      response=await fetch(endpoint,{method:"GET",cache:"no-store",headers:{Accept:"application/json"}});
    }catch(error){
      const reason=String(error?.message||error||"Network request failed");
      throw Error("Firebase HTTPS probe failed before an HTTP response. "+reason+". Check DNS, firewall, proxy, browser privacy extensions, and Content Security Policy.");
    }
    const body=await response.text().catch(()=>"");
    if(response.status===401||response.status===403){
      throw Error("Firebase HTTPS endpoint is reachable (HTTP "+response.status+"), but the /badoc path denied the probe. Check Realtime Database rules.");
    }
    if(!response.ok){
      throw Error("Firebase HTTPS endpoint responded with HTTP "+response.status+". "+body.slice(0,240));
    }
    return "HTTPS endpoint reachable (HTTP "+response.status+")";
  }

  async function runCloudTest(){
    const btn=document.getElementById("cloudTestBtn"),out=document.getElementById("cloudTestResult");
    if(btn)btn.disabled=true;
    if(out)out.textContent="Testing…";
    try{
      const cfg=window.BADOC_SHARED_CONFIG||{};
      if(!window.BadocCloud)throw Error("Cloud library is not loaded");
      if(!cfg.url)throw Error("Cloud database URL is missing");
      if(!cfg.key)throw Error("Cloud key is missing");

      const c=window.BadocCloud.createClient(cfg.url,cfg.key,{
        auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
      });

      const httpsProbe=await probeFirebaseHttps(cfg.url);
      if(typeof window.BadocCloud.waitForConnection!=="function")throw Error(httpsProbe+"; Firebase SDK connection diagnostics are not available in this build. Refresh the dashboard and retry.");
      try{
        await window.BadocCloud.waitForConnection(15000);
      }catch(error){
        const diag=window.BadocCloud.getConnectionDiagnostics?.()||{};
        const sdk=Array.isArray(diag.sdkLogs)?diag.sdkLogs.slice(-8):[];
        const csp=Array.isArray(diag.cspBlocks)?diag.cspBlocks.slice(-8):[];
        const details=[
          "Transport: "+String(diag.transport||"unknown"),
          "Connection state: "+String(diag.connected),
          sdk.length?"Firebase SDK: "+sdk.join(" | "):"Firebase SDK: no matching transport log captured",
          csp.length?"Browser CSP: "+csp.join(" | "):"Browser CSP: no blocked request recorded"
        ];
        throw Error(httpsProbe+"; "+String(error?.message||error)+"; "+details.join("; "));
      }

      const sharedState=await c.from("badoc_shared_state").select("*").eq("id",1).maybeSingle();
      if(sharedState.error)throw Error("Shared state row read: "+(sharedState.error.message||sharedState.error));
      if(!sharedState.data)throw Error("Shared state row 1 is missing. The Firebase database is reachable, but the shared cloud state has not been initialized.");

      const bucket="exported-files";
      const listed=await c.storage.from(bucket).list("current",{limit:10});
      if(listed.error)throw Error("Bucket access: "+(listed.error.message||listed.error));

      const path="current/.cloud-connection-test.txt";
      const body=new Blob(["BADOC cloud connection test "+Date.now()],{type:"text/plain"});

      const up=await c.storage.from(bucket).upload(path,body,{
        contentType:"text/plain",upsert:true,cacheControl:"0"
      });
      if(up.error)throw Error("Upload permission: "+(up.error.message||up.error));

      const dl=await c.storage.from(bucket).download(path);
      if(dl.error)throw Error("Download permission: "+(dl.error.message||dl.error));

      const rm=await c.storage.from(bucket).remove([path]);
      if(rm.error)throw Error("Delete permission: "+(rm.error.message||rm.error));

      const ch=c.channel("badoc-cloud-test-"+Date.now());
      let rt="timeout";
      await new Promise(resolve=>{
        let done=false;
        const finish=v=>{if(done)return;done=true;rt=v;resolve()};
        const timer=setTimeout(()=>finish("timeout"),3500);
        ch.subscribe(s=>{
          if(s==="SUBSCRIBED"){clearTimeout(timer);finish("OK")}
          else if(s==="CHANNEL_ERROR"){clearTimeout(timer);finish("channel error")}
          else if(s==="TIMED_OUT"){clearTimeout(timer);finish("timeout")}
        });
      });
      try{await c.removeChannel(ch)}catch{}

      if(out)out.textContent="CONNECTED ✓  "+httpsProbe+"  Firebase SDK ✓  Shared state row ✓  Bucket ✓  Upload ✓  Download ✓  Delete ✓  Realtime: "+rt;
    }catch(e){
      console.error("Cloud test failed:",e);
      if(out)out.textContent="FAILED ✕  "+(e?.message||String(e));
    }finally{
      if(btn)btn.disabled=false;
    }
  }

  function bind(){
    document.getElementById("cloudTestBtn")?.addEventListener("click",runCloudTest);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",bind,{once:true});
  else bind();
})();
