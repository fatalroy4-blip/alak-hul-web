(()=>{
 if(!window.alakPhoneApp?.())return;
 const navigation=document.querySelector('body>.tabs')||document.querySelector('body>.topbar');if(!navigation)return;
 const player=!!document.getElementById('workspace'),menu=document.createElement('details');menu.className='phone-app-menu';
 const summary=document.createElement('summary');summary.innerHTML='<span>☰ Menú</span><span>Alak Hul</span>';
 navigation.before(menu);menu.append(summary,navigation);
 navigation.addEventListener('click',event=>{if(event.target.closest('[data-tab],[data-view]')){menu.open=false;window.scrollTo(0,0);}});
 const bar=document.createElement('nav');bar.className='phone-app-navigation';bar.setAttribute('aria-label','Navegación de la app');
 const items=[['home','⌂','Inicio'],[player?'sheet':'character','♟','Personaje'],['campaign','⚔','Combate'],['more','☰','Más']];
 for(const [view,icon,label] of items){
  const b=document.createElement('button');b.type='button';b.dataset.appView=view;
  const glyph=document.createElement('span');glyph.textContent=icon;glyph.setAttribute('aria-hidden','true');const text=document.createElement('span');text.textContent=label;b.append(glyph,text);
  b.onclick=()=>{if(view==='more'){menu.open=!menu.open;scrollTo(0,0);return;}menu.open=false;window.alakNavigate?.(view);if(view==='campaign')window.alakRestoreCampaignView?.('combat');scrollTo(0,0);};bar.append(b);
 }
 const alerts=document.createElement('button');alerts.type='button';alerts.className='phone-app-alerts';alerts.textContent='♧ Avisos';alerts.onclick=()=>window.alakTurnNotifications?.open();navigation.prepend(alerts);
 document.body.append(bar);
 function sync(){
  const allowed=player?!document.getElementById('workspace').hidden:!document.documentElement.classList.contains('owner-locked');
  const inSheet=document.body.classList.contains('phone-sheet-active');bar.hidden=!allowed||inSheet;
  const view=window.alakNavigation?.get()?.view||'home';
  for(const b of bar.children)b.setAttribute('aria-current',b.dataset.appView===view||b.dataset.appView==='more'&&!items.slice(0,3).some(x=>x[0]===view)?'page':'false');
 }
 new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class']});
 const workspace=document.getElementById('workspace');if(workspace)new MutationObserver(sync).observe(workspace,{attributes:true,attributeFilter:['hidden']});
 new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['class']});setInterval(sync,600);sync();
})();
