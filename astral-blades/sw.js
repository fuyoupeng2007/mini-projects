const base=self.registration.scope;
const version="astral-blades-mobile-1";
const page=new URL('index.html',base).href;
const files=['index.html','app.webmanifest','icon-192.png','icon-512.png','NOTICE.txt'].map(p=>new URL(p,base).href);
const model=new URL('motion.js',base).href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(version);
  await cache.addAll(files);
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('astral-blades-mobile-')&&key!==version)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET'||!req.url.startsWith(base))return;
  const url=new URL(req.url);url.search='';
  const key=url.href===base?page:url.href;
  if(!files.includes(key)&&key!==model)return;
  e.respondWith((async()=>{
    const cache=await caches.open(version);
    const cached=await cache.match(key);
    if(cached)return cached;
    const res=await fetch(req);
    if(res.ok)try{await cache.put(key,res.clone())}catch{}
    return res;
  })());
});
