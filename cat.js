'use strict';
// 그래프의 0원 선 위를 걷는 한푼이. 보여 주기만 하고 계산과 저장에는 손대지 않는다
const HanpunCat=(()=>{
  const box=document.getElementById('cat'),floor=box.parentElement,calm=matchMedia('(prefers-reduced-motion:reduce)');
  const SAY={joy:'냐옹~',mad:'하악!',nap:'Zzz'},SPEED=.298; // 1초에 제 몸 크기의 0.298배. 발이 미끄러져 보이지 않는 빠르기다
  let on=false,seen=true,S=72,room=[0,72],x=0,mood='nap',was=null,timer=0;
  const here=()=>new DOMMatrix(getComputedStyle(box).transform).m41;
  const stand=px=>{x=px;box.style.transition='none';box.style.transform=`translateX(${px}px)`};
  const pose=(name,say='')=>{box.className=box.dataset.say='';void box.offsetWidth;box.className=name;box.dataset.say=say}; // 같은 자세라도 처음부터 다시 움직이게
  const clamp=px=>Math.max(room[0],Math.min(px,room[1]-S));
  const canWalk=()=>on&&seen&&!document.hidden&&mood!=='nap'&&!calm.matches&&room[1]-room[0]>S*1.6;
  // 멈춰서 화면을 본다. 잠시 뒤 다시 걷는다
  function face(say,ms=3200,now=''){clearTimeout(timer);stand(clamp(here()));pose(mood+now,say?SAY[mood]:'');if(canWalk())timer=setTimeout(walk,ms)}
  function walk(){
    if(!canWalk())return;
    const far=room[1]-room[0]-S,mid=room[0]+far/2;let to=room[0]+Math.random()*far;
    if(Math.abs(to-x)<far*.4)to=x>mid?room[0]:room[0]+far; // 너무 가까우면 먼 쪽 끝까지 간다
    const sec=Math.abs(to-x)/(S*SPEED);pose('walk'+(to<x?' left':''));
    box.style.transition=`transform ${sec}s linear`;box.style.transform=`translateX(${to}px)`;
    timer=setTimeout(()=>face(true),sec*1000);
  }
  // 화면을 그릴 때마다 부른다. busy(높이)는 선이나 글자가 지나가서 비켜야 하는 곳들이다
  function show(o){
    on=o.on;box.hidden=!on;if(!on){clearTimeout(timer);was=null;return}
    S=o.W<520?72:92;box.style.width=box.style.height=S+'px';box.style.top=o.z-S+2+'px';
    // 가장 넓은 빈 곳을 찾는다. 말풍선까지 들어가는 곳이 넉넉하면 거기를 먼저 쓴다
    const wide=tall=>{let at=0,w=[0,0];for(const [a,b] of[...o.busy(tall).sort((p,q)=>p[0]-q[0]),[o.W,o.W]]){if(a-at>w[1]-w[0])w=[at,a];at=Math.max(at,b)}return w};
    let best=wide(S+24);if(best[1]-best[0]<S*2)best=wide(S);
    if(best[1]-best[0]<S){const l=Math.max(0,Math.min((best[0]+best[1]-S)/2,o.W-S));best=[l,l+S]}
    const wrote=was&&was.key===o.key&&was.out!==o.out,moved=best.some((v,i)=>Math.abs(v-room[i])>1),turn=!was||was.key!==o.key||was.mood!==o.mood;
    room=best;mood=o.mood;was={key:o.key,out:o.out,mood};
    if(wrote||turn||moved)face(wrote||turn,wrote?6400:3200);
  }
  const wake=()=>{if(!on)return;if(seen&&!document.hidden)face(false,1200);else{clearTimeout(timer);stand(clamp(here()));pose(mood)}};
  document.addEventListener('visibilitychange',wake);
  new IntersectionObserver(l=>{const v=l[l.length-1].isIntersecting;if(v!==seen){seen=v;wake()}}).observe(floor);
  box.onclick=()=>face(true,2450,' now');
  return{show};
})();