(()=>{
 let account=null,registration=null,busy=false,lastEvent='',enabled=false,lastSend='';
 const key=()=>account?'alak-turn-alerts:'+account.uid:'';
 const api=async(body,who=account)=>{if(!who)throw Error('Inicia sesión primero.');const r=await fetch('/api/turn-notifications',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json',Authorization:'Bearer '+await who.getIdToken()},body:JSON.stringify(body)});const data=await r.json();if(!r.ok)throw Error(data.error||'No se pudo guardar el aviso.');return data;};
 const supported=()=> 'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
 const worker=()=>registration?Promise.resolve(registration):navigator.serviceWorker.register('/turn-worker.js',{scope:'/'}).then(async()=>registration=await navigator.serviceWorker.ready);
 const update=()=>document.querySelectorAll('[data-turn-alert-button]').forEach(b=>{b.textContent=enabled?'♧ Avisos de turno activados':'♧ Activar avisos de turno';b.setAttribute('aria-pressed',String(enabled));});
 async function subscribe(who){
  const config=await api({action:'config'},who),reg=await worker();let sub=await reg.pushManager.getSubscription();
  if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:config.publicKey});
  if(account?.uid!==who.uid){await sub.unsubscribe();return;}
  await api({action:'subscribe',subscription:sub.toJSON(),page:location.pathname==='/jugador.html'?'/jugador.html':'/index.html'},who);
  localStorage.setItem('alak-push-device-owner',who.uid);
 }
 function open(){
  if(document.querySelector('.turn-alert-settings'))return;
  const d=document.createElement('dialog');d.className='turn-alert-settings';d.setAttribute('aria-label','Avisos de turno');
  d.innerHTML='<h2>Avisos de turno</h2><p>Recibe un aviso cuando llegue el turno de tu personaje, incluso con la app cerrada. Actívalo en cada teléfono que uses.</p><p>Tu personaje debe estar vinculado a tu cuenta en la lista de participantes del combate.</p><p data-status role="status"></p><div><button data-enable>Activar notificaciones</button><button data-disable>Desactivar</button><button data-close>Cerrar</button></div>';
  const status=d.querySelector('[data-status]'),enable=d.querySelector('[data-enable]'),disable=d.querySelector('[data-disable]');
  status.textContent=enabled?'Avisos activados en este dispositivo.':'Avisos desactivados en este dispositivo.';
  enable.disabled=enabled||!account||!supported();disable.disabled=!enabled;
  if(!supported())status.textContent='Este navegador no admite estos avisos. En iPhone, abre la app instalada desde la pantalla de inicio.';
  enable.onclick=async()=>{
   const who=account;if(!who||busy)return;busy=true;enable.disabled=true;
   try{const permission=await Notification.requestPermission();if(permission!=='granted')throw Error('Permite las notificaciones de Alak Hul en los ajustes del teléfono o navegador.');
    status.textContent='Conectando avisos…';await subscribe(who);if(account?.uid!==who.uid)return;
    enabled=true;localStorage.setItem(key(),'on');disable.disabled=false;status.textContent='Listo. Recibirás el aviso cuando comience tu turno.';update();
   }catch(e){status.textContent=e.message;enable.disabled=false;}finally{busy=false;}
  };
  disable.onclick=async()=>{
   if(busy)return;busy=true;disable.disabled=true;
   try{const sub=await (await worker()).pushManager.getSubscription();if(sub){await api({action:'unsubscribe',endpoint:sub.endpoint});await sub.unsubscribe();}
    enabled=false;localStorage.removeItem(key());localStorage.removeItem('alak-push-device-owner');enable.disabled=false;status.textContent='Avisos desactivados.';update();
   }catch(e){status.textContent=e.message;disable.disabled=false;}finally{busy=false;}
  };
  d.querySelector('[data-close]').onclick=()=>d.close();d.addEventListener('close',()=>d.remove());document.body.append(d);d.showModal();
 }
 function toast(entry){
  document.querySelector('.turn-alert-toast')?.remove();
  const box=document.createElement('aside');box.className='turn-alert-toast';box.setAttribute('role','status');
  const title=document.createElement('strong');title.textContent='¡Es tu turno, '+entry.name+'!';
  const button=document.createElement('button');button.textContent='Ver combate';button.onclick=()=>{openCombat();box.remove();};
  const close=document.createElement('button');close.textContent='×';close.setAttribute('aria-label','Cerrar aviso');close.onclick=()=>box.remove();box.append(title,button,close);document.body.append(box);
  navigator.vibrate?.([180,80,180]);setTimeout(()=>box.remove(),12000);
 }
 let pendingOpen=new URL(location.href).searchParams.get('combat')==='1';
 function openCombat(){window.alakNavigate?.('campaign');window.alakRestoreCampaignView?.('combat');document.querySelector('.quick-swords')?.click();}
 navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='alak-open-combat'){pendingOpen=true;if(account){openCombat();pendingOpen=false;}}});
 window.alakTurnNotifications={
  open,
  mount(host){if(host.querySelector('[data-turn-alert-button]'))return;const b=document.createElement('button');b.type='button';b.dataset.turnAlertButton='';b.onclick=open;host.append(b);update();},
  async bind(next){
   const previous=account;account=next;lastEvent='';lastSend='';enabled=!!next&&localStorage.getItem(key())==='on';update();
   if(!supported())return;
   if(!next){document.querySelector('.turn-alert-toast')?.remove();if(previous){try{const sub=await (await worker()).pushManager.getSubscription();if(sub){await sub.unsubscribe();await api({action:'unsubscribe',endpoint:sub.endpoint},previous);}}catch{}}return;}
   if(Notification.permission!=='granted'){enabled=false;update();return;}
   try{
    const previousOwner=localStorage.getItem('alak-push-device-owner');if(previousOwner&&previousOwner!==next.uid){const sub=await (await worker()).pushManager.getSubscription();await sub?.unsubscribe();}
    if(enabled)await subscribe(next);
   }catch{enabled=false;update();}
  },
  receive(data){
   if(pendingOpen&&account){pendingOpen=false;setTimeout(openCombat,200);const url=new URL(location.href);url.searchParams.delete('combat');history.replaceState(null,'',url);}
   const turn=data?.turnEvent,entry=data?.roster?.[data.turnIndex||0];
   const at=typeof turn?.at==='number'?turn.at:turn?.at?.toMillis?.();
   if(!enabled||!data.started||entry?.uid!==account?.uid||!turn?.id||turn.id===lastEvent||!Number.isFinite(at)||Date.now()-at>120000)return;
   lastEvent=turn.id;const k='alak-last-turn:'+account.uid;if(localStorage.getItem(k)===turn.id)return;localStorage.setItem(k,turn.id);
   if(document.visibilityState==='visible')toast(entry);
  },
  async send(data){
   if(!account||!data?.started||!data.turnEvent?.id||!data.roster?.[data.turnIndex||0]?.uid||lastSend===data.turnEvent.id)return;
   const eventId=data.turnEvent.id,who=account;lastSend=eventId;
   for(let attempt=0;attempt<3;attempt++){try{await api({action:'send',eventId},who);document.querySelector('[data-turn-delivery]')?.remove();return;}catch(e){if(attempt===2){lastSend='';
 const host=document.querySelector('[data-turn-alert-button]')?.parentElement;
 if(host){let notice=host.querySelector('[data-turn-delivery]');if(!notice){notice=document.createElement('p');notice.dataset.turnDelivery='';notice.setAttribute('role','status');host.append(notice);}notice.textContent='Turno guardado. No se pudo enviar el aviso; comprueba la conexión.';}
 return;}await new Promise(r=>setTimeout(r,1500*(attempt+1)));}}
  }
 };
})();
