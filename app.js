'use strict';
{
const VER=+(/[?&]v=(\d+)/.exec(document.currentScript?.src||'')||[])[1]||0;
const $=i=>document.getElementById(i);
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const won=n=>(n<0?'−':'')+Math.abs(Math.round(n)).toLocaleString('en-US');
const int=s=>Math.min(+String(s).split('.')[0].replace(/\D/g,'')||0,1e12);
const p2=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())};
const shift=(m,n)=>{const d=new Date(+m.slice(0,4),+m.slice(5)-1+n,1);return d.getFullYear()+'-'+p2(d.getMonth()+1)};
const days=m=>new Date(+m.slice(0,4),+m.slice(5),0).getDate();
// 한 달을 며칠부터 셀지. 5일이면 "12월"은 12월 5일부터 1월 4일까지다. 그 날짜가 없는 달은 말일부터 센다
let day1=1,cat=true; // cat: 그래프에 한푼이를 보일지
const begin=m=>m+'-'+p2(Math.min(day1,days(m))),mOf=d=>{const m=d.slice(0,7);return d>=begin(m)?m:shift(m,-1)};
const no=d=>Date.UTC(+d.slice(0,4),d.slice(5,7)-1,+d.slice(8))/864e5,plus=(d,n)=>new Date((no(d)+n)*864e5).toISOString().slice(0,10);
const until=m=>plus(begin(shift(m,1)),-1),len=m=>no(until(m))-no(begin(m))+1,nth=d=>no(d)-no(begin(mOf(d)))+1;
const md=d=>+d.slice(5,7)+'월 '+ +d.slice(8)+'일';
const blank=()=>({salary:0,invest:0,lunchPrice:0,lunchDays:0,lunchPoint:0,safe:[],fixed:[],plus:[]});
const F={salary:'salary',invest:'invest',lp:'lunchPrice',ld:'lunchDays',lpt:'lunchPoint'};

let db=null,plans={},entries=[],carry=true,seen=true,theme=null,adj={},live={},month=today().slice(0,7),editing=null,dateTouched=false;
let tab='home';const spot={},wide=matchMedia('(min-width:900px)'); // 보고 있는 탭, 탭마다 내려 본 자리
const got={},ready=()=>got.plans&&got.entries&&got.settings&&got.adjust;
let sending=false,nid=null,lastDay=today();
let setup=false;
let draft=blank(),shown='',dirty=false,chain=Promise.resolve();

// ---- 계산 ----
const lunch=p=>Math.max(0,p.lunchPrice*p.lunchDays-p.lunchPoint);
const add=a=>a.reduce((s,x)=>s+(x.amt||0),0);
const calc=p=>{const fixed=lunch(p)+add(p.fixed),safe=add(p.safe),free=p.salary-safe-p.invest-fixed,plus=add(p.plus);return{fixed,safe,free,plus,allow:free+plus}};
const planId=m=>{const k=Object.keys(plans).sort();return k.filter(x=>x<=m).pop()};
const planOf=m=>dirty&&m===month?draft:plans[planId(m)]||blank();
const of=m=>{const a=begin(m),b=begin(shift(m,1));return entries.filter(e=>e.date>=a&&e.date<b)};
const flow=m=>of(m).reduce((s,e)=>s+(e.income?e.amt:-e.amt),0);
// 첫 달부터 차례로 계산한다. 모자란 돈은 고른 방법대로 다음 달들에 반영한다.
//  carry: 다음 달에서 그대로 빼기 / spread: 세 달에 나눠 빼기 / invest: 다음 달 투자에서 옮기기 (적금·청약은 건드리지 않는다)
const thirds=D=>[2,1,0].map(i=>Math.floor((D+i)/3)); // 남는 1~2원은 앞 달부터: 합은 항상 D
function led(to,force={}){
  const first=Object.keys(plans).sort()[0],mv={},sp={};let c=0;
  for(let k=first&&first<=to?first:to;;k=shift(k,1)){
    const allow=calc(planOf(k)).allow,moved=mv[k]||0,later=sp[k]||0,over=carry?c:0,start=allow+over+moved+later,bal=start+flow(k);
    if(k>=to)return{allow,over,moved,later,start,bal};
    c=bal;
    if(!carry||bal>=0)continue;
    const way=force[k]||adj[k],n=shift(k,1),D=-bal;
    if(way==='invest')mv[n]=Math.min(D,planOf(n).invest);
    if(way==='spread'){
      const [a,b,z]=thirds(D);
      [D-a,-b,-z].forEach((x,i)=>{const m=shift(n,i);sp[m]=(sp[m]||0)+x});
    }
  }
}

// ---- 화면 ----
function render(){
  const L=led(month),{bal}=L,list=of(month),t=today();
  $('mon').innerHTML=+month.slice(0,4)+'년 '+ +month.slice(5)+'월'+(day1>1?`<small>${md(begin(month))} ~ ${md(until(month))}</small>`:'');$('now').disabled=month===mOf(t);
  if(!ready()){
    $('bal').textContent='…';$('bal').className='num';$('say').textContent='불러오는 중이에요.';
    $('sum').innerHTML=$('list').innerHTML=$('chart').innerHTML='';$('fix').hidden=$('toFix').hidden=$('toPlan').hidden=$('moved').hidden=true;$('mini').textContent=$('last').textContent='';
    return drawPlan();
  }
  $('bal').innerHTML=won(bal)+'<small>원</small>';$('bal').className='num'+(bal<0?' neg':'');
  const out=add(list.filter(e=>!e.income)),inc=add(list.filter(e=>e.income));
  const ps=Object.keys(plans).sort(),early=!dirty&&month<ps[0]; // 가계부를 시작하기 전 달
  const left=month===mOf(t)?no(until(month))-no(t)+1:0;
  $('say').textContent=!ps.length&&!dirty?'수입과 고정비를 적으면 용돈이 계산돼요.'
    :early?list.length?'한 달 계획을 적으면 남은 돈이 계산돼요.':`${+ps[0].slice(5)}월부터 시작한 가계부예요.`
    :L.allow<0?`한 달 계획이 ${won(-L.allow)}원 모자라요.\n수입과 나가는 돈을 확인해 주세요.`
    :bal<0?'쓸 수 있는 돈보다 '+won(-bal)+'원 더 썼어요.'
    :left?'이번 달 '+left+'일 남았어요.\n하루 '+won(Math.floor(bal/left))+'원씩 쓸 수 있어요.':'이 달에 남은 돈이에요.';
  $('sum').innerHTML=[['한 달 용돈',L.allow],L.over?['지난달에서 넘어온 돈',L.over]:0,L.moved?['투자에서 옮긴 돈',L.moved]:0,L.later?[L.later>0?'뒤로 미룬 돈':'나눠 빼는 돈',L.later]:0,['쓴 돈',out],inc?['들어온 돈',inc]:0].filter(Boolean)
    .map(([a,b])=>`<div><dt>${a}</dt><dd class="num">${won(b)}원</dd></div>`).join('');
  $('moved').hidden=!L.moved;
  $('moved').textContent=L.moved?`이 달은 투자할 돈에서 ${won(L.moved)}원을 옮겨 지난달에 모자란 돈을 메워요. 실제 투자는 ${won(planOf(month).invest-L.moved)}원이에요.`:'';
  $('mini').innerHTML=`<span>남은 돈</span><b class="num${bal<0?' neg':''}">${won(bal)}원</b>`;$('toPlan').hidden=!(!ps.length&&!dirty);
  drawList(list);drawPlan();drawFix(bal,list);draw();drawCal();place();
}
function drawFix(bal,list){
  const on=bal<0&&carry&&!!live.plans&&Object.keys(plans).sort()[0]<=month;
  $('fix').hidden=$('toFix').hidden=!on;if(!on){if(tab==='fix')view('home');return}
  const D=-bal,n=shift(month,1),nm=+n.slice(5)+'월',end=+shift(month,3).slice(5)+'월';
  const [one,two,three]=thirds(D),cut=Math.min(D,planOf(n).invest),mid=+shift(month,2).slice(5);
  const odd=one===three?'':two===three?` (${mid}·${end}은 ${won(three)}원)`:` (${end}은 ${won(three)}원)`;
  const big=list.filter(e=>!e.income).sort((a,b)=>b.amt-a.amt)[0];
  $('fixT').textContent=`모자란 ${won(D)}원,\n${nm}에 어떻게 메울까요?`;
  $('fixS').textContent=(big?`가장 큰 지출은 ${big.name||'내용 없는 기록'} ${won(big.amt)}원이에요.\n`:'')+'고르면 다음 달 계산에 바로 반영돼요.';
  const card=(way,title,what,amt)=>`<b>${title}</b><p><span>${what}</span><span class="num">−${won(amt)}원</span></p><p><span>${nm}에 남는 돈</span><span class="num">${won(led(n,{[month]:way}).bal)}원</span></p>`;
  $('wCarry').nextElementSibling.innerHTML=card('carry','한 번에 빼기',`${nm} 용돈에서 빠지는 돈`,D);
  $('wSpread').nextElementSibling.innerHTML=card('spread','세 달에 나눠 빼기',`${end}까지 매달 빠지는 돈${odd}`,one);
  $('wInvest').nextElementSibling.innerHTML=card('invest','투자를 줄여서 메우기',`${nm} 투자에서 빠지는 돈`,cut);
  $('wInvest').parentElement.hidden=!cut;
  const w=adj[month];$(w==='spread'?'wSpread':w==='invest'?'wInvest':'wCarry').checked=true;
  $('wInvest').disabled=!live.adjust||!cut;$('wCarry').disabled=$('wSpread').disabled=!live.adjust;
}
function drawList(list){
  const g={},l=[...list].sort((a,b)=>b.date.localeCompare(a.date)||(b.at||0)-(a.at||0));l.forEach(e=>(g[e.date]??=[]).push(e));
  $('last').innerHTML=l.slice(0,4).map(e=>`<div class="row${e.id===editing?' on':''}"><button class="ed" type="button" data-ed="${esc(e.id)}"><span>${esc(e.name||'내용 없음')}<small>${md(e.date)}</small></span><span class="num">${e.income?'+':'−'}${won(e.amt)}원</span></button></div>`).join('')||'<p class="none">아직 기록이 없어요.</p>';
  $('list').innerHTML=Object.entries(g).map(([d,a])=>{
    const s=a.reduce((n,e)=>n+(e.income?e.amt:-e.amt),0);
    return `<div class="day" data-d="${d}"><span>${md(d)} ${'일월화수목금토'[new Date(+d.slice(0,4),+d.slice(5,7)-1,+d.slice(8)).getDay()]}요일</span><span class="num">${won(s)}원</span></div>`+
      a.map(e=>`<div class="row${e.id===editing?' on':''}"><button class="ed" data-ed="${esc(e.id)}"><span>${esc(e.name||'내용 없음')}</span><span class="num">${e.income?'+':'−'}${won(e.amt)}원</span></button><button class="x" data-del="${esc(e.id)}" aria-label="${esc(e.name)} 삭제">×</button></div>`).join('')
  }).join('')||'<p class="none">이 달에는 아직 기록이 없어요.</p>';
  if($('delAll'))$('delAll').hidden=!list.length;
}
const line=(k,x,i)=>`<div class="pl"><textarea rows="1" id="${k}N${i}" data-k="${k}" data-i="${i}" data-p="name" maxlength="40" placeholder="${k==='plus'?'예: 페이백':k==='safe'?'예: 적금':'항목 이름'}" aria-label="항목 이름" class="ln" enterkeyhint="next">${esc(x.name)}</textarea><textarea rows="1" id="${k}A${i}" class="ln money" data-k="${k}" data-i="${i}" data-p="amt" aria-label="${esc(x.name||'항목')} 금액" placeholder="0" enterkeyhint="next">${x.amt?won(x.amt):''}</textarea><button class="x" data-rm="${k}" data-i="${i}" aria-label="${esc(x.name||'항목')} 삭제">×</button></div>`;
// 매달 나가는 돈에 적어 둔 적금이나 청약. 누르면 적금·청약으로 옮긴다
const toSafe=()=>typeof HanpunMemo==='undefined'?[]:draft.fixed.filter(x=>x.amt&&HanpunMemo.safe(x.name));
function drawPlan(force){
  const src=plans[planId(month)]||blank(),sig=month+JSON.stringify(src);
  const busy=dirty||($('plan').contains(document.activeElement)&&shown.slice(0,7)===month);
  if(force||(!busy&&sig!==shown)){
    if(!force){draft=structuredClone(src);shown=sig}
    for(const i in F)$(i).value=draft[F[i]]?won(draft[F[i]]):'';
    for(const k of['safe','fixed','plus'])$(k).innerHTML=draft[k].map((x,i)=>line(k,x,i)).join('');
  }
  const c=calc(draft),tot=Math.max(draft.salary,c.safe+draft.invest+c.fixed,1);
  $('bar').innerHTML=[[c.safe,'var(--soft)'],[draft.invest,'var(--dusk)'],[c.fixed,'var(--ink)'],[Math.max(0,c.free),'var(--btn)']].map(([n,b])=>`<i style="width:${n/tot*100}%;background:${b}"></i>`).join('');
  $('key').innerHTML=[['적금·청약',c.safe,'var(--soft)'],['투자',draft.invest,'var(--dusk)'],['고정비',c.fixed,'var(--ink)'],['자유롭게 쓰는 돈',c.free,'var(--btn)'],['돌려받는 돈',c.plus,''],['한 달 용돈',c.allow,'']]
    .map(([a,n,b])=>`<div><span${b?` style="--c:${b}"`:''}>${a}</span><span class="num">${won(n)}원</span></div>`).join('');
  for(const[i,n]of[['pSafe',c.safe],['pFixed',c.fixed],['pPlus',c.plus]])$(i).querySelector('summary b').textContent=won(n)+'원';
  const raw=draft.lunchPrice*draft.lunchDays;
  $('lres').textContent=`${won(raw)}원에서 포인트 ${won(draft.lunchPoint)}원을 빼면 ${won(lunch(draft))}원이 나가요.`;
  $('twice').hidden=!(lunch(draft)&&draft.fixed.some(x=>x.amt&&/점심/.test(x.name)));
  $('mixed').hidden=!(draft.old&&draft.invest);
  const mv=toSafe();$('toSafe').hidden=!mv.length;$('toSafe').textContent=mv.length?`${mv[0].name}${mv.length>1?` 외 ${mv.length-1}개`:''} 여기로 옮기기`:'';
  $('pSafe').querySelector('em').hidden=!mv.length;$('pFixed').querySelector('em').hidden=$('twice').hidden; // 접혀 있어도 확인할 것이 있는지 보이게
  const nx=Object.keys(plans).sort().find(k=>k>month);
  $('from').textContent=nx?`지금 보는 ${+month.slice(5)}월 계획이에요.\n${+nx.slice(5)}월은 따로 적은 계획으로 계산돼요.`:`지금 보는 ${+month.slice(5)}월과 그다음 달에 적용돼요.\n지난 달은 바뀌지 않아요.`;
  $('carry').checked=carry;
  document.querySelectorAll('#plan input,#plan button').forEach(e=>e.disabled=!(live.plans&&live.settings));
  $('save').disabled=!db||sending;
}
function draw(){
  if(!ready())return;
  const s=$('chart'),W=s.clientWidth,H=s.clientHeight,n=len(month),t=today(),list=of(month),L=led(month),start=L.start,cur=mOf(t);
  // 한푼이: 이번 달은 오늘 쓴 돈만 본다. 한 푼도 안 썼으면 마이너스여도 웃고, 쓸 수 있는 돈을 넘겨 썼으면 화낸다. 다른 달은 마이너스면 화내고, 기록이 없으면 잔다
  const outs=list.filter(e=>!e.income),spent=add(outs.filter(e=>e.date===t)),left=no(until(month))-no(t)+1;
  const cats={on:cat,tab,W,key:month,out:add(outs),mood:!list.length?'nap':(month===cur?spent>0&&spent*left>L.bal+spent:L.bal<0)?'mad':'joy'};
  if(!W)return HanpunCat.show({...cats,seat:{list:'shPick',write:'shPick',plan:'bar'}[tab]}); // 그래프가 없는 탭
  const from=start===L.allow?'한 달 용돈':'용돈과 넘어온 돈';
  const last=Math.max(...list.map(e=>nth(e.date)),1);
  const end=month<cur?n:month===cur?Math.max(last,nth(t)):last;
  const by=Array(n+1).fill(0);list.forEach(e=>by[nth(e.date)]+=e.income?e.amt:-e.amt);
  const v=[start];for(let d=1;d<=end;d++)v[d]=v[d-1]+by[d];
  const hi=Math.max(0,...v)||1,lo=Math.min(0,...v),y=a=>26+(hi-a)/(hi-lo||1)*(H-26-34),x=d=>d/n*W;
  let p=`M0 ${y(start)}`;for(let d=1;d<=end;d++)p+=`H${x(d-.5)}V${y(v[d])}`;p+=`H${x(end)}`;
  const z=y(0),q=Math.min(1,Math.max(0,z/H)),big=list.filter(e=>!e.income).sort((a,b)=>b.amt-a.amt)[0];
  let h=`<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${H}"><stop offset="${q}" style="stop-color:var(--ink)"/><stop offset="${q}" style="stop-color:var(--rose)"/></linearGradient></defs>
  <path d="${p}V${z}H0Z" fill="url(#g)" opacity=".13"/><path d="M0 ${z}H${W}" style="stroke:var(--dusk)" stroke-dasharray="3 5"/>
  <path d="${p}" fill="none" stroke="url(#g)" stroke-width="2.5" stroke-linejoin="round"/><circle cx="${x(end)}" cy="${y(v[end])}" r="5" style="fill:var(--${v[end]<0?'rose':'ink'})"/>
  <text x="0" y="${y(start)-9}">${from} ${won(start)}원</text>`;
  const tag=d=>{const a=plus(begin(month),d-1);return day1>1&&(d===1||d===n)?md(a):+a.slice(8)+'일'};
  h+=[1,10,20,n].map(d=>`<text x="${x(d-.5)}" y="${H-4}" text-anchor="${d===1?'start':d===n?'end':'middle'}">${tag(d)}</text>`).join('');
  if(big&&hi>lo&&big.amt/(hi-lo)>.15){const d=nth(big.date);h+=`<text id="big" x="${x(d-.5)+9}" y="${y(v[d-1])+14}" style="fill:var(--ink)">${esc(big.name)} −${won(big.amt)}</text>`}
  s.innerHTML=h;
  // 큰 지출 이름은 선과 글자가 지나가지 않는 첫 자리에 적는다. 다 막히면 원래 자리에 적는다
  const b=$('big');if(b){
    const w=b.getComputedTextLength(),r=+b.getAttribute('x'),d=nth(big.date),l=r-18-w,A=y(v[d-1]),B=y(v[d]),head=s.querySelector('text').getComputedTextLength(),h0=y(start)-9;
    const free=([a,c])=>{const t=c-13,m=c+5,e=a+w;if(a<0||e>W||t<0||m>H-18||a<head+6&&t<h0+4&&m>h0-12)return false;
      for(let k=0;k<=end;k++){const p=k?x(k-.5):0,q=k<end?x(k+.5):x(end)+6,Y=y(v[k]),Q=k?y(v[k-1]):Y;if(Y>t&&Y<m&&p<e&&q>a||p>a&&p<e&&Math.max(Y,Q)>t&&Math.min(Y,Q)<m)return false}return true};
    const at=[[r,A+14],[l,A+14],[r-9,A-9],[W-w,A-9],[r,B-9],[l,B-9],[l,B],[W-w,A+20]].find(free)||[r+w>W?Math.max(0,W-w):r,A+14];b.setAttribute('x',at[0]);b.setAttribute('y',at[1])}
  HanpunCat.show({...cats,floors:[z,H-20],busy:(tall,at)=>{
    const o=[],top=at-tall,low=at-1.5,g=s.getBoundingClientRect(),avoid=r=>{if(r.width&&r.bottom-g.top>top&&r.top-g.top<at)o.push([r.left-g.left-4,r.right-g.left+4])};
    for(let d=0;d<=end;d++){const l=d?x(d-.5):0,Y=y(v[d]),Q=d?y(v[d-1]):Y;if(Y>top&&Y<low)o.push([l,d<end?x(d+.5):x(end)+7]);if(Math.max(Y,Q)>top&&Math.min(Y,Q)<low)o.push([l-2,l+2])}
    s.querySelectorAll('text').forEach(e=>avoid(e.getBoundingClientRect()));
    for(const id of['bal','say','toFix','toPlan']){const r=document.createRange();r.selectNodeContents($(id));for(const q of r.getClientRects())avoid(q)}
    return o}});
}

// ---- 저장 ----
let tt;
function toast(msg,undo){
  const [s,b]=$('toast').children;s.textContent=msg;b.hidden=!undo;b.onclick=()=>{$('toast').hidden=true;undo()};
  $('toast').hidden=false;try{if($('toast').matches(':popover-open'))$('toast').hidePopover();$('toast').showPopover()}catch{} // 다른 창이 떠 있어도 그 위에 보인다
  clearTimeout(tt);tt=setTimeout(()=>$('toast').hidden=true,undo?7000:3500);
}
const cut=(s,n)=>(s?s.length>10?s.slice(0,10).trim()+'…':s:n)+' 삭제했어요.'; // 이름이 길어도 알림이 한 줄에 들어가게
const fail=e=>{console.error(e);toast(e?.code==='quota_exceeded'?'저장 공간이 가득 찼어요.':'저장하지 못했어요. 잠시 뒤 다시 해 주세요.')};
const put=e=>{const{id,...d}=e;return db.doc('entries/'+id).set(d)};
const saveSet=()=>{const t=HanpunTheme.clean(theme),d={carry,seen:seen?2:0,setup,start:day1,...(cat?{}:{cat:false}),...(t?{theme:t}:{})};chain=chain.then(()=>db.doc('settings/main').set(d)).catch(fail)};
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
function savePlan(){
  if(!db||!live.plans)return;
  delete draft.old;const m=month,d=structuredClone(draft);plans[m]=d;shown=m+JSON.stringify(d);dirty=false;render();
  chain=chain.then(()=>db.doc('plans/'+m).set(d)).catch(fail);
}

// ---- 입력 ----
const defDate=()=>month===mOf(today())?today():begin(month);
function resetForm(){editing=nid=null;dateTouched=false;$('amt').value=$('nm').value='';$('kOut').checked=true;$('dt').value=defDate();formMode()}
function formMode(){$('ft').textContent=editing?'기록 고치기':'기록하기';$('save').textContent=editing?'고친 내용 저장':'추가';$('cancel').hidden=!editing}
function go(m){if(dirty)savePlan();month=m;if(pick&&mOf(pick)!==m)pick=null;if(!editing&&!dateTouched)$('dt').value=defDate();render()}
$('prev').onclick=()=>go(shift(month,-1));$('next').onclick=()=>go(shift(month,1));
// ---- 달력: 지금 보는 달을 그대로 펼친다. 날짜를 누르거나 적으면 그 날이 든 달로 간다 ----
let pick=null,year=0,lent=false; // 고른 날, 열두 달을 보일 때의 해(0이면 날짜를 보인다), 달력에서 고른 날짜가 기록하는 칸에 가 있는지
const dow=d=>new Date(no(d)*864e5).getUTCDay();
function drawCal(){
  if(!$('cal').open)return;
  const t=today(),cur=mOf(t),G=$('calG'),sum={};for(const e of entries)sum[e.date]=(sum[e.date]||0)+(e.income?e.amt:-e.amt);
  $('calM').innerHTML=`<b>${year||$('mon').firstChild.data}${year?'년':''}</b>${year?'':$('mon').querySelector('small')?.outerHTML||''}`;$('calM').setAttribute('aria-label',year?'날짜 보기':'다른 달 고르기');G.className=year?'year':'';
  $('calP').setAttribute('aria-label',year?'이전 해':'이전 달');$('calF').setAttribute('aria-label',year?'다음 해':'다음 달');
  if(year)G.innerHTML=Array.from({length:12},(_,i)=>{const m=year+'-'+p2(i+1);return `<button type="button" data-m="${m}" class="${m===cur?'now':m>cur?'next':''}${m===month?' on':''}"><b>${i+1}월</b>${m===cur?'<small>이번 달</small>':''}</button>`}).join('');
  else{
    const a=begin(month),z=until(month),s=plus(a,-dow(a));
    G.innerHTML=[...'일월화수목금토'].map(w=>`<span>${w}</span>`).join('')+Array.from({length:42},(_,i)=>{
      // 그날 쓴 돈. 칸을 넘으면 자르지 않고 글자를 줄인다
      const d=plus(s,i),n=sum[d],x=n===undefined?'':(n>0?'+':'')+won(Math.abs(n)),r=[...x].reduce((w,c)=>w+(c===','?.3:.62),0);
      return `<button type="button" data-d="${d}" class="${d<a||d>z?'out ':''}${d===t?'now':d>t?'next':''}${d===pick?' on':''}" aria-label="${md(d)}${d===t?' 오늘':''}${x?', '+won(n)+'원':''}">${!i||d.endsWith('-01')?`<b class="s">${+d.slice(5,7)}/`:'<b>'}${+d.slice(8)}</b>${x?`<small style="font-size:min(var(--s),calc((100cqw - 18px)/7/${r.toFixed(2)}))">${x}</small>`:''}</button>`}).join('');
  }
  const n=sum[pick];$('calS').innerHTML=pick?`<span>${md(pick)} ${'일월화수목금토'[dow(pick)]}요일</span><span class="num">${n===undefined?'기록 없음':won(n)+'원'}</span>`:'날짜를 누르면 그날 쓴 돈이 보여요.';
  $('calW').disabled=!pick;$('calL').disabled=n===undefined;
  if(document.activeElement!==$('calD'))$('calD').value=pick||''; // 적는 중에 바꾸면 적던 숫자가 끊긴다
  seatCal();
}
function hop(m,d=null){if(m<'1999-12'||m>'2099-12')return;pick=d;year=0;go(m)}
// 기록하는 칸에 아무것도 안 적었으면 날짜도 처음으로 돌려놓는다. 옛날 날짜가 남아 오늘 쓴 돈이 거기에 적히지 않게
function letGo(){lent=false;if(!editing&&!$('amt').value&&!$('nm').value){dateTouched=false;$('dt').value=defDate()}}
function toNow(){letGo();hop(mOf(today()),today())}
// 넓은 화면의 홈과 내역에서는 기록하는 칸 자리에 놓여서 남은 돈과 내역을 같이 본다. 다른 때는 떠 있는 창이다
const docked=()=>$('cal').parentElement===$('side');
function seatCal(){
  const c=$('cal');if(!c.open||docked())return;const W=document.documentElement.clientWidth,g=document.querySelector('.top .nav').getBoundingClientRect(),x=wide.matches?$('calB').getBoundingClientRect().left:(W-c.offsetWidth)/2;
  c.style.left=Math.max(12,Math.min(x,W-c.offsetWidth-12))+'px';c.style.top=Math.max(12,Math.min(g.bottom+8,innerHeight-c.offsetHeight-12))+'px';
}
function calState(){const on=$('cal').open;$('side').classList.toggle('cal',on&&docked());for(const i of['calT','calB'])$(i).setAttribute('aria-expanded',on);draw()}
function shut(){if($('cal').open){$('cal').close();calState()}}
$('cal').onclose=calState;$('cal').onkeydown=ev=>{if(ev.key==='Escape'&&docked())shut()};
$('calT').onclick=$('calB').onclick=()=>{
  const c=$('cal'),on=c.open&&c.offsetWidth>0;if(!ready())return;shut();if(on)return;
  const dock=wide.matches&&(tab==='home'||tab==='list');if(dock)$('side').prepend(c);else document.body.append(c);
  year=0;pick=month===mOf(today())?today():null;if(dock)c.show();else c.showModal();calState();$('calM').focus({preventScroll:true});drawCal();
};
addEventListener('resize',seatCal);
$('now').onclick=$('calN').onclick=toNow;$('calX').onclick=shut;
$('cal').onclick=ev=>{const r=$('cal').getBoundingClientRect();if(ev.target===$('cal')&&(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom))shut()};
const turn=n=>{if(!year)return hop(shift(month,n));year=Math.max(2000,Math.min(2099,year+n));drawCal()};
$('calP').onclick=()=>turn(-1);$('calF').onclick=()=>turn(1);
$('calM').onclick=()=>{year=year?0:+month.slice(0,4);drawCal()};
$('calD').oninput=()=>{const d=$('calD').value;if(d>='2000-01-01'&&d<='2099-12-31')hop(mOf(d),d)};
$('calD').onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();if(docked())$('calM').focus();else shut()}};
const pickDay=d=>{hop(mOf(d),d);if(docked()&&tab==='list')toDay(d);$('calG').querySelector(`[data-d="${d}"]`)?.focus({preventScroll:true})};
$('calG').onclick=ev=>{const b=ev.target.closest('button');if(!b)return;if(b.dataset.d)pickDay(b.dataset.d);else{hop(b.dataset.m);$('calM').focus()}};
$('calG').onkeydown=ev=>{const n={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[ev.key],d=ev.target.dataset.d;if(n&&d){ev.preventDefault();pickDay(plus(d,n))}};
$('calW').onclick=()=>{
  const d=pick;shut();if(editing){resetForm();render()}
  $('dt').value=d;dateTouched=lent=true;if(!wide.matches||tab==='plan'||tab==='fix')view('write');else $('f').scrollIntoView({block:'nearest'});$('amt').focus({preventScroll:true});
};
// 내역에서 그날로 간다
function toDay(d){
  const e=$('list').querySelector(`[data-d="${d}"]`);if(!e)return;
  e.classList.add('hit');scrollTo({top:e.getBoundingClientRect().top+scrollY-(wide.matches?20:document.querySelector('.top').offsetHeight),behavior:'instant'});
}
$('calL').onclick=()=>{const d=pick;if(!docked())shut();view('list');toDay(d)};
function dayCheck(){
  const t=today(),was=mOf(lastDay);if(t===lastDay)return;lastDay=t;
  if(month===was&&!editing&&!dateTouched)go(mOf(t));else render();
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(dirty)savePlan()}else dayCheck()});
addEventListener('focus',dayCheck);
$('dt').oninput=()=>dateTouched=true;
$('cancel').onclick=()=>{resetForm();render();if(tab==='write')view('list',true)};
$('f').onsubmit=async ev=>{
  ev.preventDefault();if(!db||sending)return;dayCheck();
  const amt=int($('amt').value);if(!amt){$('amt').focus();return toast('금액을 적어 주세요.')}
  const date=$('dt').value||defDate(),old=entries.find(e=>e.id===editing);
  const e={id:old?.id||(nid??=newId()),date,name:$('nm').value.trim(),amt,income:$('kIn').checked,at:old?.at||Date.now()};
  sending=true;$('save').disabled=true;
  try{await put(e);resetForm();go(mOf(date));if(old&&tab==='write')view('list',true);toast(old?'고쳤어요.':md(date)+'에 기록했어요.',old?()=>put(old).catch(fail):null)}catch(x){fail(x)}
  sending=false;$('save').disabled=false;
};
$('list').onclick=$('last').onclick=ev=>{
  const b=ev.target.closest('button');if(!b||!db)return;
  const e=entries.find(e=>e.id===(b.dataset.ed||b.dataset.del));if(!e)return;
  if(b.dataset.del){if(editing===e.id)resetForm();db.doc('entries/'+e.id).delete().then(()=>toast(cut(e.name,'기록을'),()=>put(e).catch(fail)),fail);return}
  shut();editing=e.id;$('amt').value=won(e.amt);$('nm').value=e.name;$('dt').value=e.date;$(e.income?'kIn':'kOut').checked=true;
  formMode();render();if(!wide.matches)view('write');else $('f').scrollIntoView({block:'nearest'});$('amt').focus({preventScroll:true});
};
if($('delAll'))$('delAll').onclick=async()=>{
  const m=month,list=of(m),mm=+m.slice(5)+'월';if(!db||!list.length)return;
  if(!await ask(`${mm} 기록 ${list.length}건을 모두 삭제할까요?\n한 달 계획과 다른 달 기록은 그대로 남아요.`,'모두 삭제'))return;
  if(list.some(e=>e.id===editing))resetForm();
  const back=Object.fromEntries(list.map(({id,...d})=>['entries/'+id,d]));
  db.bulk({},Object.keys(back)).then(()=>toast(`${mm} 기록 ${list.length}건을 삭제했어요.`,()=>db.bulk(back).then(()=>toast('되돌렸어요.'),fail)),fail);
};
// 글자 키보드는 숫자를 넣고 나서 커서를 옮긴다. 그 전에 쉼표를 찍으면 커서가 밀려 금액이 틀어지므로 다 들어간 다음에 찍는다
let typing=null;
function comma(el){
  if(el===typing||!el.classList?.contains('money'))return;
  const v=el.value,s=/\d/.test(v)?won(int(v)):'';if(s===v)return;
  let k=v.slice(el.selectionStart).replace(/\D/g,'').length,i=s.length;el.value=s;
  while(k>0&&i>0)if(/\d/.test(s[--i]))k--;
  if(document.activeElement===el)el.setSelectionRange(i,i);
}
document.addEventListener('compositionstart',ev=>{typing=ev.target});
document.addEventListener('compositionend',ev=>{typing=null;setTimeout(comma,0,ev.target)});
document.addEventListener('focusout',ev=>{typing=null;comma(ev.target)});
document.addEventListener('input',ev=>{
  const el=ev.target;
  if(el.classList.contains('money'))setTimeout(comma,0,el);
  if(!$('plan').contains(el)||el.id==='carry')return;
  if(F[el.id])draft[F[el.id]]=int(el.value);
  else if(el.dataset.k)draft[el.dataset.k][el.dataset.i][el.dataset.p]=el.dataset.p==='amt'?int(el.value):el.value;
  dirty=true;render();
});
$('plan').addEventListener('change',ev=>{
  if(ev.target.id==='carry'){carry=ev.target.checked;render();saveSet()}
  else if(dirty)savePlan();
});
$('plan').addEventListener('focusout',()=>{if(dirty)savePlan()});
$('plan').addEventListener('click',ev=>{
  const b=ev.target.closest('button');if(!b)return;
  if(b.dataset.add){const k=b.dataset.add;draft[k].push({name:'',amt:0});dirty=true;drawPlan(true);$(k+'N'+(draft[k].length-1)).focus()}
  else if(b.id==='toSafe'){
    const m=month,was=structuredClone(draft),l=toSafe();draft.fixed=draft.fixed.filter(x=>!l.includes(x));draft.safe.push(...l);drawPlan(true);savePlan();
    toast('적금·청약으로 옮겼어요.',()=>{if(month!==m)go(m);draft=was;drawPlan(true);savePlan()});
  }
  else if(b.dataset.rm){
    const k=b.dataset.rm,m=month,was=structuredClone(draft),[g]=draft[k].splice(b.dataset.i,1);drawPlan(true);savePlan();
    toast(cut(g.name,'항목을'),()=>{if(month!==m)go(m);draft=was;drawPlan(true);savePlan()});
  }
});

$('ways').addEventListener('change',ev=>{
  const m=month,way=ev.target.value;if(!db||!live.adjust)return;
  adj[m]=way;render();toast(+shift(m,1).slice(5)+'월 계산에 반영했어요.');
  chain=chain.then(()=>db.doc('adjust/'+m).set({way})).catch(fail);
});

// ---- 탭: 홈, 내역, 기록하기, 계획. 메우는 방법(fix)은 홈에서 들어간다 ----
// 넓은 화면에서는 기록하는 칸이 홈과 내역 옆에 늘 있어서 기록하기 탭이 없다
function show(t,back){
  if(dirty)savePlan();if(tab==='write'&&t!=='write'){if(editing){resetForm();render()}else if(lent)letGo()}
  if(t!==tab)spot[tab]=scrollY;tab=t;document.body.dataset.tab=t;
  for(const b of $('tabs').querySelectorAll('[data-go]')){if(b.dataset.go===(t==='fix'?'home':t))b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
  scrollTo({top:back&&spot[t]||0,behavior:'instant'});draw();
}
// 폰의 뒤로 가기는 홈으로 간다. 내역에서 고치러 들어간 때만 내역으로 돌아간다. d는 홈에서 몇 번 들어왔는지다
function view(t,back){
  if(t==='write'&&wide.matches)t='home';
  if(t!==tab)try{
    const d=history.state?.d||0;
    if(t==='home'){if(d)history.go(-d)}else if(t==='list'&&d>1)history.back();
    else if(!d||t==='write'&&editing)history.pushState({tab:t,d:d+1},'');else history.replaceState({tab:t,d},'');
  }catch{}
  show(t,back);
}
addEventListener('popstate',()=>{let t=history.state?.tab||'home';if(t==='write'&&wide.matches||t==='fix'&&$('fix').hidden)t='home';if(t!==tab)show(t,true)});
try{if(history.state?.d)history.replaceState(null,'')}catch{}
// 계획의 묶음은 폰에서는 접어 두고, 넓은 화면에서는 펼쳐 둔다
const unfold=()=>{for(const d of document.querySelectorAll('.part'))d.open=wide.matches};unfold();
wide.addEventListener('change',()=>{shut();unfold();if(tab==='write'&&wide.matches)view('home');else draw()});
document.addEventListener('click',ev=>{const b=ev.target.closest('[data-go]');if(b)view(b.dataset.go)});
$('toFix').onclick=()=>view('fix');$('toPlan').onclick=()=>view('plan');

// ---- 처음 안내: 화면의 자리를 하나씩 비춘다 ----
const steps=[
  ['home',()=>$('bal'),'남은 돈','이번 달에 쓸 수 있는 돈이에요. 앞에 −가 붙으면 더 쓴 거예요.'],
  ['write',()=>$('amt'),'기록하기','돈을 쓸 때마다 여기에 금액을 적고 추가를 누르세요.'],
  ['plan',()=>$(innerHeight<560?'bar':wide.matches?'key':'total'),'한 달 계획','수입에서 모으는 돈과 고정비를 빼면 용돈이 정해져요.'],
  ['home',()=>document.querySelector('.nav'),'달 바꾸기','다른 달을 볼 때 눌러요. 날짜를 누르면 달력이 열려요.'],
  ['home',()=>$($('toFix').hidden?'say':'toFix'),'돈이 모자랄 때','모자란 만큼 다음 달에 메우는 방법을 여기서 골라요.']];
let at=null;
function place(){
  if(!$('guide').open)return;
  const e=steps[at][1]().getBoundingClientRect(),t=$('tip'),W=innerWidth,H=innerHeight,w=t.offsetWidth,h=t.offsetHeight;
  const l=Math.max(4,e.left-8),r=Math.min(W-4,e.right+8),y=e.top-6,b=e.bottom+6,o=$('hole').style;
  o.left=l+'px';o.top=y+'px';o.width=r-l+'px';o.height=b-y+'px';
  const below=b+14+h+8<=H,above=y-14-h>=8,x=Math.max(12,Math.min((l+r-w)/2,W-w-12));
  t.className=below?'':above?'up':'pin';
  t.style.left=x+'px';t.style.top=(below?b+14:above?y-14-h:H-h-12)+'px';
  t.style.setProperty('--x',Math.max(20,Math.min((l+r)/2-x,w-20))+'px');
}
function step(i){
  at=i;$('gN').textContent=i+1;$('gT').textContent=steps[i][2];$('gP').textContent=steps[i][3];view(steps[i][0]);
  $('gGo').textContent=i<steps.length-1?'다음':'시작하기';$('gNo').hidden=i===steps.length-1;
  const e=steps[i][1]().getBoundingClientRect(),room=innerHeight-e.height-$('tip').offsetHeight-20;
  if(i===0||e.top<20||e.bottom+$('tip').offsetHeight+30>innerHeight)scrollTo({top:i?e.top+scrollY-Math.max(20,room/2):0,behavior:'instant'});
  place();
}
function tour(){shut();document.activeElement?.blur();$('guide').showModal();step(0)}
function endTour(){
  if($('guide').open)$('guide').close();
  if(at!==null)view('home');at=null;
  if(!seen&&db&&live.settings){seen=true;saveSet()}
}
addEventListener('scroll',place,{passive:true});addEventListener('resize',place);
$('help').onclick=()=>{$('set').close();tour()};
$('gGo').onclick=()=>at<steps.length-1?step(at+1):endTour();
$('gNo').onclick=endTour;
$('guide').onclose=()=>{if(!$('guide').open)endTour()};

// ---- 메모 가져오기: 읽고 확인받는 일은 memo.js가 한다 ----
function count(){$('take').disabled=!db||!live.entries||!live.plans||!$('paste').value.trim()}
$('paste').oninput=count;
$('take').onclick=()=>{if(typeof HanpunMemo!=='undefined'&&$('memo'))HanpunMemo.open($('paste').value)};
// 계획과 기록을 한 번에 넣는다. 되돌리기는 넣은 것만 지우고 계획을 전으로 돌린다
async function takeMemo(plan,list,np){
  const m=month,had=m in plans?structuredClone(plans[m]):null,text=$('paste').value,at=Date.now(),set={};
  if(plan)set['plans/'+m]=plan;list.forEach((e,i)=>set['entries/'+newId()]={...e,at:at+i});
  const ids=Object.keys(set).filter(k=>k.startsWith('entries/'));await chain;await db.bulk(set);
  $('paste').value='';count();
  if(!plan&&list.length&&!list.some(e=>mOf(e.date)===m))go(mOf(list[list.length-1].date));
  if(!wide.matches)view(list.length?'list':'plan'); // 넣은 것을 바로 보여 준다
  toast([np?`계획 ${np}개`:'',list.length?`기록 ${list.length}건`:''].filter(Boolean).join(', ')+' 넣었어요.',()=>
    db.bulk(plan&&had?{['plans/'+m]:had}:{},[...ids,...(plan&&!had?['plans/'+m]:[])]).then(()=>{$('paste').value=text;count();toast('되돌렸어요.')},fail));
}
// 글이 남아 있는 칸에 또 붙여넣을 때 앞 줄 끝에 이어 붙지 않게 줄을 바꾼다
$('paste').addEventListener('paste',ev=>{
  const t=$('paste'),s=(ev.clipboardData?.getData('text/plain')||'').replace(/\r\n?/g,'\n'),i=t.selectionStart;
  if(!s.includes('\n')||!i||t.value[i-1]==='\n')return;
  ev.preventDefault();t.setRangeText('\n'+s,i,t.selectionEnd,'end');count();
});
$('copy').onclick=()=>{
  const t=of(month).sort((a,b)=>a.date.localeCompare(b.date)||(a.at||0)-(b.at||0)).map(e=>`${e.income?'+':'-'}${won(e.amt)}원(${md(e.date)} ${e.name})`).join('\n');
  navigator.clipboard.writeText(t).then(()=>toast('복사했어요.'),()=>{$('paste').value=t;$('paste').select();toast('위 칸에 넣어 뒀어요. 직접 복사해 주세요.')});
};

// ---- 첫 설정 ----
const presets=[['월세',''],['관리비',''],['공과금','전기, 가스, 수도'],['통신비',''],['교통비',''],['구독','넷플릭스, 음악 등']];
$('sFix').innerHTML=presets.map(([n,d],i)=>`<div class="sr"><label for="sF${i}">${n}${d?`<small>${d}</small>`:''}</label><textarea rows="1" id="sF${i}" class="ln money" placeholder="0" enterkeyhint="next"></textarea></div>`).join('');
const setupPlan=()=>({...blank(),salary:int($('sIn').value),invest:int($('sSave').value),safe:[{name:'적금·청약',amt:int($('sSafe').value)}].filter(x=>x.amt),fixed:presets.map(([name],i)=>({name,amt:int($('sF'+i).value)})).filter(x=>x.amt)});
function setupSum(){const n=calc(setupPlan()).allow;$('sOut').textContent=won(n)+'원'}
$('sf').addEventListener('input',setupSum);
function endSetup(){setup=true;saveSet();$('setup').close();if(!seen)tour()}
$('sf').onsubmit=ev=>{
  ev.preventDefault();const p=setupPlan();
  if(!p.salary&&!p.invest&&!p.safe.length&&!p.fixed.length){$('sIn').focus();return toast('한 달 수입부터 적어 보세요.')}
  const used=int($('sUsed').value);
  chain=chain.then(()=>db.doc('plans/'+month).set(p)).then(()=>used?put({id:'before-start',date:today(),name:'앱 쓰기 전에 쓴 돈',amt:used,income:false,at:Date.now()}):0).then(endSetup).catch(fail);
};
$('sNo').onclick=endSetup;
$('setup').addEventListener('cancel',ev=>{ev.preventDefault();endSetup()});
function first(){if(!setup&&!Object.keys(plans).length&&!entries.length){setupSum();drawDay();$('setup').showModal();$('suT').focus()}else if(!seen)tour()}

// ---- 어디서 열었는지에 따른 안내 ----
// 카톡이나 인스타 안에서 열면 기록이 그 앱 안에만 남고, 아이폰은 홈 화면 앱과 사파리의 저장 공간이 따로다.
function hint(){
  const ua=navigator.userAgent,h=$('hint'),alone=matchMedia('(display-mode:standalone)').matches||navigator.standalone;
  const ios=/iPhone|iPad|iPod/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1);
  if(/KAKAOTALK/i.test(ua))h.innerHTML='카카오톡 안에서 열렸어요. 기록이 사라지지 않게 <a id="ext">원래 쓰는 브라우저로 열기</a>를 눌러 시작하세요.';
  else if(/Instagram|FBAN|FBAV|NAVER\(|Line\/|DaumApps/i.test(ua))h.textContent='다른 앱 안에서 열렸어요. 메뉴에서 "다른 브라우저로 열기"를 눌러 시작하면 기록이 더 안전해요.';
  else if(ios&&!alone)h.textContent='아이폰은 먼저 공유 버튼에서 "홈 화면에 추가"를 누르고, 새로 생긴 아이콘으로 열어 시작하세요. 사파리에만 두면 오래 안 열었을 때 기록이 지워질 수 있어요.';
  else return;
  if($('ext'))$('ext').href='kakaotalk://web/openExternal?url='+encodeURIComponent(location.origin+location.pathname);
  h.hidden=false;
}
let installer=null,broken=false;
// 앱처럼 설치하면 캡처 화면의 공유 버튼으로 바로 보낼 수 있다
if(/Android/.test(navigator.userAgent)&&matchMedia('(display-mode:standalone)').matches)$('shTip').textContent='캡처하고 공유에서 한푼을 고르면 바로 읽어요.';
addEventListener('beforeinstallprompt',ev=>{ev.preventDefault();installer=ev;$('instBox').hidden=false});
addEventListener('appinstalled',()=>$('instBox').hidden=true);
$('inst').onclick=()=>{installer?.prompt();installer=null;$('instBox').hidden=true};

// ---- 한 줄 입력칸 ----
// 안드로이드 크롬은 input에 글을 적을 때 키보드 위에 비밀번호, 카드, 주소 바를 띄우고 끌 방법을 주지 않는다. textarea에는 띄우지 않아서 한 줄짜리 textarea를 쓴다
const isLn=e=>e?.matches?.('textarea.ln'),touch=matchMedia('(hover:none)').matches;
function enterKey(el){
  const l=[...(el.form||el.closest('dialog,#plan')||document).querySelectorAll('textarea.ln')].filter(e=>!e.disabled&&(e.checkVisibility?e.checkVisibility():e.offsetParent)),n=l[l.indexOf(el)+1];
  if(el.form&&(!touch||!n))el.form.requestSubmit();else if(n)n.focus();else el.blur();
}
document.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&isLn(ev.target)&&!ev.isComposing&&ev.keyCode!==229){ev.preventDefault();if(!ev.repeat)enterKey(ev.target)}});
document.addEventListener('beforeinput',ev=>{if(isLn(ev.target)&&/^insert(LineBreak|Paragraph)$/.test(ev.inputType)){ev.preventDefault();enterKey(ev.target)}});
document.addEventListener('input',ev=>{const e=ev.target;if(isLn(e)&&/[\r\n]/.test(e.value)){const i=e.selectionEnd;e.value=e.value.replace(/[\r\n]+/g,' ').trimEnd();e.setSelectionRange(i,i)}},true);

// ---- 설정 ----
const SW={bg:[['원래 보라','#1a0f1f'],['검정','#101114'],['짙은 회색','#25272d'],['남색','#0f1b2e'],['짙은 초록','#10211a'],['밤색','#241812'],['흰색','#ffffff'],['크림','#fbf5e9'],['연분홍','#fdecf0'],['연하늘','#e8f2fc'],['연두','#e9f5ea'],['연보라','#f0ebfb']],
  ui:[['원래 분홍','#ff8fa3'],['빨강','#f0475b'],['주황','#ff8a3d'],['노랑','#ffd24a'],['연두','#9bd45b'],['초록','#2fbf80'],['청록','#22b8c4'],['하늘','#5cb8ff'],['파랑','#4277ff'],['보라','#9d7bff'],['자홍','#ef5fc6'],['회색','#a9afbb']]};
for(const k in SW)$(k==='bg'?'swBg':'swUi').innerHTML=SW[k].map(([n,c])=>`<button type="button" data-k="${k}" data-c="${c}" aria-label="${n}" title="${n}" style="background:${c};color:${HanpunTheme.on(c)}"></button>`).join('');
function paint(){
  const t=HanpunTheme.now;
  for(const b of document.querySelectorAll('.sw button'))b.setAttribute('aria-pressed',t[b.dataset.k]===b.dataset.c);
  for(const[i,k]of[['cBg','bg'],['cUi','ui']]){const own=!SW[k].some(x=>x[1]===t[k]);$(i).value=t[k];$(i).nextElementSibling.style.background=own?t[k]:'';$(i).parentElement.classList.toggle('on',own)}
  $('thNo').disabled=!HanpunTheme.clean(t);
}
function recolor(k,c,keepIt=true){HanpunTheme.show({...HanpunTheme.now,[k]:c});paint();if(keepIt&&db&&live.settings){theme=HanpunTheme.clean(HanpunTheme.now);saveSet()}}
$('set').addEventListener('click',ev=>{const b=ev.target.closest('.sw button');if(b)recolor(b.dataset.k,b.dataset.c);else if(ev.target===$('set')&&ev.clientX&&ev.clientX<$('set').getBoundingClientRect().left)$('set').close()});
for(const[i,k]of[['cBg','bg'],['cUi','ui']]){$(i).oninput=()=>recolor(k,$(i).value,false);$(i).onchange=()=>recolor(k,$(i).value)}
$('thNo').onclick=()=>{HanpunTheme.show(null);recolor('bg',HanpunTheme.BASE.bg)};
function openSet(at){if(dirty)savePlan();paint();drawDay();$('set').showModal();$('set').scrollTop=0;$('setT').focus({preventScroll:true});if(at)$(at).scrollIntoView({block:'start'})}
$('catOn').onchange=()=>{if(!db||!live.settings){$('catOn').checked=cat;return}cat=$('catOn').checked;draw();saveSet()};
$('gear').onclick=()=>openSet();$('toBk').onclick=()=>openSet('bkBox');$('setX').onclick=()=>$('set').close();paint();

// ---- 문제 알리기: 누를 때만 구글 폼을 연다 ----
// BUG에는 폼의 "미리 채워진 링크"를 넣는다. 쓰는 환경 칸에 ENV라고 적어서 만든 링크여야 한다. NAME은 올릴 때마다 리비전 노트와 같게 고친다
const NAME='v0.11.1',BUG='https://docs.google.com/forms/d/e/1FAIpQLSfzKUwLeZS-MhfJoivAiN6Arp-2MzxxxlVChyjLJeRmuPF4rg/viewform?usp=pp_url&entry.1667144060=ENV';
// 버전과 기기 종류만 담는다. 아이디, 기록, 금액은 넣지 않는다
function env(){
  const u=navigator.userAgent,has=(r,n)=>r.test(u)&&n;
  const os=has(/iPhone|iPod/,'아이폰')||(/iPad/.test(u)||/Macintosh/.test(u)&&navigator.maxTouchPoints>1)&&'아이패드'||has(/Android/,'안드로이드')||has(/Windows/,'윈도우')||has(/Macintosh/,'맥')||'다른 기기';
  const b=[['카카오톡',/KAKAOTALK/i],['네이버 앱',/NAVER\(/],['인스타그램',/Instagram (\d+)/],['삼성 인터넷',/SamsungBrowser\/(\d+)/],['엣지',/Edg\w*\/(\d+)/],['웨일',/Whale\/(\d+)/],['파이어폭스',/(?:Firefox|FxiOS)\/(\d+)/],['크롬',/(?:Chrome|CriOS)\/(\d+)/],['사파리',/Version\/(\d+)/]].map(([n,r])=>[n,r.exec(u)]).find(x=>x[1]);
  return[NAME,os,b?b[0]+(b[1][1]?' '+b[1][1]:''):'다른 브라우저',innerWidth+'x'+innerHeight,matchMedia('(display-mode:standalone)').matches||navigator.standalone?'앱처럼 설치':'브라우저'].join(' / ');
}
$('bugBox').hidden=!BUG&&location.protocol==='https:'; // 폼 주소가 없는 채로 공개되면 보이지 않는다
$('bug').onclick=()=>BUG?open(BUG.replace('=ENV',()=>'='+encodeURIComponent(env())),'_blank','noopener'):toast('폼 주소를 아직 안 넣었어요.');

// ---- 한 달 시작 날짜 ----
$('day').innerHTML=$('sDay').innerHTML=Array.from({length:31},(_,i)=>`<option value="${i+1}">${i<30?i+1+'일':'말일'}</option>`).join('');
// 기록의 날짜는 그대로 두고, 어느 달로 묶을지만 바꾼다
function setDay(n){
  if(n===day1)return;if(dirty)savePlan();
  const cur=month===mOf(today());day1=n;if(cur)month=mOf(today());if(!editing&&!dateTouched)$('dt').value=defDate();
}
function drawDay(){
  const m=mOf(today()),a=begin(m),p=Object.keys(plans).sort()[0],n=p?entries.filter(e=>e.date.slice(0,7)>=p&&e.date<begin(p)).length:0;$('day').value=$('sDay').value=day1;
  $('dayP').textContent=day1>1?`이번 달은 ${md(a)}부터 ${md(until(m))}까지예요.`+(p>m?`\n적어 둔 계획은 ${md(begin(p))}부터 적용돼요.`:'')+(n?`\n${md(begin(p))} 전 기록 ${n}건은 ${+shift(p,-1).slice(5)}월에 들어가요.`:''):'월급날에 맞추면 다음 월급 전날까지로 계산해요.';
  $('sMid').hidden=today()===a;$('sMidT').textContent=day1>1?`${md(a)}부터 이미 쓴 돈`:'이번 달에 이미 쓴 돈';
}
for(const i of['day','sDay'])$(i).onchange=()=>{if(!db||!live.settings)return drawDay();setDay(+$(i).value);render();drawDay();saveSet()}; // 바로 저장한다. 다른 것을 저장할 때 설정을 다시 읽기 때문이다

// ---- 백업 ----
// 아니오를 넘기면 되돌릴 수 없는 일을 묻는 창이다. 두 번 누르다가 예가 눌리지 않게 잠깐 기다리고, 처음 자리도 아니오에 둔다
function ask(text,yes,no){
  const at=performance.now();$('askT').textContent=text;$('askY').textContent=yes;$('askN').textContent=no||'취소';$('ask').classList.toggle('yn',!!no);$('ask').showModal();if(no)$('askN').focus();
  return new Promise(r=>{const end=v=>{if($('ask').open)$('ask').close();r(v)};$('askY').onclick=()=>{if(!no||performance.now()-at>400)end(true)};$('askN').onclick=()=>end(false);$('ask').oncancel=()=>r(false)});
}
function backupLine(){
  let t=null;try{t=localStorage.getItem(HanpunStore.bkKey(slot))}catch{}
  $('bkAt').textContent=t?`마지막 백업: ${+t.slice(0,4)}년 ${md(t)}`:'아직 백업한 적이 없어요.';
}
$('bk').onclick=()=>{
  if(!db)return;if(dirty)savePlan();
  chain=chain.then(()=>{
    const u=URL.createObjectURL(new Blob([JSON.stringify(db.dump(),null,1)],{type:'application/json'})),a=document.createElement('a');
    a.href=u;a.download='한푼-백업-'+today()+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
    try{localStorage.setItem(HanpunStore.bkKey(slot),today())}catch{}
    backupLine();toast('백업 파일을 만들었어요. 다운로드 폴더를 확인해 주세요.');
  }).catch(fail);
};
$('rs').onclick=()=>$('rf').click();
$('rf').onchange=async()=>{
  const f=$('rf').files[0];$('rf').value='';if(!f||(!db&&!broken))return;
  let docs;try{docs=HanpunStore.check(JSON.parse(await f.text()))}catch(e){console.error(e);return toast('한푼 백업 파일이 아니거나 내용이 손상됐어요. 지금 기록은 그대로예요.')}
  const n=Object.keys(docs).filter(k=>k.startsWith('entries/')).length;
  if(!await ask(`백업에 있는 기록 ${n}건으로 바꿀까요?\n지금 이 아이디로 적은 기록 ${entries.length}건은 지워져요.`,'바꾸기'))return;
  // 색이나 시작 날짜가 없는 옛 백업이면 지금 것을 그대로 쓴다
  const was=docs['settings/main'],mine={...(theme&&!was?.theme?{theme}:{}),...(day1>1&&!was?.start?{start:day1}:{})};if(Object.keys(mine).length)docs['settings/main']={carry,seen:seen?2:0,setup,...was,...mine};
  if(broken){try{HanpunStore.recover(docs,slot);jump(slot)}catch(e){fail(e)}return}
  try{await chain;dirty=false;resetForm();db.replace(docs);toast(`기록 ${n}건을 불러왔어요.`)}catch(e){fail(e)}
};
$('wipe').onclick=async()=>{
  if(!db||!await ask(`${myName()} 아이디의 기록 ${entries.length}건과 한 달 계획을 모두 지울까요?\n아이디도 함께 지워지고, 되돌릴 수 없어요.`,'모두 지우기'))return;
  remove(slot).catch(fail);
};
async function remove(s){
  await chain;if(s===slot)dirty=false;HanpunStore.drop(s);
  if(s===slot){HanpunTheme.use(null);location.reload()}
}

// ---- 들어올 때마다 누구의 가계부인지 확인 ----
// 잠금 기능이 아니다. 아이디마다 기록을 따로 보여 줄 뿐이고, 잊었을 때는 목록에서 고를 수 있다.
let slot=null,mode='enter',locked=false,hidAt=0;
const AWAY=5*60*1000; // 이만큼 자리를 비웠다 돌아오면 다시 묻는다
const myName=()=>HanpunStore.list().find(x=>x.slot===slot)?.name||'';
function showOwner(){const n=myName();$('owner').textContent=n+(n.endsWith('님')?'':'님')+'의 남은 돈';$('owner').hidden=!n;$('me').textContent=n}
function jump(s){try{sessionStorage.setItem('hanpun:go',s)}catch{}location.reload()}
function gate(m='enter'){
  mode=m;locked=m==='enter';
  const L=HanpunStore.list(),some=L.some(x=>x.name),old=L.some(x=>!x.name),re=m==='rename';
  $('wT').textContent=re?'아이디 바꾸기':some?'누구의 가계부인가요?':'아이디를 정해 주세요';
  $('wP').textContent=re?'기록은 그대로 두고 아이디만 바꿔요.':some?'쓰던 아이디를 적어 주세요.'
    :'한글, 영문, 특수기호 아무거나 괜찮아요. 들어올 때마다 이 아이디로 누구의 가계부인지 확인해요.'+(old?' 이 기기에 적어 둔 기록은 그대로 이어져요.':'');
  $('wGo').textContent=re?'바꾸기':some?'들어가기':'시작하기';
  $('wNo').hidden=!re;$('wLost').hidden=re||!some;$('wList').hidden=true;$('wLost').setAttribute('aria-expanded','false');
  $('wIn').value=re?myName():'';miss('');
  if(!L.length)hint();else $('hint').hidden=true;
  if(!$('who').open)$('who').showModal();
  $('wIn').focus();
}
function miss(t,fresh){$('wMiss').textContent=t;$('wMiss').hidden=!t;$('wNew').hidden=!fresh;if(fresh)$('wNew').textContent=`${fresh} 아이디로 새로 만들기`}
function enter(s){
  if(slot!==null&&s!==slot)return jump(s);
  locked=false;$('who').close();if(slot===null)start(s);offer();
}
function make(n){try{enter(HanpunStore.create(n))}catch(e){console.error(e);miss('이 브라우저에서는 기록을 저장할 수 없어요. 시크릿 모드라면 일반 창에서 열어 주세요.')}}
$('wf').onsubmit=ev=>{
  ev.preventDefault();const n=HanpunStore.clean($('wIn').value),hit=n&&HanpunStore.find(n);
  if(!n){$('wIn').focus();return miss('아이디를 적어 주세요.')}
  if(mode==='rename'){
    if(hit&&hit.slot!==slot)return miss('이 기기에 이미 있는 아이디예요. 다른 이름을 적어 주세요.');
    try{HanpunStore.rename(slot,n)}catch(e){return fail(e)}
    $('who').close();showOwner();return toast('아이디를 바꿨어요.');
  }
  if(hit)return enter(hit.slot);
  if(!HanpunStore.list().some(x=>x.name))return make(n);
  miss(`이 기기에는 ${n} 아이디가 없어요. 잘못 적었다면 고쳐 주세요. 처음이라면 새로 만들 수 있어요.`,n);
};
$('wIn').oninput=()=>miss('');
$('wNew').onclick=()=>{const n=HanpunStore.clean($('wIn').value),hit=HanpunStore.find(n);hit?enter(hit.slot):make(n)};
$('wNo').onclick=()=>$('who').close();
$('wLost').onclick=()=>{const l=$('wList'),on=l.hidden;l.hidden=!on;$('wLost').setAttribute('aria-expanded',on);if(on)names()};
function names(){
  const L=HanpunStore.list().filter(x=>x.name),l=$('wList');if(!L.length){HanpunTheme.use(null);return gate()}
  l.textContent='';
  for(const x of L){
    const r=document.createElement('div'),[b,d]=[x.name,'삭제'].map(t=>{const b=document.createElement('button');b.type='button';b.textContent=t;r.append(b);return b});
    b.onclick=()=>enter(x.slot);d.onclick=()=>dropId(x);d.setAttribute('aria-label',x.name+' 삭제');l.append(r);
  }
}
async function dropId(x){
  if(!await ask(`${x.name} 아이디를 정말 삭제하시겠습니까?\n정보가 다 사라지고 되돌릴 수 없습니다.`,'예','아니오'))return;
  // 묻는 사이에 다른 창에서 지우고 새로 만든 자리일 수 있으니, 고른 그 아이디일 때만 지운다
  const on=HanpunStore.list().some(y=>y.slot===x.slot&&y.name===x.name);
  if(on)try{await remove(x.slot)}catch(e){return fail(e)}
  if(on&&x.slot===slot)return;
  names();if(on)toast(cut(x.name,'아이디를'));
}
// 다른 창에서 이 아이디를 지웠으면 처음 화면으로 돌아간다. 그대로 두면 지운 자리에 기록이 다시 생긴다
addEventListener('storage',()=>{
  if(slot!==null&&!myName()){dirty=false;db=null;location.reload()}
  else if($('who').open&&!$('wList').hidden)names();
});
$('who').addEventListener('cancel',ev=>{if(locked)ev.preventDefault()});
$('who').onclose=()=>{if(locked&&!$('who').open)$('who').showModal()};
$('reId').onclick=()=>{if(slot!==null)gate('rename')};
$('swId').onclick=()=>{if(dirty)savePlan();chain.then(()=>location.reload())};
document.addEventListener('visibilitychange',()=>{if(document.hidden)hidAt=Date.now();else if(slot!==null&&hidAt&&Date.now()-hidAt>=AWAY)gate()});
addEventListener('pageshow',ev=>{if(ev.persisted&&slot!==null)gate()});

// ---- 스크린샷 ----
if(typeof HanpunShot!=='undefined'&&$('shPick'))HanpunShot.init({won,int,today,toast,ready:()=>!!db&&!!live.entries&&!locked,entries:()=>entries,term:mOf,
  // 그 달 계획에 이미 들어 있는 돈. 스크린샷의 같은 돈을 기록으로 또 넣지 않게 견준다
  plan:m=>{const p=planOf(m);return[{name:'한 달 수입',amt:p.salary,income:true},{name:'투자',amt:p.invest},...p.safe,...p.fixed,...p.plus.map(x=>({...x,income:true}))].filter(x=>x.amt)},
  // 한 번에 넣고, 되돌리기도 한 번에 한다. 토스처럼 위에 있던 기록이 위에 오게 차례를 매긴다
  add:async list=>{
    const at=Date.now(),set=Object.fromEntries(list.map((e,i)=>['entries/'+newId(),{...e,at:at+list.length-1-i}]));await chain;await db.bulk(set);
    if(!list.some(e=>mOf(e.date)===month))go(mOf(list[0].date));if(!wide.matches)view('list');
    toast(list.length+'건 추가했어요.',()=>db.bulk({},Object.keys(set)).then(()=>toast('되돌렸어요.'),fail));
  }});

// 폰의 공유 메뉴에서 한푼으로 보낸 사진. 아이디를 확인하고 다른 창이 모두 닫히면 바로 읽는다
let parcel=null;
if(/[?&]shared/.test(location.search)){try{history.replaceState(null,'','./')}catch{}}
if(window.caches)caches.open('share-hanpun').then(async c=>{
  const l=[];for(const k of await c.keys()){const r=await c.match(k),b=await r.blob();l.push(new File([b],decodeURIComponent(r.headers.get('x-name')||'photo'),{type:b.type,lastModified:+r.headers.get('x-time')||0}))}
  await caches.delete('share-hanpun');if(l.length){parcel=l;const t=setInterval(()=>{if(!db||!live.entries||!live.plans||locked||document.querySelector('dialog[open]'))return;clearInterval(t);const f=parcel;parcel=null;HanpunShot.open(f)},300)}
}).catch(e=>console.error(e));

if(typeof HanpunMemo!=='undefined'&&$('memo'))HanpunMemo.init({won,int,toast,calc,day:defDate,begin,term:mOf,month:()=>month,plan:()=>planOf(month),entries:()=>entries,save:takeMemo,
  flush:()=>{if(dirty)savePlan()},ready:()=>!!db&&!!live.entries&&!!live.plans&&!locked});

// ---- 새 버전: 열어 둔 화면이 옛것이면 새것으로 바꾼다 ----
// 적던 것이 없으면 바로 새로 고치고, 있으면 알려만 준다. 같은 버전으로 두 번 새로 고치지는 않는다
let newer=0,looked=0;
const kept=k=>{try{const v=sessionStorage.getItem(k);sessionStorage.removeItem(k);return v}catch{return null}},keep=(k,v)=>{try{sessionStorage.setItem(k,v);return true}catch{return false}};
function renew(){if($('paste').value.trim())keep('hanpun:memo',$('paste').value);if(dirty)savePlan();chain.then(()=>slot!==null&&!locked?jump(slot):location.reload())}
function offer(){
  if(!newer)return;if(document.documentElement.classList.contains('hi'))return void setTimeout(offer,400); // 첫 화면이 끝난 다음에
  let done='';try{done=sessionStorage.getItem('hanpun:up')}catch{}
  const typing=parcel||editing||dirty||sending||['amt','nm','paste'].some(i=>$(i).value.trim())||$('who').open&&$('wIn').value.trim()||[...document.querySelectorAll('dialog[open]')].some(d=>d.id!=='who');
  if(!typing&&done!==String(newer)&&keep('hanpun:up',newer))return renew();
  if($('up'))$('up').hidden=false;
}
async function look(now){
  if(!VER||newer||!now&&Date.now()-looked<60000)return offer();looked=Date.now();
  try{
    const v=+(/CACHE='hanpun-(\d+)'/.exec(await(await fetch('./sw.js',{cache:'no-store'})).text())||[])[1],w=navigator.serviceWorker;if(!(v>VER))return;
    // 보관한 화면으로 여는 곳에서는 새 버전 한 벌을 다 받은 다음에 바꾼다. 다 받으면 controllerchange가 여기를 다시 부른다
    if(w?.controller){const r=await w.getRegistration();await r.update();if(r.installing||r.waiting)return}else await fetch('./',{cache:'reload'});
    newer=v;offer();
  }catch{}
}
if(navigator.serviceWorker){let had=!!navigator.serviceWorker.controller;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had)look(true);had=true})}
if($('up'))$('up').querySelector('button').onclick=renew;
document.addEventListener('visibilitychange',()=>{if(!document.hidden)look()});setInterval(()=>{if(!document.hidden)look()},6e5);look();
{const t=kept('hanpun:memo');if(t){$('paste').value=t;$('imp').open=true;view(wide.matches?'list':'write')}}

// ---- 시작 ----
let asked=false;
const say=m=>{$('note').textContent=m;$('note').hidden=!m};
$('dt').value=defDate();formMode();render();
new ResizeObserver(draw).observe($('chart'));
function start(s){
slot=s;showOwner();backupLine();
try{db=HanpunStore.open(slot)}catch(e){
  console.error(e);broken=e.code==='broken';
  say(broken?'저장된 기록을 읽지 못했어요. 원본은 지우지 않고 그대로 두었어요. 백업 파일이 있다면 설정에서 불러와 주세요.':'이 브라우저에서는 기록을 저장할 수 없어요. 시크릿 모드라면 일반 창에서 열어 주세요.');
}
if(db){
  const ok=k=>{got[k]=live[k]=true;render();count();if(ready()&&!asked){asked=true;first()}};
  db.collection('plans').onSnapshot(q=>{plans=Object.fromEntries(q.docs.map(d=>{const p=d.data();return[d.id,{...blank(),...p,...(p.safe?{}:{old:true})}]}));ok('plans')});
  db.collection('entries').onSnapshot(q=>{entries=q.docs.map(d=>({...d.data(),id:d.id}));ok('entries')});
  db.doc('settings/main').onSnapshot(d=>{const v=d.data()||{};carry=v.carry??true;seen=v.seen===2;setup=!!v.setup;theme=v.theme||null;cat=v.cat!==false;$('catOn').checked=cat;HanpunTheme.use(theme);paint();setDay(v.start||1);ok('settings');drawDay()});
  db.collection('adjust').onSnapshot(q=>{adj=Object.fromEntries(q.docs.map(d=>[d.id,d.data().way]));ok('adjust')});
  navigator.storage?.persist?.().catch(()=>{});
}
}
{
  const run=f=>{try{f()}catch(e){console.error(e);say('이 브라우저에서는 기록을 저장할 수 없어요. 시크릿 모드라면 일반 창에서 열어 주세요.')}};let s=null;try{s=sessionStorage.getItem('hanpun:go');sessionStorage.removeItem('hanpun:go')}catch{}
  run(()=>s!==null&&HanpunStore.list().some(x=>x.slot===+s)?start(+s):HanpunHi(()=>run(gate)));
}
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(e=>console.error(e));
}
