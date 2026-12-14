/* Dashboard Backlogs visibility — shown from 3:00 PM Manila time only. */
(function(){
  "use strict";

  var selector='#homeDashboard .dashboard-status-card.backlogs[data-dashboard-detail="backlogs"]';

  function manilaMinutes(){
    var parts=new Intl.DateTimeFormat("en-GB",{
      timeZone:"Asia/Manila",
      hour:"2-digit",
      minute:"2-digit",
      hourCycle:"h23"
    }).formatToParts(new Date());
    var values={};
    parts.forEach(function(part){
      if(part.type!=="literal")values[part.type]=part.value;
    });
    return Number(values.hour||0)*60+Number(values.minute||0);
  }

  function updateVisibility(){
    var card=document.querySelector(selector);
    if(!card)return;

    var visible=manilaMinutes()>=15*60;
    card.hidden=!visible;

    if(visible){
      card.removeAttribute("hidden");
      card.style.removeProperty("display");
    }else{
      card.setAttribute("hidden","");
      card.style.setProperty("display","none","important");
    }
  }

  updateVisibility();
  window.setInterval(updateVisibility,10000);
  document.addEventListener("visibilitychange",function(){
    if(!document.hidden)updateVisibility();
  });
})();
