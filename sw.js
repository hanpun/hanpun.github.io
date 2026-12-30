// 인터넷이 없어도 열리게 화면 파일을 보관한다. 연결되면 항상 새 파일을 먼저 쓴다.
const CACHE='hanpun-17',OCR='hanpun-ocr-1',FILES=['./','./index.html','./style.css?v=17','./theme.js?v=17','./hi.js?v=17','./store.js?v=17','./shot.js?v=17','./memo.js?v=17','./cat.js?v=17','./app.js?v=17','./manifest.webmanifest','./icons/cat-192.png','./icons/cat-512.png','./icons/cat-180.png','./icons/hanpun.webp','./icons/hold.webp'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('hanpun-')&&x!==CACHE&&x!==OCR).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  // 폰의 공유 메뉴에서 받은 사진: 화면에 넘겨줄 때까지만 담아 둔다. 화면이 받으면 바로 지운다
  if(e.request.method==='POST'&&new URL(e.request.url).origin===location.origin&&new URL(e.request.url).pathname.endsWith('/share')){
    e.respondWith((async()=>{
      try{const l=(await e.request.formData()).getAll('photos').filter(f=>f&&f.size);await caches.delete('share-hanpun');const c=await caches.open('share-hanpun');
        for(let i=0;i<l.length;i++)await c.put('./shared/'+i,new Response(l[i],{headers:{'content-type':l[i].type||'image/jpeg','x-name':encodeURIComponent(l[i].name||''),'x-time':String(l[i].lastModified||0)}}))}catch(x){console.error(x)}
      return Response.redirect('./?shared=1',303);
    })());return;
  }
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
