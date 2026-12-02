const CACHE = 'daraiban-pwa-224-1';
const SHELL = ['./index.html','./manifest.json','./icon-192.png','./icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
 const r=e.request; if(r.method!=='GET'||new URL(r.url).origin!==self.location.origin)return;
 if(r.mode==='navigate'){e.respondWith(fetch(r).then(async res=>{if(res.ok){const c=await caches.open(CACHE);await c.put('./index.html',res.clone());}return res;}).catch(()=>caches.open(CACHE).then(c=>c.match('./index.html'))));return;}
 if(SHELL.some(x=>new URL(x,self.registration.scope).href===r.url)) e.respondWith(fetch(r).catch(()=>caches.open(CACHE).then(c=>c.match(r))));
});