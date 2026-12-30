// 인터넷이 없어도 열리게 화면 파일을 보관한다. 연결되면 항상 새 파일을 먼저 쓴다.
const CACHE='hanpun-5',OCR='hanpun-ocr-1',FILES=['./','./index.html','./style.css?v=5','./store.js?v=5','./shot.js?v=5','./memo.js?v=5','./app.js?v=5','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/icon-180.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('hanpun-')&&x!==CACHE&&x!==OCR).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  // 스크린샷 읽기 자료는 크고 바뀌지 않으니 한 번 받으면 보관한 것을 쓴다. 자료를 바꿀 때는 OCR 이름의 숫자를 올린다
  if(new URL(e.request.url).pathname.includes('/ocr/')){
    e.respondWith(caches.open(OCR).then(async c=>await c.match(e.request)||fetch(e.request).then(r=>{if(r.status===200)e.waitUntil(c.put(e.request,r.clone()));return r})));
    return;
  }
  // 화면을 열 때는 브라우저가 잠깐 보관해 둔 옛 화면을 쓰지 않고 늘 새것인지 확인한다
  e.respondWith((e.request.mode==='navigate'?fetch(e.request.url,{cache:'no-cache'}):fetch(e.request)).then(r=>{if(r.ok){const c=r.clone();e.waitUntil(caches.open(CACHE).then(x=>x.put(e.request,c)))}return r})
    .catch(async()=>await caches.match(e.request,{ignoreSearch:true})||(e.request.mode==='navigate'?caches.match('./index.html'):Response.error())));
});
