self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
// Never cache pages or version metadata in the installed app.
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin)return;
  const mutable=request.mode==='navigate'||url.pathname==='/rayssa-version.json'||url.pathname==='/rayssa-release-check.js'||/^\/(?:rayssa-v5\.(?:js|css)|rayssa-owner-v5\.(?:js|css)|painel(?:-[a-f0-9]+)?\.js|manifest\.webmanifest)$/.test(url.pathname);
  if(mutable)event.respondWith(fetch(request,{cache:'no-store'}));
});
self.addEventListener('push',event=>{
  let d={};try{d=event.data?.json()||{}}catch{try{d={body:event.data?.text()||''}}catch{}}
  const title=d.title||'Rayssa MD';
  const options={body:d.body||'',icon:'/rayssa-app-192.png',badge:'/rayssa-badge-96.png',image:d.image||undefined,tag:d.tag||`rayssa-${Date.now()}`,renotify:true,vibrate:[90,40,90],data:{url:d.url||'/membro.html#notificacoes'}};
  event.waitUntil(self.registration.showNotification(title,options));
});
self.addEventListener('notificationclick',event=>{event.notification.close();const url=new URL(event.notification.data?.url||'/inicio.html',self.location.origin).href;event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(ws=>{for(const w of ws){if(w.url.startsWith(self.location.origin)&&'focus'in w){w.navigate(url);return w.focus()}}return clients.openWindow(url)}))});
