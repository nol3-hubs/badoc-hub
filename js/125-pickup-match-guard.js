/* Isolated Pickup order/task association guard.
   This module intentionally runs after 120-app-core and does not modify its
   shared rendering logic. It rebuilds only the Pickup table from the saved
   SPX exports, requiring a unique order/task association. */
(function(){
  "use strict";
  if(window.__badocPickupMatchGuardLoaded)return;
  window.__badocPickupMatchGuardLoaded=true;

  const ORDER_KEY="badoc_first_mile_orders_csv_local_v1";
  const TASK_KEY="badoc_first_mile_tasks_csv_local_v1";
  const norm=value=>String(value??"").normalize("NFKC").trim().toLowerCase().replace(/[^a-z0-9]/g,"");
  const esc=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const aliases={
    orderId:["Order Number","Order No","Order ID","order_id","order_number","tracking_number"],
    taskNumber:["Pickup Task Number","Pickup TaskNumber","Task Number","Pickup Task No","Task ID","task_id","task_number"],
    pointId:["Pickup Point ID","Pickup Point Id","Pickup Point Code","Point ID","pickup_point_id","service_point_id"],
    orderStatus:["Status(pickup order)","Status (pickup order)","Pickup Order Status","Pickup Status","Order Status","Status"],
    taskStatus:["Status","Task Status","Pickup Task Status","status_name"],
    eta:["ETA","Estimated Time of Arrival","Estimated Arrival Time","Pickup ETA"],
    assignedTime:["Assigned Time","Pickup Assigned Time","Assigned At","assigned_time"],
    createTime:["Create Time","Task Create Time","Created Time","create_time","ctime"],
    stationId:["Station ID","Station Id","Current Station ID","station_id"],
    stationName:["Station Name","Current Station Name","station_name"],
    sellerName:["Seller Name","Seller Display Name","Seller Nickname","Shop Name","Shop Display Name","Merchant Name","Store Name"],
    sellerTown:["Seller Town","Seller City","Seller Municipality","Seller Address Town","Town Name","Town","City"],
    pickupName:["Pickup Point Name","To Pickup Point Name","From Pickup Point Name","Service Point Name"],
    driver:["Driver Name","Pickup Driver","Assigned Rider","Rider Name","driver_name"],
    pickupType:["Task Type","Pickup Type","Type","task_type","pickup_type"]
  };
  function val(row,names){
    if(!row||typeof row!=="object")return "";
    const keys=Object.keys(row),map=new Map(keys.map(key=>[norm(key),key]));
    for(const name of names||[]){
      const key=map.get(norm(name));
      if(key!==undefined&&String(row[key]??"").trim()!=="")return String(row[key]).trim();
    }
    return "";
  }
  function pointId(row){
    for(const [key,value] of Object.entries(row||{})){
      const k=norm(key),v=String(value??"").trim();
      if(/pickuppoint|servicepoint/.test(k)&&!/name|seller|shop/.test(k)&&/^PUP[0-9A-Z]+$/i.test(v))return v;
    }
    return val(row,aliases.pointId);
  }
  function usableTaskNumber(value){
    const key=norm(value);
    return !!key&&!["/","na","none","null","undefined","notavailable","admin","system","unknown","unassigned","0"].includes(key);
  }
  function parseDay(value){
    const raw=String(value??"").trim();
    if(!raw)return "";
    const m=raw.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
    if(m)return m[1]+"-"+String(m[2]).padStart(2,"0")+"-"+String(m[3]).padStart(2,"0");
    const d=new Date(raw);
    return Number.isNaN(d.getTime())?"":new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
  }
  function timeMs(value){
    const raw=String(value??"").trim();
    if(!raw)return NaN;
    const m=raw.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if(m)return Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3]),Number(m[4]),Number(m[5]),Number(m[6]||0));
    const parsed=Date.parse(raw);
    return Number.isFinite(parsed)?parsed:NaN;
  }
  function todayManila(){
    return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  }
  function readRows(key){
    const record=JSON.parse(localStorage.getItem(key)||"null");
    if(!record||!record.csvText||typeof window.__badocParseCSV!=="function")return [];
    return window.__badocParseCSV(record.csvText);
  }
  function taskIsBadoc(task){
    const id=val(task,aliases.stationId);
    if(id)return id==="3061";
    const name=val(task,aliases.stationName);
    return !name||norm(name)==="badochub";
  }
  function orderStatus(row){
    const raw=val(row,aliases.orderStatus);
    const key=norm(raw);
    if(key==="pickedup"||key==="pickupdone"||key==="collected")return "Picked Up";
    if(key==="pickupnoorder"||key==="onhold")return "OnHold";
    if(key==="canceled"||key==="cancelled"||key==="disabled")return "Cancelled";
    return raw||"Unknown";
  }
  function taskStatus(row){
    const raw=val(row,aliases.taskStatus);
    const key=norm(raw);
    if(key==="accepted")return "Assigned";
    if(key==="pickupnoorder"||key==="onhold")return "OnHold";
    if(key==="disabled")return "Hidden Disabled";
    if(key==="canceled"||key==="cancelled")return "Cancelled";
    return raw||"Unassigned";
  }
  function statusTone(label){
    const key=norm(label);
    if(key==="assigned")return "assigned";
    if(key==="inbounded")return "inbounded";
    if(key==="done"||key==="pickedup"||key==="pickupdone")return "done";
    if(key==="onhold"||key==="pickupnoorder"||key==="ambiguoustaskmatch")return "onhold";
    if(key==="cancelled"||key==="canceled"||key==="hiddendisabled"||key==="cancelledafterassigned")return "cancelled";
    if(key==="unassigned")return "unassigned";
    return "other";
  }
  function canceledOrder(row){
    const key=norm(val(row,aliases.orderStatus));
    return ["canceled","cancelled","disabled"].includes(key)||key.startsWith("canceled")||key.startsWith("cancelled");
  }
  function makeCell(value,title){
    const td=document.createElement("td");
    td.textContent=value||"—";
    if(title||value)td.title=title||value||"";
    return td;
  }
  function statusCell(label){
    const td=document.createElement("td");
    td.title=label;
    const pill=document.createElement("span");
    pill.className="fm-task-pill fm-task-"+statusTone(label);
    pill.textContent=label||"Unknown";
    td.appendChild(pill);
    return td;
  }
  function riderCell(name){
    const td=document.createElement("td");
    td.className="fm-assigned-rider-cell";
    td.title=name||"Unassigned";
    if(!name){
      const pill=document.createElement("span");
      pill.className="fm-task-pill fm-task-unassigned";
      pill.textContent="Unassigned";
      td.appendChild(pill);
    }else td.textContent=name;
    return td;
  }
  function orderLinkCell(orderId){
    const td=document.createElement("td");
    const href="https://spx.shopee.ph/#/orderDetail/"+encodeURIComponent(orderId)+"/pickup_info";
    const link=document.createElement("a");
    link.className="fm-order-link";
    link.href=href;
    link.target="_blank";
    link.rel="noopener noreferrer";
    link.title="Open Order "+orderId+" in SPX";
    link.textContent=orderId;
    td.appendChild(link);
    return td;
  }
  function proofCell(orderId){
    const td=document.createElement("td");
    td.className="fm-pickup-info-cell";
    if(!orderId){td.textContent="—";return td;}
    const button=document.createElement("button");
    button.className="fm-pickup-info-btn";
    button.type="button";
    button.dataset.orderId=orderId;
    button.setAttribute("aria-label","View proof photos for order "+orderId);
    button.title="View uploaded pickup proof photos";
    button.textContent="📷 Proof";
    td.appendChild(button);
    return td;
  }
  function buildView(){
    const today=todayManila();
    const allOrders=readRows(ORDER_KEY);
    const allTasks=readRows(TASK_KEY).filter(taskIsBadoc);
    const orders=allOrders.filter(row=>parseDay(val(row,aliases.eta))===today&&!canceledOrder(row));
    const todayTasks=allTasks.filter(row=>parseDay(val(row,aliases.createTime))===today);

    const byTaskNumber=new Map(),byPoint=new Map();
    allTasks.forEach(task=>{
      const number=norm(val(task,aliases.taskNumber));
      if(usableTaskNumber(number)){
        if(!byTaskNumber.has(number))byTaskNumber.set(number,[]);
        byTaskNumber.get(number).push(task);
      }
      const point=norm(pointId(task));
      if(point){
        if(!byPoint.has(point))byPoint.set(point,[]);
        byPoint.get(point).push(task);
      }
    });

    const potential=orders.map(order=>{
      const number=val(order,aliases.taskNumber);
      const point=norm(pointId(order));
      const assigned=timeMs(val(order,aliases.assignedTime));
      let candidates=[];
      if(usableTaskNumber(number)){
        candidates=(byTaskNumber.get(norm(number))||[]).filter(task=>point&&norm(pointId(task))===point);
        if(candidates.length>1&&Number.isFinite(assigned)){
          const close=candidates.filter(task=>{
            const created=timeMs(val(task,aliases.createTime));
            return Number.isFinite(created)&&Math.abs(created-assigned)<=2000;
          });
          if(close.length)candidates=close;
        }
      }else if(point&&Number.isFinite(assigned)){
        candidates=(byPoint.get(point)||[]).filter(task=>{
          const created=timeMs(val(task,aliases.createTime));
          return Number.isFinite(created)&&Math.abs(created-assigned)<=2000;
        });
      }
      return {order,candidates};
    });
    const useCount=new Map();
    potential.forEach(item=>{
      if(item.candidates.length===1){
        const task=item.candidates[0];
        useCount.set(task,(useCount.get(task)||0)+1);
      }
    });
    const matchedTasks=new Set();
    const groups=potential.map(item=>{
      const task=item.candidates.length===1&&useCount.get(item.candidates[0])===1?item.candidates[0]:null;
      if(task)matchedTasks.add(task);
      return {kind:"order",order:item.order,task,status:task?taskStatus(task):orderStatus(item.order)};
    });
    todayTasks.forEach(task=>{
      if(!matchedTasks.has(task))groups.push({kind:"task",task,status:taskStatus(task)});
    });

    const onhold=groups.filter(g=>norm(g.status)==="onhold").length;
    const cancelled=groups.filter(g=>["cancelled","canceled","hiddendisabled","cancelledafterassigned"].includes(norm(g.status))).length;
    const inbounded=groups.filter(g=>norm(g.status)==="inbounded").length;
    const eligible=Math.max(0,groups.length-onhold-cancelled);
    const pending=Math.max(0,eligible-inbounded);
    return {allOrders,orders,todayTasks,groups,onhold,cancelled,inbounded,eligible,pending};
  }
  function updateSummary(view){
    const assignedTasks=view.todayTasks.filter(task=>["accepted","assigned"].includes(norm(val(task,aliases.taskStatus)))).length;
    const stats=[
      [view.allOrders.length,"Pickup Orders export"],
      [view.orders.length,"Orders ETA today"],
      [view.todayTasks.length,"Tasks created today"],
      [view.groups.filter(g=>g.kind==="task").length,"Standalone Tasks"],
      [assignedTasks,"Assigned Tasks"],
      [view.inbounded,"Inbounded"],
      [view.onhold,"OnHold"],
      [view.cancelled,"Cancelled"]
    ];
    const statsEl=document.getElementById("firstMileCombinedStats");
    if(statsEl)statsEl.innerHTML=stats.map(([n,label])=>"<div><strong>"+Number(n).toLocaleString()+"</strong><span>"+esc(label)+"</span></div>").join("");
    const pendingEl=document.getElementById("pickupNotInboundedCount");
    const inboundedEl=document.getElementById("pickupInboundedCount");
    const onholdEl=document.getElementById("pickupOnHoldCount");
    const cancelledEl=document.getElementById("pickupCancelledCount");
    if(pendingEl)pendingEl.textContent=view.pending.toLocaleString();
    if(inboundedEl)inboundedEl.textContent=view.inbounded.toLocaleString()+" / "+view.eligible.toLocaleString();
    if(onholdEl)onholdEl.textContent=view.onhold.toLocaleString();
    if(cancelledEl)cancelledEl.textContent=view.cancelled.toLocaleString();
    pendingEl?.closest(".pickup-inbound-stat")?.classList.toggle("is-clear",view.pending===0);
    inboundedEl?.closest(".pickup-inbound-stat")?.classList.toggle("is-complete",view.eligible>0&&view.inbounded===view.eligible);
    const copyBtn=document.getElementById("copyFirstMileForSheet");
    if(copyBtn){
      const count=visibleGroups(view.groups).length;
      copyBtn.disabled=count===0;
      copyBtn.textContent=count?"Copy for Sheet ("+count+")":"Copy for Sheet";
    }
    const downloadBtn=document.getElementById("downloadFirstMileCombined");
    if(downloadBtn)downloadBtn.disabled=visibleGroups(view.groups).length===0;
  }
  function visibleGroups(groups){
    const search=norm(document.getElementById("firstMileCombinedSearch")?.value||"");
    if(!search)return groups.slice();
    return groups.filter(group=>{
      const row=group.kind==="order"?group.order:group.task;
      const values=[...Object.values(row||{}),group.status];
      if(group.task)values.push(...Object.values(group.task),val(group.task,aliases.driver));
      return values.some(value=>norm(value).includes(search));
    });
  }
  function rowForGroup(group){
    const tr=document.createElement("tr");
    if(group.kind==="order"){
      const order=group.order,task=group.task;
      const orderId=val(order,aliases.orderId);
      const taskNumber=task?val(task,aliases.taskNumber):"";
      const point=pointId(order)|| (task?pointId(task):"");
      const seller=val(order,aliases.sellerName)||(task?val(task,aliases.sellerName)||val(task,aliases.pickupName):"");
      const town=val(order,aliases.sellerTown);
      const type=task?val(task,aliases.pickupType):"";
      const eta=val(order,aliases.eta);
      const status=group.status||"Unknown";
      const rider=task?val(task,aliases.driver):"";
      tr.append(orderLinkCell(orderId),makeCell(taskNumber),makeCell(point),makeCell(seller),makeCell(town),makeCell(type),makeCell(eta),statusCell(status),riderCell(rider),proofCell(orderId));
      tr.dataset.pickupOrderId=orderId;
    }else{
      const task=group.task;
      const taskNumber=val(task,aliases.taskNumber);
      const point=pointId(task);
      const seller=val(task,aliases.sellerName)||val(task,aliases.pickupName);
      const type=val(task,aliases.pickupType);
      const created=val(task,aliases.createTime);
      const status=group.status||"Unknown";
      const rider=val(task,aliases.driver);
      tr.append(makeCell("No matching order"),makeCell(taskNumber),makeCell(point),makeCell(seller),makeCell("—"),makeCell(type),makeCell(created),statusCell(status),riderCell(rider),makeCell("—"));
      tr.dataset.pickupTaskNumber=taskNumber;
    }
    return tr;
  }
  function renderGuardedTable(view){
    const container=document.getElementById("firstMileCombinedTable");
    if(!container||!document.getElementById("firstMile")?.classList.contains("active"))return;
    const columns=["Order Number","Pickup Task Number","Pickup Point ID","Seller Name","Seller Town","Pickup Type","ETA / Create Time","Status","Assigned Rider","PROOF"];
    let table=container.querySelector("table");
    if(!table){
      table=document.createElement("table");
      const thead=document.createElement("thead"),tr=document.createElement("tr");
      columns.forEach(label=>{const th=document.createElement("th");th.textContent=label;tr.appendChild(th);});
      thead.appendChild(tr);table.appendChild(thead);table.appendChild(document.createElement("tbody"));container.replaceChildren(table);
    }
    let tbody=table.querySelector("tbody");
    if(!tbody){tbody=document.createElement("tbody");table.appendChild(tbody);}
    const search=norm(document.getElementById("firstMileCombinedSearch")?.value||"");
    const groups=visibleGroups(view.groups).map((group,index)=>({group,index,rider:group.kind==="order"&&group.task?val(group.task,aliases.driver):val(group.task||{},aliases.driver)}));
    const collator=new Intl.Collator("en",{sensitivity:"base",numeric:true});
    groups.sort((a,b)=>{
      const au=!norm(a.rider),bu=!norm(b.rider);
      if(au!==bu)return au?1:-1;
      return collator.compare(a.rider,b.rider)||a.index-b.index;
    });
    tbody.replaceChildren(...groups.map(item=>rowForGroup(item.group)));
    container.dataset.pickupMatchGuard="1";
    if(!groups.length){
      container.innerHTML='<div class="first-mile-combined-empty">'+(search?"No Pickup Orders or Pickup Tasks match the current search.":"No Pickup Orders have an ETA today and no Pickup Tasks were created today ("+todayManila()+").")+'</div>';
    }
  }
  function apply(){
    try{
      if(!document.getElementById("firstMile")?.classList.contains("active"))return;
      const view=buildView();
      updateSummary(view);
      renderGuardedTable(view);
      window.__badocPickupMatchGuardState={
        date:todayManila(),orders:view.orders.length,tasks:view.todayTasks.length,
        standalone:view.groups.filter(g=>g.kind==="task").length,
        inbounded:view.inbounded,matched:view.groups.filter(g=>g.kind==="order"&&g.task).length
      };
    }catch(error){
      console.warn("Pickup match guard skipped; original Pickup table retained:",error);
    }
  }
  const original=window.__badocRenderFirstMileCombined;
  if(typeof original==="function"){
    window.__badocRenderFirstMileCombined=function(){
      const result=original.apply(this,arguments);
      try{apply();}catch(error){console.warn("Pickup match guard render:",error);}
      return result;
    };
  }
  document.getElementById("firstMileCombinedSearch")?.addEventListener("input",()=>setTimeout(apply,170));
  document.getElementById("firstMileTaskStatusFilter")?.addEventListener("change",()=>setTimeout(apply,0));
  window.addEventListener("storage",event=>{
    if(event.key===ORDER_KEY||event.key===TASK_KEY)setTimeout(apply,0);
  });
  apply();
})();