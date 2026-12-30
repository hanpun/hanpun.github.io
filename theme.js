'use strict';
// 색: 배경색과 포인트색 두 가지만 고르면 나머지는 여기서 계산한다. 어떤 색을 골라도 글자가 읽히게 대비를 맞춘다.
// 화면이 그려지기 전에 읽어야 옛 색이 번쩍이지 않아서 따로 둔 파일이다
const HanpunTheme=(()=>{
  const KEY='hanpun:theme',BASE={bg:'#1a0f1f',ui:'#ff8fa3'},DARK='#1a0f1f',WHITE='#ffffff';
  const ok=c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c);
  // 저장본과 백업에서 온 값은 색 모양일 때만 쓴다. 기본색이면 저장할 것이 없다
  const clean=t=>{if(!t||!ok(t.bg)||!ok(t.ui))return null;const r={bg:t.bg.toLowerCase(),ui:t.ui.toLowerCase()};return r.bg===BASE.bg&&r.ui===BASE.ui?null:r};
  const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),hex=a=>'#'+a.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
  const mix=(a,b,t)=>{const q=rgb(b);return hex(rgb(a).map((v,i)=>v+(q[i]-v)*t))};
  const lum=h=>{const[r,g,b]=rgb(h).map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b};
  const ratio=(a,b)=>{const[x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return(x+.05)/(y+.05)};
  const on=c=>ratio(c,DARK)>=4.5?DARK:ratio(c,WHITE)>=4.5?WHITE:'#000000'; // 색 위에 얹는 글자
  // 배경과 구별될 때까지 글자색 쪽으로 조금씩 옮긴다
  const reach=(c,backs,to,n)=>{for(let t=0;t<1;t+=.04){const x=mix(c,to,t);if(backs.every(b=>ratio(x,b)>=n))return x}return to};
  function palette(t){
    const{bg,ui}=t,ink=ratio(bg,WHITE)>=ratio(bg,'#000000')*.8&&ratio(bg,WHITE)>=4.5?WHITE:ratio(bg,DARK)>=7?DARK:'#000000',dark=ink===WHITE,same=bg===BASE.bg;
    // 중간 밝기 배경은 칸을 글자색 쪽으로 옮기면 글자가 흐려진다. 그때는 반대쪽으로 옮긴다
    const to=ratio(mix(bg,ink,.12),ink)>=6?ink:dark?'#000000':WHITE;
    const band=same?'#25172c':mix(bg,to,dark?.05:.035),field=same?'#35243e':mix(bg,to,dark?.12:to===ink?.08:.25),line=same?'#4a3656':mix(bg,ink,dark?.22:.2),all=[bg,band,field];
    const soft=same?'#c3b3d3':reach(mix(bg,ink,.72),all,ink,4.6),base=same&&ui===BASE.ui,dusk=base?'#8f7aa8':reach(mix(bg,ui,dark?.5:.42),all,ink,1.35),duskH=base?'#a592bd':mix(dusk,on(dusk)===WHITE?'#000000':WHITE,.18);
    const btn=reach(ui,all,ink,1.6),rose=reach(ui,all,ink,4.5),onBtn=on(btn),onDusk=on(dusk);
    const pop=ink,popInk=ratio(bg,ink)>=7?bg:on(ink);
    return{'--bg':bg,'--band':band,'--field':field,'--line':line,'--ink':ink,'--soft':soft,'--rose':rose,'--dusk':dusk,'--duskH':on(duskH)===onDusk?duskH:dusk,'--onDusk':onDusk,'--btn':btn,'--btnH':on(mix(btn,WHITE,.24))===onBtn?mix(btn,WHITE,.24):btn,'--onBtn':onBtn,
      '--pick':onDusk,'--pickInk':on(onDusk),'--pop':pop,'--popInk':popInk,'--popUi':reach(ui,[pop],popInk,4.6),'--popSoft':reach(mix(popInk,pop,.32),[pop],popInk,4.6),'--sch':dark?'dark':'light'};
  }
  let now=null,names=[];
  function show(t){
    now=clean(t);const s=document.documentElement.style,p=now?palette(now):{};
    names.forEach(k=>{if(!(k in p))s.removeProperty(k)});names=Object.keys(p);for(const k in p)s.setProperty(k,p[k]);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content',(now||BASE).bg);
  }
  // 다음에 열 때 처음부터 이 색으로 보이게 기억해 둔다. 진짜 저장본은 아이디마다 store.js에 있다
  function use(t){show(t);try{now?localStorage.setItem(KEY,JSON.stringify(now)):localStorage.removeItem(KEY)}catch{}}
  try{show(JSON.parse(localStorage.getItem(KEY)))}catch{}
  return{BASE,clean,show,use,palette,ratio,on,get now(){return{...(now||BASE)}}};
})();
