'use strict';
// 메모장에 적은 줄을 읽어 한 달 계획과 기록으로 나눈다. 사람마다 적는 방식이 달라서, 넣기 전에 항상 보여 주고 확인받는다.
const HanpunMemo=(()=>{
  const $=i=>document.getElementById(i),p2=n=>String(n).padStart(2,'0'),sq=s=>s.replace(/\s/g,'').toLowerCase(),sum=a=>a.reduce((s,r)=>s+r.amt,0);
  // 이름이 같은지 볼 때 쓴다. "교통비에 달마다"로 저장된 것과 "교통비"를 같은 것으로 본다
  const bare=s=>s.replace(/^(.{2,}?)\s?(?:에다가?|으로|에)$/,'$1'),nk=s=>bare(sq(s).replace(/한?달마다|다달이/g,''));
  let app=null,rows=[],targets=[],busy=false;

  // ---- 금액: 3,500원 / 3500 / 1만 5천원 / 2백만원 / 15.5만 / 삼만원 ----
  const U={십:10,백:100,천:1000,만:1e4,억:1e8},H={일:1,이:2,삼:3,사:4,오:5,육:6,칠:7,팔:8,구:9};
  function num(s){
    let total=0,sec=0,cur=null;
    for(const t of s.replace(/[,\s]/g,'').match(/\d+(?:\.\d+)?|[가-힣]/g)||[]){
      if(/\d/.test(t))cur=+t;else if(t in H)cur=H[t];
      else if(U[t]<1e4){sec+=(cur??1)*U[t];cur=null}
      else{total+=(sec+(cur??0)||1)*U[t];sec=0;cur=null}
    }
    const v=total+sec+(cur||0),r=Math.round(v);return Math.abs(v-r)<1e-6?r:v; // 1.1만이 11000.000000000002가 되지 않게
  }
  const N='\\d[\\d,]*(?:\\.\\d+)?',Q='[십백천만억]',G='[일이삼사오육칠팔구]';
  const NUM=()=>new RegExp(`${N}(?:${Q}+(?!두)|\\s${Q}+(?=\\s?원(?:[^가-힣]|은|는|이|을|를|씩|$)))(?:\\s?${N}${Q}+)*(?:\\s?\\d[\\d,]{2,})?|${N}|${G}?${Q}(?:${G}|${Q})*(?=\\s?원)`,'g');
  const COUNT=/^(\s?)(개월|개|명|번|잔|인분|인|시간|시|분|층|호선|호|월|일|년|회|%|퍼센트|끼|km|kg|g|ml|L|GB|G|차|주|살|병|장|권|박|세|팩|줄|판|캔|봉|마리|도|등)([가-힣]?)/;
  function tokens(t){
    const out=[];
    for(const m of t.matchAll(NUM())){
      const raw=m[0].replace(/[,\s]+$/,''),pre=t.slice(0,m.index),v=num(raw),comma=/\d,\d{3}/.test(raw),unit=/[십백천만억]/.test(raw);
      let e=m.index+raw.length;const rest=t.slice(e),w=/^\s?원/.exec(rest);
      if(!/\d/.test(raw)&&(/[가-힣]$/.test(pre)||/^\s?원(?!은|는|이|을|를|씩|정도|쯤|어치|짜리)[가-힣]/.test(rest)))continue; // 천원샵, 회식만원 같은 이름
      if(w)e+=w[0].length;
      const point=!w&&/^\s?(포인트|[pP](?![A-Za-z]))/.test(rest),sg=/(?:^|[\s([가-힣)\]:])([+\-−–])\s*[₩￦]?\s?$/.exec(pre),mark=/[₩￦]\s?$/.test(pre);
      if(/\d-$/.test(pre)||!w&&!unit&&/^-\d/.test(rest))continue; // 계좌번호 같은 숫자
      if(!Number.isInteger(v)||v<1||v>1e12)continue;
      let tiny=false;
      if(!w&&!unit&&!point&&!mark){
        const c=COUNT.exec(rest);
        if(c&&(c[2]==='년'||!(v>=1000&&(c[1]||c[3]))))continue; // 2잔, 21일. 3500 장보기는 금액이다
        if(/[A-Za-z]$/.test(pre)&&!comma)continue; // GS25
        tiny=v<100;
      }
      out.push({s:sg?pre.length-sg[0].replace(/^[^+\-−–]/,'').length:mark?pre.search(/[₩￦]\s?$/):m.index,e,v,tiny,point,bare:!w&&!unit&&!mark,strong:!!(w||unit||comma||sg||mark),sign:sg?(sg[1]==='+'?'+':'-'):'',deep:(pre.match(/[([]/g)||[]).length>(pre.match(/[)\]]/g)||[]).length});
    }
    return out;
  }
  // 4500 * 20 = 90,000원 - 50,000원 = 40,000원 처럼 식으로 적은 줄. 앞에서부터 다시 계산해 본다
  function formula(t){
    const eq=t.includes('='),i=t.search(/\d/);if(i<0||eq&&t.indexOf('=')<i||!eq&&!/\d[\d,]*[십백천만억]*\s*(?:원|개|일|번|잔|끼|명|회)?\s*(?:[*×xX]|\+)\s*\d/.test(t))return null;
    const part=s=>{
      const a=[];for(const m of s.matchAll(new RegExp(`${N}${Q}*|[+\\-−–*×xX/÷]`,'g')))a.push(/\d/.test(m[0])?num(m[0].replace(/,+$/,'')):{'×':'*',x:'*',X:'*','−':'-','–':'-','÷':'/'}[m[0]]||m[0]);
      if(!a.length||a.length%2===0||a.some((x,i)=>(i%2===0)!==(typeof x==='number')))return null;
      const b=[a[0]];for(let i=1;i<a.length;i+=2)if(a[i]==='*')b.push(b.pop()*a[i+1]);else if(a[i]==='/')b.push(b.pop()/a[i+1]);else b.push(a[i]==='-'?-a[i+1]:a[i+1]);
      return{first:a[0],v:b.reduce((s,x)=>s+x,0)};
    };
    const segs=t.slice(i).split('=').map(s=>part(s.replace(/\([^)]*\)/g,'')));if(segs.some(s=>!s))return null;
    const right=segs[segs.length-1].v,ok=segs.every((s,i)=>!i||segs[i-1].v===s.first);
    return Number.isInteger(right)&&right>0?{name:t.slice(0,i),v:right,ok,eq,real:segs[0].v}:null;
  }

  // ---- 날짜: 12월 16일 / 12/16 / 12.16 / 2026-12-16 / 16일 / 어제 ----
  const days=(y,m)=>new Date(y,m,0).getDate(),iso=(y,m,d)=>y+'-'+p2(m)+'-'+p2(d);
// 연도가 없으면 지난 날짜로 본다. 미리 적어 둔 것(두 달 안)만 앞날로 본다.
  // 그래도 1월과 2월은 헷갈리니 적은 순서를 본다: 1월, 2월 ... 12월로 이어지면 올해 1월이고, 12월 다음에 1월이 나오면 내년 1월이다
  function years(lines,now){
    const at=[],edge=new Date(now.getFullYear(),now.getMonth(),now.getDate()+62);let up=0,down=0;
    lines.forEach((l,i)=>{const m=/(\d{1,2})\s*월(?:\s*(\d{1,2})\s*일)?/.exec(l)||/(?:^|[\s(])(\d{1,2})\/(\d{1,2})(?![\d/,])/.exec(l)||/^\s*(\d{1,2})\.(\d{1,2})(?=\s)/.exec(l);if(m&&+m[1]>=1&&+m[1]<=12)at.push({i,m:+m[1],d:+m[2]||0})});
    at.forEach((x,k)=>{const q=at[k-1];if(!q)return;const g=x.m-q.m;if(g?g>0&&g<6||g<=-6:x.d&&q.d&&x.d>q.d)up++;else if(g||x.d&&q.d&&x.d<q.d)down++});
    const plain=(m,d)=>{for(let y=now.getFullYear()+1;;y--)if(new Date(y,m-1,d)<=edge)return y};
    return(m,d,i)=>{const y=plain(m,d);return up!==down&&at.some(x=>(up>down?x.i>i:x.i<i)&&x.m>m&&plain(x.m,x.d||1)<y)?y-1:y};
  }
  function when(t,ctx,now){
    const o={text:t,date:'',rec:false,bad:false,mo:0};
    const cut=(m,keep='')=>{
      let a=o.text.slice(m.index+m[0].length);a=a.replace(/^(?:\s*[~∼]\s*|\s*[\-–]\s*(?=\d{1,2}\s*[\/월])|[\-–](?=\d{1,2}일?(?:[\s)\]]|$)))(?:\d{1,2}\s*월\s*)?\d{1,2}(?:\s*일|\s*[/.]\s*\d{1,2})?(?=[\s)\]]|$)/,'');
      a=a.replace(/^\s*(?:[([]\s*[월화수목금토일](?:요일)?\s*[)\]]|[월화수목금토일]요일|[월화수목금토일](?=\s))/,'');
      o.text=o.text.slice(0,m.index)+keep+' '+a;
    };
    let m=/(매달|매월|(?:한\s?)?달마다|다달이)\s*(\d{1,2}일(에)?)?/.exec(t);if(m){o.rec=true;cut(m);return o}
    const near=y=>Math.abs(y-now.getFullYear())<=5;
    if((m=/(^|[^\d])(20\d\d|\d\d)\s*[년.\/\-]\s*(\d{1,2})\s*[월.\/\-]\s*(\d{1,2})(?:\s*일|\.)?(?![\d,])/.exec(t))){
      const y=+m[2]<100?2000+ +m[2]:+m[2];if(near(y)&&+m[3]>=1&&+m[3]<=12&&+m[4]>=1&&+m[4]<=days(y,+m[3])){o.date=iso(y,+m[3],+m[4]);cut(m,m[1]);return o}
    }
    for(const [re,k] of [[/()(\d{1,2})\s*월\s*(\d{1,2})\s*일/,1],[/(^|[\s([])(\d{1,2})\s?\/\s?(\d{1,2})(?![\d/,십백천만억원])/,0],[/(^\s*|[([]\s*)(\d{1,2})[.\-]\s?(\d{1,2})\.?(?=[\s)\]]|$)(?!\s?[십백천만억원])/,0]]){
      if(!(m=re.exec(t)))continue;const mo=+m[2],d=+m[3],ok=mo>=1&&mo<=12&&d>=1,y=ok?ctx.y&&ctx.m===mo?ctx.y:ctx.year(mo,d):0;
      if(ok&&d<=days(y,mo)){o.date=iso(y,mo,d);cut(m,m[1]);return o}
      if(k){o.bad=true;cut(m,m[1]);return o} // 12월 35일
    }
    if((m=/(^\s*|[([]\s*)(\d{1,2})\s*일(?=[\s)\]:,(]|$)(?!\s*(?:이용|동안|무료|체험|정기권|패스|권))/.exec(t))){
      let y=ctx.m?ctx.y||ctx.year(ctx.m,1):+ctx.view.slice(0,4),mo=ctx.m||+ctx.view.slice(5);const d=+m[2];
      // 한 달이 5일부터면 3일은 다음 달 3일이다. 아직 오지 않은 날이면 이 달 3일로 본다
      if(!ctx.m&&iso(y,mo,d)<ctx.begin(ctx.view)){const u=mo%12+1,v=y+(mo>11);if(iso(v,u,d)<=ctx.today){y=v;mo=u}}
      if(d>=1&&d<=days(y,mo)){o.date=iso(y,mo,d);cut(m,m[1]);return o}
    }
    if((m=/(^|[\s(])(오늘|어제|그저께|그제|엊그제)(?=[\s),:]|$)/.exec(t))){const x=new Date(now);x.setDate(x.getDate()-(m[2]==='오늘'?0:m[2]==='어제'?1:2));o.date=iso(x.getFullYear(),x.getMonth()+1,x.getDate());cut(m,m[1]);return o}
    if((m=/^\s*(?:(20\d\d|\d\d)\s*년\s*)?(\d{1,2})\s*월(?=[\s:,]|$)/.exec(t))&&+m[2]>=1&&+m[2]<=12){o.mo=+m[2];o.y=m[1]?(+m[1]<100?2000+ +m[1]:+m[1]):0;cut(m)}
    return o;
  }

  // ---- 무슨 돈인지 ----
  const CALC=/남(?:은|는)\s*(?:돈|거|것|금액|건|용돈|생활비)|남음|자유롭게|여윳돈|잔액|잔고|합계|총합|소계|(?:^|\s)총(?=[\s계합액:]|지출|$)|나간다|나가는\s*돈|예산|한도|total/i;
  const PAY=/월급(?!날)|급여|실수령|세후|세전|봉급|(?:^|\s)(?:총|월)?수입/,EARN=/알바비|알바\s?급여|과외비?\s?수입|부수입/;
  const BACK=/환급|페이백|캐시백|돌려\s?받|리워드|지원금/;
  // 투자는 그달 사정에 따라 바꾸는 돈, 적금·청약은 매달 꼭 넣는 돈이라 따로 둔다. 청년주택은 월세일 수도 있어서 그런 말이 있으면 뺀다
  const INV=/투자|펀드|ETF|주식(?!회사)|코인(?!\s?(?:노래|빨래|세탁|워시))/i,KEEP=/적금|청약|예금|저금|저축|비상금|도약\s?계좌/;
  const safe=s=>!INV.test(s)&&(KEEP.test(s)||/청년\s?주택/.test(s)&&!/월세|전세|관리비|임대|보증금|대출|이자/.test(s));
  const PLAN=['salary','safe','invest','fixed','plus'];
  const FIX=/월세|관리비|공과금|(?:전기|수도|가스)(?:세|비|요금|료|\s|$)|도시가스|통신|휴대폰|핸드폰|폰\s?요금|인터넷|보험|구독|넷플릭스|유튜브|멜론|교통비|교통카드|기후동행|정기권|대출|이자|할부|회비|헬스|학원|렌탈|연금|학자금|기숙사|주차비|요금|점심값|식대|커피값/;
  const IN=/월급|급여|입금|환급|환불|페이백|캐시백|받음|받은|받았|돌려\s?받|알바비|보너스|상여|당첨|중고\s?판매/;
  const ODD=/연봉|보증금|빚|갚|빌려|빌린|빌림|빌렸|목표|생활비|비밀번호|비번|매주|하루|일주일|주당/;
  const HEAD=[[/^(?:고정비|고정\s?지출|매달\s?나가는\s?(?:돈|것)|월\s?고정비)$/,'fixed'],[/^(?:수입|들어오는\s?돈)$/,'salary'],[/^(?:저축|적금\s?[·,/&]\s?청약|모으는\s?돈)$/,'safe'],[/^(?:투자|저축\s?[·,/&]\s?투자)$/,'invest'],[/^(?:돌려받는\s?돈|환급|페이백)$/,'plus'],[/^(?:지출|쓴\s?돈|변동비|변동\s?지출|소비|생활비|사용\s?내역|지출\s?내역)$/,'out']];
  const head=s=>HEAD.find(([re])=>re.test(s.replace(/^[\s#<[(【*]+|[\s>\])】:*]+$/g,'').replace(/\s?(?:목록|항목|정리)$/,'')))?.[1];
  const PART=/^\s*(?:은|는|이|가|을|를|씩|어치|짜리|정도|쯤)(?=[\s)]|$)/;
  function tidy(s){
    let t=s.replace(/[“”"]/g,' ').replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g,' ').replace(PART,' ');
    const soft=t.replace(/(^|\s)(?:대략|약|정도|쯤|한\s?달에?|월)(?=\s|$)/g,' ');if(/[가-힣A-Za-z]/.test(soft))t=soft;
    t=t.replace(/[([]\s*[)\]]/g,' ').replace(/\s+/g,' ');
    for(let p='';p!==t;){p=t;t=t.replace(/^[\s:=\-−–·,|/~→>+]+|[\s:=\-−–·,|/~→>+]+$/g,'').replace(/^[([]([^()[\]]*)[)\]]?$/,'$1');t=t.replace(/(^|\s)[.。]+(?=\s|$)/g,'$1');const a=(t.match(/[([]/g)||[]).length,b=(t.match(/[)\]]/g)||[]).length;if(a>b)t=t.replace(/[([](?=[^([]*$)/,' ');else if(b>a)t=t.replace(/[)\]]/,' ')}
    return t.replace(/\s+/g,' ').trim().slice(0,60);
  }
  const OLD=/^\s*([+\-−–])?\s*([\d,]+)\s*원?\s*\(\s*(\d{1,2})월\s*(\d{1,2})일\s*(.*?)\)?\s*$/; // "이 달 기록 복사"로 나오는 모양은 글자 하나 안 바꾸고 그대로 읽는다

  function read(text,{view,plan,entries,calc,now=new Date(),begin=m=>m+'-01',term=d=>d.slice(0,7)}){
    const today=iso(now.getFullYear(),now.getMonth()+1,now.getDate()),ctx={view,begin,today,y:0,m:0,day:'',last:'',sec:'',book:false,i:0},out=[],aim=[];
    const base=mo=>{const y=mo?ctx.y&&ctx.m===mo?ctx.y:ctx.year(mo,1):0,k=mo?y+'-'+p2(mo):view;return k===(mo?today.slice(0,7):term(today))?today:begin(k)};
    const planned=()=>out.some(r=>PLAN.includes(r.kind));
    const push=r=>out.push({flag:'',hard:false,date:'',name:'',...r});
    const seen=(src,name,v,sign,d,t,extra={})=>{
      const r={src,name,amt:v,...extra},all=name+' '+t,ask=(flag,hard=true)=>{r.flag=[r.flag,flag].filter(Boolean).join(' ');r.hard=r.hard||hard};
      if(CALC.test(all)&&!PAY.test(name)){if(!ctx.book&&!d.date&&/남|자유|여윳/.test(all))aim.push(v);return push({...r,kind:'',flag:'계산으로 나오는 돈이라 넣지 않아요.',hard:false})}
      const at=d.date||(d.rec?'':ctx.day);
      if(d.bad){r.date=base(ctx.m);ask('날짜를 확인해 주세요.')}
      if(at||d.bad){
        if(PAY.test(name)&&sign!=='-'){ask('월급은 한 달 수입에 넣어요.');return push({...r,kind:'salary',date:at||r.date})}
        const inc=sign==='+'||sign!=='-'&&(IN.test(name)||ctx.sec==='salary'||ctx.sec==='plus');if(inc&&!sign)ask('들어온 돈으로 봤어요.',false);if(!inc&&sign==='-'&&/환불|환급|입금|캐시백|받은|받음/.test(name))ask('들어온 돈이면 종류를 바꿔 주세요.');
        if(d.date)ctx.last=d.date;return push({...r,kind:inc?'in':'out',date:at||r.date});
      }
      if(/^용돈/.test(name))ask('매달 받는 용돈이면 그대로 두세요.');
      const k=PAY.test(all)||EARN.test(all)||/^용돈/.test(name)?'salary':BACK.test(all)?'plus':INV.test(all)?'invest':safe(all)?'safe':FIX.test(all)||d.rec?'fixed':'';
      if(k==='invest'&&KEEP.test(all))ask('적금이 섞여 있으면 나눠 적어 주세요.');
      if(d.rec||k==='safe'||k==='invest')r.name=bare(name); // 저금통에 -> 저금통
      if(k)return push({...r,kind:k});
      if(ODD.test(all)){ask('어디에 넣을지 골라 주세요.');return push({...r,kind:'',date:base(d.mo||ctx.m)})}
      if(sign==='+'&&!ctx.last&&!ctx.m)return push({...r,kind:'plus'});
      if(ctx.sec&&ctx.sec!=='out')return push({...r,kind:ctx.sec});
      const inc=sign==='+'||sign!=='-'&&IN.test(name);
      if(ctx.last&&!d.mo){ask('윗줄 날짜로 넣어요.',false);return push({...r,kind:inc?'in':'out',date:ctx.last})}
      if(d.mo||ctx.m||ctx.sec==='out'||!planned()){r.date=base(d.mo||ctx.m);ask(`날짜가 없어서 ${+r.date.slice(5,7)}월 ${+r.date.slice(8)}일로 넣어요.`,false);return push({...r,guess:true,loose:!d.mo&&!ctx.m&&ctx.sec!=='out',kind:inc?'in':'out'})}
      ask('매달 나가는 돈이 맞는지 골라 주세요.');push({...r,kind:'fixed',date:base(0)});
    };
    const pieces=l=>{const a=OLD.test(l)?[l]:l.split(/\s+(?=\d{1,2}(?:\/\d{1,2}|월\s?\d{1,2}일)[\s(])/);return a.length>1&&a.every(q=>tokens(when(q,ctx,now).text).some(x=>x.v>=100))?a:[l]};
    ctx.year=(m,d)=>y0(m,d,ctx.i);let y0=(m,d)=>now.getFullYear(); // 줄을 나눌 때는 연도가 필요 없다
    // 앞 글 끝에 이어 붙여 넣어 "1월 가계부한달에 300"처럼 붙은 줄은 떼고, 메모 전체를 두 번 붙여넣었으면 한 번만 읽는다
    let list0=text.normalize('NFC').replace(/^([^\S\n]*\d{1,2}월[^\S\n]*가계부)(?=[^\s:=\-)\]])/gm,'$1\n').split(/\r?\n/);
    const full=list0.map(l=>l.trim()).filter(Boolean),half=full.length/2;
    if(half>=5&&Number.isInteger(half)&&full.slice(0,half).join('\n')===full.slice(half).join('\n'))list0=full.slice(0,half);
    const lines=list0.flatMap(pieces);y0=years(lines,now);
    for(const [li,raw] of lines.entries()){ctx.i=li;
      const src=raw.replace(/\s+/g,' ').trim();if(!src)continue;
      if(!/[가-힣A-Za-z\d]/.test(src)){ctx.day=ctx.last='';continue} // ===== 같은 줄
      const o=OLD.exec(raw);
      if(o){const mo=+o[3],d=+o[4],amt=num(o[2]),y=mo>=1&&mo<=12?ctx.year(mo,d):0;if(amt&&y&&d>=1&&d<=days(y,mo)){ctx.last=iso(y,mo,d);ctx.book=true;push({src,kind:o[1]==='+'?'in':'out',amt,name:o[5].trim().slice(0,60),date:ctx.last});continue}}
      const line=src.replace(/^(?:[•▪◦*☑✅✔■□○●▶>#]+|\[[ xX]?\]|\d{1,2}[.)](?=\s+[가-힣A-Za-z])|-(?=\s+[^\d\s+\-]))\s*/,''),d=when(line.replace(/\d{1,3}(?:\.\d{3})+(?=\s?원)/g,g=>g.replace(/\./g,',')),ctx,now),t=d.text;
      const rent=/월세\s*:?\s*(\d{2,5})\s*\/\s*(\d{1,3})(?![\d,])(만\s?원?)?/.exec(line);
      if(rent){push({src,kind:'fixed',amt:rent[2]*1e4,name:'월세',flag:`보증금 ${rent[1]}만원, 월세 ${rent[2]}만원으로 읽었어요.`,hard:true});continue}
      const f=formula(t);
      if(f){
        const flag=!f.ok?`메모의 계산이 달라요. 다시 계산하면 ${app?app.won(f.real):f.real}원이에요.`:f.eq?'':'곱하거나 더한 금액이에요.';
        const name=tidy(f.name);if(name||d.date){seen(src,name,f.v,'',d,f.name,{flag,hard:!f.ok});continue}
      }
      let list=tokens(t),body=t;
      if(list.some(x=>x.point)&&list.every(x=>x.point)){push({src,kind:'',amt:list[0].v,name:tidy(t.slice(0,list[0].s)),flag:'포인트는 돈이 아니라서 넣지 않아요.'});continue}
      list=list.filter(x=>!x.point);
      // 바깥은 그냥 숫자이고 괄호 안에만 "원"이 있으면: 3500 (원래 5000원) -> 바깥을 고르고 확인받는다
      const outer=list.filter(x=>!x.deep&&x.v>=1000),mixed=outer.length&&!outer.some(x=>x.strong)&&list.some(x=>x.deep&&x.strong);
      if(mixed)list=list.filter(x=>x.deep||x.v>=1000);
      else if(list.some(x=>x.strong))list=list.filter(x=>x.strong);else if(list.some(x=>!x.tiny)){list=list.filter(x=>!x.tiny);if(list.some(x=>x.v>=1000))list=list.filter(x=>x.v>=1000)}else list=list.slice(-1);
      if(!list.length){
        const s=line.replace(/^[\s#<[(【*]+/,''),h=head(line),hm=/^(?:(20\d\d|\d\d)\s*[년.\-/]\s*)?(\d{1,2})\s*월?(?=[^\d]|$)/.exec(s);
        if(d.date&&!tidy(t)){ctx.day=d.date;ctx.last='';ctx.book=true;ctx.m=+d.date.slice(5,7);ctx.y=+d.date.slice(0,4)}
        else if(h){ctx.sec=h;ctx.day=ctx.last=''}
        else if(!d.date&&hm&&(/^\D*\d*\D*\d{1,2}\s*월/.test(s)||hm[1])&&+hm[2]>=1&&+hm[2]<=12&&s.length<=20){ctx.m=+hm[2];ctx.y=hm[1]?(+hm[1]<100?2000+ +hm[1]:+hm[1]):0;ctx.day=ctx.last='';ctx.sec='';ctx.book=true}
        else if(/\d/.test(src))push({src,kind:'',amt:0,name:tidy(t),flag:'금액을 찾지 못했어요.'});
        continue;
      }
      // 괄호 안의 금액은 덧붙인 말이다: 택시비 3만원 (5만원 안 넘음)
      if(list.some(x=>x.deep)&&list.some(x=>!x.deep)){body=body.replace(/[([][^()[\]]*[)\]]/g,(g,i)=>list.some(x=>x.deep&&x.s>=i&&x.s<i+g.length)?' '.repeat(g.length):g);list=list.filter(x=>!x.deep)}
      if(list.length>1){
        const lead=tidy(body.slice(0,list[0].s)),cuts=list.map((x,i)=>lead?[i?list[i-1].e:0,i===list.length-1?body.length:x.e]:[x.s,i===list.length-1?body.length:list[i+1].s]);
        const parts=list.map((x,i)=>({x,name:tidy(body.slice(cuts[i][0],x.s)+' '+body.slice(x.e,cuts[i][1]))}));
        if(parts.every(q=>q.name)){parts.forEach(q=>seen(src,q.name,q.x.v,q.x.sign,d,q.name,{flag:'한 줄에 금액이 여러 개예요.',hard:true}));continue}
        seen(src,lead||tidy(body.slice(list[0].e)),list[0].v,list[0].sign,d,body,{flag:'한 줄에 금액이 여러 개예요.',hard:true});continue;
      }
      const x=list[0],pre=body.slice(0,x.s),post=body.slice(x.e),a=tidy(pre),b=tidy(post),name=a&&b?(sq(a).includes(sq(b))?a:tidy(pre+' '+post.replace(PART,' '))):a||b;
      const monthly=!b&&(d.rec&&!a||/^\s*(?:한\s?달|월)(?:에|에는|엔)?\s*(?:약|대략)?\s*$/.test(pre));
      let v=x.v,extra=mixed?{flag:'괄호 밖의 금액으로 읽었어요.',hard:true}:{};
      const small=x.bare&&!x.sign&&!d.date&&(v<1000&&(monthly||PAY.test(name)||INV.test(name)||safe(name))||v<100&&FIX.test(name));
      if(small){v*=1e4;extra={flag:'만원으로 읽었어요.',hard:true}}else if(x.tiny){push({src,kind:'',amt:0,name,date:d.date||ctx.day||base(ctx.m),flag:'금액을 찾지 못했어요.',hard:!!(d.date||ctx.day)});continue}
      if(monthly){ // 이름 없이 "한달에 300": 맨 앞이면 수입, 뒤쪽이면 계산한 결과다
        if(small||!planned()&&!ctx.book)push({src,kind:'salary',amt:v,weak:true,flag:'한 달 수입으로 봤어요.',hard:true});
        else{if(!ctx.book)aim.push(v);push({src,kind:'',amt:v,flag:'계산으로 나오는 돈이라 넣지 않아요.'})}
        continue;
      }
      if(ctx.sec==='fixed'||ctx.sec==='salary'||!ctx.sec){const h=head(name);if(h==='fixed'){ctx.sec=h;push({src,kind:'fixed',amt:v,name,title:out.length});continue}}
      seen(src,name,v,x.sign,d,body,extra);
    }
    // "고정비 50만원" 아래에 항목이 이어지면 앞의 것은 합계다
    out.forEach((r,i)=>{if(r.title!==undefined&&out[i+1]?.kind==='fixed'){r.kind='';r.flag='아래 항목의 합계라 넣지 않아요.'}});
    if(planned())for(const r of out)if(r.loose&&r.kind==='out'){r.kind='fixed';r.guess=false;r.hard=true;r.flag='매달 나가는 돈이 맞는지 골라 주세요.'}
    // 똑같은 줄이 두 번 있으면 계획에는 한 번만 넣는다. 날짜가 있는 기록은 같은 날 두 번 썼을 수 있어서 그대로 둔다
    const once=new Set();for(const r of out)if(PLAN.includes(r.kind)){const k=r.kind+sq(r.src)+r.amt;if(once.has(k)){r.kind='';r.hard=false;r.flag='똑같은 줄이 있어서 한 번만 넣어요.'}else once.add(k)}
    // 점심값 계산을 쓰고 있으면 메모의 점심값은 같은 돈이라 넣지 않는다. 금액이 다르면 확인받는다
    if(plan.lunchPrice&&plan.lunchDays){
      const n=Math.max(0,plan.lunchPrice*plan.lunchDays-plan.lunchPoint),l=out.filter(r=>r.kind==='fixed'&&/점심/.test(r.name)),same=l.some(r=>r.amt===n);
      l.forEach((r,i)=>{r.kind='';r.flag=`점심값 계산 ${app?app.won(n):n}원이 이미 있어서 넣지 않아요.`;r.hard=!same&&i===l.length-1});
    }
    split(out,plan);settle(out,aim,plan,calc);match(out,plan,entries);
    return{rows:out,targets:[...new Set(aim)]};
  }

  // ---- 같은 뜻의 줄이 여러 개면 하나만 넣는다. 메모에 적힌 "남는 돈"과 맞는 쪽을 고른다 ----
  function settle(out,aim,plan,calc){
    const sets=[],pay=out.filter(r=>r.kind==='salary'&&(r.weak||PAY.test(r.name)));
    // 식비 지원(포인트)은 점심값 계산에서 이미 뺐으니, 수입은 그만큼 적은 쪽을 고른다: 210만과 200만에 지원 10만이면 200만
    const help=plan.lunchPrice&&plan.lunchDays?plan.lunchPoint:0,net=help?pay.find(r=>pay.some(q=>q.amt-r.amt===help)):null;
    if(pay.length>1)sets.push({list:pay,net,can:net?pay.filter(q=>q.amt-net.amt!==help):pay,def:net||pay.find(r=>/실수령|세후/.test(r.name))||[...pay].reverse().find(r=>!r.weak)||pay[0]});
    for(const k of['fixed','plus']){
      const left=out.filter(r=>r.kind===k);
      while(left.length){
        const r=left.shift(),same=left.filter(q=>nk(q.name)===nk(r.name)||k==='plus'&&q.amt===r.amt&&(sq(q.name).includes(sq(r.name))||sq(r.name).includes(sq(q.name))));
        if(!same.length)continue;same.forEach(q=>left.splice(left.indexOf(q),1));const list=[r,...same];
        sets.push({list,def:k==='plus'?[...list].sort((a,b)=>b.name.length-a.name.length)[0]:list[list.length-1]});
      }
    }
    if(!sets.length)return;
    const alt=new Set(sets.flatMap(s=>s.list)),fix=out.filter(r=>r.kind&&!alt.has(r));let best=null;
    const walk=(i,pick)=>{
      if(i<sets.length)return(sets[i].can||sets[i].list).forEach(r=>walk(i+1,[...pick,r]));
      const c=calc(merge(plan,[...fix,...pick])),hit=aim.filter(t=>t===c.free||t===c.allow).length,def=pick.filter((r,i)=>r===sets[i].def).length;
      if(!best||hit>best.hit||hit===best.hit&&def>best.def)best={pick,hit,def};
    };
    if(sets.reduce((n,s)=>n*s.list.length,1)<=5000)walk(0,[]);else best={pick:sets.map(s=>s.def),hit:0};
    sets.forEach((s,i)=>{
      const on=best.pick[i];s.list.forEach(r=>{
        if(r===on){if(best.hit){r.flag='';r.hard=false}else{r.flag=r===s.net?`식비 지원 ${app?app.won(help):help}원을 뺀 금액으로 골랐어요.`:'비슷한 줄이 여러 개라 하나만 골랐어요.';r.hard=true}}
        else{r.kind='';r.hard=false;r.flag=`비슷한 줄 중에 ${on.name||'다른 줄'} ${app?app.won(on.amt):on.amt}원을 골랐어요.`}
      });
    });
  }
  // 적금과 투자를 한 칸에 적던 때의 계획(old)에 메모를 다시 넣으면 적금이 두 번 빠질 수 있다. 투자 칸의 돈이 그 적금이면 옮기고, 모르겠으면 묻는다
  function split(out,plan){
    const l=out.filter(r=>r.kind==='safe'&&!plan.fixed.some(x=>nk(x.name)===nk(r.name)));if(!plan.old||!plan.invest||!l.length||out.some(r=>r.kind==='invest'))return;
    const n=sum(l),won=n=>app?app.won(n):n;
    if(plan.invest===n){l.forEach(r=>r.was=n);l[0].flag=[l[0].flag,'전에 투자와 한 칸에 적은 돈이라 여기로 옮겨요.'].filter(Boolean).join(' ')}
    else{l[0].flag=[l[0].flag,`지금 투자 ${won(plan.invest)}원에 들어 있는 돈이면 투자에서 그만큼 빼 주세요.`].filter(Boolean).join(' ');l[0].hard=true}
  }
  // ---- 이미 있는 것과 겹치는지 ----
  function match(out,plan,entries){
    const won=n=>app?app.won(n):n,pool=entries.slice(),add=(r,f,hard=true)=>{r.flag=[r.flag,f].filter(Boolean).join(' ');r.hard=r.hard||hard},drop=(r,f,hard=false)=>{r.kind='';r.flag=f;r.hard=hard};
    for(const r of out)if(r.kind==='in'||r.kind==='out'){const i=pool.findIndex(e=>e.date===r.date&&e.amt===r.amt&&!!e.income===(r.kind==='in')&&sq(e.name)===sq(r.name));if(i>=0){pool.splice(i,1);drop(r,'이미 있는 기록이에요.');r.dup=true}}
    for(const r of out)if(r.kind==='in'||r.kind==='out'){const i=pool.findIndex(e=>e.date===r.date&&e.amt===r.amt&&!!e.income===(r.kind==='in'));if(i>=0)add(r,`같은 금액이 이미 있어요(${pool.splice(i,1)[0].name||'이름 없음'}).`)}
    for(const [k,what] of[['salary','한 달 수입'],['invest','투자']]){
      const l=out.filter(r=>r.kind===k),n=sum(l);if(!n)continue;
      if(plan[k]===n)l.forEach(r=>{drop(r,'이미 같은 금액이에요.');r.dup=true});else if(plan[k])add(l[0],`지금 ${what} ${won(plan[k])}원을 ${won(n)}원으로 바꿔요.`);
    }
    for(const k of['safe','fixed','plus']){
      const have=plan[k].slice();
      for(const r of out)if(r.kind===k){const i=have.findIndex(x=>nk(x.name)===nk(r.name));if(i<0){if(k==='safe'&&plan.fixed.some(x=>nk(x.name)===nk(r.name)))add(r,'매달 나가는 돈에서 여기로 옮겨요.',false);continue}const [x]=have.splice(i,1);if(x.amt===r.amt){drop(r,'이미 있는 항목이에요.');r.dup=true}else add(r,`지금 ${won(x.amt)}원을 바꿔요.`)}
    }
    // 매달 나가는 돈에 있는 것을 날짜로도 적었으면 두 번 빠지지 않게 한다
    for(const [k,what] of[['fixed','매달 나가는 돈'],['safe','적금·청약']]){
      const l=[...plan[k],...out.filter(r=>r.kind===k)];
      for(const r of out)if(r.kind==='out'&&r.name.length>1&&l.some(x=>x.amt===r.amt&&x.name&&(sq(x.name).includes(sq(r.name))||sq(r.name).includes(sq(x.name)))))drop(r,what+'에도 있어서 뺐어요.',true);
    }
  }
  // 지금 계획에 고른 줄을 합친다. 원래 계획은 건드리지 않는다
  function merge(plan,list){
    const p=JSON.parse(JSON.stringify(plan)),of=k=>list.filter(r=>r.kind===k),w=of('safe').find(r=>r.was);
    if(w)p.invest=Math.max(0,p.invest-w.was);
    for(const k of['salary','invest'])if(of(k).length)p[k]=sum(of(k));
    // 적금·청약과 매달 나가는 돈에 같은 이름이 있으면 옮긴 것이다. 두 번 빠지지 않게 한쪽만 남긴다
    for(const [k,o] of[['safe','fixed'],['fixed','safe']])for(const r of of(k)){const i=p[o].findIndex(x=>nk(x.name)===nk(r.name));if(r.name&&i>=0&&!of(o).some(x=>nk(x.name)===nk(r.name)))p[o].splice(i,1)}
    for(const k of['safe','fixed','plus']){const old=p[k].slice();for(const r of of(k)){const i=old.findIndex(x=>nk(x.name)===nk(r.name));if(i>=0)old.splice(i,1)[0].amt=r.amt;else p[k].push({name:r.name.slice(0,40),amt:r.amt})}}
    return p;
  }

  // ---- 화면 ----
  const KIND=[['out','쓴 돈'],['in','들어온 돈'],['salary','한 달 수입'],['safe','적금·청약'],['invest','투자'],['fixed','매달 나가는 돈'],['plus','돌려받는 돈'],['','넣지 않기']],nameOf=k=>KIND.find(x=>x[0]===k)[1];
  const isPlan=r=>PLAN.includes(r.kind),isLog=r=>r.kind==='in'||r.kind==='out';
  function total(){
    const pl=rows.filter(isPlan),lg=rows.filter(isLog),n=pl.length+lg.length,S=$('mmSum');
    $('mmP').textContent=[pl.length?`${+app.month().slice(5)}월 계획 ${pl.length}개`:'',lg.length?`기록 ${lg.length}건`:''].filter(Boolean).join(', ')||'새로 넣을 것이 없어요.';
    const p=merge(app.plan(),pl),c=app.calc(p),no=targets.filter(t=>t!==c.free&&t!==c.allow),show=pl.length>0||targets.length>0&&p.salary>0;S.hidden=!show;
    if(show){
      S.innerHTML='<p><span>한 달 용돈</span><b class="num"></b></p><p id="mmCheck"></p>';S.querySelector('b').textContent=app.won(c.allow)+'원';
      const k=$('mmCheck');k.hidden=!targets.length&&!!p.salary;k.className=no.length||!p.salary?'bad':'';
      k.textContent=!p.salary?'한 달 수입을 적으면 맞게 계산돼요.':no.length?`메모에는 남는 돈이 ${no.map(app.won).join('원, ')}원인데, 계산하면 ${app.won(c.free)}원이에요.`:`메모에 적은 ${targets.map(app.won).join('원, ')}원과 같아요.`;
    }
    const L=$('mmLogs'),no2=lg.filter(r=>r.box==='log'&&r.guess).length;if(L)L.textContent=`기록 ${lg.filter(r=>r.box==='log').length}건`+(no2?` (날짜 없는 것 ${no2}건)`:'');
    $('mmGo').textContent=n?`${n}개 넣기`:'넣기';$('mmGo').disabled=!n||busy;
  }
  function card(r,i){
    const d=document.createElement('details');d.className='mm';d.open=r.box==='ask';
    d.innerHTML=`<summary><span><b></b><small></small></span><span class="num"></span></summary><p class="flag"></p><p class="src"></p>
      <div class="two"><div><label for="mmK${i}">종류</label><select id="mmK${i}">${KIND.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></div><div><label for="mmA${i}">금액 (원)</label><textarea rows="1" id="mmA${i}" class="ln money" placeholder="0" enterkeyhint="next"></textarea></div></div>
      <div class="two"><div><label for="mmN${i}">내용</label><textarea rows="1" id="mmN${i}" maxlength="60" class="ln" enterkeyhint="next"></textarea></div><div><label for="mmD${i}">날짜</label><input id="mmD${i}" type="date"></div></div>`;
    const q=s=>d.querySelector(s),K=q('select'),A=q('.money'),NM=q(`#mmN${i}`),D=q(`#mmD${i}`);
    q('.src').textContent='메모: '+r.src;
    const paint=()=>{
      const log=isLog(r);q('b').textContent=r.name||r.src;
      q('small').textContent=r.kind?log?`${r.date&&r.date.slice(0,4)!==String(new Date().getFullYear())?r.date.slice(0,4)+'년 ':''}${+r.date.slice(5,7)}월 ${+r.date.slice(8)}일`+(r.guess?' (날짜 없음)':'')+(r.kind==='in'?' 들어온 돈':''):nameOf(r.kind):'넣지 않아요';
      q('summary .num').textContent=r.amt?(!r.kind?'':['in','plus','salary'].includes(r.kind)?'+':'−')+app.won(r.amt)+'원':'';
      D.parentElement.hidden=!log;D.parentElement.parentElement.hidden=!log&&!['safe','fixed','plus'].includes(r.kind);d.classList.toggle('off',!r.kind);d.classList.toggle('ask',r.hard);
      const f=q('.flag');f.textContent=r.flag;f.hidden=!r.flag;f.classList.toggle('soft',!r.hard);
    };
    K.value=r.kind;A.value=r.amt?app.won(r.amt):'';NM.value=r.name;D.value=r.date;paint();
    K.onchange=()=>{r.kind=K.value;r.flag='';if(isLog(r)&&!r.date){r.date=D.value=app.day()}paint();total()};
    A.addEventListener('input',()=>{r.amt=app.int(A.value);paint();total()});NM.oninput=()=>{r.name=NM.value.trim();paint()};D.onchange=()=>{r.date=D.value;r.guess=false;paint();total()};
    return d;
  }
  function draw(){
    const L=$('mmList');L.textContent='';
    rows.forEach(r=>r.box=r.hard?'ask':!r.kind?'off':isPlan(r)?'plan':'log');
    const group=(box,title,fold,id)=>{
      const l=rows.filter(r=>r.box===box);if(!l.length)return;
      const g=document.createElement(fold?'details':'div'),h=document.createElement(fold?'summary':'h3');g.className='mg';h.textContent=title(l.length);if(id)h.id=id;g.append(h);
      l.forEach(r=>g.append(card(r,rows.indexOf(r))));L.append(g);
    };
    group('ask',n=>`확인해 주세요 ${n}개`);group('plan',()=>'한 달 계획');group('log',n=>`기록 ${n}건`,rows.filter(r=>r.box==='log').length>6,'mmLogs');group('off',n=>`넣지 않는 줄 ${n}개`,true);
    total();
  }
  function open(text){
    if(busy||!app.ready())return;app.flush();
    const r=read(text,{view:app.month(),plan:app.plan(),entries:app.entries(),calc:app.calc,begin:app.begin,term:app.term});rows=r.rows;targets=r.targets;
    if(!rows.length)return app.toast('금액이 있는 줄을 찾지 못했어요.');
    draw();$('memo').showModal();$('memo').scrollTop=0;$('mmT').focus({preventScroll:true});
  }
  async function save(){
    if(busy)return;
    const i=rows.findIndex(r=>r.kind&&(!r.amt||isLog(r)&&!r.date));
    if(i>=0){for(let e=$('mmK'+i);e;e=e.parentElement)if(e.tagName==='DETAILS')e.open=true;$((rows[i].amt?'mmD':'mmA')+i).focus();return app.toast(rows[i].amt?'날짜를 적어 주세요.':'금액을 적어 주세요.')}
    const pl=rows.filter(isPlan),lg=rows.filter(isLog);busy=true;total();
    try{await app.save(pl.length?merge(app.plan(),pl):null,lg.map(r=>({date:r.date,name:r.name,amt:r.amt,income:r.kind==='in'})),pl.length);$('memo').close()}
    catch(e){console.error(e);$('memo').close();app.toast('저장하지 못했어요. 메모는 그대로 있으니 다시 해 주세요.')}
    busy=false;
  }
  function init(a){app=a;$('mmGo').onclick=save;$('mmNo').onclick=()=>$('memo').close()}
  return{init,open,read,merge,num,safe};
})();
