'use strict';
// 설치한 앱을 켤 때 나오는 3초 첫 화면. 그동안 그림을 미리 준비한다. 누르면 바로 넘어간다
// 브라우저로 들어온 사람, 공유로 연 사람, 안에서 다시 열릴 때는 기다리지 않게 건너뛴다
const HanpunHi=(()=>{
  const root=document.documentElement;let go=false;
  try{
    go=(matchMedia('(display-mode:standalone)').matches||navigator.standalone===true)&&!/[?&]shared=/.test(location.search)&&sessionStorage.getItem('hanpun:go')===null&&!sessionStorage.getItem('hanpun:hi');
    if(go)sessionStorage.setItem('hanpun:hi','1');
  }catch{go=false}
  if(go)root.classList.add('hi');
  const pic=s=>{const i=new Image;i.src=s;return i.decode().catch(()=>{})};
  return next=>{
    if(!go)return next();
    go=false;let over=false;
    const end=()=>{if(over)return;over=true;root.classList.add('bye');next();setTimeout(()=>root.classList.remove('hi','bye'),260)};
    document.getElementById('hi').addEventListener('click',end);
    // 막대가 다 찬 순간에 넘어간다. 움직임 줄이기를 켠 폰은 막대가 안 움직이니 시간으로 센다
    const bar=document.getElementById('hi').getAnimations?.({subtree:true}).find(a=>a.animationName==='fill');
    Promise.all([bar?bar.finished.catch(()=>{}):new Promise(r=>setTimeout(r,3000)),pic('./icons/hanpun.webp'),pic('./icons/hold.webp')]).then(end);setTimeout(end,5000);
  };
})();
