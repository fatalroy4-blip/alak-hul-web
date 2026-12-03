/* Push-only worker: no caching of private character sheets or API responses. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 let data;try{data=event.data.json();}catch{data={};}
 event.waitUntil(self.registration.showNotification(data.title||'Alak Hul',{
  body:data.body||'Tienes un aviso de tu aventura.',icon:'/assets/app-icon/alak-v3-192.png',
  badge:'/assets/app-icon/alak-v3-192.png',tag:'alak-turn',renotify:true,
  data:{url:data.url==='/jugador.html?combat=1'?data.url:'/index.html?combat=1',eventId:data.eventId},
  vibrate:[180,80,180]
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const client=windows.find(c=>new URL(c.url).origin===self.location.origin);
  if(client){await client.focus();client.postMessage({type:'alak-open-combat'});}
  else await self.clients.openWindow(event.notification.data.url);
 })());
});
