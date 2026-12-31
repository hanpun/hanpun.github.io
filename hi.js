'use strict';
// 켤 때 나오는 3초 첫 화면. 앱과 브라우저 모두에 나온다. 그동안 그림을 미리 준비한다. 누르면 바로 넘어간다
// 공유로 연 사람, 새로 고침, 안에서 다시 열릴 때는 기다리지 않게 건너뛴다
const HanpunHi=(()=>{
  const root=document.documentElement;let go=false;
  try{
    go=!/[?&]shared=/.test(location.search)&&sessionStorage.getItem('hanpun:go')===null&&!sessionStorage.getItem('hanpun:hi');
    if(go)sessionStorage.setItem('hanpun:hi','1');
  }catch{go=false}
  if(go)root.classList.add('hi');
  const pic=s=>{const i=new Image;i.src=s;return i.decode().catch(()=>{})};
  return next=>{
    if(!go)return next();
    go=false;const hi=document.getElementById('hi');let over=false,full=false;
    const end=()=>{if(over)return;over=true;root.classList.add('bye');next();setTimeout(()=>root.classList.remove('hi','yay','bye'),calm?0:750)};
    hi.addEventListener('click',end);
    addEventListener('keydown',e=>{if(!over&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&(e.key.length===1||e.key==='Enter'||e.key==='Escape')){e.preventDefault();end()}});
    // 막대가 다 차고 그림도 준비되면 한푼이가 앉아서 웃고, 아이디 화면으로 부드럽게 넘어간다
    const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,bar=hi.getAnimations?.({subtree:true}).find(a=>a.animationName==='fill');
    Promise.all([bar?bar.finished.catch(()=>{}):new Promise(r=>setTimeout(r,2400)),pic('./icons/hanpun.webp'),pic('./icons/hold.webp')]).then(()=>{
      if(over)return;full=true;hi.querySelector('p').textContent='로딩 완료!';root.classList.add('yay');setTimeout(end,900);
    });
    setTimeout(()=>{if(!full)end()},5000);
  };
})();
