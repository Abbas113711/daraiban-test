'use strict';

const CACHE = 'daraiban-ak-v24-test-static-25-r8-6-ai-6';
const PREFIX = 'daraiban-ak-v24-test-static-';
const paths = [
  './', './mobile.css','./quotes.js','./radar.js','./direction-artifact.js','./direction.js','./risk.js','./push-test.js','./ai/recent.json','./ai/results.json','./theme.css', './shell.js', './vault.js', './legacy.js', './manifest.json', './manifest.webmanifest', './index.html', './portfolio.html',
  './logo.png', './icon-192.png', './icon-512.png', './icon-maskable.png',
  './finance-theme.css', './bridge.js', './finish.js', './alerts7.js', './ui8.js', './r8.js',
  ...Array.from({ length: 9 }, (_, i) => './part-' + (i + 1) + '.js')
];
const urls = new Set(paths.map(path => new URL(path, self.registration.scope).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all(paths.map(async path => { try { const response = await fetch(path, {cache: "reload"}); if (response.ok) await cache.put(path, response); } catch {} }))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== CACHE).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !urls.has(new URL(request.url).origin + new URL(request.url).pathname)) return;
  event.respondWith(caches.open(CACHE).then(async cache => await fetch(request).then(r => { if(r.ok) cache.put(new URL(request.url).pathname,r.clone()); return r; }).catch(() => cache.match(request,{ignoreSearch:true}))));
});
self.addEventListener("push", (e) => {
  e.waitUntil(
    self.registration.showNotification("دارایی‌بان", {
      body: "آزمون اتصال اعلان دریافت شد. هشدار معاملاتی غیرفعال است.",
      icon: "./icon-192.png",
      tag: "connection-test",
    }),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow(self.registration.scope));
});
