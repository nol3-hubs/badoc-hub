    (function(){
      const root=document.getElementById("reports");
      if(!root||root.dataset.reportsTabsBound==="1")return;
      root.dataset.reportsTabsBound="1";
      // Keep the Consolidated card's Redeliver display tied to the same
      // dashboard metric shown in the Dashboard menu.
      const consolidatedRedeliverValue=root.querySelector("#consolidatedRedeliverValue");
      const dashboardRedeliverValue=document.getElementById("opRedelivery");
      const syncConsolidatedRedeliverValue=()=>{
        if(!consolidatedRedeliverValue)return;
        const value=String(dashboardRedeliverValue?.textContent??"").trim();
        consolidatedRedeliverValue.textContent=value||"—";
      };
      syncConsolidatedRedeliverValue();
      if(dashboardRedeliverValue&&typeof MutationObserver==="function"){
        const redeliverObserver=new MutationObserver(syncConsolidatedRedeliverValue);
        redeliverObserver.observe(dashboardRedeliverValue,{childList:true,characterData:true,subtree:true});
      }
      const tabs=Array.from(root.querySelectorAll("[data-report-tab]"));
      const panels=Array.from(root.querySelectorAll("[data-report-panel]"));
      function activate(key,moveFocus){
        const tab=tabs.find(item=>item.dataset.reportTab===key);
        if(!tab)return;
        tabs.forEach(item=>{
          const active=item===tab;
          item.setAttribute("aria-selected",String(active));
          item.tabIndex=active?0:-1;
        });
        panels.forEach(panel=>{panel.hidden=panel.dataset.reportPanel!==key;});
        if(moveFocus)tab.focus();
      }
      function setStatus(button,message,kind){
        const panel=button.closest("[data-report-panel]");
        const status=panel&&panel.querySelector("[data-report-copy-status]");
        if(status){status.textContent=message;status.dataset.state=kind||"info";}
      }
      function cleanCell(value){
        if(value===null||value===undefined)return "";
        const result=typeof value==="object"?JSON.stringify(value):String(value);
        return result.replaceAll(String.fromCharCode(9)," ").replaceAll(String.fromCharCode(13)," ").replaceAll(String.fromCharCode(10)," ");
      }
      function rowsToTsv(rows,includeHeaders=true){
        if(!Array.isArray(rows)||!rows.length)return "";
        const headers=[...new Set(rows.flatMap(row=>Object.keys(row||{})))].filter(key=>key!=="_area");
        if(!headers.length)return "";
        const tab=String.fromCharCode(9),lineBreak=String.fromCharCode(13,10);
        const output=rows.map(row=>headers.map(header=>cleanCell(row&&row[header])).join(tab));
        if(includeHeaders)output.unshift(headers.map(cleanCell).join(tab));
        return output.join(lineBreak);
      }
      function tableToTsv(table){
        if(!table)return "";
        const tab=String.fromCharCode(9),lineBreak=String.fromCharCode(13,10);
        return Array.from(table.querySelectorAll("tr")).map(row=>Array.from(row.querySelectorAll("th,td")).map(cell=>cleanCell(cell.innerText||cell.textContent)).join(tab)).filter(row=>row.trim()).join(lineBreak);
      }
      async function copyText(button,payload,successMessage){
        if(!payload){setStatus(button,"No source data is loaded for this copy action yet.","warn");return false;}
        let copied=false;
        try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(payload);copied=true;}}catch(_){}
        if(!copied){
          const area=document.createElement("textarea");
          area.value=payload;area.setAttribute("readonly","");
          area.style.position="fixed";area.style.left="-9999px";area.style.top="0";
          document.body.appendChild(area);area.select();
          try{copied=document.execCommand("copy");}catch(_){copied=false;}
          area.remove();
        }
        setStatus(button,copied?successMessage:"Copy failed. Check browser clipboard permissions.",copied?"success":"error");
        return copied;
      }
      function optionalRows(globalName){
        const value=window[globalName];
        return Array.isArray(value)?value:[];
      }

      function performanceNormalizeKey(value){
        return String(value??"").normalize("NFKC").trim().toUpperCase().replace(/[^A-Z0-9]/g,"");
      }
      function performanceResolveHeader(rows,aliases){
        const first=Array.isArray(rows)?rows.find(row=>row&&typeof row==="object")||{}:{};
        const headers=Object.keys(first);
        const normalized=new Map(headers.map(header=>[performanceNormalizeKey(header),header]));
        for(const alias of aliases){
          const found=normalized.get(performanceNormalizeKey(alias));
          if(found)return found;
        }
        return "";
      }
      function performanceDateLabel(value){
        const raw=String(value??"").trim();
        const match=raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        return match?Number(match[2])+"/"+Number(match[3])+"/"+match[1]:raw;
      }
      function performanceBuildAtNumberIndex(rows){
        const atColumn=performanceResolveHeader(rows,[
          "Task ID","Assignment Task ID","AT Number","AT No","AT No.","Assignment Task Number","Assignment Task No",
          "Assignment Task No.","Assignment Number"
        ]);
        const riderIdColumn=performanceResolveHeader(rows,[
          "Driver ID","Rider ID","Assigned Rider ID","Assigned Driver ID",
          "Delivery Rider ID","Delivery Driver ID","Last Mile Driver ID","LM Driver ID",
          "Courier ID","Driver Code"
        ]);
        const riderNameColumn=performanceResolveHeader(rows,[
          "Driver name","Driver Name","Rider Name","Assigned Rider","Assigned Driver",
          "Delivery Rider Name","Delivery Driver Name","Last Mile Driver Name","LM Driver Name","Courier Name"
        ]);
        const byRider=new Map();
        if(!atColumn)return {byRider,atColumnFound:false,riderIdColumnFound:!!riderIdColumn,riderNameColumnFound:!!riderNameColumn};
        (Array.isArray(rows)?rows:[]).forEach((row,rowIndex)=>{
          const atNumber=String(row?.[atColumn]??"").trim();
          if(!atNumber)return;
          const riderId=String(riderIdColumn?(row?.[riderIdColumn]??""):"").trim();
          const riderName=String(riderNameColumn?(row?.[riderNameColumn]??""):"").trim();
          const keys=[];
          const normalizedId=performanceNormalizeKey(riderId);
          const normalizedName=performanceNormalizeKey(riderName);
          if(normalizedId)keys.push("ID:"+normalizedId);
          if(normalizedName)keys.push("NAME:"+normalizedName);
          keys.forEach(key=>{
            if(!byRider.has(key))byRider.set(key,new Map());
            const taskCounts=byRider.get(key);
            const current=taskCounts.get(atNumber)||{count:0,firstRowIndex:rowIndex};
            current.count++;
            taskCounts.set(atNumber,current);
          });
        });
        return {byRider,atColumnFound:true,riderIdColumnFound:!!riderIdColumn,riderNameColumnFound:!!riderNameColumn};
      }
      function performanceAtNumbersForRider(index,rider){
        const id=performanceNormalizeKey(rider?.["Rider ID"]);
        const name=performanceNormalizeKey(rider?.["Rider Name"]);
        const byId=id?index.byRider.get("ID:"+id):null;
        const byName=name?index.byRider.get("NAME:"+name):null;
        const taskCounts=byId?.size?byId:(byName||new Map());
        let selected="",selectedCount=-1,selectedFirst=Number.MAX_SAFE_INTEGER;
        taskCounts.forEach((entry,atNumber)=>{
          const count=Number(entry?.count||0);
          const firstRow=Number(entry?.firstRowIndex??Number.MAX_SAFE_INTEGER);
          if(count>selectedCount||(count===selectedCount&&firstRow<selectedFirst)){
            selected=atNumber;selectedCount=count;selectedFirst=firstRow;
          }
        });
        return selected;
      }
      function performanceBuildSummaryRow(rows,date){
        const total=key=>(Array.isArray(rows)?rows:[]).reduce((sum,row)=>sum+Math.max(0,Number(row?.[key]??0)||0),0);
        const grandTotal=total("GRAND TOTAL");
        const delivered=total("DELIVERED");
        const monthMatch=String(date||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const monthNames=["Jan.","Feb.","Mar.","Apr.","May","Jun.","Jul.","Aug.","Sep.","Oct.","Nov.","Dec."];
        const label=monthMatch
          ?monthNames[Number(monthMatch[2])-1]+" "+Number(monthMatch[3])+", "+monthMatch[1]+" DISPATCHED"
          :String(date||"")+" DISPATCHED";
        return {
          "DATE":label,
          "AT Number":"",
          "RIDER ID":"",
          "RIDER NAME":Array.isArray(rows)?rows.length:0,
          "GRAND TOTAL":grandTotal,
          "POUCH":total("POUCH"),
          "BULKIES":total("BULKIES"),
          "DELIVERED":delivered,
          "ON HOLD":total("ON HOLD"),
          "Percentage":grandTotal?(delivered/grandTotal*100).toFixed(2)+"%":"0.00%",
          "INVALID POOH":total("INVALID POOH"),
          "REASON":""
        };
      }
      function performanceEscapeHtml(value){
        return String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
      }
      function performanceSummaryHtml(summaryRow){
        const headers=Object.keys(summaryRow||{}).filter(key=>key!=="_area");
        if(!headers.length)return "";
        const summaryCellStyle="border:1px solid #c00000;padding:4px 8px;background:#c00000;color:#ffffff;font-family:Arial,sans-serif;font-size:22px;font-weight:700;line-height:26px;text-align:center;vertical-align:middle;height:36px;white-space:nowrap;";
        const label=performanceEscapeHtml(summaryRow?.[headers[0]]);
        const summaryCells="<td colspan=\"3\" style=\""+summaryCellStyle+"\">"+label+"</td>"+
          headers.slice(3).map(header=>"<td style=\""+summaryCellStyle+"\">"+performanceEscapeHtml(summaryRow?.[header])+"</td>").join("");
        return "<html><head><meta charset=\"utf-8\"></head><body><table style=\"border-collapse:collapse;\"><tbody><tr style=\"height:36px;\">"+summaryCells+"</tr></tbody></table></body></html>";
      }
      async function copyPerformanceSummary(button,summaryRow){
        const flatSummary={...summaryRow,"AT Number":"","RIDER ID":""};
        const plain=rowsToTsv([flatSummary],false);
        const html=performanceSummaryHtml(summaryRow);
        let copied=false;
        try{
          if(navigator.clipboard&&typeof navigator.clipboard.write==="function"&&typeof ClipboardItem==="function"&&window.isSecureContext){
            const item=new ClipboardItem({
              "text/html":new Blob([html],{type:"text/html"}),
              "text/plain":new Blob([plain],{type:"text/plain"})
            });
            await navigator.clipboard.write([item]);
            copied=true;
          }
        }catch(_){}
        if(copied){
          setStatus(button,"Copied the dispatched summary row.","success");
          return true;
        }
        return copyText(button,plain,"Copied the dispatched summary row.");
      }
      async function ensurePerformanceAssignmentTask(date,button){
        const currentRows=optionalRows("__badocAssignmentTaskRows");
        const currentMeta=window.__badocAssignmentTaskMeta||{};
        if(currentRows.length&&currentMeta.selectedDate===date){
          return {rows:currentRows,reused:true,meta:currentMeta};
        }
        const ensureBridge=window.__badocEnsureSpxBridge;
        if(typeof ensureBridge!=="function")throw new Error("The Badoc Hub SPX extension check is unavailable. Refresh Badoc Hub and retry.");
        setStatus(button,"Checking the SPX extension before retrieving the "+date+" Assignment Task…","info");
        const bridgeReady=await ensureBridge();
        if(!bridgeReady)throw new Error("Badoc Hub Extension is not connected. Reload the extension, sign in to SPX, refresh Badoc Hub, and retry.");
        const requestExport=window.__badocRequestAssignmentTaskExport;
        if(typeof requestExport!=="function")throw new Error("The Assignment Task export control is not ready. Refresh Badoc Hub and retry.");
        setStatus(button,"No current "+date+" Assignment Task CSV is loaded. Exporting it from SPX automatically…","info");
        return await new Promise((resolve,reject)=>{
          let finished=false;
          const cleanup=()=>{
            window.removeEventListener("badoc:assignment-task-updated",onUpdated);
            window.removeEventListener("badoc:assignment-task-error",onError);
            clearTimeout(timeout);
          };
          const finish=(error,result)=>{
            if(finished)return;
            finished=true;cleanup();
            if(error)reject(error);else resolve(result);
          };
          const onUpdated=event=>{
            const meta=window.__badocAssignmentTaskMeta||{};
            const rows=optionalRows("__badocAssignmentTaskRows");
            const eventDate=String(event?.detail?.date||meta.selectedDate||"");
            if(eventDate!==date||meta.selectedDate!==date||!rows.length)return;
            finish(null,{rows,reused:!!event?.detail?.reused,meta});
          };
          const onError=event=>finish(new Error(String(event?.detail?.message||"SPX Assignment Task export failed.")));
          const timeout=setTimeout(()=>finish(new Error("Timed out waiting for the SPX Assignment Task CSV. Check SPX and the extension, then retry Performance.")),8*60*1000);
          window.addEventListener("badoc:assignment-task-updated",onUpdated);
          window.addEventListener("badoc:assignment-task-error",onError);
          try{
            const requested=requestExport({date});
            if(!requested?.ok)finish(new Error(requested?.message||"Could not start the SPX Assignment Task export."));
            else{
              const meta=window.__badocAssignmentTaskMeta||{};
              const rows=optionalRows("__badocAssignmentTaskRows");
              if(rows.length&&meta.selectedDate===date)finish(null,{rows,reused:true,meta});
            }
          }catch(error){finish(error instanceof Error?error:new Error(String(error)));}
        });
      }
      function performanceParseCsvRows(csvText){
        const source=String(csvText??"").replace(/^\uFEFF/,"");
        if(/^\s*<!doctype html/i.test(source)||/ServiceLogin|Sign in to continue/i.test(source.slice(0,5000))){
          throw new Error("Google Sheets returned a sign-in page. Sign in to the Google account with Viewer access, then reload Badoc Hub.");
        }
        const matrix=[];
        let row=[],cell="",quoted=false;
        for(let i=0;i<source.length;i++){
          const ch=source[i];
          if(quoted){
            if(ch==='"'&&source[i+1]==='"'){cell+='"';i++;}
            else if(ch==='"')quoted=false;
            else cell+=ch;
          }else if(ch==='"')quoted=true;
          else if(ch===","){row.push(cell);cell="";}
          else if(ch==="\n"||ch==="\r"){
            if(ch==="\r"&&source[i+1]==="\n")i++;
            row.push(cell);cell="";
            if(row.some(value=>String(value??"").trim()))matrix.push(row);
            row=[];
          }else cell+=ch;
        }
        if(cell.length||row.length){row.push(cell);if(row.some(value=>String(value??"").trim()))matrix.push(row);}
        if(!matrix.length)return [];
        const headers=matrix.shift().map((value,index)=>index===0?String(value??"").replace(/^\uFEFF/,"").trim():String(value??"").trim());
        const records=matrix.map(values=>{
          const record={};
          headers.forEach((header,index)=>{if(header)record[header]=String(values[index]??"").trim();});
          return record;
        }).filter(record=>Object.keys(record).length);
        // Keep the header schema available when the Google Sheet has headers
        // but no data rows, so an empty sheet is treated as zero records.
        if(!records.length&&headers.some(Boolean)){
          const emptyRecord={};
          headers.forEach(header=>{if(header)emptyRecord[header]="";});
          return [emptyRecord];
        }
        return records;
      }
      function performanceDateKey(value){
        const raw=String(value??"").trim();
        if(!raw)return "";
        let match=raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
        if(match)return match[1]+"-"+String(Number(match[2])).padStart(2,"0")+"-"+String(Number(match[3])).padStart(2,"0");
        match=raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
        if(match){
          const first=Number(match[1]),second=Number(match[2]);
          let year=Number(match[3]);if(year<100)year+=2000;
          const month=first>12?second:first;
          const day=first>12?first:second;
          if(month>=1&&month<=12&&day>=1&&day<=31)return String(year)+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0");
        }
        if(/^\d+(?:\.\d+)?$/.test(raw)){
          const serial=Number(raw);
          if(serial>20000&&serial<80000)return new Date(Date.UTC(1899,11,30)+serial*86400000).toISOString().slice(0,10);
        }
        const parsed=new Date(raw);
        if(!Number.isNaN(parsed.getTime()))return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(parsed);
        return "";
      }
      function performanceNormalizeRiderId(value){
        return performanceNormalizeKey(value).replace(/\.0+$/,"");
      }
      function performanceBuildInvalidPoohIndex(sheetRows,date){
        const byRider=new Map();
        const idColumn=performanceResolveHeader(sheetRows,["ID","Rider ID","Driver ID"]);
        const trackingColumn=performanceResolveHeader(sheetRows,["TRACKING NUMBER","Tracking No","SPX TN","AWB"]);
        const dateColumn=performanceResolveHeader(sheetRows,["Date","OHP Date","Invalid POOH Date"]);
        const findingColumn=performanceResolveHeader(sheetRows,["FINDINGS","Finding"]);
        const remarksColumn=performanceResolveHeader(sheetRows,["REMARKS","Remark"]);
        let matchingDateRows=0,matchingInvalidRows=0;
        if(!idColumn||!trackingColumn||!dateColumn||!findingColumn||!remarksColumn){
          return {
            byRider,idColumnFound:!!idColumn,trackingColumnFound:!!trackingColumn,
            dateColumnFound:!!dateColumn,findingColumnFound:!!findingColumn,
            remarksColumnFound:!!remarksColumn,matchingDateRows,matchingInvalidRows
          };
        }
        (Array.isArray(sheetRows)?sheetRows:[]).forEach(row=>{
          const rowDate=performanceDateKey(row?.[dateColumn]);
          if(rowDate!==date)return;
          matchingDateRows++;
          const finding=String(row?.[findingColumn]??"").trim();
          // Only rows explicitly marked INVALID POOH count. RTS / RE-DELIVER
          // outcomes live in ONHOLD REMARKS and OHP REMARKS and are not findings.
          if(!performanceNormalizeKey(finding).includes("INVALIDPOOH"))return;
          const riderId=performanceNormalizeRiderId(row?.[idColumn]);
          const trackingNumber=String(row?.[trackingColumn]??"").trim().replace(/\s+/g,"");
          if(!riderId||!trackingNumber)return;
          if(!byRider.has(riderId))byRider.set(riderId,{trackingNumbers:new Set(),reasons:new Set()});
          const entry=byRider.get(riderId);
          entry.trackingNumbers.add(trackingNumber.toUpperCase());
          // FINDINGS determines whether this is an Invalid POOH record.
          // The Performance REASON cell must show REMARKS only.
          const reason=String(row?.[remarksColumn]??"").trim();
          if(reason)entry.reasons.add(reason);
          matchingInvalidRows++;
        });
        return {
          byRider,idColumnFound:true,trackingColumnFound:true,dateColumnFound:true,
          findingColumnFound:true,remarksColumnFound:true,matchingDateRows,matchingInvalidRows
        };
      }
      function performanceApplyInvalidPoohIndex(reportRows,index){
        const byRider=index?.byRider instanceof Map?index.byRider:new Map();
        return (Array.isArray(reportRows)?reportRows:[]).map(row=>{
          const riderId=performanceNormalizeRiderId(row?.["RIDER ID"]);
          const entry=riderId?byRider.get(riderId):null;
          const trackingNumbers=entry?.trackingNumbers instanceof Set?entry.trackingNumbers:new Set();
          const reasons=entry?.reasons instanceof Set?entry.reasons:new Set();
          return {
            ...row,
            "INVALID POOH":trackingNumbers.size?trackingNumbers.size:"",
            "REASON":reasons.size?[...reasons].join("; "):""
          };
        });
      }
      let performanceInvalidPoohRequestSequence=0;
      async function fetchPerformanceInvalidPoohSheetCsv(){
        const ensureBridge=window.__badocEnsureSpxBridge;
        if(typeof ensureBridge!=="function")throw new Error("Badoc Hub Extension bridge is unavailable. Reload the extension and refresh Badoc Hub.");
        const ready=await ensureBridge();
        if(!ready)throw new Error("Badoc Hub Extension is not connected. Reload the extension, then refresh Badoc Hub.");
        const requestId="performance-invalid-pooh-"+Date.now()+"-"+(++performanceInvalidPoohRequestSequence);
        return new Promise((resolve,reject)=>{
          let finished=false;
          const finish=(error,value)=>{
            if(finished)return;
            finished=true;
            clearTimeout(timeout);
            window.removeEventListener("message",onMessage);
            if(error)reject(error);else resolve(value);
          };
          const onMessage=event=>{
            if(event.source!==window)return;
            const data=event.data||{};
            if(data.source!=="BADOC_SPX_BRIDGE"||data.type!=="BADOC_PERFORMANCE_INVALID_POOH_SHEET_RESULT"||String(data.requestId||"")!==requestId)return;
            if(!data.ok){finish(new Error(data.error||"Google Sheet read failed."));return;}
            finish(null,String(data.csvText||""));
          };
          const timeout=setTimeout(()=>finish(new Error("Timed out while reading the Invalid POOH Google Sheet.")),45000);
          window.addEventListener("message",onMessage);
          try{
            if(typeof postBadocSpxMessage!=="function")throw new Error("Badoc Hub page-to-extension bridge is unavailable. Refresh Badoc Hub.");
            postBadocSpxMessage("BADOC_FETCH_PERFORMANCE_INVALID_POOH_SHEET",{requestId});
          }catch(error){finish(error instanceof Error?error:new Error(String(error)));}
        });
      }
      async function applyPerformanceInvalidPoohSheet(reportRows,date){
        const csv=await fetchPerformanceInvalidPoohSheetCsv();
        const sheetRows=performanceParseCsvRows(csv);
        const index=performanceBuildInvalidPoohIndex(sheetRows,date);
        if(!index.idColumnFound||!index.trackingColumnFound||!index.dateColumnFound||!index.findingColumnFound||!index.remarksColumnFound){
          const missing=[];
          if(!index.idColumnFound)missing.push("ID");
          if(!index.trackingColumnFound)missing.push("TRACKING NUMBER");
          if(!index.dateColumnFound)missing.push("DATE");
          if(!index.findingColumnFound)missing.push("FINDINGS");
          if(!index.remarksColumnFound)missing.push("REMARKS");
          throw new Error("The Invalid POOH Google Sheet is missing required column(s): "+missing.join(", ")+".");
        }
        return {
          rows:performanceApplyInvalidPoohIndex(reportRows,index),
          index,
          sheetRowCount:sheetRows.length
        };
      }
      async function buildPerformanceReportRows(date,assignmentRows){
        const getActualRows=window.__badocGetActualScannedByRidersReportRows;
        if(typeof getActualRows!=="function")throw new Error("Actual Scanned by Riders data is not ready. Refresh Badoc Hub and try again.");
        const actualRows=await getActualRows();
        if(!Array.isArray(actualRows)||!actualRows.length)throw new Error("No rider totals are available from Actual Scanned by Riders. Sync Assigned Today in Planning Board and retry.");
        const atIndex=performanceBuildAtNumberIndex(assignmentRows);
        const reportRows=actualRows.map(rider=>{
          const grandTotal=Math.max(0,Number(rider?.["Dispatched"]||0)||0);
          const delivered=Math.max(0,Number(rider?.["Delivered"]||0)||0);
          const onHold=Math.max(0,Number(rider?.["On-Hold"]||0)||0);
          const percentage=grandTotal?(delivered/grandTotal*100).toFixed(2)+"%":"0.00%";
          return {
            "DATE":performanceDateLabel(rider?.["Date"]||date),
            "AT Number":performanceAtNumbersForRider(atIndex,rider),
            "RIDER ID":String(rider?.["Rider ID"]??""),
            "RIDER NAME":String(rider?.["Rider Name"]??""),
            "GRAND TOTAL":grandTotal,
            "POUCH":grandTotal,
            "BULKIES":0,
            "DELIVERED":delivered,
            "ON HOLD":onHold,
            "Percentage":percentage,
            "INVALID POOH":"",
            "REASON":""
          };
        });
        const matchedAtCount=reportRows.filter(row=>String(row["AT Number"]).trim()).length;
        return {rows:reportRows,atColumnFound:atIndex.atColumnFound,matchedAtCount,unmatchedAtCount:reportRows.length-matchedAtCount};
      }


      function reportLongManilaDate(date){
        const match=String(date||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if(!match)throw new Error("Report date is invalid. Expected YYYY-MM-DD.");
        const monthNames=["January","February","March","April","May","June","July","August","September","October","November","December"];
        return monthNames[Number(match[2])-1]+" "+Number(match[3])+", "+match[1];
      }
      function messengerPercentValue(value){
        const parsed=Number.parseFloat(String(value??"").replace(/%/g,"").trim());
        return Number.isFinite(parsed)?parsed:0;
      }
      function buildMessengerCopyText(rows,invalidPoohAvailable=true){
        const riders=(Array.isArray(rows)?rows:[]).filter(row=>
          String(row?.["RIDER NAME"]??"").trim()&&Math.max(0,Number(row?.["GRAND TOTAL"]||0)||0)>0
        );
        const byPerformance=(a,b)=>
          messengerPercentValue(b?.["Percentage"])-messengerPercentValue(a?.["Percentage"])||
          String(a?.["RIDER NAME"]||"").localeCompare(String(b?.["RIDER NAME"]||""),undefined,{sensitivity:"base"});
        const rankedRiders=[...riders].sort(byPerformance);
        const perfectPerformers=rankedRiders.filter(row=>messengerPercentValue(row?.["Percentage"])===100);
        let topPerformers=perfectPerformers;
        let topHeading="✅Top Performer/s: 💯👏👏👏";
        let noTopMessage="No rider performance rows are available.";
        if(!perfectPerformers.length){
          const oneOnHold=rankedRiders.filter(row=>Math.max(0,Number(row?.["ON HOLD"]||0)||0)===1);
          if(oneOnHold.length){
            const highestPercentage=Math.max(...oneOnHold.map(row=>messengerPercentValue(row?.["Percentage"])));
            topPerformers=oneOnHold.filter(row=>messengerPercentValue(row?.["Percentage"])===highestPercentage);
            topHeading="✅Top Performer/s: 👏👏👏";
          }else{
            topPerformers=[];
            noTopMessage=riders.length
              ?"No rider reached 100%, and no rider has exactly 1 on-hold."
              :"No rider performance rows are available.";
          }
        }
        const topLines=topPerformers.map(row=>
          String(row["RIDER NAME"]).trim()+" - "+messengerPercentValue(row["Percentage"]).toFixed(2)+"%"
        );
        const bottomPerformers=riders
          .filter(row=>messengerPercentValue(row?.["Percentage"])<=89.99)
          .sort((a,b)=>
            messengerPercentValue(a?.["Percentage"])-messengerPercentValue(b?.["Percentage"])||
            String(a?.["RIDER NAME"]||"").localeCompare(String(b?.["RIDER NAME"]||""),undefined,{sensitivity:"base"})
          );
        const bottomLines=bottomPerformers.map(row=>
          String(row["RIDER NAME"]).trim()+" - "+messengerPercentValue(row["Percentage"]).toFixed(2)+"%"
        );
        const invalidRows=invalidPoohAvailable
          ?riders.filter(row=>Math.max(0,Number(row?.["INVALID POOH"]||0)||0)>0).sort((a,b)=>
              String(a?.["RIDER NAME"]||"").localeCompare(String(b?.["RIDER NAME"]||""),undefined,{sensitivity:"base"})
            )
          :[];
        const invalidPoohSection=invalidPoohAvailable
          ?(invalidRows.length
              ?["","Rider's with Invalid POOH",...invalidRows.map(row=>String(row["RIDER NAME"]).trim()+" - "+Math.round(Number(row["INVALID POOH"]||0)))]
              :[])
          :["","Rider's with Invalid POOH","Invalid POOH data unavailable. Check the Google Sheet connection."];
        const bottomSection=bottomLines.length
          ?["","⚠️Bottom Performer/s:",...bottomLines]
          :[];
        return [
          "Good evening @all, these are today's top performers:",
          "",
          topHeading,
          ...(topLines.length?topLines:[noTopMessage]),
          ...bottomSection,
          "",
          "🎯Kudos to the rest of the team for having an above 90% success rate. 👏👏👏",
          "",
          "Thank you for your effort and ride safe always.",
          ...invalidPoohSection
        ].join("\n");
      }
      function buildSeatalkCopyText(date,metrics){
        const totalAssigned=Math.max(0,Math.round(Number(metrics?.totalAssigned)||0));
        const totalDelivered=Math.max(0,Math.round(Number(metrics?.totalDelivered)||0));
        const onHold=Math.max(0,Math.round(Number(metrics?.onHold)||0));
        const rts=Math.max(0,Math.round(Number(metrics?.rts)||0));
        const redelivery=Math.max(0,Math.round(Number(metrics?.redelivery)||0));
        const volumeForecast=Math.max(0,Math.round(Number(metrics?.volumeForecast)||0));
        const successRate=totalAssigned?(totalDelivered/totalAssigned*100).toFixed(2):"0.00";
        return [
          "BADOC HUB EOD: "+reportLongManilaDate(date),
          "Greetings!",
          "",
          "Success Rate: "+successRate+"%",
          "Total Assigned: "+totalAssigned,
          "Total Delivered: "+totalDelivered,
          "On Hold: "+onHold,
          "RTS: "+rts,
          "Redeliver: "+redelivery,
          "Volume Forecast: "+volumeForecast
        ].join("\n");
      }
      async function buildMessengerReport(date){
        const result=await buildPerformanceReportRows(date,[]);
        if(!result.rows.length)throw new Error("No Actual Scanned by Riders data is available for today's Messenger report. Sync Assigned Today and retry.");
        try{
          const invalidPooh=await applyPerformanceInvalidPoohSheet(result.rows,date);
          return {text:buildMessengerCopyText(invalidPooh.rows,true),invalidPoohLoaded:true,warning:""};
        }catch(error){
          const warning="Invalid POOH Google Sheet could not be loaded; the copied message marks Invalid POOH as unavailable. "+String(error?.message||error);
          return {text:buildMessengerCopyText(result.rows,false),invalidPoohLoaded:false,warning};
        }
      }
      function buildSeatalkReport(date){
        if(typeof window.updateOperationProgress!=="function")throw new Error("Dashboard operational metrics are not ready. Refresh Badoc Hub and retry.");
        window.updateOperationProgress();
        const getDetails=window.__badocBuildDashboardParcelDetails;
        if(typeof getDetails!=="function")throw new Error("Dashboard operational totals are not available yet. Sync SPX data and retry.");
        const details=getDetails();
        if(!details||!details.dispatched||!details.delivered||!details.onhold||!details.rts||!details.redelivery||!details.forecast){
          throw new Error("Dashboard EOD metrics are incomplete. Sync SPX data and retry.");
        }
        const count=key=>{
          const value=Number(details[key]?.count);
          if(!Number.isFinite(value))throw new Error("EOD metric "+key+" is not ready.");
          return Math.max(0,Math.round(value));
        };
        return buildSeatalkCopyText(date,{
          totalAssigned:count("dispatched"),
          totalDelivered:count("delivered"),
          onHold:count("onhold"),
          rts:count("rts"),
          redelivery:count("redelivery"),
          volumeForecast:count("forecast")
        });
      }


      function financeLocalNorm(value){return String(value??"").normalize("NFKC").trim().toLowerCase().replace(/[^a-z0-9]/g,"");}
      function financeDateKey(value){
        const raw=String(value??"").trim();if(!raw)return "";
        const direct=raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
        if(direct)return direct[1]+"-"+String(direct[2]).padStart(2,"0")+"-"+String(direct[3]).padStart(2,"0");
        const slash=raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
        if(slash){const first=Number(slash[1]),second=Number(slash[2]),year=slash[3],month=first>12?second:first,day=first>12?first:second;return year+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0");}
        if(/^\d+(?:\.\d+)?$/.test(raw)){
          const numeric=Number(raw),formatter=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"});
          if(numeric>100000000000)return formatter.format(new Date(numeric));
          if(numeric>1000000000)return formatter.format(new Date(numeric*1000));
          if(numeric>20000&&numeric<80000)return new Date(Date.UTC(1899,11,30)+numeric*86400000).toISOString().slice(0,10);
        }
        const parsed=new Date(raw.includes("T")?raw:raw.replace(/\s+/,"T"));
        return Number.isNaN(parsed.getTime())?"":new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(parsed);
      }
      function filterFinanceRowsLocally(rows,reportKey,selectedDate){
        // Only the Fee Ticket SPM button (reportKey "eod") uses local filtering.
        // SPP and the driver-account EOD export are copied from their downloaded files as received.
        const config={
          eod:{date:["Updated time","Update Time","UpdateTime","Updated Time","Update Date"],filters:[{aliases:["Status"],value:"Approved"}]}
        }[String(reportKey||"")];
        if(!config)throw new Error("Unknown Finance report type for local filtering.");
        const wantedDate=String(selectedDate||"").trim();
        if(!/^\d{4}-\d{2}-\d{2}$/.test(wantedDate))throw new Error("Choose a valid Manila report date before exporting Finance data.");
        if(!Array.isArray(rows)||!rows.length)return {rows:[],rawCount:0,matchedCount:0,summary:"No raw rows were received."};
        const headers=Object.keys(rows[0]||{}),keyFor=aliases=>{
          const normalized=new Map(headers.map(header=>[financeLocalNorm(header),header]));
          for(const alias of aliases){const key=normalized.get(financeLocalNorm(alias));if(key)return key;}return "";
        };
        const dateKey=keyFor(config.date);
        if(!dateKey)throw new Error("The raw "+String(reportKey).toUpperCase()+" export is missing its date column ("+config.date.join(" / ")+"). Available columns: "+headers.slice(0,35).join(", ")+".");
        const filterKeys=(config.filters||[]).map(filter=>{
          const key=keyFor(filter.aliases);
          if(!key)throw new Error("The raw "+String(reportKey).toUpperCase()+" export is missing the local filter column ("+filter.aliases.join(" / ")+"). Available columns: "+headers.slice(0,35).join(", ")+".");
          return {...filter,key};
        });
        const filtered=rows.filter(row=>{
          if(financeDateKey(row?.[dateKey])!==wantedDate)return false;
          for(const filter of filterKeys){const actual=financeLocalNorm(row?.[filter.key]),wanted=financeLocalNorm(filter.value);if(filter.value==="QRPH"?!actual.includes(wanted):actual!==wanted)return false;}
          return true;
        });
        const labels=[dateKey+" = "+wantedDate,...filterKeys.map(filter=>filter.key+" = "+filter.value)];
        return {rows:filtered,rawCount:rows.length,matchedCount:filtered.length,dateColumn:dateKey,summary:labels.join("; ")};
      }

function financeEodCopyRows(rows,selectedDate){
        const columns=[
          {header:"Ticket no.",aliases:["Ticket no.","Ticket No.","Ticket number","ticket_no"]},
          {header:"Num of orders",aliases:["Num of orders","Number of orders","Num Of Orders","num_of_orders","order_count"]},
          {header:"Total amount",aliases:["Total amount","Total Amount","total_amount","Total Amount (PHP)"]},
          {header:"Driver ID",aliases:["Driver ID","Driver Id","driver_id","driver_id__desc"]},
          {header:"Driver",aliases:["Driver","Driver Name","driver_name","driver_name__desc","Rider Name"]},
          {header:"Raised time",aliases:["Raised time","Raised Time","raised_time","create_time"]},
          {header:"Updated time",aliases:["Updated time","Update Time","Updated Time","update_time","mtime"]},
          {header:"Operator",aliases:["Operator","operator","operator_name"]},
          {header:"Status",aliases:["Status","status","export_status"]},
          {header:"Bank Account",aliases:["Bank Account","Bank Account Name","bank_account","bank_account_name"]},
          {header:"Station Name",aliases:["Station Name","Driver Station","Station","station_name"]},
          {header:"Fee Type",aliases:["Fee Type","fee_type"]},
          {header:"Intended Date",aliases:[]}
        ];
        if(!Array.isArray(rows)||!rows.length)return [];
        const dateMatch=String(selectedDate||"").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if(!dateMatch)throw new Error("EOD intended date is invalid. Expected YYYY-MM-DD internally.");
        const intendedDate=dateMatch[2]+"-"+dateMatch[3]+"-"+dateMatch[1];
        const headers=Object.keys(rows.find(row=>row&&typeof row==="object")||{});
        const normalized=new Map(headers.map(header=>[financeLocalNorm(header),header]));
        const resolved=columns.filter(column=>column.header!=="Intended Date").map(column=>{
          const key=column.aliases.map(alias=>normalized.get(financeLocalNorm(alias))).find(Boolean);
          if(!key)throw new Error(
            "EOD copy is missing the required column "+column.header+
            ". Available SPX columns: "+headers.slice(0,50).join(", ")+"."
          );
          return {...column,key};
        });
        const projected=rows.map(row=>{
          const output={};
          for(const column of resolved)output[column.header]=row?.[column.key]??"";
          output["Intended Date"]=intendedDate;
          return output;
        });
        projected.sort((a,b)=>{
          const aName=String(a["Driver"]??"").trim();
          const bName=String(b["Driver"]??"").trim();
          if(!aName&&!bName)return String(a["Driver ID"]??"").localeCompare(String(b["Driver ID"]??""),undefined,{numeric:true,sensitivity:"base"});
          if(!aName)return 1;
          if(!bName)return -1;
          return aName.localeCompare(bName,undefined,{numeric:true,sensitivity:"base"})||
            String(a["Driver ID"]??"").localeCompare(String(b["Driver ID"]??""),undefined,{numeric:true,sensitivity:"base"});
        });
        return projected;
      }

function financeRowsForCopy(rawRows,reportKey,selectedDate){
        // SPP and the visible EOD button (reportKey "spm") use every downloaded row
        // and every original column. Only the visible SPM button (reportKey "eod")
        // receives the Manila-date and Approved-only Fee Ticket filter.
        if(reportKey==="spp"||reportKey==="spm"){
          return {
            rows:rawRows,
            rawCount:rawRows.length,
            matchedCount:rawRows.length,
            summary:"All downloaded SPX rows and original columns copied without local filtering."
          };
        }
        return filterFinanceRowsLocally(rawRows,reportKey,selectedDate);
      }

      function financeSppNormalizeTrackingNumber(value){
        return String(value??"").trim().toUpperCase().replace(/[^A-Z0-9]/g,"");
      }
      function financeSppTrackingNumbers(row){
        const values=[
          row?.["SLS Tracking Number"],row?.["SPX Tracking Number"],row?.["SPX TN"],
          row?.["SPX TN/Tracking Number"],row?.["Tracking Number"],
          row?.sls_tracking_number,row?.shipment_id
        ];
        return [...new Set(values.map(financeSppNormalizeTrackingNumber).filter(Boolean))];
      }
      function financeSppPlanningStatus(row){
        const keys=["Parcel Status To","Status To","TO Status","To Status","Status To (Current)","Status"];
        let value="";
        for(const key of keys){
          if(row&&Object.prototype.hasOwnProperty.call(row,key)&&String(row[key]??"").trim()){
            value=String(row[key]).trim();
            break;
          }
        }
        if(!value){
          const key=Object.keys(row||{}).find(name=>/parcel\s*status\s*to|status\s*to|to\s*status/i.test(name));
          if(key)value=String(row[key]??"").trim();
        }
        return value.toUpperCase().replace(/[_-]+/g," ").replace(/\s+/g," ").trim();
      }
      function financeSppFilterDeliveringPendingCod(rows,planningRows){
        if(!Array.isArray(planningRows)||!planningRows.length){
          throw new Error("Planning Board parcel data is unavailable. Load or refresh Planning Board data before copying SPP.");
        }
        const deliveringTns=new Set();
        planningRows.forEach(row=>{
          const status=financeSppPlanningStatus(row);
          if(status!=="DELIVERING"&&status!=="LMHUB DELIVERING")return;
          financeSppTrackingNumbers(row).forEach(tn=>deliveringTns.add(tn));
        });
        const filtered=[];
        (Array.isArray(rows)?rows:[]).forEach(row=>{
          if(!financeSppTrackingNumbers(row).some(tn=>deliveringTns.has(tn)))return;
          const codText=String(row?.["COD Amount"]??"").trim();
          const collectedText=String(row?.["COD Collected"]??"").trim();
          if(!codText)return;
          const codAmount=Number(codText);
          const codCollected=collectedText?Number(collectedText):0;
          if(!Number.isFinite(codAmount)||!Number.isFinite(codCollected))return;
          const pending=Math.max(0,codAmount-codCollected);
          if(pending<=0)return;
          const clone={...row};
          clone["Planning Board Status"]="DELIVERING";
          clone["COD Pending"]=String(Number(pending.toFixed(5)));
          filtered.push(clone);
        });
        return {
          rows:filtered,
          rawCount:Array.isArray(rows)?rows.length:0,
          matchedCount:filtered.length,
          summary:"Planning Board status = Delivering · COD Pending > 0 (COD Amount − COD Collected) · "+filtered.length.toLocaleString()+" of "+(Array.isArray(rows)?rows.length:0).toLocaleString()+" SPP row(s)"
        };
      }

      function financeEodCopyMatrix(rows,selectedDate){
        if(!Array.isArray(rows)||!rows.length)return [];
        const dateMatch=String(selectedDate||"").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if(!dateMatch)throw new Error("EOD report date is invalid. Expected YYYY-MM-DD internally.");
        const displayDate=dateMatch[2]+"-"+dateMatch[3]+"-"+dateMatch[1];
        const headers=Object.keys(rows.find(row=>row&&typeof row==="object")||{});
        const normalized=new Map(headers.map(header=>[financeLocalNorm(header),header]));
        const resolve=(label,aliases)=>{
          const key=aliases.map(alias=>normalized.get(financeLocalNorm(alias))).find(Boolean);
          if(!key)throw new Error(
            "EOD copy is missing the required SPX column "+label+
            ". Available columns: "+headers.slice(0,50).join(", ")+"."
          );
          return key;
        };
        const fields={
          driverId:resolve("Driver ID",["Driver Id","Driver ID","driver_id","driverId"]),
          riderName:resolve("Rider Name",["Driver Name","Rider Name","driver_name","rider_name"]),
          cod:resolve("COD Amount",["COD Amount","COD Total Amount","Total COD Amount","cod_amount","cod_total_amount","total_cod_amount"]),
          asf:resolve("ASF Amount",["ASF Amount","ASF Total Amount","Total ASF Amount","asf_amount","asf_total_amount","total_asf_amount"]),
          rsf:resolve("RSF Amount",["RSF Amount","RSF Total Amount","Total RSF Amount","rsf_amount","rsf_total_amount","total_rsf_amount"]),
          collectionStatus:normalized.get(financeLocalNorm("Collection Status"))||""
        };
        const records=rows.map(row=>({
          driverId:row?.[fields.driverId]??"",
          riderName:row?.[fields.riderName]??"",
          cod:row?.[fields.cod]??"",
          asf:row?.[fields.asf]??"",
          rsf:row?.[fields.rsf]??"",
          collectionStatus:fields.collectionStatus?row?.[fields.collectionStatus]??"": ""
        }));
        records.sort((a,b)=>{
          const aName=String(a.riderName??"").trim();
          const bName=String(b.riderName??"").trim();
          if(!aName&&!bName)return String(a.driverId??"").localeCompare(String(b.driverId??""),undefined,{numeric:true,sensitivity:"base"});
          if(!aName)return 1;
          if(!bName)return -1;
          return aName.localeCompare(bName,undefined,{numeric:true,sensitivity:"base"})||
            String(a.driverId??"").localeCompare(String(b.driverId??""),undefined,{numeric:true,sensitivity:"base"});
        });
        return records.map((record,index)=>[
          displayDate,
          "Badoc Hub",
          index+1,
          displayDate,
          record.driverId,
          record.riderName,
          record.cod,
          record.asf,
          record.rsf,
          record.collectionStatus
        ]);
      }

      function financeEodMatrixToTsv(matrix){
        if(!Array.isArray(matrix)||!matrix.length)return "";
        const tab=String.fromCharCode(9),lineBreak=String.fromCharCode(13,10);
        const clean=value=>{
          if(value===null||value===undefined)return "";
          const result=typeof value==="object"?JSON.stringify(value):String(value);
          return result.replaceAll(tab," ").replaceAll(String.fromCharCode(13)," ").replaceAll(String.fromCharCode(10)," ");
        };
        return matrix.map(row=>(Array.isArray(row)?row:[]).map(clean).join(tab)).join(lineBreak);
      }

            let financeSpXReportButton=null;
      let financeSpXReportPending=false;
      let financeSpXReportWatchdog=null;
      let financeSpXSyncAllState=null;
      const financeSpXCachedResults=Object.create(null);
      const financeSpXVisibleLabels={eod:"SPM",spp:"SPP",spm:"EOD"};
      function clearFinanceSpXReportWatchdog(){
        if(financeSpXReportWatchdog)clearTimeout(financeSpXReportWatchdog);
        financeSpXReportWatchdog=null;
      }
      function financeSpXSetCopyButtonsEnabled(enabled){
        const labels={spm:"EOD",spp:"SPP",eod:"SPM"};
        Object.keys(labels).forEach(key=>{
          const button=root.querySelector('[data-report-copy="finance-spx-'+key+'"]');
          if(button){
            button.disabled=!enabled;
            button.textContent="⧉ Copy "+labels[key];
          }
        });
      }
      function financeSpXFinishSyncAll(){
        const state=financeSpXSyncAllState;
        if(!state)return;
        clearFinanceSpXReportWatchdog();
        financeSpXReportPending=false;
        financeSpXReportButton=null;
        financeSpXSyncAllState=null;
        const button=state.button;
        const failed=state.failed||[];
        const completed=state.completed||[];
        financeSpXSetCopyButtonsEnabled(true);
        if(button){
          button.disabled=false;
          button.textContent="↻ Sync All";
          const readyText=completed.map(item=>item.label+" "+item.rowCount.toLocaleString()).join(" · ");
          const failedText=failed.map(item=>item.label+": "+item.message).join(" · ");
          const message=failed.length
            ?"Sync finished with "+completed.length+"/3 report(s) ready. "+(readyText?readyText+". ":"")+
              "Failed: "+failedText+". Run Sync All again to retry."
            :"All 3 Finance reports synced for "+state.date+". "+readyText+". Live Finance tables below are refreshed.";
          setStatus(button,message,failed.length?"warn":"success");
          window.__badocOperationModalFinish?.(
            failed.length?"Finance Sync Completed with Warnings":"Finance Sync All Complete",
            message,
            completed.map(item=>[item.label,item.rowCount.toLocaleString()+" row(s) ready"]).concat(
              failed.map(item=>[item.label,"Failed: "+item.message])
            ),
            failed.length?"info":"success"
          );
        }
      }
      function financeSpXRunNextSync(){
        const state=financeSpXSyncAllState;
        if(!state)return;
        if(state.nextIndex>=state.queue.length){
          financeSpXFinishSyncAll();
          return;
        }
        const task=state.queue[state.nextIndex++];
        state.active=task;
        financeSpXReportButton=state.button;
        if(state.button){
          state.button.dataset.financeReportKey=task.reportKey;
          state.button.textContent="Syncing "+task.label+" ("+state.nextIndex+"/3)…";
          setStatus(state.button,"Syncing "+task.label+" from SPX using the existing signed-in session…","info");
        }
        window.__badocOperationModalUpdate?.("Syncing "+task.label+" ("+state.nextIndex+"/3) from SPX…");
        clearFinanceSpXReportWatchdog();
        financeSpXReportWatchdog=setTimeout(()=>{
          financeSpXFailCurrentSync("Timed out waiting for the "+task.label+" Finance export. Check SPX and retry Sync All.");
        },12*60*1000);
        try{
          if(typeof postBadocSpxMessage!=="function")throw new Error("SPX bridge is not available on this dashboard page.");
          postBadocSpxMessage("BADOC_START_FINANCE_SPX_EXPORT",{reportKey:task.reportKey,selectedDate:state.date});
        }catch(error){
          financeSpXFailCurrentSync(error?.message||String(error));
        }
      }
      function financeSpXFailCurrentSync(message,reportKey){
        const state=financeSpXSyncAllState;
        if(!state||!state.active)return;
        if(reportKey&&String(reportKey)!==state.active.reportKey)return;
        clearFinanceSpXReportWatchdog();
        const failure=String(message||"SPX Finance export failed.");
        state.failed.push({label:state.active.label,message:failure});
        state.active=null;
        // A timeout may leave the SPX job running in the extension. Stop the
        // queue in that case; ordinary per-report errors can continue safely.
        if(/timed out|stopped reporting progress/i.test(failure)){
          state.nextIndex=state.queue.length;
          financeSpXRunNextSync();
        }else{
          setTimeout(financeSpXRunNextSync,500);
        }
      }
      function financeLiveHtml(value){
        return String(value??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
      }
      function financeLiveValue(row,aliases){
        const keys=Object.keys(row||{});
        for(const alias of aliases){
          const key=keys.find(name=>financeLocalNorm(name)===financeLocalNorm(alias));
          if(key)return row?.[key]??"";
        }
        return "";
      }
      function financeLiveNumber(value){
        const raw=String(value??"").replace(/[₱,\s]/g,"").trim();
        if(!raw)return 0;
        const parsed=Number(raw);
        return Number.isFinite(parsed)?parsed:0;
      }
      function financeLiveMoney(value){
        return new Intl.NumberFormat("en-PH",{style:"currency",currency:"PHP",minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(value)||0);
      }
      function financeLiveTable(headers,rows,emptyText){
        if(!rows.length)return '<div class="finance-live-empty-row">'+financeLiveHtml(emptyText)+'</div>';
        return '<div class="finance-live-table-wrap"><table class="finance-live-table"><thead><tr>'+
          headers.map(header=>'<th>'+financeLiveHtml(header)+'</th>').join("")+
          '</tr></thead><tbody>'+
          rows.map(row=>'<tr>'+row.map((cell,index)=>'<td'+(index>=3?' class="is-numeric"':'')+'>'+financeLiveHtml(cell)+'</td>').join("")+'</tr>').join("")+
          '</tbody></table></div>';
      }
      function financeSppPendingRiderSummary(rows){
        const groups=new Map();
        (Array.isArray(rows)?rows:[]).forEach(row=>{
          const id=String(financeLiveValue(row,["COD Driver ID","COD Driver Id"])||"").trim();
          const name=String(financeLiveValue(row,["COD Driver","COD Driver Name","Rider Name"])||"").trim()||"Unassigned / no COD rider";
          const key=(id||name).toUpperCase();
          if(!groups.has(key))groups.set(key,{id,name,parcels:0,cod:0,collected:0,pending:0});
          const group=groups.get(key);
          group.parcels++;
          group.cod+=financeLiveNumber(financeLiveValue(row,["COD Amount"]));
          group.collected+=financeLiveNumber(financeLiveValue(row,["COD Collected"]));
          const pending=financeLiveValue(row,["COD Pending"]);
          group.pending+=pending!==""?financeLiveNumber(pending):Math.max(0,financeLiveNumber(financeLiveValue(row,["COD Amount"]))-financeLiveNumber(financeLiveValue(row,["COD Collected"])));
        });
        return Array.from(groups.values()).sort((a,b)=>b.pending-a.pending||a.name.localeCompare(b.name,undefined,{sensitivity:"base"}));
      }
      function financeEodPartialRiderRows(rows){
        if(!Array.isArray(rows)||!rows.length)return [];
        return rows.filter(row=>String(financeLiveValue(row,["Collection Status"])).trim().toUpperCase()==="PARTIALLY COLLECTED")
          .map(row=>{
            const cod=financeLiveNumber(financeLiveValue(row,["COD Amount"]));
            const collected=financeLiveNumber(financeLiveValue(row,["COD Collected"]));
            const pendingSubmission=financeLiveValue(row,["COD Pending Submission"]);
            const pendingApproval=financeLiveValue(row,["COD Pending Approval"]);
            const hasPendingParts=pendingSubmission!==""||pendingApproval!=="";
            return {
              id:String(financeLiveValue(row,["Driver Id","Driver ID"])||"").trim(),
              name:String(financeLiveValue(row,["Driver Name","Driver","Rider Name"])||"").trim()||"Unknown rider",
              status:"Partially Collected",
              cod,collected,
              pending:hasPendingParts
                ?financeLiveNumber(pendingSubmission)+financeLiveNumber(pendingApproval)
                :Math.max(0,cod-collected)
            };
          })
          .sort((a,b)=>b.pending-a.pending||a.name.localeCompare(b.name,undefined,{sensitivity:"base"}));
      }
      function financeSpXRenderLiveViews(){
        const host=root.querySelector("[data-finance-live-view]");
        if(!host)return;
        const spp=financeSpXCachedResults.spp;
        const eod=financeSpXCachedResults.spm;
        if(!spp&&!eod){
          host.innerHTML='<div class="finance-live-empty">Press <strong>Sync All</strong> to load the latest EOD and SPP collection data. Results will appear here—nothing needs to be copied.</div>';
          return;
        }
        const pendingRows=financeSppPendingRiderSummary(spp?.rows||[]);
        const partialRows=financeEodPartialRiderRows(eod?.rows||[]);
        const pendingParcels=(spp?.rows||[]).length;
        const pendingRiders=pendingRows.length;
        const pendingAmount=pendingRows.reduce((sum,row)=>sum+row.pending,0);
        const partialAmount=partialRows.reduce((sum,row)=>sum+row.pending,0);
        const pendingSection=spp
          ?'<section class="finance-live-section">'+
            '<div class="finance-live-heading"><div><h4>Pending COD — Delivering</h4><p>Only parcels whose current Planning Board status is Delivering and whose COD balance is above zero.</p></div><span class="finance-live-count">'+pendingParcels.toLocaleString()+' parcels</span></div>'+
            '<div class="finance-live-metrics">'+
              '<div class="finance-live-metric"><strong>'+pendingRiders.toLocaleString()+'</strong><span>Riders with pending COD</span></div>'+
              '<div class="finance-live-metric"><strong>'+pendingParcels.toLocaleString()+'</strong><span>Delivering parcels</span></div>'+
              '<div class="finance-live-metric"><strong>'+financeLiveMoney(pendingAmount)+'</strong><span>Total COD pending</span></div>'+
            '</div>'+
            financeLiveTable(["COD Driver ID","Rider Name","Parcels","COD Amount","COD Collected","Pending COD"],
              pendingRows.map(row=>[row.id||"—",row.name,row.parcels.toLocaleString(),financeLiveMoney(row.cod),financeLiveMoney(row.collected),financeLiveMoney(row.pending)]),
              "No Delivering parcels have an outstanding COD balance.")+
            '<div class="finance-live-source">Source: SPX SPP matched against current Planning Board status by tracking number.</div>'+
          '</section>'
          :'<section class="finance-live-section"><div class="finance-live-heading"><div><h4>Pending COD — Delivering</h4><p>Waiting for SPP data from Sync All.</p></div></div></section>';
        const partialSection=eod
          ?'<section class="finance-live-section">'+
            '<div class="finance-live-heading"><div><h4>Partially Collected Riders</h4><p>Riders marked Partially Collected in the SPX EOD driver-account report.</p></div><span class="finance-live-count">'+partialRows.length.toLocaleString()+' riders</span></div>'+
            '<div class="finance-live-metrics">'+
              '<div class="finance-live-metric"><strong>'+partialRows.length.toLocaleString()+'</strong><span>Partially collected riders</span></div>'+
              '<div class="finance-live-metric"><strong>'+financeLiveMoney(partialAmount)+'</strong><span>Outstanding COD components</span></div>'+
              '<div class="finance-live-metric"><strong>'+financeLiveMoney(partialRows.reduce((sum,row)=>sum+row.collected,0))+'</strong><span>COD collected</span></div>'+
            '</div>'+
            financeLiveTable(["Driver ID","Rider Name","Collection Status","COD Amount","COD Collected","COD Pending"],
              partialRows.map(row=>[row.id||"—",row.name,row.status,financeLiveMoney(row.cod),financeLiveMoney(row.collected),financeLiveMoney(row.pending)]),
              "No partially collected riders were returned by the EOD report.")+
            '<div class="finance-live-source">Source: SPX EOD driver-account report. Pending uses Pending Submission + Pending Approval when supplied; otherwise COD Amount − COD Collected.</div>'+
          '</section>'
          :'<section class="finance-live-section"><div class="finance-live-heading"><div><h4>Partially Collected Riders</h4><p>Waiting for EOD data from Sync All.</p></div></div></section>';
        host.innerHTML=pendingSection+partialSection;
      }

      function financeSpXPrepareCachedResult(data){
        const reportKey=String(data.reportKey||"");
        const selectedDate=String(data.selectedDate||financeSpXSyncAllState?.date||"");
        const label=financeSpXVisibleLabels[reportKey]||"Finance";
        const rawRows=typeof parseCsvText==="function"?parseCsvText(String(data.csvText||"")):[];
        let local=financeRowsForCopy(rawRows,reportKey,selectedDate);
        if(reportKey==="spp"){
          const planningRows=typeof getParcelCountRows==="function"?getParcelCountRows():[];
          local=financeSppFilterDeliveringPendingCod(local.rows,planningRows);
        }
        const rows=Array.isArray(local.rows)?local.rows:[];
        let payload="";
        if(rows.length){
          const copyRows=reportKey==="eod"?financeEodCopyRows(rows,selectedDate):rows;
          const copyMatrix=reportKey==="spm"?financeEodCopyMatrix(rows,selectedDate):null;
          payload=reportKey==="spm"?financeEodMatrixToTsv(copyMatrix):rowsToTsv(copyRows);
        }
        if(rows.length&&!payload)throw new Error("The filtered SPX "+label+" rows could not be converted to spreadsheet rows.");
        const summary=reportKey==="spp"
          ?"Planning Board Delivering only · COD Pending = COD Amount − COD Collected"
          :reportKey==="spm"
            ?"Partially Collected rider view · SPX Collection Status"
            :"13 columns · Updated time = selected date · Approved only · Driver A–Z";
        const copySuccessMessage=rows.length
          ?"Copied "+rows.length.toLocaleString()+" "+label+" row(s)"+(reportKey==="spp"?" · "+summary:" for "+selectedDate+" · "+summary)+" · "+String(data.fileName||"SPX export")+"."
          :"No matching "+label+" rows were found in the synced SPX export.";
        return {
          reportKey,label,date:selectedDate,payload,rows,rowCount:rows.length,
          rawCount:Number(local.rawCount)||rawRows.length,
          fileName:String(data.fileName||"SPX export"),
          filterSummary:String(local.summary||summary),
          copySuccessMessage
        };
      }
      function financeSpXStartSyncAll(button){
        if(financeSpXReportPending){
          setStatus(button,"A Finance Sync All is already running. Wait for it to finish.","warn");
          return Promise.resolve(false);
        }
        return (async()=>{
          const date=String(assignmentTaskReportDate()).trim();
          if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error("Could not determine today's Manila report date.");
          const ensureBridge=window.__badocEnsureSpxBridge;
          if(typeof ensureBridge!=="function")throw new Error("The SPX extension check is unavailable. Refresh Badoc Hub and retry.");
          setStatus(button,"Checking SPX extension before Sync All…","info");
          const ready=await ensureBridge();
          if(!ready)throw new Error("Badoc Hub Extension is not connected. Reload the extension, sign in to SPX, refresh Badoc Hub, and retry.");
          ["eod","spp","spm"].forEach(key=>{delete financeSpXCachedResults[key];});
          financeSpXRenderLiveViews();
          financeSpXReportPending=true;
          financeSpXSyncAllState={
            button,date,nextIndex:0,active:null,completed:[],failed:[],
            queue:[
              {reportKey:"spm",label:"EOD"},
              {reportKey:"spp",label:"SPP"},
              {reportKey:"eod",label:"SPM"}
            ]
          };
          financeSpXSetCopyButtonsEnabled(false);
          window.__badocOperationModalStart?.(
            "Syncing SPX Finance Reports",
            "Syncing EOD, SPP, and SPM sequentially from the existing signed-in SPX session. No new tab will open…"
          );
          financeSpXRunNextSync();
          return true;
        })();
      }
      function finishFinanceSpXReportError(message){
        if(financeSpXSyncAllState?.active){
          financeSpXFailCurrentSync(message);
          return;
        }
        clearFinanceSpXReportWatchdog();
        financeSpXReportPending=false;
        const failure=String(message||"SPX Finance export failed.");
        const button=financeSpXReportButton;
        financeSpXReportButton=null;
        if(button){
          button.disabled=false;
          button.textContent="↻ Sync All";
          setStatus(button,failure,"error");
        }
        window.__badocOperationModalFinish?.("SPX Finance Export Failed",failure,[],"error");
      }

      let assignmentTaskReportButton=null;
      let assignmentTaskExportPending=false;
      let assignmentTaskReportWatchdog=null;
      let assignmentTaskSilentRequest=false;
      let assignmentTaskSilentActive=false;
      function clearAssignmentTaskReportWatchdog(){
        if(assignmentTaskReportWatchdog)clearTimeout(assignmentTaskReportWatchdog);
        assignmentTaskReportWatchdog=null;
      }
      function armAssignmentTaskReportWatchdog(timeoutMs,message){
        clearAssignmentTaskReportWatchdog();
        assignmentTaskReportWatchdog=setTimeout(()=>{
          assignmentTaskReportWatchdog=null;
          if(assignmentTaskExportPending)finishAssignmentTaskReportError(message);
        },timeoutMs);
      }
      function assignmentTaskReportDate(){
        try{
          if(typeof getBadocManilaDayBounds==="function")return getBadocManilaDayBounds().date;
          return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
        }catch(_){return new Date().toISOString().slice(0,10);}
      }
      function finishAssignmentTaskReportError(message){
        clearAssignmentTaskReportWatchdog();
        assignmentTaskExportPending=false;
        const silentExport=assignmentTaskSilentActive;
        assignmentTaskSilentActive=false;
        const failureMessage=String(message||"SPX Assignment Task export failed.");
        const button=assignmentTaskReportButton;
        assignmentTaskReportButton=null;
        if(button){
          button.disabled=false;
          button.textContent="⧉ Assignment Task";
          setStatus(button,failureMessage,"error");
        }
        if(!silentExport){
          window.__badocOperationModalFinish?.("Assignment Task Failed",failureMessage,[],"error");
        }
        window.dispatchEvent(new CustomEvent("badoc:assignment-task-error",{detail:{message:failureMessage}}));
      }

      let batchSearchReportButton=null;
      let batchSearchExportPending=false;
      let batchSearchReportWatchdog=null;
      function clearBatchSearchReportWatchdog(){
        if(batchSearchReportWatchdog)clearTimeout(batchSearchReportWatchdog);
        batchSearchReportWatchdog=null;
      }
      function armBatchSearchReportWatchdog(timeoutMs,message){
        clearBatchSearchReportWatchdog();
        batchSearchReportWatchdog=setTimeout(()=>{
          batchSearchReportWatchdog=null;
          if(batchSearchExportPending)finishBatchSearchReportError(message);
        },timeoutMs);
      }
      function batchSearchMatrixToTsv(matrix){
        if(!Array.isArray(matrix)||!matrix.length)return "";
        const quote=value=>{
          const text=String(value??"");
          return /[\t\r\n"]/.test(text)?'"'+text.replace(/"/g,'""')+'"':text;
        };
        return matrix.map(row=>(Array.isArray(row)?row:[]).map(quote).join(String.fromCharCode(9))).join(String.fromCharCode(13,10));
      }
      function batchSearchMatrixToHtml(matrix){
        const escape=value=>String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
        const rows=matrix.map(row=>"<tr>"+(Array.isArray(row)?row:[]).map(value=>"<td style=\"mso-number-format:'\\@';white-space:pre-wrap;\">"+escape(value)+"</td>").join("")+"</tr>").join("");
        return "<html><head><meta charset=\"utf-8\"></head><body><table><tbody>"+rows+"</tbody></table></body></html>";
      }
      async function copyBatchSearchMatrix(button,matrix,successMessage){
        if(!Array.isArray(matrix)||!matrix.length){setStatus(button,"No SPX source rows are loaded for this copy action yet.","warn");return false;}
        const plain=batchSearchMatrixToTsv(matrix);
        let copied=false;
        try{
          if(navigator.clipboard&&typeof navigator.clipboard.write==="function"&&typeof ClipboardItem==="function"&&window.isSecureContext){
            const item=new ClipboardItem({
              "text/html":new Blob([batchSearchMatrixToHtml(matrix)],{type:"text/html"}),
              "text/plain":new Blob([plain],{type:"text/plain"})
            });
            await navigator.clipboard.write([item]);
            copied=true;
          }
        }catch(_){}
        if(copied){setStatus(button,successMessage,"success");return true;}
        return copyText(button,plain,successMessage);
      }
      function finishBatchSearchReportError(message){
        clearBatchSearchReportWatchdog();
        batchSearchExportPending=false;
        const failureMessage=String(message||"SPX Batch Search Result export failed.");
        const button=batchSearchReportButton;
        batchSearchReportButton=null;
        if(button){
          button.disabled=false;
          button.textContent="⧉ Batch Search Result";
          setStatus(button,failureMessage,"error");
        }
        window.__badocOperationModalFinish?.("Batch Search Result Failed",failureMessage,[],"error");
      }
      function extractAssignmentTaskSpXTrackingNumbers(rows){
        if(!Array.isArray(rows)||!rows.length)throw new Error("Run Assignment Task first and wait for its CSV to load.");
        const first=rows.find(row=>row&&typeof row==="object")||{};
        const headers=Object.keys(first);
        const normalize=value=>String(value??"").normalize("NFKC").trim().toLowerCase().replace(/[^a-z0-9]/g,"");
        const aliases=new Set(["SPX Tracking Number","SPX tracking num","SPX TN","SPX Tracking No","Tracking Number","Tracking No"].map(normalize));
        let key=headers.find(header=>aliases.has(normalize(header)));
        if(!key){
          const fuzzy=headers.filter(header=>{
            const name=normalize(header);
            return name.includes("spx")&&(name.includes("trackingnumber")||name.includes("trackingnum")||name.endsWith("tn")||name.endsWith("trackingno"));
          });
          if(fuzzy.length===1)key=fuzzy[0];
        }
        if(!key){
          throw new Error("The Assignment Task CSV has no recognizable SPX Tracking Number column. Available columns: "+headers.join(", "));
        }
        // Assignment Task is the master input: retain every non-empty tracking
        // number in source-row order, including duplicates and SPEPH-prefixed IDs.
        // The extension deduplicates only the SPX lookup requests, not the output.
        const numbers=[];
        let invalid=0;
        rows.forEach(row=>{
          const value=String(row?.[key]??"").normalize("NFKC").trim().replace(/\s+/g,"");
          if(!value)return;
          numbers.push(value);
          if(!/^[A-Z0-9_-]{6,60}$/i.test(value))invalid++;
        });
        if(!numbers.length)throw new Error("No non-empty SPX Tracking Numbers were found in the Assignment Task column "+key+".");
        const uniqueCount=new Set(numbers.map(value=>value.toUpperCase())).size;
        return {numbers,column:key,invalid,rowCount:numbers.length,uniqueCount};
      }

      window.addEventListener("message",event=>{
        if(event.source!==window)return;
        const data=event.data||{};
        if(data.source!=="BADOC_SPX_BRIDGE")return;
        if(data.type==="BADOC_BRIDGE_DISCONNECTED"&&assignmentTaskExportPending){
          finishAssignmentTaskReportError("Badoc Hub Extension disconnected during the Assignment Task export. Reload the extension in chrome://extensions, refresh Badoc Hub, and retry.");
          return;
        }
        if(data.type==="BADOC_BRIDGE_DISCONNECTED"&&batchSearchExportPending){
          finishBatchSearchReportError("Badoc Hub Extension disconnected during SPX Batch Search. Reload the extension in chrome://extensions, refresh Badoc Hub, and retry.");
          return;
        }
        if(data.type==="BADOC_SPX_COMMAND_FORWARDED"&&data.kind==="assignment-task"){
          if(assignmentTaskReportButton){
            armAssignmentTaskReportWatchdog(15000,"The extension page bridge forwarded the Assignment Task command, but the background service worker did not acknowledge it within 15 seconds. Open chrome://extensions → Badoc Hub Extension → Service worker → Inspect, check for errors, then reload the extension and retry.");
            const progressMessage=data.message||"Assignment Task command forwarded. Waiting for the extension background worker…";
            setStatus(assignmentTaskReportButton,progressMessage,"info");
            window.__badocOperationModalUpdate?.(progressMessage);
          }
          return;
        }
        if(data.type==="BADOC_SPX_COMMAND_FORWARDED"&&data.kind==="batch-search-result"){
          if(batchSearchReportButton){
            armBatchSearchReportWatchdog(15000,"The Batch Search command reached the extension page bridge, but the background service worker did not acknowledge it within 15 seconds. Reload Badoc Hub Extension v1.7.1 and refresh Badoc Hub.");
            const progressMessage=data.message||"Batch Search command forwarded. Waiting for the extension background worker…";
            setStatus(batchSearchReportButton,progressMessage,"info");
            window.__badocOperationModalUpdate?.(progressMessage);
          }
          return;
        }
        if(data.type==="BADOC_SPX_BATCH_SEARCH_PROGRESS"){
          if(batchSearchReportButton){
            armBatchSearchReportWatchdog(8*60*1000,"SPX Batch Search stopped reporting progress for 8 minutes. Check the Order Tracking tab and extension service worker, then retry.");
            const progressMessage=data.message||"Running SPX Batch Search and export…";
            setStatus(batchSearchReportButton,progressMessage,"info");
            window.__badocOperationModalUpdate?.(progressMessage);
          }
          return;
        }
        if(data.type==="BADOC_SPX_BATCH_SEARCH_CSV"){
          clearBatchSearchReportWatchdog();
          try{
            const matrix=Array.isArray(data.sourceMatrix)
              ?data.sourceMatrix.map(row=>Array.isArray(row)?row.map(value=>String(value??"")):[])
              :[];
            if(matrix.length<2)throw new Error("SPX returned a Batch Search result without its original ordered header and data rows.");
            const sourceHeaders=Array.isArray(data.headers)?data.headers.map(value=>String(value??"")):matrix[0].map(value=>String(value??""));
            if(sourceHeaders.length!==matrix[0].length||sourceHeaders.some((value,index)=>value!==String(matrix[0][index]??""))){
              throw new Error("The SPX source header sequence does not match the copied file. No columns were rearranged.");
            }
            window.__badocBatchSearchResultMatrix=matrix;
            window.__badocBatchSearchResultRows=matrix.slice(1);
            window.__badocBatchSearchResultHeaders=sourceHeaders;
            window.__badocBatchSearchResultMeta={
              selectedDate:String(data.selectedDate||assignmentTaskReportDate()),
              sourceTaskId:String(data.sourceTaskId||""),
              inputCount:Number(data.inputCount||0),
              chunkCount:Number(data.chunkCount||1),
              downloadedFileName:String(data.downloadedFileName||""),
              downloadedFileRows:Number(data.downloadedFileRows||0),
              rowCount:Number(data.rowCount||Math.max(0,matrix.length-1)),
              matchedCount:Number(data.matchedCount||0),
              notFoundCount:Number(data.notFoundCount||0),
              failedCount:Number(data.failedCount||0),
              failedBatchCount:Number(data.failedBatchCount||0),
              fileName:String(data.fileName||"batch_search_result.csv"),
              savedAt:Date.now()
            };
            batchSearchExportPending=false;
            const button=batchSearchReportButton;
            batchSearchReportButton=null;
            const meta=window.__badocBatchSearchResultMeta;
            const summary="Completed "+meta.inputCount.toLocaleString()+" Assignment Task tracking-number row(s) · "+meta.matchedCount.toLocaleString()+" found · "+meta.notFoundCount.toLocaleString()+" not found"+(meta.failedCount?" · "+meta.failedCount.toLocaleString()+" failed":"")+". Copy the full results below.";
            const failureDetail=meta.failedCount
              ?("One or more SPX search batches failed. "+meta.failedCount.toLocaleString()+" TN(s) were not completed; the downloaded SPX rows shown here were not replaced with generated result columns.")
              :"";
            const copyTarget=button||root.querySelector('[data-report-copy="batch-search-result"]');
            window.__badocOperationModalSetCopy?.("Copy Results",()=>copyBatchSearchMatrix(
              copyTarget,
              matrix,
              "Copied "+meta.rowCount.toLocaleString()+" downloaded SPX result row(s), including all original columns and header positions."
            ));
            if(button){
              button.disabled=false;
              button.textContent="⧉ Batch Search Result ("+meta.rowCount.toLocaleString()+")";
              setStatus(button,summary,meta.failedCount?"warn":"success");
            }
            const batchDetails=[
              ["Assignment Task rows",meta.inputCount.toLocaleString()],
              ["Found",meta.matchedCount.toLocaleString()],
              ["Not found",meta.notFoundCount.toLocaleString()],
              ["Failed",meta.failedCount.toLocaleString()]
            ];
            window.__badocOperationModalFinish?.(
              meta.failedCount?"Batch Search Result Completed with Warnings":"Batch Search Result Loaded",
              meta.failedCount?failureDetail:summary,
              batchDetails,
              meta.failedCount?"info":"success"
            );
          }catch(error){finishBatchSearchReportError(error?.message||String(error));}
          return;
        }
        if(data.type==="BADOC_SPX_BATCH_SEARCH_ERROR"){
          finishBatchSearchReportError(data.message||"SPX Batch Search Result export failed.");
          return;
        }
        if(data.type==="BADOC_SPX_ERROR"&&data.kind==="batch-search-result"){
          finishBatchSearchReportError(data.message||"SPX Batch Search Result export failed.");
          return;
        }
        if(data.type==="BADOC_SPX_FINANCE_PROGRESS"){
          const state=financeSpXSyncAllState;
          if(state&&state.active&&String(data.reportKey||state.active.reportKey)===state.active.reportKey){
            clearFinanceSpXReportWatchdog();
            financeSpXReportWatchdog=setTimeout(()=>financeSpXFailCurrentSync(
              "SPX Finance export stopped reporting progress. Check the SPX tab and extension service worker, then retry Sync All."
            ),12*60*1000);
            const message=String(data.message||("Exporting "+state.active.label+" from SPX…"));
            if(state.button)setStatus(state.button,message,"info");
            window.__badocOperationModalUpdate?.(message);
          }
          return;
        }
        if(data.type==="BADOC_SPX_FINANCE_CSV"){
          (async()=>{
            const state=financeSpXSyncAllState;
            const reportKey=String(data.reportKey||"");
            if(!state||!state.active||state.active.reportKey!==reportKey)return;
            clearFinanceSpXReportWatchdog();
            try{
              const cached=financeSpXPrepareCachedResult(data);
              financeSpXCachedResults[reportKey]=cached;
              financeSpXRenderLiveViews();
              state.completed.push({label:cached.label,rowCount:cached.rowCount,fileName:cached.fileName});
              const copyButton=root.querySelector('[data-report-copy="finance-spx-'+reportKey+'"]');
              if(copyButton){
                copyButton.disabled=true;
                copyButton.textContent="⧉ Copy "+cached.label+(cached.rowCount?" ("+cached.rowCount.toLocaleString()+")":"");
              }
              const message=cached.rowCount
                ?cached.label+" synced · "+cached.rowCount.toLocaleString()+" row(s) ready to copy."
                :cached.label+" synced · no matching rows for the selected filters.";
              if(state.button)setStatus(state.button,message,"success");
            }catch(error){
              state.failed.push({label:state.active.label,message:String(error?.message||error)});
            }
            state.active=null;
            // Let the extension finish releasing the completed SPX export job
            // before starting the next report in the sequence.
            setTimeout(financeSpXRunNextSync,500);
          })();
          return;
        }
        if(data.type==="BADOC_SPX_FINANCE_ERROR"){
          const state=financeSpXSyncAllState;
          if(state?.active){
            financeSpXFailCurrentSync(data.message||"SPX Finance export failed.",String(data.reportKey||""));
          }else{
            finishFinanceSpXReportError(data.message||"SPX Finance export failed.");
          }
          return;
        }
                if(data.type==="BADOC_SPX_ASSIGNMENT_TASK_PROGRESS"){
          if(assignmentTaskReportButton){
            armAssignmentTaskReportWatchdog(6*60*1000,"Assignment Task export stopped reporting progress for 6 minutes. Check the Badoc Hub Extension service worker in chrome://extensions, reload the extension, refresh Badoc Hub, and retry.");
            const progressMessage=data.message||"Exporting Assignment Task directly from SPX…";
            setStatus(assignmentTaskReportButton,progressMessage,"info");
            window.__badocOperationModalUpdate?.(progressMessage);
          }
          return;
        }
        if(data.type==="BADOC_SPX_ASSIGNMENT_TASK_CSV"){
          clearAssignmentTaskReportWatchdog();
          try{
            const rows=typeof parseCsvText==="function"?parseCsvText(String(data.csvText||"")):[];
            if(!rows.length)throw new Error("SPX returned an empty Assignment Task file.");
            window.__badocAssignmentTaskRows=rows;
            window.__badocAssignmentTaskMeta={
              selectedDate:String(data.selectedDate||assignmentTaskReportDate()),
              taskId:String(data.taskId||""),
              fileName:String(data.fileName||"assignment_task.csv"),
              savedAt:Date.now()
            };
            window.dispatchEvent(new CustomEvent("badoc:assignment-task-updated",{detail:{date:window.__badocAssignmentTaskMeta.selectedDate,rowCount:rows.length}}));
            assignmentTaskExportPending=false;
            const button=assignmentTaskReportButton;
            assignmentTaskReportButton=null;
            const silentExport=assignmentTaskSilentActive;
            assignmentTaskSilentActive=false;
            const assignmentSummary=silentExport
              ?"Loaded "+rows.length.toLocaleString()+" Assignment Task row(s) from SPX for the Performance report · "+window.__badocAssignmentTaskMeta.selectedDate+"."
              :"Loaded "+rows.length.toLocaleString()+" Assignment Task row(s) from SPX · "+window.__badocAssignmentTaskMeta.selectedDate+". Use Copy Results in the dialog or click the report button again.";
            if(!silentExport){
              const copyTarget=button||root.querySelector('[data-report-copy="assignment-task"]');
              window.__badocOperationModalSetCopy?.("Copy Results",async()=>{
                const copied=await copyText(
                  copyTarget,
                  rowsToTsv(rows),
                  "Copied "+rows.length.toLocaleString()+" Assignment Task row(s) from SPX · Created Date: "+window.__badocAssignmentTaskMeta.selectedDate+"."
                );
                if(copied)window.__badocOperationModalDismiss?.();
                return copied;
              });
            }
            if(button){
              button.disabled=false;
              button.textContent="⧉ Assignment Task ("+rows.length.toLocaleString()+")";
              setStatus(button,assignmentSummary,"success");
            }
            if(!silentExport){
              window.__badocOperationModalFinish?.(
                "Assignment Task Loaded",
                assignmentSummary,
                [["Rows loaded",rows.length.toLocaleString()],["Created Date",window.__badocAssignmentTaskMeta.selectedDate],["Source","SPX"]],
                "success"
              );
            }
          }catch(error){finishAssignmentTaskReportError(error?.message||String(error));}
          return;
        }
        if(data.type==="BADOC_SPX_ASSIGNMENT_TASK_ERROR"){
          finishAssignmentTaskReportError(data.message||"SPX Assignment Task export failed.");
          return;
        }
        if(data.type==="BADOC_SPX_ERROR"&&data.kind==="assignment-task"){
          finishAssignmentTaskReportError(data.message||"SPX Assignment Task export failed.");
        }
      });

      // Fallback reader for the exact locally saved SPX Pickup exports used by
      // the Pickup menu. Reports must not depend on a Pickup-page DOM element.
      const reportPickupDateFormatter=new Intl.DateTimeFormat("en-CA",{
        timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"
      });
      const reportPickupNorm=value=>String(value??"").normalize("NFKC").trim().toLowerCase().replace(/[^a-z0-9]/g,"");
      function reportPickupValue(row,aliases,pattern){
        const keys=Object.keys(row||{});
        const normalized=new Map(keys.map(key=>[reportPickupNorm(key),key]));
        for(const alias of aliases){
          const key=normalized.get(reportPickupNorm(alias));
          if(key)return String(row[key]??"").trim();
        }
        if(pattern){
          const key=keys.find(name=>pattern.test(reportPickupNorm(name)));
          if(key)return String(row[key]??"").trim();
        }
        return "";
      }
      function reportPickupDateKey(value){
        const raw=String(value??"").trim();
        if(!raw)return "";
        const direct=raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
        if(direct)return `${direct[1]}-${String(direct[2]).padStart(2,"0")}-${String(direct[3]).padStart(2,"0")}`;
        const slash=raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
        if(slash)return `${slash[3]}-${String(slash[1]).padStart(2,"0")}-${String(slash[2]).padStart(2,"0")}`;
        let date=null;
        if(/^\d+(\.\d+)?$/.test(raw)){
          const number=Number(raw);
          if(number>100000000000)date=new Date(number);
          else if(number>1000000000)date=new Date(number*1000);
          else if(number>20000&&number<80000)date=new Date(Date.UTC(1899,11,30)+number*86400000);
        }else{
          date=new Date(raw.includes("T")?raw:raw.replace(/\s+/,"T"));
        }
        return date&&!Number.isNaN(date.getTime())?reportPickupDateFormatter.format(date):"";
      }
      function reportStoredPickupRows(kind){
        const storageKey=kind==="orders"
          ?"badoc_first_mile_orders_csv_local_v1"
          :"badoc_first_mile_tasks_csv_local_v1";
        let record=null;
        try{record=JSON.parse(localStorage.getItem(storageKey)||"null");}catch(_){}
        if(!record?.csvText||typeof parseCsvText!=="function")return [];
        const rows=parseCsvText(record.csvText);
        const today=typeof getBadocManilaDayBounds==="function"
          ?getBadocManilaDayBounds().date
          :reportPickupDateFormatter.format(new Date());
        return rows.filter(row=>{
          const rawDate=kind==="orders"
            ?reportPickupValue(row,["ETA","Estimated Time of Arrival","Estimated Arrival Time","Pickup ETA","Pickup Estimated Time","eta_date","eta_time","estimated_arrival_time"],/^eta(date|time)?$/i)
            :reportPickupValue(row,["Create Time","Task Create Time","Created Time","create_time","ctime"],/^createtime$|^taskcreatetime$|^ctime$/i);
          return reportPickupDateKey(rawDate)===today;
        });
      }
      async function copyStoredPickupExport(kind,button,label){
        const rows=reportStoredPickupRows(kind);
        if(!rows.length){
          setStatus(button,kind==="orders"
            ?"No Pickup Orders with ETA today are saved on this device. Sync Pickup Orders + Tasks in the Pickup menu first."
            :"No Pickup Tasks created today are saved on this device. Sync Pickup Orders + Tasks in the Pickup menu first.","warn");
          return false;
        }
        await copyText(button,rowsToTsv(rows),"Copied "+rows.length.toLocaleString()+" row(s) from the saved Pickup export: "+label+".");
        return true;
      }

      // Keep LM HUB INVENTORY aligned with the actual Planning Board dataset.
      // getParcelCountRows() merges the uploaded Parcel Count records with the
      // latest Forward/Return status snapshots and applies Planning Board rules.
      const lmInventoryHeaders=[
        "Order ID","SLS Tracking Number","Shopee Order SN","Longitude","Latitude",
        "Sort Code Name","Town Name","Location Type","Driver ID","Driver Name",
        "Driver Phone","Received Time","Current Station Received Time","Delivering Time",
        "Delivered Time","OnHold Time","OnHoldReason","Reschedule Date","Status",
        "Reject remark","COD Amount","Manifest Number","Order Account","Original ASF",
        "Rounding ASF","Total of On Hold Times","Reschedule Time","Delivery Attempts",
        "Bulky Type","SLA Target Date","Time to SLA","Payment Method","Current Station",
        "Shop ID","Shop Category","Zone ID","Zone","Destination Station","Next Station",
        "Pickup Station","Ros","Driver Contract Type","Pick Up Time","Collected Time",
        "Transported to sp time","SLA Tag","High Value","Specical Dg Type","Damaged Tag",
        "Return Destination","Chargeable Weight","Cache Type","Size Type"
      ];
      const lmInventoryStatusKeys=[
        "Parcel Status To","Status To","TO Status","To Status","Status To (Current)","Status"
      ];
      function lmInventoryStatusValue(row){
        for(const key of lmInventoryStatusKeys){
          if(row&&Object.prototype.hasOwnProperty.call(row,key)&&String(row[key]??"").trim()){
            return String(row[key]).trim();
          }
        }
        const key=Object.keys(row||{}).find(name=>/parcel\s*status\s*to|status\s*to|to\s*status/i.test(name));
        return key?String(row[key]??"").trim():"";
      }
      function lmInventoryStatusKey(value){
        return String(value??"").trim().toUpperCase().replace(/[_-]+/g," ").replace(/\s+/g," ").trim();
      }
      async function copyLmHubInventory(button){
        // Wait for the saved Forward/Return status snapshot to finish restoring
        // before reading the same merged rows used by Planning Board.
        if(window.__badocOnholdExportsReady)await window.__badocOnholdExportsReady;
        if(typeof getParcelCountRows!=="function"){
          setStatus(button,"Planning Board data source is unavailable on this page.","error");
          return;
        }
        const planningRows=getParcelCountRows();
        if(!Array.isArray(planningRows)||!planningRows.length){
          setStatus(button,"No Planning Board parcel data is loaded. Load the Parcel Count data first.","warn");
          return;
        }
        const allowedStatuses=new Set([
          "DELIVERING","DELIVERED","ONHOLD","ON HOLD","LMHUB ONHOLD","LMHUB ON HOLD"
        ]);
        const filtered=planningRows.filter(row=>{
          const station=String(row?.["Current Station"]??"").trim().replace(/\s+/g," ").toUpperCase();
          if(station!=="BADOC HUB")return false;
          return allowedStatuses.has(lmInventoryStatusKey(lmInventoryStatusValue(row)));
        });
        if(!filtered.length){
          setStatus(button,"No Planning Board rows match Delivering, Delivered, or OnHold with Current Station = Badoc Hub.","warn");
          return;
        }
        const outputRows=filtered.map(row=>{
          const output={};
          const planningStatus=lmInventoryStatusValue(row);
          lmInventoryHeaders.forEach(header=>{
            // The Inventory sheet has a single Status column. Put the Planning
            // Board's effective status there (including its OnHold mapping).
            output[header]=header==="Status"?planningStatus:(row?.[header]??"");
          });
          return output;
        });
        await copyText(
          button,
          rowsToTsv(outputRows),
          "Copied "+filtered.length.toLocaleString()+" Planning Board row(s) for LM HUB INVENTORY · Delivering, Delivered, OnHold · Current Station: Badoc Hub."
        );
      }
      root.addEventListener("click",async event=>{
        const tab=event.target.closest("[data-report-tab]");
        if(tab&&root.contains(tab)){activate(tab.dataset.reportTab,false);return;}
        const button=event.target.closest("[data-report-copy]");
        if(!button||!root.contains(button))return;
        const key=button.dataset.reportCopy;
        button.disabled=true;
        try{
          if(key==="lm-inventory"){
            await copyLmHubInventory(button);
          }else if(key==="fm-inventory"||key==="pickup-task-management"){
            const pickupCopySource=window.__badocCopyPickupRawExportRows;
            const kind=key==="fm-inventory"?"orders":"tasks";
            const label=key==="fm-inventory"?"FM Hub Inventory":"Pickup Task Management";
            if(typeof pickupCopySource==="function"){
              await pickupCopySource(kind,button,label);
            }else{
              // Read the same saved CSV and use the Pickup menu's date rule and TSV format.
              await copyStoredPickupExport(kind,button,label);
            }
          }else if(key==="assignment-task"){
            const silentExport=assignmentTaskSilentRequest;
            assignmentTaskSilentRequest=false;
            const rows=optionalRows("__badocAssignmentTaskRows");
            const meta=window.__badocAssignmentTaskMeta||{};
            const today=assignmentTaskReportDate();
            if(rows.length&&meta.selectedDate===today){
              await copyText(button,rowsToTsv(rows),"Copied "+rows.length.toLocaleString()+" Assignment Task row(s) from SPX · Created Date: "+today+".");
            }else if(assignmentTaskExportPending){
              setStatus(button,"SPX Assignment Task export is already running. Wait for the export result.","warn");
            }else{
              const ensureBridge=window.__badocEnsureSpxBridge;
              if(typeof ensureBridge!=="function"){
                const message="The Badoc Hub extension check is unavailable on this page. Refresh Badoc Hub and retry.";
                setStatus(button,message,"error");
                if(silentExport)window.dispatchEvent(new CustomEvent("badoc:assignment-task-error",{detail:{message}}));
                return;
              }
              setStatus(button,"Checking Badoc Hub Extension v1.7.1 and preparing the direct SPX export…","info");
              const bridgeReady=await ensureBridge();
              if(!bridgeReady){
                const message="Badoc Hub Extension v1.7.1 or later is required. Install or reload the extension, then refresh Badoc Hub and retry.";
                setStatus(button,message,"error");
                if(silentExport)window.dispatchEvent(new CustomEvent("badoc:assignment-task-error",{detail:{message}}));
                return;
              }
              assignmentTaskExportPending=true;
              assignmentTaskSilentActive=silentExport;
              assignmentTaskReportButton=button;
              if(!silentExport){
                window.__badocOperationModalStart?.(
                  "Loading Assignment Task",
                  "The extension is ready. Requesting today's Assignment Task directly from SPX…"
                );
              }
              button.textContent="Fetching Assignment Task…";
              setStatus(button,"Submitting Created Date "+today+" directly to SPX (no SPX tab required)…","info");
              if(typeof postBadocSpxMessage!=="function"){
                finishAssignmentTaskReportError("SPX bridge is not available on this dashboard page.");
              }else{
                armAssignmentTaskReportWatchdog(15000,"The Assignment Task request was not acknowledged by the extension within 15 seconds. Reload Badoc Hub Extension v1.7.1, refresh Test2, and retry. If this repeats, inspect the extension service worker for errors.");
                postBadocSpxMessage("BADOC_START_ASSIGNMENT_TASK_EXPORT",{selectedDate:today});
              }
            }
          }else if(key==="batch-search-result"){
            const resultMatrix=Array.isArray(window.__badocBatchSearchResultMatrix)?window.__badocBatchSearchResultMatrix:[];
            const resultMeta=window.__badocBatchSearchResultMeta||{};
            const today=assignmentTaskReportDate();
            if(resultMatrix.length>1&&resultMeta.selectedDate===today){
              await copyBatchSearchMatrix(button,resultMatrix,"Copied "+Math.max(0,resultMatrix.length-1).toLocaleString()+" downloaded SPX result row(s), including all original columns and header positions.");
            }else if(batchSearchExportPending){
              setStatus(button,"SPX Batch Search is already running. Wait for the export result.","warn");
            }else{
              const assignmentRows=optionalRows("__badocAssignmentTaskRows");
              const assignmentMeta=window.__badocAssignmentTaskMeta||{};
              if(!assignmentRows.length||assignmentMeta.selectedDate!==today){
                setStatus(button,"Run Assignment Task first and wait for today's CSV to load. Batch Search uses its SPX Tracking Number column.","warn");
                return;
              }
              const extracted=extractAssignmentTaskSpXTrackingNumbers(assignmentRows);
              const ensureBridge=window.__badocEnsureSpxBridge;
              if(typeof ensureBridge!=="function"){
                setStatus(button,"The Badoc Hub extension check is unavailable. Refresh Badoc Hub and retry.","error");
                return;
              }
              setStatus(button,"Checking Badoc Hub Extension v1.7.1 and preparing "+extracted.numbers.length.toLocaleString()+" SPX Tracking Number(s)…","info");
              const bridgeReady=await ensureBridge();
              if(!bridgeReady){
                setStatus(button,"Badoc Hub Extension v1.7.1 or later is required. Install or reload the extension, then refresh Badoc Hub.","error");
                return;
              }
              batchSearchExportPending=true;
              window.__badocBatchSearchResultMatrix=null;
              window.__badocBatchSearchResultRows=[];
              window.__badocBatchSearchResultHeaders=[];
              batchSearchReportButton=button;
              window.__badocOperationModalStart?.(
                "Loading Batch Search Result",
                "Reading "+extracted.numbers.length.toLocaleString()+" Assignment Task row(s); searching "+extracted.uniqueCount.toLocaleString()+" unique SPX Tracking Number(s). Every source row will be included in the result…"
              );
              button.textContent="Searching SPX…";
              setStatus(button,"Using all "+extracted.numbers.length.toLocaleString()+" non-empty Assignment Task tracking-number row(s) from column "+extracted.column+" ("+extracted.uniqueCount.toLocaleString()+" unique lookup(s)). Duplicate rows will remain in the output.","info");
              armBatchSearchReportWatchdog(15000,"The Batch Search command was not forwarded to the extension within 15 seconds. Reload the extension and refresh Badoc Hub.");
              if(typeof postBadocSpxMessage!=="function"){
                finishBatchSearchReportError("SPX bridge is not available on this dashboard page.");
              }else{
                postBadocSpxMessage("BADOC_START_BATCH_SEARCH_EXPORT",{
                  selectedDate:today,
                  sourceTaskId:String(assignmentMeta.taskId||""),
                  trackingNumbers:extracted.numbers
                });
              }
            }
          }else if(key==="messenger-report"){
            const date=String(assignmentTaskReportDate()).trim();
            if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error("Could not determine today's Manila report date.");
            button.textContent="Preparing Messenger…";
            setStatus(button,"Building today's top performers and checking Invalid POOH records…","info");
            const result=await buildMessengerReport(date);
            const copied=await copyText(button,result.text,"Copied Messenger report for "+reportLongManilaDate(date)+".");
            if(copied&&result.warning)setStatus(button,result.warning,"warn");
          }else if(key==="seatalk-report"){
            const date=String(assignmentTaskReportDate()).trim();
            if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error("Could not determine today's Manila report date.");
            button.textContent="Preparing SeaTalk…";
            setStatus(button,"Refreshing today's EOD totals from the dashboard…","info");
            const payload=buildSeatalkReport(date);
            await copyText(button,payload,"Copied SeaTalk EOD report for "+reportLongManilaDate(date)+".");
          }else if(key==="pickup"){
            const existing=document.getElementById("copyFirstMileForSheet");
            if(existing&&!existing.disabled){
              setStatus(button,"Preparing Pickup rows for your spreadsheet…","info");
              const result=await new Promise(resolve=>{
                let settled=false;
                let timeoutId=null;
                const finish=detail=>{
                  if(settled)return;
                  settled=true;
                  if(timeoutId!==null)clearTimeout(timeoutId);
                  window.removeEventListener("badoc:pickup-sheet-copy-result",onResult);
                  resolve(detail||{copied:false,state:"error",message:"Pickup copy did not return a result. Open Pickup and retry Copy for Sheet."});
                };
                const onResult=event=>finish(event.detail);
                window.addEventListener("badoc:pickup-sheet-copy-result",onResult);
                timeoutId=setTimeout(()=>finish({
                  copied:false,state:"error",
                  message:"Pickup copy did not finish. Open Pickup and retry Copy for Sheet."
                }),60000);
                existing.click();
              });
              setStatus(button,result.message||"Pickup copy finished.",result.state||(result.copied?"success":"error"));
            }else setStatus(button,"No Pickup rows are loaded. Sync Pickup Orders + Tasks first.","warn");
          }else if(key==="performance"){
            const date=String(assignmentTaskReportDate()).trim();
            if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error("Could not determine today's Manila report date.");
            button.textContent="Preparing Performance…";
            const assignment=await ensurePerformanceAssignmentTask(date,button);
            setStatus(button,"Assignment Task ready. Reading Actual Scanned by Riders totals…","info");
            const result=await buildPerformanceReportRows(date,assignment.rows);
            if(!result.rows.length){
              setStatus(button,"No Performance rows were produced from Actual Scanned by Riders.","warn");
              return;
            }
            let sheetWarning="";
            try{
              const invalidPooh=await applyPerformanceInvalidPoohSheet(result.rows,date);
              result.rows=invalidPooh.rows;
              const invalidCount=result.rows.reduce((sum,row)=>sum+(Number(row["INVALID POOH"]||0)||0),0);
              sheetWarning=invalidPooh.index.matchingInvalidRows
                ?"Google Sheet loaded: "+invalidPooh.index.matchingInvalidRows.toLocaleString()+" Invalid POOH record row(s) matched "+invalidPooh.index.byRider.size.toLocaleString()+" rider(s)."
                :"Google Sheet loaded; no Invalid POOH records for "+date+". Fields are blank until matching ID and TRACKING NUMBER data is entered.";
              if(invalidCount)sheetWarning+=" Total Invalid POOH: "+invalidCount.toLocaleString()+".";
            }catch(error){
              sheetWarning="Invalid POOH Google Sheet was not loaded; INVALID POOH and REASON were left blank. "+String(error?.message||error);
            }
            const copied=await copyText(
              button,
              rowsToTsv(result.rows,false),
              "Copied "+result.rows.length.toLocaleString()+" Performance rider row(s), including available Invalid POOH data, without headers or dispatched summary."
            );
            if(copied&&(!result.atColumnFound||result.unmatchedAtCount)){
              const note=!result.atColumnFound
                ?"Copied "+result.rows.length.toLocaleString()+" rider row(s), but SPX Assignment Task CSV has no recognized Task ID column; AT Number is blank."
                :"Copied "+result.rows.length.toLocaleString()+" rider row(s); "+result.matchedAtCount.toLocaleString()+" AT Number(s) matched and "+result.unmatchedAtCount.toLocaleString()+" rider(s) have no matching AT Number.";
              setStatus(button,note,"warn");
            }
            if(copied&&sheetWarning)setStatus(button,sheetWarning,sheetWarning.startsWith("Invalid POOH Google Sheet was not loaded")?"warn":"success");
          }else if(key==="performance-summary"){
            const date=String(assignmentTaskReportDate()).trim();
            if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error("Could not determine today's Manila report date.");
            button.textContent="Preparing Summary…";
            const result=await buildPerformanceReportRows(date,[]);
            if(!result.rows.length){
              setStatus(button,"No Performance rows are available to calculate today's dispatched summary.","warn");
              return;
            }
            let sheetWarning="";
            try{
              const invalidPooh=await applyPerformanceInvalidPoohSheet(result.rows,date);
              result.rows=invalidPooh.rows;
              sheetWarning=invalidPooh.index.matchingInvalidRows
                ?"Google Sheet loaded: "+invalidPooh.index.matchingInvalidRows.toLocaleString()+" Invalid POOH record row(s) matched "+invalidPooh.index.byRider.size.toLocaleString()+" rider(s)."
                :"Google Sheet loaded; no Invalid POOH records for "+date+".";
            }catch(error){
              sheetWarning="Invalid POOH Google Sheet was not loaded; summary Invalid POOH total may be incomplete. "+String(error?.message||error);
            }
            const summaryRow=performanceBuildSummaryRow(result.rows,date);
            const copied=await copyPerformanceSummary(button,summaryRow);
            if(copied&&sheetWarning)setStatus(button,sheetWarning,sheetWarning.startsWith("Invalid POOH Google Sheet was not loaded")?"warn":"success");
          }else if(key==="finance-spx-sync-all"){
            await financeSpXStartSyncAll(button);
          }else if(key==="finance-spx-eod"||key==="finance-spx-spp"||key==="finance-spx-spm"){
            if(financeSpXReportPending){
              setStatus(button,"Finance Sync All is still running. Wait until all three reports are synced.","warn");
              return;
            }
            const reportKey=key==="finance-spx-eod"?"eod":key==="finance-spx-spp"?"spp":"spm";
            const label=financeSpXVisibleLabels[reportKey]||"Finance";
            const cached=financeSpXCachedResults[reportKey];
            const selectedDate=String(assignmentTaskReportDate()).trim();
            if(!cached||cached.date!==selectedDate){
              setStatus(button,"No current "+label+" data is synced. Click Sync All first.","warn");
              return;
            }
            if(!cached.payload){
              setStatus(button,"The synced "+label+" export has no rows to copy for "+selectedDate+". Run Sync All again after checking SPX filters.","warn");
              return;
            }
            await copyText(button,cached.payload,cached.copySuccessMessage);
          }else if(key==="consolidated"){
            const getRows=window.__badocGetActualScannedByRidersReportRows;
            if(typeof getRows!=="function"){
              setStatus(button,"Actual Scanned by Riders data source is not ready. Refresh Badoc Hub and retry.","error");
              return;
            }
            const rows=await getRows();
            if(!Array.isArray(rows)||!rows.length){
              setStatus(button,"No Actual Scanned by Riders records are loaded. Sync Assigned Today in Planning Board, then retry.","warn");
              return;
            }
            await copyText(
              button,
              rowsToTsv(rows,false),
              "Copied "+rows.length.toLocaleString()+" Actual Scanned by Riders summary row(s), without headers. Redeliver is displayed separately on the Consolidated card."
            );
          }
        }catch(error){
          setStatus(button,"Copy failed: "+String(error&&error.message||error),"error");
        }finally{
          if(key==="performance")button.textContent="⧉ Performance";
          if(key==="performance-summary")button.textContent="⧉ Dispatched Summary";
          if(key==="messenger-report")button.textContent="⧉ Copy for Messenger";
          if(key==="seatalk-report")button.textContent="⧉ Copy for SeaTalk";
          if((key==="assignment-task"&&assignmentTaskExportPending)||(key==="batch-search-result"&&batchSearchExportPending)||(key.startsWith("finance-spx-")&&financeSpXReportPending)){
            button.disabled=true;
          }else{
            button.disabled=false;
          }
        }
      });
      window.__badocRequestAssignmentTaskExport = function(options = {}) {
        const date = String(options.date || assignmentTaskReportDate());
        const rows = optionalRows("__badocAssignmentTaskRows");
        const meta = window.__badocAssignmentTaskMeta || {};
        if (rows.length && meta.selectedDate === date && options.force !== true) {
          window.dispatchEvent(new CustomEvent("badoc:assignment-task-updated",{detail:{date,rowCount:rows.length,reused:true}}));
          return {ok:true,reused:true,rowCount:rows.length,date};
        }
        if (assignmentTaskExportPending) return {ok:true,pending:true,date};
        const button = root.querySelector('[data-report-copy="assignment-task"]');
        if (!button) return {ok:false,message:"The existing SPX Assignment Task export control is missing from Reports."};
        // Use the same authenticated SPX export flow, but suppress its manual
        // completion dialog because Performance is waiting for the CSV itself.
        assignmentTaskSilentRequest=true;
        button.click();
        // The click listener consumes this synchronously. Clear it defensively
        // if the control could not enter its Assignment Task branch.
        assignmentTaskSilentRequest=false;
        return {ok:true,requested:true,date};
      };
      root.addEventListener("keydown",event=>{
        const current=event.target.closest("[data-report-tab]");
        if(!current)return;
        const index=tabs.indexOf(current);
        let next=index;
        if(event.key==="ArrowRight")next=(index+1)%tabs.length;
        else if(event.key==="ArrowLeft")next=(index-1+tabs.length)%tabs.length;
        else if(event.key==="Home")next=0;
        else if(event.key==="End")next=tabs.length-1;
        else return;
        event.preventDefault();
        activate(tabs[next].dataset.reportTab,true);
      });
    })();
  
