'use strict';
// 그래프의 0원 선 위를 걷는 한푼이. 끌어서 버튼이나 칸 위에 앉힐 수 있다. 보여 주기만 하고 계산과 저장에는 손대지 않는다
const HanpunCat=(()=>{
  const box=document.getElementById('cat'),floor=box.parentElement,base=document.getElementById('view'),bar=document.getElementById('tabs'),calm=matchMedia('(prefers-reduced-motion:reduce)');
  const SAY={joy:'냐옹~',mad:'하악!',nap:'Zzz'},SPEED=.298; // 1초에 제 몸 크기의 0.298배. 발이 미끄러져 보이지 않는 빠르기다
  let on=false,seen=true,S=72,big=72,room=[0,72],x=0,mood='nap',was=null,timer=0;
  let home=null,hand=null,away=null,skip=false,last=null,tab='home'; // home: 그래프에서 설 자리, hand: 누르고 있는 손, away: 그래프 밖에서 앉은 버튼이나 칸
  const kept={}; // 탭마다 앉아 있던 자리
  const here=()=>new DOMMatrix(getComputedStyle(box).transform).m41;
  const move=(px,py)=>{box.style.transform=`translateX(${px}px)`+(py===undefined?'':` translateY(${py}px)`)};
  const stand=(px,py)=>{x=px;box.style.transition='none';move(px,py)};
  const size=(n,top)=>{S=n;box.style.width=box.style.height=n+'px';box.style.top=top+'px'};
  const pose=(name,say='')=>{box.className=box.dataset.say='';void box.offsetWidth;box.className=name;box.dataset.say=say}; // 같은 자세라도 처음부터 다시 움직이게
  const within=(v,a,b)=>Math.max(a,Math.min(v,Math.max(a,b))),clamp=px=>within(px,room[0],room[1]-S);
  const canWalk=()=>on&&seen&&!away&&!hand?.up&&!document.hidden&&mood!=='nap'&&!calm.matches&&room[1]-room[0]>S*1.6;
  // 멈춰서 화면을 본다. 잠시 뒤 다시 걷는다. 그래프 밖에서는 앉아 있다가 가끔 다시 본다
  function face(say,ms=3200,now=''){
    clearTimeout(timer);if(!away)stand(clamp(here()));pose(mood+now,say?SAY[mood]:'');
    if(away){if(mood!=='nap'&&!calm.matches)timer=setTimeout(()=>{pose('sit');timer=setTimeout(()=>face(!away?.auto),7000)},ms)}else if(canWalk())timer=setTimeout(walk,ms);
  }
  function walk(){
    if(!canWalk())return;
    const far=room[1]-room[0]-S,mid=room[0]+far/2;let to=room[0]+Math.random()*far;
    if(Math.abs(to-x)<far*.4)to=x>mid?room[0]:room[0]+far; // 너무 가까우면 먼 쪽 끝까지 간다
    const sec=Math.abs(to-x)/(S*SPEED);pose('walk'+(to<x?' left':''));
    box.style.transition=`transform ${sec}s linear`;move(to);
    timer=setTimeout(()=>face(true),sec*1000);
  }
  // 화면을 그릴 때마다 부른다. busy(높이, 바닥)는 선이나 글자가 지나가서 비켜야 하는 곳들이다
  function show(o){
    last=o;if(!o.on){clearTimeout(timer);on=false;box.hidden=true;was=away=home=null;for(const k in kept)delete kept[k];return}
    const came=tab!==o.tab;if(came)change(o);
    big=o.W?o.W<520?72:92:innerWidth<900?72:92;home=null;
    if(!o.W&&!away)away=seat(o.seat);
    // 설 곳 고르기: 0원 선이 먼저고, 막히면 날짜 바로 위. 좁으면 작아지고, 자리가 없는 달에는 숨는다. 말풍선 자리까지 비어 있어야 한다
    const wide=(tall,at)=>{let from=0,w=[0,0];for(const [a,b] of[...o.busy(tall,at).sort((p,q)=>p[0]-q[0]),[o.W,o.W]]){if(a-from>w[1]-w[0])w=[from,a];from=Math.max(from,b)}return w};
    if(o.W)for(const [n,need] of[[big,big*1.7],[big,big],[big*.75,Math.max(big*.75,64)]])for(const f of o.floors){if(home)break;const w=wide(n+24,f);if(w[1]-w[0]>=need)home={n,top:f-n+2,room:w}}
    const wrote=was&&was.key===o.key&&was.out!==o.out,turn=!was||was.key!==o.key||was.mood!==o.mood,ms=wrote?6400:3200;
    mood=o.mood;was={key:o.key,out:o.out,mood};
    if(hand?.up)return;
    if(away&&put()){const hid=!on;on=true;box.hidden=false;if(wrote||turn||came||hid)face(wrote||turn,ms);return}
    on=!!home;box.hidden=!on;if(!on){clearTimeout(timer);if(o.W)was=null;return}
    const moved=home.room.some((v,i)=>Math.abs(v-room[i])>1);size(home.n,home.top);room=home.room;
    if(wrote||turn||moved||came)face(wrote||turn,ms);
  }
  // 탭이 바뀌면 앉아 있던 자리를 적어 두고, 새 탭에서 앉았던 자리로 간다. 그래프가 있는 탭에서는 그래프가 바닥이고, 없으면 화면 전체가 바닥이다
  function change(o){
    kept[tab]=away;tab=o.tab;hand=null;away=kept[tab]||null;if(away&&!shown(away.e))away=null;
    const to=o.W?floor:base;if(box.parentElement!==to){to.append(box);stand(0)}
  }
  // 처음 온 탭에서는 정해 둔 칸의 오른쪽 위에 앉아 있는다. 비켜 앉을 자리가 없는 탭에서는 숨는다
  function seat(id){
    const e=id&&document.getElementById(id);if(!e||!shown(e))return null;
    const r=e.getBoundingClientRect(),g=box.parentElement.getBoundingClientRect(),n=Math.round(big*.8);return r.width<n?null:{e,n,auto:true,dx:aside(r,r.right-n-10,n)-r.left,cx:r.right-n/2-g.left,feet:r.top-g.top};
  }

  // ---- 받쳐 안아서 옮기기 ----
  // 앉을 수 있는 곳은 버튼과 네모 칸의 윗변이다
  const BOX='button:not(.link,.x,.ed,#gear),.seg,textarea,input[type=date],#ways label,#bar',shown=e=>e.isConnected&&(e.checkVisibility?e.checkVisibility():e.offsetWidth>0);
  // 위에 있는 글자와 칸에 적힌 글자를 덜 가리는 쪽으로 조금 비켜 앉는다
  const pen=document.createElement('canvas').getContext('2d');
  function aside(r,px,n){
    const texts=[],w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),q=document.createRange();
    while(w.nextNode()){if(!w.currentNode.data.trim())continue;q.selectNodeContents(w.currentNode);for(const t of q.getClientRects())if(t.width&&t.bottom>r.top-n*.9&&t.top<r.top-2)texts.push(t)}
    for(const e of document.querySelectorAll('textarea,input[type=date]')){
      const t=e.getBoundingClientRect(),c=getComputedStyle(e),day=e.type==='date',pad=parseFloat(c.paddingLeft)||0;if(!t.width||!shown(e)||t.bottom<=r.top-n*.9||t.top>=r.top-2)continue;
      pen.font=c.font;const w=Math.min(t.width,pen.measureText(day?'2000. 00. 00.':e.value||e.placeholder).width+8);
      if(day)texts.push({left:t.left+pad,right:t.left+pad+w},{left:t.right-44,right:t.right});else texts.push(c.textAlign==='right'||c.textAlign==='end'?{left:t.right-pad-w,right:t.right-pad}:{left:t.left+pad,right:t.left+pad+w});
    }
    const cost=p=>Math.abs(p-px)/4+texts.reduce((s,t)=>s+3*Math.max(0,Math.min(t.right,p+n-6)-Math.max(t.left,p+6)),0);
    let best=px;for(let k=-n;k<=n;k+=4){const p=within(px+k,r.left,r.right-n);if(cost(p)<cost(best))best=p}return best;
  }
  // 화면에 보이는 곳 중 가장 가까운 자리. 그래프가 더 가까우면 null
  function perch(cx,feet){
    const n=Math.round(big*.8),g=box.parentElement.getBoundingClientRect(),low=bar.offsetWidth<innerWidth?innerHeight:bar.getBoundingClientRect().top,far=(a,b,y)=>Math.hypot(Math.max(a-cx,0,cx-b),y-feet);
    let l=[...document.querySelectorAll(BOX)].filter(e=>!e.closest('dialog,[popover],#up,#tabs,.top')&&shown(e)).map(e=>({e,r:e.getBoundingClientRect()})).filter(({r})=>r.width>=n&&r.height>20);
    const seen=l.filter(({r})=>r.top>n*.5&&r.top<low);if(seen.length)l=seen;
    l=l.map(s=>({...s,d:far(s.r.left,s.r.right,s.r.top)*(feet>=s.r.top&&feet<=s.r.bottom&&cx>s.r.left&&cx<s.r.right?.1:1)})).sort((a,b)=>a.d-b.d);
    if(!l.length||home&&far(g.left,g.right,g.top+home.top+home.n-2)<=l[0].d)return null;
    const {e,r}=l[0];return{e,n,dx:aside(r,within(cx-n/2,r.left,r.right-n),n)-r.left,cx:cx-g.left,feet:feet-g.top};
  }
  // 앉은 칸이 움직이면 따라가고, 칸이 사라지면 가까운 다른 칸으로 간다
  function put(){
    const g=box.parentElement.getBoundingClientRect();if(!shown(away.e))away=perch(away.cx+g.left,away.feet+g.top);
    if(!away){room=[-9,-9];return false}
    const r=away.e.getBoundingClientRect();size(away.n,0);stand(r.left-g.left+within(away.dx,0,r.width-S),r.top-g.top-S+2);away.cx=x+S/2;away.feet=r.top-g.top;return true;
  }
  // 들고 있는 동안은 화면에 고정된 층에 띄운다. 페이지 안에 두면 화면 끝에서 페이지가 넓어진다
  function lift(){
    const r=box.getBoundingClientRect();clearTimeout(timer);hand.up=true;away=null;
    size(Math.round(big*1.5),0);stand(r.left,r.top);pose('held','골골~');
  }
  // 마우스는 엉덩이를 받친 손 자리에, 손가락은 한푼이를 가리지 않게 바로 아래에 온다
  function carry(cx,cy){
    const px=within(cx-S*.58,0,document.documentElement.clientWidth-S),py=within(cy-S*(hand.touch?1.04:.8),0,document.documentElement.clientHeight-S);
    hand.lean=within((hand.lean||0)*.6-(cx-(hand.cx??cx))*.8,-14,14);hand.cx=cx;hand.cy=cy;hand.at=[px,py];
    box.style.setProperty('--lean',hand.lean+'deg');clearTimeout(timer);timer=setTimeout(()=>box.style.setProperty('--lean','0deg'),90);
    box.style.transition=calm.matches?'none':'transform .09s linear';move(px,py);
  }
  function drop({at:[px,py],cx:hx,cy:hy,touch}){
    const g=box.parentElement.getBoundingClientRect(),cx=px+S/2-g.left,feet=py+S*.9-g.top,aim=[hx-g.left,hy-g.top+S*(touch?-.14:.1)];clearTimeout(timer); // aim: 손이 실제로 있는 곳. 화면 끝에서는 한푼이보다 손이 더 정확하다
    box.style.setProperty('--lean','0deg');on=true;
    // 그래프에 내려놓으면 제자리로 내려와서 다시 걷고, 다른 데서는 가까운 버튼이나 칸 위에 앉는다
    const [ax,ay]=aim;away=home&&ax>0&&ax<g.width&&ay>-20&&ay<g.height+20?null:perch(ax+g.left,ay+g.top);
    let to,ty;if(away){put();to=x;ty=away.feet-S+2}else if(home){size(home.n,home.top);room=home.room;to=clamp(cx-S/2)}else{on=false;box.hidden=true;was=null;return}
    const land=()=>{stand(to,ty);pose('sit land');timer=setTimeout(()=>face(true),900)};
    if(calm.matches)return land();
    stand(cx-S/2,feet-S-(away?0:home.top));pose('sit');box.style.transition='transform .3s cubic-bezier(.45,0,.9,.55)';move(to,ty||0);timer=setTimeout(land,300);
  }
  box.onpointerdown=e=>{if(!on||!e.isPrimary||e.button)return;hand={id:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType!=='mouse'};try{box.setPointerCapture(e.pointerId)}catch{}};
  box.onmousedown=box.ondragstart=e=>e.preventDefault();
  const done=e=>{if(!hand||e.pointerId!==hand.id)return;const h=hand;hand=null;if(h.up){skip=true;setTimeout(()=>skip=false,60);drop(h)}};
  addEventListener('pointermove',e=>{
    if(!hand||e.pointerId!==hand.id)return;if(!hand.touch&&!e.buttons)return done(e); // 창 밖에서 손을 놓고 돌아온 경우
    if(!hand.up){if(Math.hypot(e.clientX-hand.x,e.clientY-hand.y)<6)return;lift()}carry(e.clientX,e.clientY);
  });
  addEventListener('pointerup',done);addEventListener('pointercancel',done);
  box.onclick=()=>{if(!skip)face(true,2450,' now')};
  new ResizeObserver(()=>{if(away&&!hand?.up&&!put())show(last)}).observe(document.body);

  const wake=()=>{if(!on||away||hand?.up)return;if(seen&&!document.hidden)face(false,1200);else{clearTimeout(timer);stand(clamp(here()));pose(mood)}};
  document.addEventListener('visibilitychange',wake);
  new IntersectionObserver(l=>{const v=l[l.length-1].isIntersecting;if(v!==seen){seen=v;wake()}}).observe(floor);
  new Image().src='./icons/hold.webp'; // 안아 들 때 바로 보이게 미리 받아 둔다
  return{show};
})();