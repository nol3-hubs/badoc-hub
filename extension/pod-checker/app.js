(function(){
"use strict";
const chrome = window.podChrome || (window.chrome?.runtime?.sendMessage ? window.chrome : null);
if (!chrome) { console.error("Badoc Hub POD/POOH Checker bridge is unavailable."); return; }

const $ = id => document.getElementById(id);
let results = [];
let captures = [];
let assignedParcelsLoading = false;
let currentPage = 1;
const PAGE_SIZE = 100;
function parseOids() {
  return [...new Set($('oids').value.split(/[\s,;]+/).map(s=>s.trim()).filter(Boolean))];
}
function setStatus(text,type="") {$('status').textContent=text;$('status').className="status "+type;}
// The hosted dashboard uses a podChrome shim that intentionally exposes
// runtime.sendMessage but not runtime.onMessage. Listen for relayed progress
// through the host-page bridge, and retain the extension-page listener when available.
if (typeof chrome.runtime?.onMessage?.addListener === "function") {
  chrome.runtime.onMessage.addListener(message => {
    if (message?.target === "POD_CHECKER_ASSIGNED_PROGRESS" && assignedParcelsLoading && message.message) {
      setStatus(String(message.message));
    }
  });
}
window.addEventListener("message", event => {
  const data = event?.data;
  if (event.source === window &&
      data?.source === "BADOC_SPX_BRIDGE" &&
      data?.type === "BADOC_POD_CHECKER_ASSIGNED_PROGRESS" &&
      assignedParcelsLoading && data.message) {
    setStatus(String(data.message));
  }
});
async function getSpxTab() {
  const tabs = await chrome.tabs.query({url:"https://spx.shopee.ph/*"});
  const proofTabs = tabs.filter(t => /PROOF_OF_ONHOLD/i.test(String(t.url||"")) && /proof_of_onhold/i.test(String(t.url||"")));
  if (!proofTabs.length) throw new Error("SPX Proof of On Hold is not ready. Click Check OIDs to prepare it automatically.");
  return proofTabs.sort((a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0))[0];
}
let spxPreparePromise = null;
async function ensureSpxReady() {
  if (spxPreparePromise) return spxPreparePromise;
  spxPreparePromise = (async () => {
    const overlay = $("spxLoading");
    overlay?.classList.add("show");
    let timeoutId = null;
    try {
      const response = await Promise.race([
        chrome.runtime.sendMessage({
          target: "POD_CHECKER_BACKGROUND",
          action: "OPEN_SPX_PORTAL"
        }),
        new Promise((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error(
            "SPX did not become ready within 45 seconds. Check that you are signed in to SPX, then click Check OIDs again."
          )), 45000);
        })
      ]);
      if (!response?.ok) throw new Error(response?.error || "Chrome could not prepare the SPX Proof of On Hold page.");
      return response;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      overlay?.classList.remove("show");
      spxPreparePromise = null;
    }
  })();
  return spxPreparePromise;
}
async function pageCommand(command,data={}) {
  let tab = await getSpxTab().catch(() => null);
  if (!tab) {
    await ensureSpxReady();
    tab = await getSpxTab();
  }
  try {
    return await chrome.tabs.sendMessage(tab.id,{target:"pood-page-v20",command,data});
  } catch (error) {
    const message = String(error?.message || error || "");
    if (!/no tab with id|receiving end does not exist|could not establish connection|no response from the spx page|cannot connect to the spx tab/i.test(message)) throw error;
    // Recover once if SPX was closed or its content script was disconnected mid-run.
    await ensureSpxReady();
    tab = await getSpxTab();
    return await chrome.tabs.sendMessage(tab.id,{target:"pood-page-v20",command,data});
  }
}
function esc(x){return String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function isDelivered(r){return /delivered/i.test(String(r?.deliveryStatus||""));}
function displayResult(x){const r=(typeof x==="object"&&x!==null)?x:null;const v=String(r?r.checkResult:(x||"UNVERIFIED"));return r&&isDelivered(r)&&v==="UNVERIFIED"?"PENDING VALIDATION":v;}
function outcomeClass(x){
 const v=displayResult(x);
 if(v==="PASS")return "pass";
 if(v==="FAIL")return "fail";
 if(/^TIER [1-5]$/.test(v))return "tier tier"+v.slice(-1);
 return "pending";
}
function cleanEvidenceField(raw){
 let line=String(raw??"").trim();
 // Older saved results included list/sequence/OID/result prefixes and the
 // formula text. Keep only the actual evidence tags for display/export.
 if(line.includes(" — "))line=line.split(" — ").slice(1).join(" — ");
 line=line.replace(/;\s*rule\s*:[\s\S]*$/i,"").replace(/;\s*rule unavailable[\s\S]*$/i,"").replace(/;\s*SPX has not calculated this record[\s\S]*$/i,"");
 line=line.replace(/^.*?\b(Proof of Contact:)/i,"$1");
 return line.replace(/^\s*[;·,]\s*|\s*[;·,]\s*$/g,"").trim();
}


function podEvidenceFields(r){
 return (Array.isArray(r?.podFields)?r.podFields:[])
  .map(cleanEvidenceField)
  .map(x=>x.replace(/\bTier\s*:\s*\d+\s*[;·]\s*/i,"").replace(/\bTier\s*:\s*\d+\s*/i,""))
  .map(x=>x.replace(/\s*[;·]\s*[;·]\s*/g," · ").replace(/^\s*[;·]\s*|\s*[;·]\s*$/g,"").trim())
  .filter(Boolean);
}
async function restorePodPhotoRouteOnClose(expectedOid) {
  try{
    const tab=await getSpxTab();
    await chrome.tabs.sendMessage(tab.id,{
      target:"pood-page-v20",
      command:"RESTORE_POD_PHOTO_ROUTE",
      data:{oid:String(expectedOid||"")}
    });
  }catch(error){
    console.debug("POD photo route restore skipped:",error?.message||error);
  }
}

function ensurePodEvidenceUiStyles(){
 if(document.getElementById("badocPodEvidenceStyles"))return;
 const style=document.createElement("style");
 style.id="badocPodEvidenceStyles";
 style.textContent=`
 .pod-evidence-button{display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:6px!important;min-height:28px!important;padding:5px 10px!important;border:1px solid #d0d5dd!important;border-radius:7px!important;background:#e9edf3!important;color:#273444!important;font:700 12px/1.2 Arial,sans-serif!important;white-space:nowrap!important;cursor:pointer!important;text-decoration:none!important}
 .pod-evidence-button:hover{background:#dfe4ea!important}
 .pod-evidence-button [aria-hidden="true"]{font-size:14px!important;line-height:1!important}

 #badocPodEvidenceModal{position:fixed!important;inset:0!important;z-index:2147483000!important;display:none!important;align-items:center!important;justify-content:center!important;padding:16px!important;background:rgba(12,20,32,.58)!important}
 #badocPodEvidenceModal.open{display:flex!important}
 #badocPodEvidenceModal .pod-proof-card{display:flex;flex-direction:column;width:min(940px,100%);max-height:92vh;overflow:hidden;background:var(--card,#fff);color:var(--text,#202938);border:1px solid var(--line,#dfe4ea);border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.28)}
 #badocPodEvidenceModal .pod-proof-head{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid var(--line,#dfe4ea);font-size:16px;font-weight:800}
 #badocPodEvidenceModal .pod-proof-close{width:34px;height:34px;border:0;border-radius:8px;background:transparent;color:inherit;font-size:24px;cursor:pointer}
 #badocPodEvidenceModal .pod-proof-body{padding:16px 18px 20px;overflow:auto}
 #badocPodEvidenceModal .pod-proof-meta{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin-bottom:16px}
 #badocPodEvidenceModal .pod-proof-meta-item,#badocPodEvidenceModal .pod-proof-evidence-item{display:flex;flex-direction:column;gap:4px;min-width:0;padding:10px 12px;border:1px solid var(--line,#dfe4ea);border-radius:9px;background:var(--panel,#f7f9fc)}
 #badocPodEvidenceModal small{font-size:11px;color:var(--muted,#667085)}
 #badocPodEvidenceModal strong{font-size:13px;overflow-wrap:anywhere}
 #badocPodEvidenceModal .pod-proof-section{margin-top:14px}
 #badocPodEvidenceModal .pod-proof-section h4{margin:0 0 9px;font-size:13px;font-weight:800}
 #badocPodEvidenceModal #badocPodProofPhotoView{display:none!important}
 #badocPodEvidenceModal .pod-proof-thumbs{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-top:2px}
 #badocPodEvidenceModal .pod-proof-photo-actions{display:flex;justify-content:flex-end;margin-top:8px}
 #badocPodEvidenceModal #badocPodProofRetry{padding:8px 12px;border:1px solid var(--line,#dfe4ea);border-radius:8px;background:var(--panel,#f7f9fc);color:var(--text,#202938);font-weight:700;cursor:pointer}
 #badocPodEvidenceModal #badocPodProofRetry[hidden]{display:none!important}
 #badocPodEvidenceModal #badocPodProofRetry:disabled{opacity:.55;cursor:wait}
 #badocPodEvidenceModal .pod-proof-thumb{display:block;min-width:0;width:100%;height:220px;margin:0;padding:6px;border:1px solid var(--line,#dfe4ea);border-radius:9px;background:var(--panel,#f7f9fc);overflow:hidden;cursor:zoom-in}
 #badocPodEvidenceModal .pod-proof-thumb:focus-visible{outline:3px solid #2785ee;outline-offset:2px}
 #badocPodEvidenceModal .pod-proof-thumb img{display:block;width:100%;height:100%;object-fit:contain}

 #badocPodEvidenceModal .pod-oid-nav{position:fixed;top:50%;z-index:2147483200;display:flex;align-items:center;justify-content:center;width:62px;height:76px;transform:translateY(-50%);border:1px solid rgba(255,255,255,.72);border-radius:16px;background:rgba(27,40,58,.88);color:#fff;font-size:44px;line-height:1;box-shadow:0 8px 24px rgba(0,0,0,.24);cursor:pointer;user-select:none}
 #badocPodEvidenceModal .pod-oid-nav:hover:not(:disabled){background:#1769d2}
 #badocPodEvidenceModal .pod-oid-nav:disabled{opacity:.28;cursor:not-allowed}
 #badocPodEvidenceModal .pod-oid-nav-prev{left:clamp(12px,4vw,72px)}
 #badocPodEvidenceModal .pod-oid-nav-next{right:clamp(12px,4vw,72px)}
 #badocPodEvidenceModal.photo-viewer-open .pod-oid-nav{display:none!important}
 @media(max-width:760px){#badocPodEvidenceModal .pod-oid-nav{width:42px;height:54px;font-size:32px;border-radius:12px}#badocPodEvidenceModal .pod-oid-nav-prev{left:4px}#badocPodEvidenceModal .pod-oid-nav-next{right:4px}}

 @media(max-width:680px){#badocPodEvidenceModal .pod-proof-thumbs{grid-template-columns:repeat(2,minmax(0,1fr))}#badocPodEvidenceModal .pod-proof-thumb{height:180px}}

 #badocPodEvidenceModal .pod-proof-lightbox{display:none;position:fixed;inset:0;z-index:2147483300;align-items:center;justify-content:center;padding:54px 74px;background:rgba(4,9,18,.94)}
 #badocPodEvidenceModal .pod-proof-lightbox.open{display:flex}
 #badocPodEvidenceModal .pod-proof-lightbox-image{display:block;max-width:min(86vw,1200px);max-height:82vh;object-fit:contain;border-radius:8px;cursor:pointer}
 #badocPodEvidenceModal .pod-proof-lightbox-close,#badocPodEvidenceModal .pod-proof-lightbox-prev,#badocPodEvidenceModal .pod-proof-lightbox-next{position:absolute;display:flex;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.45);border-radius:50%;background:rgba(255,255,255,.12);color:#fff;cursor:pointer}
 #badocPodEvidenceModal .pod-proof-lightbox-close{top:20px;right:24px;width:42px;height:42px;font-size:28px}
 #badocPodEvidenceModal .pod-proof-lightbox-prev,#badocPodEvidenceModal .pod-proof-lightbox-next{top:50%;width:50px;height:50px;font-size:32px;transform:translateY(-50%)}
 #badocPodEvidenceModal .pod-proof-lightbox-prev{left:18px}
 #badocPodEvidenceModal .pod-proof-lightbox-next{right:18px}
 #badocPodEvidenceModal .pod-proof-lightbox-count{position:absolute;bottom:20px;left:50%;transform:translateX(-50%);color:#fff;font-size:13px;font-weight:700}
 @media(max-width:680px){#badocPodEvidenceModal .pod-proof-lightbox{padding:50px 54px}#badocPodEvidenceModal .pod-proof-lightbox-prev{left:8px}#badocPodEvidenceModal .pod-proof-lightbox-next{right:8px}}

 #badocPodEvidenceModal .pod-proof-no-photos{margin:0;padding:12px;border:1px dashed var(--line,#dfe4ea);border-radius:8px;color:var(--muted,#667085);font-size:13px}
 #badocPodEvidenceModal .pod-proof-evidence{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px}
 #badocPodEvidenceModal .pod-proof-evidence-item strong.yes{color:#16803c}
 #badocPodEvidenceModal .pod-proof-evidence-item strong.no{color:#c62828}
 @media(max-width:680px){#badocPodEvidenceModal .pod-proof-meta{grid-template-columns:repeat(2,minmax(0,1fr))}#badocPodEvidenceModal .pod-proof-body{padding:12px}}

 `;
 document.head.appendChild(style);
}

function safePodPhotoUrl(value){
 const raw=String(value??"").trim();if(!raw)return "";
 if(/^data:image\/(?:jpeg|png|webp|gif|avif);base64,/i.test(raw))return raw;
 try{const url=new URL(raw),host=url.hostname.toLowerCase();const trusted=host==="spx.shopee.ph"||host.endsWith(".shopee.ph")||host.endsWith(".susercontent.com")||host.endsWith(".shopeemobile.com");if(url.protocol!=="https:"||!trusted)return "";return url.href;}catch(_){return "";}
}
function ensurePodEvidenceModal(){
 ensurePodEvidenceUiStyles();
 let modal=document.getElementById("badocPodEvidenceModal");if(modal)return modal;
 modal=document.createElement("div");modal.id="badocPodEvidenceModal";modal.setAttribute("aria-hidden","true");
 modal.innerHTML='<section class="pod-proof-card" role="dialog" aria-modal="true" aria-labelledby="badocPodProofTitle"><header class="pod-proof-head"><strong id="badocPodProofTitle">POD Proof</strong><button type="button" class="pod-proof-close" data-pod-proof-close aria-label="Close">×</button></header><div class="pod-proof-body"><div class="pod-proof-meta" id="badocPodProofMeta"></div><section class="pod-proof-section"><h4>Proof Photos</h4><div id="badocPodProofPhotoView"></div><div class="pod-proof-thumbs" id="badocPodProofThumbs"></div><div class="pod-proof-photo-actions"><button type="button" id="badocPodProofRetry" hidden>Retry photo load</button></div></section><section class="pod-proof-section"><h4>Evidence Summary</h4><div class="pod-proof-evidence" id="badocPodProofEvidence"></div></section></div></section>';
 const previousOidButton=document.createElement("button");
 previousOidButton.type="button";previousOidButton.className="pod-oid-nav pod-oid-nav-prev";
 previousOidButton.textContent="‹";previousOidButton.title="Previous OID";previousOidButton.setAttribute("aria-label","Previous OID");
 previousOidButton.addEventListener("click",()=>navigatePodEvidence(-1));
 const nextOidButton=document.createElement("button");
 nextOidButton.type="button";nextOidButton.className="pod-oid-nav pod-oid-nav-next";
 nextOidButton.textContent="›";nextOidButton.title="Next OID";nextOidButton.setAttribute("aria-label","Next OID");
 nextOidButton.addEventListener("click",()=>navigatePodEvidence(1));
 modal.append(previousOidButton,nextOidButton);
 
 const box=document.createElement("div");box.className="pod-proof-lightbox";box.id="badocPodProofLightbox";box.setAttribute("role","dialog");box.setAttribute("aria-modal","true");box.setAttribute("aria-label","Proof photo viewer");
 box.innerHTML='<button type="button" class="pod-proof-lightbox-close" data-photo-close aria-label="Close photo viewer">×</button><button type="button" class="pod-proof-lightbox-prev" data-photo-prev aria-label="Previous photo">‹</button><img class="pod-proof-lightbox-image" id="badocPodProofLightboxImage" alt="Proof photo" title="Click to see next photo"><button type="button" class="pod-proof-lightbox-next" data-photo-next aria-label="Next photo">›</button><div class="pod-proof-lightbox-count" id="badocPodProofLightboxCount"></div>';
 modal.appendChild(box);
 const setOidNavVisible=visible=>{modal.querySelectorAll(".pod-oid-nav").forEach(button=>{if(visible){button.style.removeProperty("display");button.removeAttribute("aria-hidden");}else{button.style.setProperty("display","none","important");button.setAttribute("aria-hidden","true");}});};
 const close=()=>{box.classList.remove("open");modal.classList.remove("photo-viewer-open");setOidNavVisible(true);};
 modal.__closePodProofPhoto=close;
 const show=index=>{const photos=modal.__podProofPhotos||[];if(!photos.length)return;modal.__podProofPhotoIndex=(index+photos.length)%photos.length;const i=modal.__podProofPhotoIndex;const img=box.querySelector("#badocPodProofLightboxImage");img.src=photos[i];img.alt="SPX proof photo "+(i+1);box.querySelector("#badocPodProofLightboxCount").textContent=(i+1)+" / "+photos.length;box.classList.add("open");modal.classList.add("photo-viewer-open");setOidNavVisible(false);};
 modal.__showPodProofPhoto=show;
 box.querySelector("#badocPodProofLightboxImage").addEventListener("click",()=>show((modal.__podProofPhotoIndex||0)+1));
 box.addEventListener("click",event=>{if(event.target===box||event.target.closest?.("[data-photo-close]"))close();else if(event.target.closest?.("[data-photo-prev]"))show((modal.__podProofPhotoIndex||0)-1);else if(event.target.closest?.("[data-photo-next]"))show((modal.__podProofPhotoIndex||0)+1);});
 const closeEvidenceModal=()=>{
  if(!modal.classList.contains("open"))return;
  close();
  const closedOid=String(modal.dataset.currentOid||"");
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden","true");
  modal.dataset.currentOid="";
  restorePodPhotoRouteOnClose(closedOid).catch(()=>{});
 };
 modal.__closePodEvidence=closeEvidenceModal;
 modal.addEventListener("click",event=>{if(event.target===modal||event.target.closest?.("[data-pod-proof-close]"))closeEvidenceModal();});
 document.addEventListener("keydown",event=>{if(box.classList.contains("open")){if(event.key==="Escape"){event.preventDefault();close();}else if(event.key==="ArrowRight"){event.preventDefault();show((modal.__podProofPhotoIndex||0)+1);}else if(event.key==="ArrowLeft"){event.preventDefault();show((modal.__podProofPhotoIndex||0)-1);}return;}if(event.key==="Escape"&&modal.classList.contains("open")){event.preventDefault();closeEvidenceModal();}});
 modal.querySelector("#badocPodProofRetry")?.addEventListener("click",()=>modal.__retryPodProofPhotos?.());
 document.body.appendChild(modal);return modal;
}

function getPodOidNavigationRows(){
 const visible=filteredResults();
 return visible.length?visible:results;
}
function updatePodOidNavigation(modal,oid){
 const rows=getPodOidNavigationRows();
 const index=rows.findIndex(item=>String(item?.oid||"").trim().toUpperCase()===String(oid||"").trim().toUpperCase());
 const prev=modal.querySelector(".pod-oid-nav-prev"),next=modal.querySelector(".pod-oid-nav-next");
 if(prev)prev.disabled=index<=0;
 if(next)next.disabled=index<0||index>=rows.length-1;
 if(prev)prev.title=index>0?"Previous OID: "+String(rows[index-1].oid||""):"No previous OID";
 if(next)next.title=index>=0&&index<rows.length-1?"Next OID: "+String(rows[index+1].oid||""):"No next OID";
}
function navigatePodEvidence(direction){
 const modal=document.getElementById("badocPodEvidenceModal");
 if(!modal)return;
 const rows=getPodOidNavigationRows();
 const current=String(modal.dataset.currentOid||"").trim().toUpperCase();
 const index=rows.findIndex(item=>String(item?.oid||"").trim().toUpperCase()===current);
 const target=index>=0?rows[index+direction]:null;
 if(target?.oid)openPodEvidence(target.oid);
}

async function openPodEvidence(oid){
 const normalizedOid=String(oid??"").trim().toUpperCase();
 const record=results.find(item=>String(item?.oid??"").trim().toUpperCase()===normalizedOid)||{oid:String(oid??"").trim(),podFields:[],podPhotos:[],checkResult:"UNVERIFIED"};
 const modal=ensurePodEvidenceModal();
 modal.__closePodProofPhoto?.();
 modal.dataset.currentOid=normalizedOid;
 updatePodOidNavigation(modal,normalizedOid);
 const meta=modal.querySelector("#badocPodProofMeta"),photoView=modal.querySelector("#badocPodProofPhotoView"),thumbs=modal.querySelector("#badocPodProofThumbs"),evidence=modal.querySelector("#badocPodProofEvidence");
 const retryButton=modal.querySelector("#badocPodProofRetry");
 const photoCacheSource="spx-proof-photo-row-v2-oid-bound";
 let photos=record?.podPhotosSource===photoCacheSource?[...new Set((Array.isArray(record.podPhotos)?record.podPhotos:[]).map(safePodPhotoUrl).filter(Boolean))].slice(0,8):[];
 // Discard v1/unverified cached photos. They may have come from another visible SPX panel.
 if(record.podPhotosSource!==photoCacheSource){
  record.podPhotos=[];
  delete record.podPhotosSource;
 }
 const fieldLines=podEvidenceFields(record).flatMap(line=>String(line).split(/\s*[;·]\s*/)).filter(Boolean);
 modal.querySelector("#badocPodProofTitle").textContent="POD Proof · "+String(record.oid||"");
 const metaItems=[["OID",record.oid||"—"],["Driver",record.driverName||"Not identified"],["Result",displayResult(record)],["Status",isDelivered(record)?"Delivered":record.deliveryStatus||"Not identified"]];
 meta.innerHTML=metaItems.map(([label,value])=>'<div class="pod-proof-meta-item"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></div>').join("");
 const renderPhotos=emptyMessage=>{
  photoView.innerHTML="";
  modal.__podProofPhotos=photos.slice();
  thumbs.innerHTML=photos.length?photos.map((url,index)=>'<button type="button" class="pod-proof-thumb" data-pod-photo-index="'+index+'" title="Open proof photo '+(index+1)+'"><img src="'+esc(url)+'" alt="SPX proof photo '+(index+1)+'" loading="lazy"></button>').join(""):'<p class="pod-proof-no-photos">'+esc(emptyMessage||"No SPX proof photos are available for this OID.")+'</p>';
  thumbs.onclick=event=>{const button=event.target.closest?.("[data-pod-photo-index]");if(!button)return;const index=Number(button.dataset.podPhotoIndex);if(Number.isInteger(index))modal.__showPodProofPhoto?.(index);};
 };
 evidence.innerHTML=fieldLines.length?fieldLines.map(line=>{const match=line.match(/^\s*([^:]+):\s*(.*)$/);if(!match)return '<div class="pod-proof-evidence-item"><strong>'+esc(line)+'</strong></div>';const value=String(match[2]||"").trim(),tone=/^(yes|pass|passed|true)$/i.test(value)?"yes":/^(no|fail|failed|false)$/i.test(value)?"no":"";return '<div class="pod-proof-evidence-item"><small>'+esc(match[1])+'</small><strong class="'+tone+'">'+esc(value||"Unknown")+'</strong></div>';}).join(""):'<p class="pod-proof-no-photos">No SPX evidence summary was saved for this OID.</p>';
 modal.classList.add("open");
 modal.setAttribute("aria-hidden","false");
 modal.querySelector("[data-pod-proof-close]")?.focus({preventScroll:true});
 const loadPhotos=async()=>{
  if(modal.dataset.currentOid!==normalizedOid)return;
  retryButton.hidden=true;
  retryButton.disabled=true;
  retryButton.textContent="Loading…";
  renderPhotos("Loading photos for "+normalizedOid+" from SPX…");
  try{
   const spxTab=await getSpxTab();
   const response=await chrome.tabs.sendMessage(spxTab.id,{target:"pood-page-v20",command:"LOAD_POD_PHOTOS",data:{oid:normalizedOid}});
   if(modal.dataset.currentOid!==normalizedOid)return;
   if(!response?.ok)throw new Error(response?.error||"SPX could not load the proof-photo page.");
   const result=response.result||{};
   const matchedOid=String(result.matchedOid||"").trim().toUpperCase();
   if(matchedOid!==normalizedOid)throw new Error(result.message||"SPX did not confirm that these photos belong to "+normalizedOid+". No photos were displayed.");
   photos=[...new Set((Array.isArray(result.photos)?result.photos:[]).map(safePodPhotoUrl).filter(Boolean))].slice(0,8);
   if(photos.length){
    record.podPhotos=photos;
    record.podPhotosSource=photoCacheSource;
    try{await chrome.storage.local.set({podAppResults:results});}catch(storageError){console.warn("Could not save OID-matched SPX proof photos locally:",storageError);}
    renderPhotos("");
    retryButton.hidden=true;
   }else{
    record.podPhotos=[];
    delete record.podPhotosSource;
    renderPhotos(result.message||"SPX did not return proof photos for this OID.");
    retryButton.hidden=false;
   }
  }catch(error){
   if(modal.dataset.currentOid!==normalizedOid)return;
   renderPhotos("Could not load proof photos for "+normalizedOid+": "+String(error?.message||error));
   retryButton.hidden=false;
  }finally{
   if(modal.dataset.currentOid===normalizedOid){
    retryButton.disabled=false;
    retryButton.textContent="Retry photo load";
   }
  }
 };
 modal.__retryPodProofPhotos=loadPhotos;
 retryButton.hidden=photos.length>0;
 retryButton.disabled=false;
 retryButton.textContent="Retry photo load";
 if(photos.length)renderPhotos("");
 else await loadPhotos();
}
function evidenceHtml(record){
 const fields=podEvidenceFields(record);
 if(!fields.length&&!(Array.isArray(record.podPhotos)&&record.podPhotos.length))return isDelivered(record)?"PENDING":"Not identified";
 const oid=String(record.oid??"").trim();if(!oid)return "Not identified";
 return `<button type="button" class="pod-evidence-button" data-pod-evidence-oid="${esc(oid)}" aria-label="View POD proof for order ${esc(oid)}" title="View POD proof"><span aria-hidden="true">📷</span> Proof</button>`;
}
document.addEventListener("click",event=>{const button=event.target?.closest?.(".pod-evidence-button[data-pod-evidence-oid]");if(!button)return;event.preventDefault();const oid=String(button.dataset.podEvidenceOid||"").trim();if(oid)openPodEvidence(oid);},true);

function evidenceText(r){if(isDelivered(r)&&!(r.podFields||[]).length)return "PENDING";const lines=(r.podFields||[]).map(cleanEvidenceField).filter(Boolean);return lines.length?[...new Set(lines)].join("\n"):(isDelivered(r)?"PENDING":"Not identified");}
async function loadSaved() {
  const data=await chrome.storage.local.get(["podAppOids","podAppResults"]);
  if(data.podAppOids)$('oids').value=data.podAppOids;
  if(data.podAppResults){results=data.podAppResults;renderResults();}
}
async function saveOids(){await chrome.storage.local.set({podAppOids:$('oids').value});}
function renderCaptures(){
  $('captureStatus').textContent=captures.length?`${captures.length} matching request(s) observed in SPX.`:"No matching request captured. Arm capture, search one OID in SPX, then refresh.";
  $('captureList').innerHTML=captures.slice(0,30).map(c=>`<div class="capture-item"><b>${esc(c.method)} ${esc(c.path)}</b><br><span class="muted small">Request OID: ${esc((c.sourceOids||[]).join(", ")||"not visible in request")}<br>Response OID: ${esc((c.responseOids||[]).join(", ")||"not found")}<br>${c.hasOnHoldValidation?"Proof of On Hold response detected":"Other SPX response"}</span><br><span class="tag ${c.replayable&&c.hasOnHoldValidation?"pass":"warn"}">${c.replayable&&c.hasOnHoldValidation?"Reusable read-only template":esc(c.replayBlockReason||"Not reusable")}</span></div>`).join("");
}
function setFilterOptions(id, values, placeholder, current){
 const el=$(id); const options=[...new Set(values.map(v=>String(v||"Not identified").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 el.innerHTML=`<option value="ALL">${esc(placeholder)}</option>`+options.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join("");
 el.value=options.includes(current)?current:"ALL";
}
function resultEvidenceValues(r){return (r.podFields||[]).map(x=>String(x).match(/Proof of Contact:.*?(?=; rule:|; SPX has not calculated|$)/)?.[0]||"").filter(Boolean).join(" ");}
function filteredResults(){
 const resultFilter=$('filterResult')?.value||"ALL", tierFilter=$('filterTier')?.value||"ALL", statusFilter=$('filterStatus')?.value||"ALL", driverFilter=$('filterDriver')?.value||"ALL";
 return results.filter(r=>{
  const outcome=displayResult(r);
  if(resultFilter!=="ALL"&&outcome!==resultFilter)return false;
  if(tierFilter!=="ALL"&&outcome!==tierFilter)return false;
  if(statusFilter!=="ALL"&&String(isDelivered(r)?"Delivered":r.deliveryStatus||"Not identified")!==statusFilter)return false;
  if(driverFilter!=="ALL"&&String(r.driverName||"Not identified")!==driverFilter)return false;
  return true;
 });
}
function renderResults(){
  $('resultsCount').textContent=results.length?`(${results.length})`:"";
  $('countAll').textContent=results.length;
  $('countPass').textContent=results.filter(r=>r.checkResult==="PASS").length;
  $('countFail').textContent=results.filter(r=>displayResult(r)==="FAIL").length;
  for(let tier=1;tier<=5;tier++){
    const count=results.filter(r=>displayResult(r)===`TIER ${tier}`).length;
    $(`countTier${tier}`).textContent=count;
  }
  setFilterOptions("filterStatus",results.map(r=>r.deliveryStatus),"All statuses",$('filterStatus')?.value||"ALL");
  setFilterOptions("filterDriver",results.map(r=>r.driverName),"All drivers",$('filterDriver')?.value||"ALL");
  const shown=filteredResults();
  const totalPages=Math.max(1,Math.ceil(shown.length/PAGE_SIZE));
  currentPage=Math.min(Math.max(1,currentPage),totalPages);
  const start=(currentPage-1)*PAGE_SIZE;
  const pageRows=shown.slice(start,start+PAGE_SIZE);
  $('filterSummary').textContent=results.length?`Showing ${shown.length?start+1:0}–${Math.min(start+PAGE_SIZE,shown.length)} of ${shown.length} filtered results · Page ${currentPage} of ${totalPages}`:"";
  $('pageIndicator').textContent=`Page ${currentPage} / ${totalPages}`;
  $('prevPage').disabled=currentPage<=1;
  $('nextPage').disabled=currentPage>=totalPages;
  $('results').innerHTML=pageRows.length?pageRows.map(r=>`<tr>
   <td>${esc(r.oid)}</td>
   <td><span class="tag ${outcomeClass(r.checkResult)}">${displayResult(r)}</span></td>
   <td>${esc(isDelivered(r)?"Delivered":r.deliveryStatus||"Not identified")}</td>
   <td>${esc(r.driverName||"Not identified")}</td>
   <td>${evidenceHtml(r)}</td>
  </tr>`).join(""):'<tr><td colspan="5" class="muted">No matching results.</td></tr>';
}

function startAssignedParcelsExportOverPort(requestId) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve(result);
    };
    const timer = setTimeout(() => finish(new Error(
      "Assigned Parcels Today did not finish within 10 minutes. Check the SPX export task monitor and retry."
    )), 10 * 60 * 1000);
    const onMessage = event => {
      if (event.source !== window || event.data?.source !== "BADOC_SPX_BRIDGE") return;
      const data = event.data;
      if (String(data.requestId || "") !== requestId) return;
      if (data.type === "BADOC_POD_CHECKER_ASSIGNED_ACCEPTED") {
        setStatus(String(data.message || "SPX export accepted…"));
      } else if (data.type === "BADOC_POD_CHECKER_ASSIGNED_COMPLETE") {
        finish(null, data.result || null);
      } else if (data.type === "BADOC_POD_CHECKER_ASSIGNED_ERROR") {
        finish(new Error(String(data.message || "SPX could not load Assigned Parcels Today.")));
      }
    };
    window.addEventListener("message", onMessage);
    window.postMessage({
      source: "BADOC_PAGE",
      type: "BADOC_START_POD_CHECKER_ASSIGNED_TODAY",
      requestId
    }, "*");
  });
}

function startSpxOnHoldExportOverPort(requestId) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve(result);
    };
    const timer = setTimeout(() => finish(new Error(
      "OnHold export did not finish within 10 minutes. Check the SPX export task monitor and retry."
    )), 10 * 60 * 1000);
    const onMessage = event => {
      if (event.source !== window || event.data?.source !== "BADOC_SPX_BRIDGE") return;
      const data = event.data;
      if (String(data.requestId || "") !== requestId) return;
      if (data.type === "BADOC_POD_CHECKER_ONHOLD_ACCEPTED") {
        setStatus(String(data.message || "OnHold export accepted…"));
      } else if (data.type === "BADOC_POD_CHECKER_ONHOLD_COMPLETE") {
        finish(null, data.result || null);
      } else if (data.type === "BADOC_POD_CHECKER_ONHOLD_ERROR") {
        finish(new Error(String(data.message || "OnHold data could not be loaded.")));
      }
    };
    window.addEventListener("message", onMessage);
    window.postMessage({
      source: "BADOC_PAGE",
      type: "BADOC_START_POD_CHECKER_ONHOLD",
      requestId
    }, "*");
  });
}

async function refreshCaptures(){
 const r=await pageCommand("LIST");
 if(!r?.ok)throw new Error(r?.error||"Could not get captured requests.");
 captures=r.captures||[];renderCaptures();
}
$('onholdToday')?.addEventListener("click", async () => {
  const button = $("onholdToday");
  if (!button || button.disabled || assignedParcelsLoading) return;
  assignedParcelsLoading = true;
  button.disabled = true;
  const onHoldButton = $("spxOnhold");
  if (onHoldButton) onHoldButton.disabled = true;
  const originalLabel = button.textContent;
  button.textContent = "Loading Assigned Parcels…";
  setStatus("Getting Forward and Return Orders assigned today from SPX…");
  try {
    const requestId = "pod-checker-assigned-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
    const reply = window.podChrome
      ? await startAssignedParcelsExportOverPort(requestId)
      : await chrome.runtime.sendMessage({
          target: "POD_CHECKER_BACKGROUND",
          action: "EXPORT_ASSIGNED_PARCELS_TODAY"
        });
    if (!reply) throw new Error("The extension returned an empty Assigned Parcels Today result. Confirm Badoc Hub Extension v1.4.8 is connected, then reload the extension and refresh BADOC HUB.");
    if (reply.ok !== true) throw new Error(reply.error || "The extension returned an empty result for Assigned Parcels Today. Reload Badoc Hub Extension v1.4.8 and try again.");
    const exportFiles = Array.isArray(reply.downloadedData)
      ? reply.downloadedData.filter(source => source && typeof source === "object")
      : [];
    const oids = [...new Set((Array.isArray(reply.oids) ? reply.oids : [])
      .map(value => String(value || "").trim().toUpperCase()).filter(Boolean))];
    $("oids").value = oids.join("\n");
    saveOids().catch(error => console.warn("POD Checker could not save the assigned OID list:", error));
    const forwardCount = Number(reply.forwardOidCount || 0);
    const returnCount = Number(reply.returnOidCount || 0);
    const duplicateCount = Number(reply.duplicateCount || 0);
    const excludedStatusCounts = reply.excludedStatusCounts || {};
    const excludedDeliveringCount = Number(excludedStatusCounts.delivering || 0);
    const excludedDeliveredCount = Number(excludedStatusCounts.delivered || 0);
    const assignedTimeUsesSpXRequest = exportFiles.some(source =>
      source.assignedTimeFilterSource === "SPX export request"
    );
    const assignedTimeDisplay = assignedTimeUsesSpXRequest
      ? "Assigned Time today (applied by SPX where the CSV omits the field)"
      : "Assigned Time today (verified in CSV)";
    if (!oids.length) {
      setStatus(`No eligible Forward or Return parcels remained for ${reply.todayDate || "today"}. Excluded ${excludedDeliveringCount.toLocaleString()} Delivering and ${excludedDeliveredCount.toLocaleString()} Delivered parcel(s).`, "good");
    } else {
      // The dashboard deliberately receives OIDs and compact export metadata,
      // not the full CSV rows. OIDs are the only data required by this checker.
      setStatus(
        `Loaded ${oids.length.toLocaleString()} unique OID(s) for ${reply.todayDate}: ${forwardCount.toLocaleString()} Forward, ${returnCount.toLocaleString()} Return; ${duplicateCount.toLocaleString()} duplicate(s) removed. Filters: Created Date within the last 14 days, Current Station Badoc Hub, ${assignedTimeDisplay}, excluding Delivering and Delivered (${excludedDeliveringCount.toLocaleString()} Delivering and ${excludedDeliveredCount.toLocaleString()} Delivered removed). Click Check OIDs to validate them.`,
        "good"
      );
    }
  } catch (error) {
    setStatus(error?.message || String(error), "error");
  } finally {
    assignedParcelsLoading = false;
    button.disabled = false;
    button.textContent = originalLabel;
    if (onHoldButton) onHoldButton.disabled = false;
  }
});

$('spxOnhold')?.addEventListener("click", async () => {
  const button = $("spxOnhold");
  if (!button || button.disabled || assignedParcelsLoading) return;
  assignedParcelsLoading = true;
  button.disabled = true;
  const assignedButton = $("onholdToday");
  if (assignedButton) assignedButton.disabled = true;
  const originalLabel = button.textContent;
  button.textContent = "Loading OnHold…";
  setStatus("Getting current OnHold parcels from the SPX Forward Order export for Badoc Hub…");
  try {
    const requestId = "pod-checker-onhold-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
    const reply = window.podChrome
      ? await startSpxOnHoldExportOverPort(requestId)
      : await chrome.runtime.sendMessage({
          target: "POD_CHECKER_BACKGROUND",
          action: "EXPORT_ONHOLD_OIDS_FROM_SPX"
        });
    if (!reply) throw new Error("The extension returned an empty OnHold result. Reload the extension and refresh BADOC HUB.");
    if (reply.ok !== true) throw new Error(reply.error || "OnHold data could not be loaded.");
    const oids = [...new Set((Array.isArray(reply.oids) ? reply.oids : [])
      .map(value => String(value || "").trim().toUpperCase()).filter(Boolean))];
    $("oids").value = oids.join("\n");
    saveOids().catch(error => console.warn("POD Checker could not save the OnHold OID list:", error));
    if (!oids.length) {
      setStatus("SPX returned no current OnHold OIDs for Badoc Hub.", "good");
    } else {
      setStatus(
        "Loaded " + oids.length.toLocaleString() + " unique current OnHold OID(s) from the SPX Forward Order export for Badoc Hub; " +
        Number(reply.duplicateCount || 0).toLocaleString() +
        " duplicate(s) removed. No date restriction was applied. Click Check OIDs to validate them.",
        "good"
      );
    }
  } catch (error) {
    setStatus(error?.message || String(error), "error");
  } finally {
    assignedParcelsLoading = false;
    button.disabled = false;
    button.textContent = originalLabel;
    if (assignedButton) assignedButton.disabled = false;
  }
});

$('check').addEventListener("click",async()=>{
 const oids=parseOids();if(!oids.length){setStatus("Paste at least one OID first.","error");return;}
 const checkButton=$('check');
 if(checkButton.disabled)return;
 checkButton.disabled=true;
 results=[];renderResults();$('progressBar').style.width="0%";
 // Persist the pasted list as best effort only. Local-storage latency or a
 // reconnecting extension bridge must never prevent the actual OID check.
 saveOids().catch(error=>console.warn("POD Checker could not save the OID input yet:",error));
 try{
  setStatus(`Starting ${oids.length} OID check(s)…`);
  setStatus("Opening SPX in the background and checking that the Proof of On Hold page is ready…");
  await ensureSpxReady();
  const tab=await getSpxTab();
  setStatus(`Connected to SPX in the background. Checking ${oids.length} OID(s) through the read-only Proof of On Hold endpoint…`);
  // Process up to 10 OIDs concurrently. Each OID requires the validation
  // request plus recipient_info, so this balances speed and portal stability.
  const concurrency=Math.min(10,oids.length);
  let nextIndex=0,completed=0;
  results=new Array(oids.length);
  const worker=async()=>{
   while(true){
    const i=nextIndex++;
    if(i>=oids.length)return;
    const oid=oids[i];
    try{
     const response=await pageCommand("DIRECT_CHECK",{oid});
     if(!response?.ok)throw new Error(response?.error||"SPX did not return a result.");
     results[i]=response.result;
    }catch(e){
     results[i]={oid,httpStatus:"ERR",deliveryStatus:"Unable to verify",podResult:"Could not check",podFields:[],checkResult:"UNVERIFIED",checkReason:"The SPX validation request could not be completed.",endpoint:"/spx_delivery/admin/order_settings/epooh/validation_result",note:e.message};
    }
    completed++;
    $('progressBar').style.width=Math.round(completed/oids.length*100)+"%";
    setStatus(`Checked ${completed}/${oids.length} OIDs (${concurrency} concurrent)…`);
    // Batch UI updates to avoid slowing down large runs.
    if(completed%100===0||completed===oids.length)renderResults();
   }
  };
  await Promise.all(Array.from({length:concurrency},()=>worker()));
  renderResults();
  try{await chrome.storage.local.set({podAppResults:results});}catch(storageError){setStatus(`Checks finished, but the browser could not save all results locally (${storageError.message}). Keep this tab open while you retry.`, "error");}
  const pass=results.filter(r=>r.checkResult==="PASS").length;
  const fail=results.filter(r=>displayResult(r)==="FAIL").length;
  const tiers=results.filter(r=>/^TIER [1-5]$/.test(displayResult(r))).length;
  const pending=results.filter(r=>displayResult(r)==="PENDING VALIDATION").length;
  const skipped=results.filter(r=>displayResult(r)==="SKIPPED").length;
  setStatus(`Finished ${results.length} OID(s): ${pass} PASS, ${fail} FAIL, ${tiers} TIER result(s), ${pending} pending, ${skipped} skipped.`,"good");
 }catch(e){setStatus(e.message,"error");}
 finally{$('check').disabled=false;}
});
$('clearOids').addEventListener("click",()=>{$('oids').value="";saveOids().catch(error=>console.warn("POD Checker could not clear saved OIDs:",error));});
$('clearResults').addEventListener("click",async()=>{results=[];renderResults();await chrome.storage.local.remove("podAppResults");});
$('oids').addEventListener("input",()=>{saveOids().catch(error=>console.warn("POD Checker could not persist the OID input:",error));});
['filterResult','filterTier','filterStatus','filterDriver'].forEach(id=>$(id).addEventListener('change',()=>{currentPage=1;renderResults();}));
$('prevPage').addEventListener('click',()=>{if(currentPage>1){currentPage--;renderResults();}});
$('nextPage').addEventListener('click',()=>{const total=Math.max(1,Math.ceil(filteredResults().length/PAGE_SIZE));if(currentPage<total){currentPage++;renderResults();}});
$('resetFilters').addEventListener('click',()=>{['filterResult','filterTier','filterStatus','filterDriver'].forEach(id=>$(id).value='ALL');currentPage=1;renderResults();});

// Daily Ops Dashboard connection/import. Users explicitly select the intended
// open spreadsheet. Never guess based on whichever Google Sheets tab is active.
const DASHBOARD_STORAGE_KEY = "podDailyOpsDashboard";
const DAILY_OPS_TITLE_PREFIX = "[NOL3] Daily Ops Dashboard";
// Daily Ops Order IDs may use either the standard PH prefix or the SPEPH prefix.
// Keep the rest of the value strictly alphanumeric and require a minimum payload length.
const OID_CELL_RE = /^(?:PH|SPEPH)[A-Z0-9]{8,}$/i;
let dashboardCandidates = [];
function dashboardStatus(text, type="") {
  const el = $("dashboardStatus");
  if (el) { el.textContent = text; el.className = "status " + type; }
}
function isGoogleSheetsDocumentUrl(rawUrl) {
  try {
    const url = new URL(String(rawUrl || ""));
    const host = url.hostname.toLowerCase();
    const isSheetsHost = host === "docs.google.com" || host === "sheets.google.com";
    return url.protocol === "https:" && isSheetsHost && /\/spreadsheets(?:\/|$)/i.test(url.pathname);
  } catch (_) {
    return false;
  }
}
function parseSpreadsheetId(rawUrl) {
  try {
    const url = new URL(String(rawUrl || ""));
    const path = url.pathname;
    // Support the common Google account-scoped route (/spreadsheets/u/0/d/ID),
    // the standard route (/spreadsheets/d/ID), and Workspace-prefixed routes.
    const patterns = [
      /\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i,
      /\/a\/[^/]+\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i
    ];
    for (const pattern of patterns) {
      const match = path.match(pattern);
      if (match) return match[1];
    }
    return "";
  } catch (_) {
    return "";
  }
}
async function discoverWorksheetGidsFromOpenTab(tabId){
  // Enumerate the actual sheet tabs in the currently open Google Sheets page.
  // Do not rely on the active URL gid: that is why older builds only worked
  // when users had already selected the Inventory worksheet.
  if(!Number.isInteger(tabId) || !chrome.scripting?.executeScript) return {gids:[],error:"Chrome scripting permission is unavailable."};
  try{
    const injected=await chrome.scripting.executeScript({
      target:{tabId},
      world:"ISOLATED",
      func:async()=>{
        const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        const labelOf=el=>String(el.getAttribute('aria-label')||el.getAttribute('data-tooltip')||el.getAttribute('title')||el.innerText||el.textContent||"").replace(/\s+/g," ").trim();
        const getTabs=()=>{
          const selectors=['.docs-sheet-tab','[role="tab"]','[data-sheet-id]','[data-sheetid]'];
          const raw=selectors.flatMap(selector=>Array.from(document.querySelectorAll(selector)));
          const seen=new Set();
          const nodes=raw.filter(el=>{
            const target=el.closest('.docs-sheet-tab,[role="tab"]')||el;
            if(seen.has(target))return false;seen.add(target);
            const r=target.getBoundingClientRect();
            if(r.height<8)return false;
            const cls=String(target.className||"");
            const isSheetClass=/docs-sheet-tab/i.test(cls);
            // Google Sheets places worksheet tabs in a strip along the bottom.
            // This avoids confusing them with toolbar tabs or accessibility UI.
            const isBottomRole=target.getAttribute('role')==='tab' && r.top>window.innerHeight*0.55;
            const hasSheetId=target.hasAttribute('data-sheet-id')||target.hasAttribute('data-sheetid');
            if(!isSheetClass&&!isBottomRole&&!hasSheetId)return false;
            const label=labelOf(target);
            return !!label && label.length<100;
          });
          // A few Google Sheets builds expose the sheet tab as a button rather
          // than role=tab. Use only labeled controls in the bottom tab strip.
          if(nodes.length)return nodes;
          const fallback=Array.from(document.querySelectorAll('button,[role="button"],[aria-label]')).filter(el=>{
            const r=el.getBoundingClientRect();
            if(r.height<8 || r.top<window.innerHeight*0.68)return false;
            const label=labelOf(el);
            return !!label && label.length<70 && !/add sheet|all sheets|explore|keyboard|status|comments|share/i.test(label);
          });
          return fallback;
        };
        const gidFromUrl=()=>{
          const u=new URL(location.href);
          return u.hash.match(/(?:^|[&#])gid=(\d+)/)?.[1]||u.search.match(/[?&]gid=(\d+)/)?.[1]||"";
        };
        const directGid=el=>{
          const values=[el.getAttribute('data-sheet-id'),el.getAttribute('data-sheetid'),el.getAttribute('data-gid')];
          for(const v of values){if(v&&/^\d+$/.test(v))return v;}
          const html=String(el.outerHTML||"");
          const m=html.match(/(?:sheetId|sheet_id|gridId|data-sheet-id|data-sheetid|data-gid)["'\s:=]+(\d+)/i);
          return m?.[1]||"";
        };
        const beforeGid=gidFromUrl();
        const initialTabs=getTabs();
        if(!initialTabs.length)return {gids:beforeGid?[beforeGid]:[],labels:[],activeGid:beforeGid,method:"url-only",error:"Google Sheets worksheet tabs were not exposed in the page DOM."};
        const labels=initialTabs.map(labelOf);
        const direct=initialTabs.map(directGid);
        const inventoryIndex=labels.findIndex(label=>/\binventory\b/i.test(label));
        let activeIndex=initialTabs.findIndex(el=>el.getAttribute('aria-selected')==='true'||el.getAttribute('aria-pressed')==='true'||/selected|active/i.test(String(el.className||"")));
        if(activeIndex<0)activeIndex=initialTabs.findIndex(el=>el.getAttribute('tabindex')==='0');
        if(activeIndex<0 && beforeGid){
          const match=initialTabs.findIndex(el=>directGid(el)===beforeGid);
          if(match>=0)activeIndex=match;
        }
        const gids=new Set(direct.filter(Boolean));
        if(beforeGid)gids.add(beforeGid);
        let inventoryGid=inventoryIndex>=0?(direct[inventoryIndex]||""):"";
        // The Daily Ops layout uses an Inventory worksheet tab. Activate only
        // that tab first: clicking every worksheet serially made discovery slow
        // and was unnecessary when the target tab can be identified by name.
        // If no Inventory-named tab exists, retain the exhaustive fallback.
        const order=inventoryIndex>=0?[inventoryIndex]:initialTabs.map((_,i)=>i);
        for(const i of order){
          const current=getTabs();
          const el=current[i];
          if(!el)continue;
          const knownGid=directGid(el);
          if(knownGid)gids.add(knownGid);
          // The active tab's gid is already represented by the original URL.
          if(i===activeIndex) {
            if(i===inventoryIndex)inventoryGid=beforeGid||knownGid||inventoryGid;
            continue;
          }
          try{
            el.scrollIntoView({block:"nearest",inline:"nearest"});
            el.click();
          }catch(_){continue;}
          let gid="";
          for(let attempt=0;attempt<12;attempt++){
            await sleep(80);
            gid=gidFromUrl();
            if(gid && gid!==beforeGid)break;
          }
          if(!gid)gid=gidFromUrl();
          if(gid)gids.add(gid);
          const now=getTabs()[i];
          const attrGid=now?directGid(now):knownGid;
          if(attrGid)gids.add(attrGid);
          if(i===inventoryIndex)inventoryGid=gid||attrGid||inventoryGid;
        }
        // Restore the user's originally active worksheet before the extension
        // finishes scanning. Selection changes only the visible tab, not data.
        const restoreTabs=getTabs();
        let restore=activeIndex>=0?restoreTabs[activeIndex]:null;
        if(!restore && beforeGid)restore=restoreTabs.find(el=>directGid(el)===beforeGid)||null;
        if(restore){try{restore.click();await sleep(220);}catch(_){}}
        const restoredGid=gidFromUrl();
        return {gids:[...gids],labels,activeGid:beforeGid||restoredGid,inventoryGid,method:"tab-strip-scan",restored:!beforeGid||restoredGid===beforeGid};
      }
    });
    const result=injected?.[0]?.result;
    if(!result)return {gids:[],error:"The Google Sheets page did not return worksheet information."};
    return {gids:Array.isArray(result.gids)?result.gids.map(String).filter(Boolean):[],labels:result.labels||[],activeGid:String(result.activeGid||""),inventoryGid:String(result.inventoryGid||""),method:result.method||"",restored:result.restored!==false,error:result.error||""};
  }catch(error){
    return {gids:[],error:error?.message||String(error)};
  }
}
async function listOpenSpreadsheetTabs() {
  // Search all Chrome windows, but only consider the user's intended Daily Ops
  // Dashboard. Other open Google Sheets (personal sheets, scorecards, etc.) are
  // deliberately excluded before any authenticated reads are attempted.
  const allTabs = await chrome.tabs.query({});
  const googleSheetTabs = allTabs.filter(tab => isGoogleSheetsDocumentUrl(tab.url));
  const prefix = DAILY_OPS_TITLE_PREFIX.toLocaleLowerCase();
  const dailyOpsTabs = googleSheetTabs.filter(tab => {
    const title = String(tab.title || "").replace(/\s+-\s+Google Sheets$/i, "").trimStart();
    return title.toLocaleLowerCase().startsWith(prefix);
  });
  const byId = new Map();
  for (const tab of dailyOpsTabs) {
    const spreadsheetId = parseSpreadsheetId(tab.url);
    if (!spreadsheetId) continue;
    const old = byId.get(spreadsheetId);
    // Keep one descriptive instance for each matching dashboard spreadsheet.
    // The active or most recently accessed instance is preferred; selection
    // remains explicit so the extension never silently chooses a file.
    if (!old || tab.active || (tab.lastAccessed||0) > (old.lastAccessed||0)) byId.set(spreadsheetId, tab);
  }
  const result = [...byId.values()];
  result.googleSheetsTabCount = googleSheetTabs.length;
  result.dailyOpsTitleMatchCount = dailyOpsTabs.length;
  result.unparsedGoogleSheetsTabs = dailyOpsTabs.filter(tab => !parseSpreadsheetId(tab.url)).map(tab => ({title: tab.title || "Google Sheets", url: tab.url || ""}));
  result.ignoredGoogleSheetsTitles = googleSheetTabs.filter(tab => !dailyOpsTabs.includes(tab)).map(tab => tab.title || "Google Sheets");
  return result;
}
function parseCsv(text) {
  const rows=[]; let row=[], cell="", quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quoted){
      if(ch==='"' && text[i+1]==='"'){cell+='"';i++;}
      else if(ch==='"')quoted=false;
      else cell+=ch;
    } else if(ch==='"') quoted=true;
    else if(ch===','){row.push(cell);cell="";}
    else if(ch==='\n'){row.push(cell.replace(/\r$/,""));rows.push(row);row=[];cell="";}
    else cell+=ch;
  }
  if(cell.length||row.length){row.push(cell.replace(/\r$/,""));rows.push(row);}
  return rows;
}
function normalizeSheetText(v){return String(v??"").replace(/^\uFEFF/,"").replace(/\u00a0/g," ").toLowerCase().replace(/\s+/g," ").trim();}
function extractSheetIds(html, activeGid=""){
  const ids=new Set();
  const patterns=[
    /["']?sheetId["']?\s*[:=]\s*["']?(\d+)/gi,
    /["']?sheet_id["']?\s*[:=]\s*["']?(\d+)/gi,
    /["']?gridId["']?\s*[:=]\s*["']?(\d+)/gi,
    /data-sheet-id=["'](\d+)["']/gi,
    /[?#&]gid=(\d+)/gi,
    /gid%3D(\d+)/gi
  ];
  const source=String(html||"");
  for(const re of patterns){let m;while((m=re.exec(source))!==null)ids.add(String(m[1]));}
  if(activeGid)ids.add(String(activeGid));
  // The default first worksheet is commonly gid 0 and may not appear in links
  // when another worksheet is selected.
  ids.add("0");
  return [...ids];
}
function findInventoryHeader(rows){
  const headingIndex=rows.findIndex(row=>row.some(cell=>normalizeSheetText(cell).replace(/[^a-z0-9]/g,"").includes("lmhubinventory")));
  if(headingIndex<0)return null;
  const end=Math.min(rows.length,headingIndex+61);
  for(let r=headingIndex;r<end;r++){
    const col=rows[r].findIndex(cell=>{
      const n=normalizeSheetText(cell).replace(/[^a-z0-9]/g,"");
      return n==="orderid"||n==="oid";
    });
    if(col>=0)return {headingIndex,headerIndex:r,oidColumn:col};
  }
  return null;
}
async function fetchGoogleText(url){
  // Google Sheets often rejects cross-origin fetches from extension pages with
  // a generic TypeError: Failed to fetch. Route the authenticated request through
  // the MV3 service worker, which has explicit Google host permissions.
  let reply;
  try {
    reply = await chrome.runtime.sendMessage({
      target: "POD_CHECKER_BACKGROUND",
      action: "FETCH_GOOGLE_TEXT",
      url: String(url)
    });
  } catch (error) {
    throw new Error(`Could not contact the extension background worker: ${error?.message || error}. Reload POD/POOH Checker in chrome://extensions and try again.`);
  }
  if (!reply?.ok) throw new Error(reply?.error || "Google Sheets request failed.");
  const text = String(reply.text || "");
  if (/accounts\.google\.com\/.*ServiceLogin|Sign in to continue/i.test(text.slice(0,5000)))
    throw new Error("Google requires you to sign in again. Open your Daily Ops Dashboard, sign in, then reconnect it.");
  if (/^\s*<!doctype html/i.test(text) && /ServiceLogin|signin\/v2\/identifier/i.test(text.slice(0,12000)))
    throw new Error("Google redirected the request to its sign-in page. Sign in to the same Chrome profile that has your Daily Ops Dashboard open, then reconnect it.");
  return text;
}
async function fetchWorksheetCsv(spreadsheetId, gid){
  const safeId=encodeURIComponent(String(spreadsheetId));
  const safeGid=encodeURIComponent(String(gid));
  const exportUrl=`https://docs.google.com/spreadsheets/d/${safeId}/export?format=csv&gid=${safeGid}`;
  try {
    return await fetchGoogleText(exportUrl);
  } catch (exportError) {
    // Some Google Sheets sessions reject the /export endpoint for a worksheet
    // even though the sheet is readable. Try the authenticated Visualization CSV
    // endpoint as a second read-only path before treating the gid as invalid.
    const gvizUrl=`https://docs.google.com/spreadsheets/d/${safeId}/gviz/tq?tqx=out:csv&gid=${safeGid}`;
    try {
      const csv=await fetchGoogleText(gvizUrl);
      if (/^\s*<!doctype html/i.test(csv) || /google\.visualization\.Query\.setResponse/i.test(csv.slice(0,500))) {
        throw new Error("Google returned a non-CSV worksheet response.");
      }
      return csv;
    } catch (gvizError) {
      throw new Error(`Worksheet ${gid} could not be read. Export endpoint: ${exportError.message||exportError}. Alternate endpoint: ${gvizError.message||gvizError}.`);
    }
  }
}
async function inspectSpreadsheetForInventory(tab){
  const spreadsheetId=parseSpreadsheetId(tab.url);
  if(!spreadsheetId)return null;
  const base=`https://docs.google.com/spreadsheets/d/${spreadsheetId}`;
  const activeGid=(String(tab.url||"").match(/[?#&]gid=(\d+)/)||[])[1]||"";
  let html="",scanError="";
  // Fetch the workbook bootstrap HTML while reading the open tab's worksheet
  // strip. These independent operations can run at the same time.
  const [htmlResult,uiTabs]=await Promise.all([
    fetchGoogleText(`${base}/edit`).then(value=>({ok:true,value})).catch(error=>({ok:false,error})),
    discoverWorksheetGidsFromOpenTab(tab.id)
  ]);
  if(htmlResult.ok)html=htmlResult.value;
  else scanError=htmlResult.error?.message||String(htmlResult.error);
  const htmlGids=extractSheetIds(html,activeGid);
  const gids=uiTabs.gids.length
    ? [...new Set([...(uiTabs.inventoryGid?[uiTabs.inventoryGid]:[]),...uiTabs.gids,...htmlGids])]
    : htmlGids;
  if(uiTabs.error)scanError=scanError||uiTabs.error;

  const inventoryGids=[];
  let scanned=0;
  const tried=new Set();
  const readAndCheck=async gid=>{
    const key=String(gid);
    if(!key||tried.has(key))return false;
    tried.add(key);
    try{
      const csv=await fetchWorksheetCsv(spreadsheetId,key);
      scanned++;
      return !!findInventoryHeader(parseCsv(csv));
    }catch(error){
      scanError=scanError||error.message||String(error);
      return false;
    }
  };

  // Fast path: the user-facing worksheet tab is named Inventory. Read that
  // worksheet first and stop immediately when LM HUB INVENTORY + Order ID is
  // found. This turns the common case from N sequential exports into one.
  const preferredGid=String(uiTabs.inventoryGid||"");
  if(preferredGid && await readAndCheck(preferredGid))inventoryGids.push(preferredGid);

  // Fallback for dashboards whose target worksheet has a different tab name
  // or where the tab-strip didn't expose a GID. Use bounded concurrency rather
  // than serial network requests, and stop after the first confirmed match.
  if(!inventoryGids.length){
    const fallbackGids=[...new Set(gids.map(String).filter(Boolean))].filter(gid=>!tried.has(gid));
    let nextIndex=0;
    let matchedGid="";
    const worker=async()=>{
      while(!matchedGid){
        const index=nextIndex++;
        if(index>=fallbackGids.length)return;
        const gid=fallbackGids[index];
        const ok=await readAndCheck(gid);
        if(ok)matchedGid=gid;
      }
    };
    await Promise.all(Array.from({length:Math.min(4,fallbackGids.length)},()=>worker()));
    if(matchedGid)inventoryGids.push(matchedGid);
  }

  const cleanTitle=(tab.title||"Google Sheets document").replace(/\s+-\s+Google Sheets$/i,"").trim();
  return {
    spreadsheetId,
    tabId:tab.id,
    worksheetScanMethod:uiTabs.method||"html-metadata-fallback",
    worksheetLabels:uiTabs.labels||[],
    inventoryGid:String(inventoryGids[0]||uiTabs.inventoryGid||""),
    worksheetTabsRestored:uiTabs.restored!==false,
    url:String(tab.url||`${base}/edit`).split("#")[0],
    title:cleanTitle,
    inventoryGids,
    scanGids:gids,
    activeGid:String(activeGid||""),
    scannedWorksheetCount:scanned,
    verified:inventoryGids.length>0,
    scanError,
    windowId:tab.windowId,
    lastAccessed:tab.lastAccessed||0
  };
}

function showDashboardNotOpenPopup(){
  const modal=$("dashboardNotOpenModal");
  if(!modal)return;
  modal.hidden=false;
  $("closeDashboardNotOpenModal")?.focus();
}
function hideDashboardNotOpenPopup(){
  const modal=$("dashboardNotOpenModal");
  if(modal)modal.hidden=true;
  $("connectDashboard")?.focus();
}
function setDashboardFindingLoading(show,message=""){
  const overlay=$("dashboardFindingLoading");
  if(!overlay)return;
  const messageEl=$("dashboardFindingMessage");
  if(messageEl&&message)messageEl.textContent=message;
  overlay.classList.toggle("show",Boolean(show));
  overlay.setAttribute("aria-hidden",String(!show));
}
async function findDashboardCandidates(){
  const button=$("connectDashboard");
  const originalLabel=button.textContent;
  button.disabled=true;
  button.textContent="Finding Dashboard…";
  $("dashboardPicker").hidden=true;
  $("confirmDashboard").disabled=true;
  dashboardCandidates=[];
  setDashboardFindingLoading(true,"Searching all open Chrome windows for [NOL3] Daily Ops Dashboard…");
  try{
    // Allow the browser to paint the loading overlay before beginning tab and
    // worksheet discovery, which can involve several authenticated requests.
    await new Promise(resolve=>requestAnimationFrame(()=>resolve()));
    const tabs=await listOpenSpreadsheetTabs();
    if(!tabs.length){
      if(tabs.dailyOpsTitleMatchCount === 0 && tabs.googleSheetsTabCount > 0){
        const otherTitles=tabs.ignoredGoogleSheetsTitles?.slice(0,3).join("; ") || "";
        const message=`No open Google Sheets tab starts with \"${DAILY_OPS_TITLE_PREFIX}\". Open the correct Daily Ops Dashboard in Chrome, wait for it to load, then click Find Daily Ops Dashboard Sheet again.${otherTitles ? ` Other Google Sheets were ignored: ${otherTitles}` : ""}`;
        dashboardStatus(message,"error");
        showDashboardNotOpenPopup();
        return;
      }
      if(tabs.dailyOpsTitleMatchCount > 0 && tabs.unparsedGoogleSheetsTabs?.length){
        const details=tabs.unparsedGoogleSheetsTabs.slice(0,2).map(t=>`${t.title}: ${t.url}`).join("; ");
        dashboardStatus(`A matching Daily Ops Dashboard is open, but its spreadsheet ID could not be read. Reload that sheet in this same Chrome profile, wait until it finishes loading, then try again.${details ? ` Detected: ${details}` : ""}`,"error");
        return;
      }
      const message=`No Google Sheets dashboard tab starting with \"${DAILY_OPS_TITLE_PREFIX}\" was detected in this Chrome profile. Open your Daily Ops Dashboard in a regular Chrome tab, wait for it to load, then click Find Daily Ops Dashboard Sheet again.`;
      dashboardStatus(message,"error");
      showDashboardNotOpenPopup();
      return;
    }
    const errors=[];
    for(let i=0;i<tabs.length;i++){
      const tab=tabs[i];
      const scanMessage=`Scanning spreadsheet ${i+1} of ${tabs.length}: ${tab.title||"Google Sheets document"}. Checking the Inventory worksheet first…`;
      setDashboardFindingLoading(true,scanMessage);
      dashboardStatus(scanMessage);
      try{
        const candidate=await inspectSpreadsheetForInventory(tab);
        if(candidate)dashboardCandidates.push(candidate);
      }catch(error){errors.push(`${tab.title||"Spreadsheet"}: ${error.message}`);}
    }
    if(!dashboardCandidates.length){
      const detail=errors.length?` Details: ${errors.slice(0,2).join("; ")}`:"";
      throw new Error(`Chrome found ${tabs.length} open Google Sheets tab(s), but could not read their spreadsheet information. Confirm you are signed in and that the dashboard is open in this Chrome profile, then try again.${detail}`);
    }
    // Only offer spreadsheets in which the Daily Ops inventory section was
    // actually identified. This prevents an unrelated open Google Sheet from
    // being connected by mistake.
    const verifiedCandidates=dashboardCandidates.filter(candidate=>candidate.verified);
    if(!verifiedCandidates.length){
      if(dashboardCandidates.some(candidate=>candidate.scanError)){
        const detail=dashboardCandidates.map(candidate=>candidate.scanError).filter(Boolean).slice(0,2).join("; ");
        dashboardStatus(`Google Sheets are open, but the extension could not verify an LM HUB INVENTORY section with an Order ID column. Open the correct Daily Ops Dashboard, make sure it has finished loading, then try again.${detail?` Details: ${detail}`:""}`,"error");
      }else{
        const message="Daily Ops Dashboard was not found among the open Google Sheets. Open your own Daily Ops Dashboard in Chrome and wait for it to load, then click Find Daily Ops Dashboard Sheet again.";
        dashboardStatus(message,"error");
        showDashboardNotOpenPopup();
      }
      return;
    }
    dashboardCandidates=verifiedCandidates;
    const select=$("dashboardCandidate");
    select.innerHTML="";
    dashboardCandidates.forEach((candidate,index)=>{
      const option=document.createElement("option");
      option.value=String(index);
      const state="✓ LM HUB INVENTORY found";
      option.textContent=`${candidate.title} — ID …${candidate.spreadsheetId.slice(-7)} · ${state} · Window ${candidate.windowId}`;
      select.appendChild(option);
    });
    $("dashboardPicker").hidden=false;
    $("confirmDashboard").disabled=false;
    const verified=dashboardCandidates.filter(c=>c.verified).length;
    dashboardStatus(`${dashboardCandidates.length} matching Daily Ops Dashboard spreadsheet(s) found. Select your own dashboard by title and partial ID, then connect it.` ,"good");
  }catch(error){dashboardStatus(error.message||String(error),"error");}
  finally{
    setDashboardFindingLoading(false);
    button.disabled=false;
    button.textContent=originalLabel;
  }
}
async function confirmDashboardConnection(){
  const button=$("confirmDashboard");button.disabled=true;
  try{
    const index=Number($("dashboardCandidate").value);
    const candidate=dashboardCandidates[index];
    if(!candidate)throw new Error("Select a dashboard from the list first.");
    const connection={...candidate,explicitlySelected:true,connectedAt:Date.now()};
    await chrome.storage.local.set({[DASHBOARD_STORAGE_KEY]:connection});
    $("importInventory").disabled=false;
    $("disconnectDashboard").disabled=false;
    $("dashboardPicker").hidden=true;
    dashboardStatus(`Connected to: ${connection.title} (spreadsheet ID …${connection.spreadsheetId.slice(-7)}). Import will use this exact spreadsheet, not another open Google Sheet.` ,"good");
  }catch(error){dashboardStatus(error.message||String(error),"error");}
  finally{button.disabled=false;}
}
async function importInventory(){
  const button=$("importInventory");button.disabled=true;
  try{
    const saved=(await chrome.storage.local.get(DASHBOARD_STORAGE_KEY))[DASHBOARD_STORAGE_KEY];
    if(!saved?.spreadsheetId || saved.explicitlySelected!==true)throw new Error("The previous dashboard connection was automatically selected and may be incorrect. Disconnect it, open your own Daily Ops Dashboard, then use Find Open Dashboards and connect the correct file.");
    dashboardStatus(`Reading LM HUB INVENTORY from ${saved.title||"the connected dashboard"}…`);
    const base=`https://docs.google.com/spreadsheets/d/${saved.spreadsheetId}`;
    // If the selected dashboard was verified during connection, use ONLY the
    // worksheet IDs that actually contained LM HUB INVENTORY. This avoids HTTP
    // 400 errors caused by unrelated numeric IDs in Google's page bootstrap.
    let gids=Array.isArray(saved.inventoryGids)?saved.inventoryGids.map(String).filter(Boolean):[];
    let metadataError="";
    if(!gids.length){
      let freshGids=[];
      try{
        const html=await fetchGoogleText(`${base}/edit`);
        freshGids=extractSheetIds(html,saved.activeGid||"");
      }catch(error){metadataError=error.message||String(error);}
      gids=[...new Set([String(saved.activeGid||""),...freshGids,...(saved.scanGids||[]).map(String),"0"].filter(Boolean))];
    }
    let found=[];let scanned=0;let foundSheet=false;const worksheetErrors=[];
    for(const gid of gids){
      let csv;
      try{
        csv=await fetchWorksheetCsv(saved.spreadsheetId,gid);
      }catch(error){
        worksheetErrors.push(`gid ${gid}: ${error.message||String(error)}`);
        continue;
      }
      const rows=parseCsv(csv);scanned++;
      const header=findInventoryHeader(rows);
      if(!header)continue;
      foundSheet=true;
      for(let r=header.headerIndex+1;r<rows.length;r++){
        const value=String(rows[r][header.oidColumn]||"").trim().replace(/^['"]|['"]$/g,"");
        if(OID_CELL_RE.test(value))found.push(value.toUpperCase());
      }
    }
    if(!foundSheet){
      const details=worksheetErrors.length?` First read error: ${worksheetErrors[0]}`:"";
      const metadata=metadataError?` Workbook metadata could not be refreshed: ${metadataError}.`:"";
      throw new Error(`Could not find LM HUB INVENTORY with an Order ID column in the selected spreadsheet (${saved.title}). The importer now scans the worksheet IDs discovered from the spreadsheet tab strip, regardless of the active tab. Reconnect while the dashboard is open so it can refresh its worksheet list.${metadata}${details}`);
    }
    const unique=[...new Set(found)];
    if(!unique.length)throw new Error("Found LM HUB INVENTORY and its Order ID column in the connected dashboard, but no valid OIDs were present.");
    const existing=parseOids();const merged=[...new Set([...existing,...unique])];
    $("oids").value=merged.join("\n");await saveOids();
    dashboardStatus(`Imported ${unique.length.toLocaleString()} unique OID(s) from ${saved.title}. ${Math.max(0,merged.length-existing.length).toLocaleString()} new OID(s) added to the paste box. Scanned ${scanned} worksheet tab(s).${worksheetErrors.length?` Skipped ${worksheetErrors.length} unreadable worksheet ID(s).`:""}`,"good");
    setStatus(`Imported ${unique.length.toLocaleString()} unique OID(s) from your Daily Ops Dashboard. Click Check OIDs when ready.`,"good");
  }catch(error){
    const message=error.message||String(error);
    dashboardStatus(message,"error");
    if(/Google returned HTTP 401|HTTP 403|Sign in|permission|Failed to fetch/i.test(message))dashboardStatus(`${message} Open the dashboard in Chrome, confirm you are signed in and have access, then click Find Open Dashboards again.`,"error");
  }finally{button.disabled=false;}
}
async function loadDashboardConnection(){
  const saved=(await chrome.storage.local.get(DASHBOARD_STORAGE_KEY))[DASHBOARD_STORAGE_KEY];
  if(saved?.spreadsheetId && saved.explicitlySelected===true){
    $("importInventory").disabled=false;
    $("disconnectDashboard").disabled=false;
    dashboardStatus(`Connected to: ${saved.title||"Daily Ops Dashboard"} (spreadsheet ID …${saved.spreadsheetId.slice(-7)}). If this is the wrong file, click Disconnect Dashboard, then Find Open Dashboards and select the correct one.`,"good");
  } else if(saved?.spreadsheetId){
    // v1.5.34 selected an open Sheet automatically. Clear that potentially
    // incorrect connection and require a deliberate user selection in v1.5.35.
    await chrome.storage.local.remove(DASHBOARD_STORAGE_KEY);
    $("importInventory").disabled=true;
    $("disconnectDashboard").disabled=true;
    dashboardStatus("Previous automatic dashboard connection cleared because it may have selected the wrong spreadsheet. Open your own Daily Ops Dashboard, then click Find Open Dashboards and select it explicitly.","error");
  }
}
$("closeDashboardNotOpenModal")?.addEventListener("click",hideDashboardNotOpenPopup);
$("dashboardNotOpenModal")?.addEventListener("click",event=>{if(event.target?.id==="dashboardNotOpenModal")hideDashboardNotOpenPopup();});
document.addEventListener("keydown",event=>{if(event.key==="Escape" && $("dashboardNotOpenModal") && !$("dashboardNotOpenModal").hidden)hideDashboardNotOpenPopup();});
$("connectDashboard")?.addEventListener("click",findDashboardCandidates);
$("confirmDashboard")?.addEventListener("click",confirmDashboardConnection);
$("importInventory")?.addEventListener("click",importInventory);
$("disconnectDashboard")?.addEventListener("click",async()=>{
  await chrome.storage.local.remove(DASHBOARD_STORAGE_KEY);
  $("importInventory").disabled=true;$("disconnectDashboard").disabled=true;
  $("dashboardPicker").hidden=true;
  dashboardCandidates=[];
  dashboardStatus("Dashboard disconnected. Open your own Daily Ops Dashboard, then click Find Open Dashboards.");
});

loadSaved().catch(error=>setStatus(`Extension connection required: ${error?.message||String(error)}`,"error"));
/* Daily Ops Dashboard connection UI removed from the POD/POOH menu. */


})();
