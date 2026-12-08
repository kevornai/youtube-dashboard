// 그림·스타일 파일만 저장해 두고(인터넷이 끊겼을 때 대비), 평소에는 항상 서버에서 새로 받는다.
const CACHE='swimskill-v1';
self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(
  caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!new URL(e.request.url).pathname.startsWith('/static/')) return;
  e.respondWith(fetch(e.request).then(res=>{
    if(res.ok){const c=res.clone();caches.open(CACHE).then(x=>x.put(e.request,c));}
    return res;
  }).catch(()=>caches.match(e.request)));
});
