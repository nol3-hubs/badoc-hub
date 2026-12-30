(function(){
  const nav=document.getElementById("mobileBottomNav");
  if(!nav)return;
  function setActive(page){
    nav.querySelectorAll("button[data-mobile-page]").forEach(b=>{
      b.classList.toggle("active",b.dataset.mobilePage===page);
    });
  }
  nav.addEventListener("click",function(e){
    const b=e.target.closest("button[data-mobile-page]");
    if(!b)return;
    const page=b.dataset.mobilePage;
    const target=document.querySelector('.side button[data-page="'+page+'"]');
    if(target){
      target.click();
      setActive(page);
      return;
    }
    if(page==="upload"){
      const fallback=[...document.querySelectorAll(".side button")].find(x=>(x.textContent||"").toLowerCase().includes("upload"));
      if(fallback){fallback.click();setActive(page);}
    }
  });
  document.addEventListener("click",function(e){
    const pageButton=e.target.closest(".side button[data-page]");
    if(pageButton)setActive(pageButton.dataset.page);
  });
  setActive("homeDashboard");
})();