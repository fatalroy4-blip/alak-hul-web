const {GetObjectCommand,PutObjectCommand}=require('@aws-sdk/client-s3');
const {createHash}=require('node:crypto');
const {identity,permissions,storage,imageType}=require('./images');
const bookKey='dm/main/notebook.json';
const invalid=()=>Object.assign(Error('Revisa los campos y el tamaño de las notas.'),{status:400});
function validate(book){
 if(!Array.isArray(book)||book.length>1000||Buffer.byteLength(JSON.stringify(book))>2000000)throw invalid();
 const ids=new Set();
 for(const item of book){
  if(!item||!['scene','enemy','note','choice'].includes(item.kind)||!/^[-a-z0-9]{10,64}$/.test(item.id)||ids.has(item.id)||!item.title?.trim?.())throw invalid();
  ids.add(item.id);
  for(const [key,value] of Object.entries(item)){
   if(key==='photos'){
    if(!Array.isArray(value)||value.length>12||value.some(id=>!/^([a-f0-9]{64})$/.test(id)))throw invalid();
   }else if(typeof value!=='string'||value.length>30000)throw invalid();
  }
 }
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 try{
  if(!['GET','POST'].includes(req.method))return res.status(405).end();
  const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if(!token)return res.status(401).json({error:'Inicia sesión para abrir el cuaderno.'});
  const user=await identity(token);
  if(!(await permissions(token,user.sub)).admin)return res.status(403).json({error:'Solo el DM y el propietario pueden abrir este cuaderno.'});
  const {client,bucket:Bucket}=storage(),get=Key=>client.send(new GetObjectCommand({Bucket,Key}));
  if(req.method==='GET'){
   if(req.query.photo!==undefined){
    if(!/^[a-f0-9]{64}$/.test(req.query.photo))throw invalid();
    const obj=await get('dm/main/photos/'+req.query.photo);
    res.setHeader('Content-Type',obj.ContentType);return res.status(200).send(Buffer.from(await obj.Body.transformToByteArray()));
   }
   let obj;try{obj=await get(bookKey);}catch(e){if(e.name==='NoSuchKey'||e.$metadata?.httpStatusCode===404)return res.status(200).json({items:[],version:''});throw e;}
   return res.status(200).json({items:JSON.parse(await obj.Body.transformToString()),version:obj.ETag});
  }
  if(req.headers.origin!=='https://'+req.headers.host)return res.status(403).json({error:'Origen no permitido.'});
  const body=req.body||{};
  if(body.photo){
   if(typeof body.photo!=='string'||body.photo.length>4194304)throw invalid();
   const bytes=Buffer.from(body.photo,'base64'),[mime]=imageType(bytes),id=createHash('sha256').update(bytes).digest('hex');
   await client.send(new PutObjectCommand({Bucket,Key:'dm/main/photos/'+id,Body:bytes,ContentType:mime}));
   return res.status(200).json({id});
  }
  validate(body.items);
  if(typeof body.version!=='string'||body.version&&!/^"[a-fA-F0-9-]+"$/.test(body.version))throw invalid();
  const result=await client.send(new PutObjectCommand({Bucket,Key:bookKey,Body:JSON.stringify(body.items),ContentType:'application/json',...(body.version?{IfMatch:body.version}:{IfNoneMatch:'*'})}));
  return res.status(200).json({version:result.ETag});
 }catch(e){
  if([409,412].includes(e.$metadata?.httpStatusCode))return res.status(409).json({error:'El cuaderno cambió en otro dispositivo. Actualiza antes de guardar.'});
  return res.status(e.status||502).json({error:e.status?e.message:'No se pudo acceder al cuaderno. Vuelve a intentarlo.'});
 }
};
