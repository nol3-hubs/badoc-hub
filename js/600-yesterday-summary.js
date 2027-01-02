/* Popup with yesterday's EOD results, shown once per day on each device. */
(function(){
  'use strict';
  // Never show during the automatic save/clear run: it would block the buttons.
  if(window.__BADOC_GITHUB_AUTOMATION_HOLD_RESET===true)return;
  const KEY='badoc_yesterday_summary_seen';
  const day=offset=>new Date(Date.now()+8*3600e3-offset*86400e3).toISOString().slice(0,10);
  const seen=()=>{try{return localStorage.getItem(KEY)===day(0)}catch(e){return false}};
  const el=(tag,css,text)=>{const n=document.createElement(tag);n.style.cssText=css;if(text!==undefined)n.textContent=text;return n};
  const num=v=>v===undefined||v===null||v===''?'—':Number(v).toLocaleString();
  const pct=v=>{
    if(v===undefined||v===null||v==='')return '—';
    const raw=String(v).trim().replace(/%$/,'');
    const value=Number(raw);
    return Number.isFinite(value)?Number(value.toFixed(2))+'%':raw+'%';
  };

  function show(date,s){
    const m=s.metrics||{};
    const box=el('dialog','border:0;border-radius:16px;padding:20px;width:min(420px,90vw);max-height:85vh;overflow:auto;background:Canvas;color:CanvasText;color-scheme:light dark;box-shadow:0 20px 60px #0006;font:14px system-ui');
    box.appendChild(el('h2','margin:0 0 2px;font-size:18px','Yesterday’s results'));
    box.appendChild(el('div','opacity:.65;margin-bottom:12px',new Date(date+'T00:00:00+08:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'Asia/Manila'})));
    const grid=el('div','display:grid;grid-template-columns:1fr 1fr;gap:8px');
    [['Total volume',num(m.totalVolume)],['Delivered',num(m.delivered)],['On hold',num(m.onHold)],['Success rate',pct(m.successRate)],
     ['Delivery performance',pct(m.deliveryPerformance)]].forEach(([label,value])=>{
      const card=el('div','border:1px solid #8884;border-radius:10px;padding:8px');
      card.append(el('div','opacity:.65;font-size:12px',label),el('div','font-size:20px;font-weight:700',value));
      grid.appendChild(card);
    });
    box.appendChild(grid);
    const top=(Array.isArray(s.eodLeaderboard)?s.eodLeaderboard:[]).slice(0,3);
    if(top.length){
      box.appendChild(el('h3','margin:14px 0 6px;font-size:14px','Top riders'));
      top.forEach((r,i)=>box.appendChild(el('div','padding:3px 0',(i+1)+'. '+r.name+' — '+num(r.delivered)+'/'+num(r.scanned)+' ('+pct(r.successRate)+')')));
    }
    const close=el('button','margin-top:16px;width:100%;padding:10px;border:0;border-radius:10px;background:#1a73e8;color:#fff;font-weight:600;cursor:pointer','Close');
    close.onclick=()=>box.close();
    box.appendChild(close);
    box.addEventListener('close',()=>box.remove());
    document.body.appendChild(box);
    box.showModal();
    try{localStorage.setItem(KEY,day(0))}catch(e){}
  }

  // The cloud loads after the page does, so retry for about a minute.
  let tries=0;
  async function attempt(){
    if(seen())return;
    try{
      if(typeof window.__badocLoadDailyHistorySnapshot==='function'){
        const date=day(1),s=await window.__badocLoadDailyHistorySnapshot(date);
        if(s&&s.metrics){show(date,s);return}
      }
    }catch(e){console.warn('Yesterday summary not ready',e)}
    if(++tries<12)setTimeout(attempt,5000);
  }
  setTimeout(attempt,3000);
})();
