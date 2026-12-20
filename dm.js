import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.4.0/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js';
const auth=getAuth(initializeApp(window.ALAK_FIREBASE_CONFIG));
const $=id=>document.getElementById(id),main=document.querySelector('main'),nav=document.querySelector('nav'),form=document.querySelector('form');
const sections={
 scene:['Escenas','escena','Lugar, objetivo y pistas para dirigir la siguiente sesión.'],
 choice:['Decisiones','decisión','Anota qué eligió el grupo y cómo cambia la historia.'],
 enemy:['Enemigos','enemigo','Guarda estadísticas, tácticas y fotos del libro para consultarlas durante el combate.'],
 note:['Notas','nota','Anota PNJ, secretos, rumores o detalles que quieras recordar.']
};
const stats=['CA','PG','Velocidad','VD','FUE','DES','CON','INT','SAB','CAR'];
const fields={
 scene:['Resumen','Para leer en voz alta','Pistas y secretos','Si la party toma otro camino','Próxima escena'],
 choice:['Decisión de la party','Consecuencias','Cambios en la aventura','Pendientes'],
 enemy:['Tipo y tamaño','Ataques y daño','Rasgos y habilidades','Resistencias e inmunidades','Tácticas','Botín'],
 note:['Anotaciones','Pendientes']
};
let user,items=[],version='',kind='scene',selected,editing,photos=[],saving=false,revision=0;
const blobs=new Map();
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
function button(label,fn){const b=el('button',label);b.type='button';b.onclick=fn;return b;}
function lock(msg){
 revision++;main.hidden=true;$('gate').hidden=false;$('gate').textContent=msg;
 for(const d of document.querySelectorAll('dialog[open]'))d.close();
 for(const url of blobs.values())URL.revokeObjectURL(url);blobs.clear();items=[];editing=null;photos=[];
 for(const id of ['list','detail','fields','previews'])$(id).replaceChildren();
 $('viewer').querySelector('img').removeAttribute('src');$('search').value='';
}
async function api(body,photo){
 const gen=revision,token=await user.getIdToken();
 const r=await fetch('/api/dm'+(photo?'?photo='+photo:''),{cache:'no-store',method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const data=photo&&r.ok?await r.blob():await r.json();
 if(gen!==revision)throw Error('La sesión cambió.');
 if(!r.ok){if([401,403].includes(r.status))lock(data.error);throw Object.assign(Error(data.error),{status:r.status});}
 return data;
}
async function load(){
 try{const data=await api();items=data.items;version=data.version;main.hidden=false;$('gate').hidden=true;$('status').textContent='';render();}
 catch(e){if(main.hidden)$('gate').textContent=e.message;else $('status').textContent=e.message;}
}
const clean=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const current=()=>items.find(x=>x.id===selected);
function go(type,id){kind=type;selected=id;$('search').value='';render();}
const art={
 scene:'M4 28V10h4v4h4V7l4-5 4 5v7h4v-4h4v18H4ZM12 28v-6a4 4 0 0 1 8 0v6M16 9v4M8 18v3m16-3v3',
 choice:'M15 29V4h2v25M3 7h19l6 4-6 4H3ZM29 18H10l-6 4 6 4h19Z',
 enemy:'M7 14Q1 11 3 3q3 6 9 6m8 0q6-1 9-6 2 8-4 11M6 16Q6 7 16 7t10 9q0 6-6 7v5h-8v-5q-6-1-6-7Zm4-1 4 2-2 2q-3 0-2-4Zm12 0-4 2 2 2q3 0 2-4Zm-6 5-1 2h2ZM16 25v3',
 note:'M4 29 23 9M8 24Q6 8 29 3q-1 8-5 11l-6 1 4 2q-4 6-14 7ZM15 28h13'
};
function emblem(key){
 const icon=el('span');icon.className='emblem';icon.setAttribute('aria-hidden','true');
 icon.innerHTML='<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="'+art[key]+'"/></svg>';return icon;
}
for(const [key,[label]] of Object.entries(sections)){const b=button('',()=>go(key));b.dataset.kind=key;b.append(emblem(key),el('strong',label),el('span','0'));nav.append(b);}
function render(){
 main.dataset.kind=kind;for(const b of nav.children){b.setAttribute('aria-current',String(b.dataset.kind===kind));b.lastChild.textContent=items.filter(i=>i.kind===b.dataset.kind).length;}
 $('new').textContent='＋ Nueva '+sections[kind][1];if(kind==='enemy')$('new').textContent='＋ Nuevo enemigo';
 const q=clean($('search').value.trim());
 const rows=items.filter(x=>q?Object.entries(x).some(([k,v])=>!['photos','id','sceneId'].includes(k)&&clean(v).includes(q)):x.kind===kind).sort((a,b)=>Number(b.pin==='1')-Number(a.pin==='1'));
 const list=$('list'),detail=$('detail');list.replaceChildren();detail.replaceChildren();
 if(!rows.some(x=>x.id===selected))selected=rows[0]?.id;
 for(const x of rows){
  const b=button('',()=>{selected=x.id;render();if(matchMedia('(max-width:680px)').matches)detail.scrollIntoView({block:'start'});});
  b.append(el('strong',(x.pin==='1'?'★ ':'')+x.title),el('span',[sections[x.kind][0],x.phase,x.tags].filter(Boolean).join(' · ')));b.setAttribute('aria-current',String(x.id===selected));list.append(b);
 }
 const x=current();detail.classList.toggle('empty',!x);detail.dataset.kind=x?.kind||kind;if(!x){detail.append(emblem(kind),el('h2',q?'Sin coincidencias':sections[kind][0]),el('p',q?'Busca otra palabra o borra la búsqueda.':sections[kind][2]));return;}
 const line=el('div');line.className='line';line.append(el('small',[sections[x.kind][0],x.phase].filter(Boolean).join(' · ').toUpperCase()),button('Editar',()=>edit(x)));detail.append(line,el('h2',x.title));
 const chips=el('div');chips.className='chips';
 for(const tag of (x.tags||'').split(',').map(t=>t.trim()).filter(Boolean))chips.append(button('# '+tag,()=>{$('search').value=tag;render();}));
 detail.append(chips);
 if(x.kind==='enemy'){const grid=el('div');grid.className='stats';for(const k of stats){const cell=el('div');cell.append(el('small',k),el('strong',x[k]||'—'));grid.append(cell);}detail.append(grid);}
 for(const k of fields[x.kind])if(x[k]){const block=el('section');if(k==='Para leer en voz alta')block.className='read-aloud';block.append(el('h3',k),el('p',x[k]));detail.append(block);}
 const links=items.filter(y=>y.id===x.sceneId||y.sceneId===x.id);
 if(links.length){detail.append(el('h3','En esta escena'));const group=el('div');group.className='actions';for(const y of links)group.append(button(sections[y.kind][0]+' · '+y.title,()=>go(y.kind,y.id)));detail.append(group);}
 if(x.photos?.length){const gallery=el('div');gallery.className='photos';detail.append(el('h3','Referencias'),gallery);showPhotos(gallery,x.photos,false);}
 const actions=el('div');actions.className='actions';
 if(x.kind==='scene')actions.append(button('＋ Registrar decisión',()=>edit({kind:'choice',sceneId:x.id})),button('＋ Añadir enemigo',()=>edit({kind:'enemy',sceneId:x.id})));
 const remove=button('Eliminar',async()=>{if(!confirm('¿Eliminar «'+x.title+'»? Las entradas vinculadas se conservarán.'))return;try{await persist(items.filter(y=>y.id!==x.id).map(y=>y.sceneId===x.id?{...y,sceneId:''}:y));}catch(e){$('status').textContent=e.message;}});remove.className='danger';actions.append(remove);detail.append(document.createElement('hr'),actions);
}
async function showPhotos(host,ids,editable){
 host.replaceChildren();
 for(const id of ids){
  const cell=el('div'),img=el('img');img.alt='Cargando referencia…';
  const open=button('',()=>{if(!img.src)return;const large=$('viewer').querySelector('img');large.className='';large.src=img.src;$('viewer').showModal();});open.append(img);cell.append(open);host.append(cell);
  if(editable)cell.append(button('Quitar',()=>{photos=photos.filter(p=>p!==id);showPhotos(host,photos,true);}));
  (async()=>{try{if(!blobs.has(id))blobs.set(id,URL.createObjectURL(await api(null,id)));img.src=blobs.get(id);img.alt='Ampliar referencia';}catch{img.alt='Imagen no disponible';}})();
 }
}
function edit(x){
 editing=x;photos=[...(x.photos||[])];$('fields').replaceChildren();$('message').textContent='';$('upload').value='';
 $('heading').textContent=sections[x.kind][0]+' · '+(x.id?'Editar':'Crear');
 function field(key,label=key,type='textarea',options,host=$('fields')){
  const l=el('label',label),input=el(type);input.name=key;
  if(options)for(const [v,t] of options)input.add(new Option(t,v));
  if(type!=='select')input.maxLength=type==='textarea'?30000:180;
  input.value=x[key]||'';l.append(input);host.append(l);return input;
 }
 field('title',x.kind==='enemy'?'Nombre':'Título','input').required=true;
 field('tags','Palabras clave separadas por comas','input');
 if(x.kind==='scene')field('phase','Estado','select',['Por preparar','Lista','En curso','Completada'].map(v=>[v,v])).value=x.phase||'Por preparar';
 else field('sceneId','Escena relacionada','select',[['','Sin vincular'],...items.filter(y=>y.kind==='scene').map(y=>[y.id,y.title])]);
 field('pin','Mostrar primero','select',[['','No'],['1','★ Fijar arriba']]);
 if(x.kind==='enemy'){const grid=el('div');grid.className='stats';$('fields').append(grid);for(const k of stats)field(k,k,'input',null,grid);}
 for(const k of fields[x.kind])field(k);
 showPhotos($('previews'),photos,true);$('editor').showModal();$('editor').scrollTop=0;
}
async function upload(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Elige una foto JPG, PNG o WebP.');
 let blob=file;
 if(file.size>3*1024*1024){
  const bitmap=await createImageBitmap(file),canvas=el('canvas'),scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
  canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale;canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  for(const quality of [.92,.8,.65]){blob=await new Promise(done=>canvas.toBlob(done,'image/jpeg',quality));if(blob&&blob.size<=3145728)break;}
  if(!blob||blob.size>3145728)throw Error('La foto es demasiado grande. Recórtala y vuelve a intentar.');
 }
 const data=await new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result.split(',')[1]);reader.onerror=no;reader.readAsDataURL(blob);});
 return (await api({photo:data})).id;
}
async function persist(next){
 const resp=await api({items:next,version});items=next;version=resp.version;$('status').textContent='✓ Guardado en el cuaderno privado';render();
}
form.onsubmit=async e=>{
 e.preventDefault();if(saving)return;
 const x={kind:editing.kind,id:editing.id||crypto.randomUUID(),...Object.fromEntries(new FormData(form))};x.title=x.title.trim();
 if(!x.title){$('message').textContent='Escribe un título.';return;}
 const files=[...$('upload').files];if(files.length+photos.length>12){$('message').textContent='Puedes añadir hasta 12 fotos por entrada.';return;}
 saving=true;const gen=revision;for(const control of form.elements)control.disabled=true;
 try{
  $('message').textContent='Guardando…';const ids=[...photos];
  for(const f of files){if(gen!==revision)return;const id=await upload(f);if(!ids.includes(id))ids.push(id);}
  x.photos=ids;
  if(gen!==revision)return;
  const next=()=>[x,...items.filter(y=>y.id!==x.id)];
  try{await persist(next());}catch(err){
   if(err.status!==409)throw err;
   const latest=await api(),other=latest.items.find(y=>y.id===x.id);
   if(editing.id&&JSON.stringify(other)!==JSON.stringify(editing)){x.id=crypto.randomUUID();x.title+=' (copia)';}
   items=latest.items;version=latest.version;await persist(next());
  }
  $('editor').close();go(x.kind,x.id);
 }catch(err){$('message').textContent=err.message;}finally{saving=false;for(const control of form.elements)control.disabled=false;}
};
$('new').onclick=()=>edit({kind});$('refresh').onclick=load;$('search').oninput=render;
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>$('editor').close();
$('editor').oncancel=e=>{if(saving)e.preventDefault();};
$('viewer').querySelector('button').onclick=()=>$('viewer').close();
$('viewer').querySelector('img').onclick=e=>e.target.classList.toggle('zoom');
$('back').href=location.search==='?player'?'jugador.html':'index.html';
onAuthStateChanged(auth,account=>{lock('Comprobando acceso…');user=account;if(user)void load();else lock('Inicia sesión en Alak Hul con tu cuenta de DM o propietario.');});
addEventListener('pagehide',()=>lock('Comprobando acceso…'));
addEventListener('pageshow',e=>{if(e.persisted&&user)void load();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&user&&!$('editor').open)void load();});
