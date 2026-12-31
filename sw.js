// 인터넷을 기다리지 않고 바로 열리게, 이 버전의 화면 파일을 한 벌로 보관하고 그것부터 쓴다.
// 새 버전은 뒤에서 한 벌을 다 받은 다음에 바뀌고, 열려 있는 화면은 app.js가 새로 고친다
const CACHE='hanpun-22',OCR='hanpun-ocr-1',FILES=['./','./index.html','./style.css?v=22','./theme.js?v=22','./hi.js?v=22','./store.js?v=22','./shot.js?v=22','./memo.js?v=22','./cat.js?v=22','./app.js?v=22','./manifest.webmanifest','./icons/cat-192.png','./icons/cat-512.png','./icons/cat-180.png','./icons/hanpun.webp','./icons/hold.webp'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);await c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})));
  // 올리는 중이라 옛 화면이 섞여 왔으면 받지 않는다. 쓰던 버전을 그대로 쓰고 다음에 다시 받는다
  for(const f of['./','./index.html'])if(!(await(await c.match(f)).text()).includes('?v='+CACHE.slice(7)+'"'))throw new Error('화면이 아직 옛 버전이에요');
  await self.skipWaiting();
})()));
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
  // 이 버전의 화면 파일은 보관한 것부터 쓴다. 없으면 인터넷에서 받고, 인터넷도 안 되면 비슷한 것이라도 쓴다
  const u=new URL(e.request.url),at=self.registration.scope,page=e.request.mode==='navigate'&&(u.origin+u.pathname===at||u.origin+u.pathname===at+'index.html');
  if(page||!['reload','no-store'].includes(e.request.cache)&&FILES.some(f=>new URL(f,at).href===u.href)){
    e.respondWith(caches.open(CACHE).then(c=>c.match(page?'./index.html':e.request)).catch(()=>{}).then(r=>r||net(e)));return;
  }
  e.respondWith(net(e));
});
function net(e){
  return(e.request.mode==='navigate'?fetch(e.request.url,{cache:'no-cache'}):fetch(e.request)).then(r=>{if(r.ok){const c=r.clone();e.waitUntil(caches.open(CACHE).then(x=>x.put(e.request,c)))}return r})
    .catch(async()=>{const c=await caches.open(CACHE);return await c.match(e.request,{ignoreSearch:true})||(e.request.mode==='navigate'&&await c.match('./index.html'))||Response.error()});
}
