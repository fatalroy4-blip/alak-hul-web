const webpush=require('web-push');
const {createHash}=require('node:crypto');
const {GetObjectCommand,PutObjectCommand,ListObjectsV2Command,DeleteObjectCommand}=require('@aws-sdk/client-s3');
const {identity,permissions,storage}=require('./images');
const hash=v=>createHash('sha256').update(v).digest('hex');
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const missing=e=>e.$metadata?.httpStatusCode===404||e.name==='NoSuchKey';
const conflict=e=>[409,412].includes(e.$metadata?.httpStatusCode);
let cachedKeys;
function unpack(v){
 if(!v)return null;
 if(v.stringValue!==undefined)return v.stringValue;
 if(v.timestampValue!==undefined)return Date.parse(v.timestampValue);
 if(v.booleanValue!==undefined)return v.booleanValue;
 if(v.integerValue!==undefined)return Number(v.integerValue);
 if(v.doubleValue!==undefined)return v.doubleValue;
 if(v.arrayValue)return (v.arrayValue.values||[]).map(unpack);
 if(v.mapValue)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,unpack(x)]));
 return null;
}
async function readCampaign(token){
 const r=await fetch('https://firestore.googleapis.com/v1/projects/alak-hul-web/databases/(default)/documents/campaigns/main',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw fail('No se pudo comprobar el turno de la mesa.',r.status===403?403:502);
 return Object.fromEntries(Object.entries((await r.json()).fields||{}).map(([k,v])=>[k,unpack(v)]));
}
function validSubscription(s){
 let url;try{url=new URL(s?.endpoint);}catch{throw fail('Suscripción inválida.');}
 const allowed=url.hostname==='fcm.googleapis.com'||url.hostname.endsWith('.push.services.mozilla.com')||url.hostname==='updates.push.services.mozilla.com'||url.hostname==='web.push.apple.com'||url.hostname.endsWith('.notify.windows.com');
 if(!allowed||url.protocol!=='https:'||url.port||url.username||url.password||s.endpoint.length>2048||!/^[-_A-Za-z0-9]{87}$/.test(s.keys?.p256dh||'')||!/^[-_A-Za-z0-9]{22}$/.test(s.keys?.auth||''))throw fail('Proveedor de notificaciones o claves no válidos.');
 return {endpoint:s.endpoint,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}};
}
async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 try{
  if(req.method!=='POST')return res.status(405).json({error:'Usa POST.'});
  if(req.headers.origin!=='https://'+req.headers.host)throw fail('Origen no permitido.',403);
  const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1],user=await identity(token);
  const access=await permissions(token,user.sub);if(!access.member)throw fail('No tienes acceso a esta mesa.',403);
  const body=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
  const {client,bucket}=storage();
  const get=async Key=>{try{const r=await client.send(new GetObjectCommand({Bucket:bucket,Key}));return {value:JSON.parse(await r.Body.transformToString()),etag:r.ETag};}catch(e){if(missing(e))return null;throw e;}};
  const put=(Key,value,conditions={})=>client.send(new PutObjectCommand({Bucket:bucket,Key,Body:JSON.stringify(value),ContentType:'application/json',...conditions}));
  const remove=Key=>client.send(new DeleteObjectCommand({Bucket:bucket,Key}));
  async function keys(){
   if(cachedKeys)return cachedKeys;
   const path='push/config/vapid.json',old=await get(path);if(old)return cachedKeys=old.value;
   const value=webpush.generateVAPIDKeys();
   try{await put(path,value,{IfNoneMatch:'*'});return cachedKeys=value;}catch(e){if(!conflict(e))throw e;const saved=await get(path);if(!saved)throw e;return cachedKeys=saved.value;}
  }
  if(body.action==='config')return res.status(200).json({publicKey:(await keys()).publicKey});
  const owner=hash(user.sub),prefix='push/subscriptions/'+owner+'/';
  if(body.action==='subscribe'){
   const subscription=validSubscription(body.subscription),id=hash(subscription.endpoint);
   const listing=await client.send(new ListObjectsV2Command({Bucket:bucket,Prefix:prefix,MaxKeys:11}));
   if((listing.Contents||[]).length>=10&&!listing.Contents.some(x=>x.Key===prefix+id+'.json'))throw fail('Ya tienes diez dispositivos registrados. Desactiva los avisos en uno antes de agregar otro.');
   const page=body.page==='/jugador.html'?body.page:'/index.html';
   await put('push/bindings/'+id+'.json',{owner});
   await put(prefix+id+'.json',{subscription,page,createdAt:Date.now()});
   return res.status(200).json({enabled:true});
  }
  if(body.action==='unsubscribe'){
   if(typeof body.endpoint!=='string'||body.endpoint.length>2048)throw fail('Dispositivo inválido.');
   await remove(prefix+hash(body.endpoint)+'.json');return res.status(200).json({enabled:false});
  }
  if(body.action!=='send')throw fail('Acción inválida.');
  if(!access.admin)throw fail('Solo el DM o propietario puede enviar el aviso.',403);
  const campaign=await readCampaign(token),entry=campaign.roster?.[campaign.turnIndex||0];
  if(!campaign.started||!entry?.uid||!campaign.turnEvent?.id||body.eventId!==campaign.turnEvent.id||Date.now()-campaign.turnEvent.at>120000)return res.status(200).json({sent:0,reason:'no-current-turn'});
  const recipient=await permissions(token,entry.uid);if(!recipient.member)return res.status(200).json({sent:0});
  const target=hash(entry.uid),list=await client.send(new ListObjectsV2Command({Bucket:bucket,Prefix:'push/subscriptions/'+target+'/',MaxKeys:10}));
  const vapid=await keys();let sent=0,failed=0;
  await Promise.all((list.Contents||[]).map(async object=>{
   const record=await get(object.Key);if(!record)return;
   const {subscription,page}=record.value,id=hash(subscription.endpoint),binding=await get('push/bindings/'+id+'.json');
   if(binding?.value.owner!==target)return;
   const receiptPath='push/receipts/'+id+'.json',old=await get(receiptPath),eventId=campaign.turnEvent.id;
   if(old?.value.eventId===eventId&&(old.value.done||old.value.until>Date.now()))return;
   let claim;try{claim=await put(receiptPath,{eventId,until:Date.now()+30000},{...(old?{IfMatch:old.etag}:{IfNoneMatch:'*'})});}catch(e){if(conflict(e))return;throw e;}
   try{
    validSubscription(subscription);
    await webpush.sendNotification(subscription,JSON.stringify({title:'¡Es tu turno!',body:String(entry.name||'Aventurero').slice(0,100)+' · Ronda '+(campaign.round||1),eventId,url:page+'?combat=1'}),{TTL:60,urgency:'high',topic:'alak-turn',timeout:8000,vapidDetails:{subject:'https://alak-hul-web.vercel.app',publicKey:vapid.publicKey,privateKey:vapid.privateKey}});
    sent++;await put(receiptPath,{eventId,done:true},{IfMatch:claim.ETag});
   }catch(e){
    if([404,410].includes(e.statusCode)){await remove(object.Key);await put(receiptPath,{eventId,done:true},{IfMatch:claim.ETag});}
    else{failed++;await put(receiptPath,{eventId,until:0},{IfMatch:claim.ETag});}
   }
  }));
  return res.status(failed?502:200).json({sent,...(failed?{error:'No se pudo entregar algún aviso. Se reintentará.'}:{})});
 }catch(e){return res.status(e.status||502).json({error:e.status?e.message:'No se pudo conectar el servicio de notificaciones.'});}
}
module.exports=handler;module.exports.validSubscription=validSubscription;module.exports.unpack=unpack;
