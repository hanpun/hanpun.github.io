'use strict';
// 스크린샷에서 금액, 쓴 곳, 날짜를 읽는다. 읽기는 전부 이 기기 안에서 하고, 사진은 저장하거나 보내지 않는다.
const HanpunShot=(()=>{
  const $=i=>document.getElementById(i),p2=n=>String(n).padStart(2,'0');
  const url=p=>new URL(p,document.baseURI).href;
  let engWorker=null,worker=null,app=null,rows=[],busy=false,onProgress=()=>{};

  // ---- 글자 읽는 프로그램은 처음 쓸 때만 불러온다 ----
  const start=lang=>Tesseract.createWorker(lang,1,{workerPath:url('./ocr/worker.min.js'),corePath:url('./ocr/tesseract-core-simd-lstm.wasm.js'),langPath:url('./ocr'),gzip:false,cacheMethod:'none',logger:m=>onProgress(m)});
  // 영어 자료는 영어로 된 이름이 나왔을 때만 불러온다
  const loadEng=()=>engWorker??=start('eng').catch(e=>{engWorker=null;throw e});
  function load(){
    return worker??=(async()=>{
      if(!window.Tesseract)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='./ocr/tesseract.min.js';s.onload=ok;s.onerror=()=>no(new Error('load'));document.head.append(s)});
      return start('kor');
    })().catch(e=>{worker=null;throw e});
  }

  // ---- 읽기 좋게 다듬기: 흑백, 어두운 화면은 뒤집기, 작은 사진은 키우기 ----
  async function prepare(blob){
    const im=await createImageBitmap(blob),k=Math.min(3,Math.max(1,1400/im.width),Math.sqrt(16e6/(im.width*im.height)));
    const c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);
    const x=c.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.drawImage(im,0,0,c.width,c.height);
    const color=document.createElement('canvas');color.width=c.width;color.height=c.height;color.getContext('2d').drawImage(c,0,0);
    const d=x.getImageData(0,0,c.width,c.height),a=d.data,hist=new Uint32Array(256);
    for(let i=0;i<a.length;i+=4){const g=(a[i]*77+a[i+1]*150+a[i+2]*29)>>8;a[i]=g;hist[g]++}
    let bg=0;for(let i=1;i<256;i++)if(hist[i]>hist[bg])bg=i;
    const dark=bg<128;
    for(let i=0;i<a.length;i+=4){const g=dark?255-a[i]:a[i];a[i]=a[i+1]=a[i+2]=g;a[i+3]=255}
    x.putImageData(d,0,0);
    return{gray:c,color};
  }

  // ---- 읽은 낱말을 같은 높이끼리 한 줄로 묶기 ----
  const wordsOf=blocks=>{const w=[];for(const b of blocks||[])for(const p of b.paragraphs)for(const l of p.lines)for(const t of l.words)if(t.text.trim())w.push({t:t.text.trim(),conf:t.confidence,...t.bbox,sym:t.symbols||[]});return w};
  // 다른 방식으로 한 번 더 읽은 결과에서, 첫 번째에 빠진 자리의 낱말만 채운다
  const PM=/^[-−–—+]\d{1,3}([.,]\d{3})*원?$/;
  function fill(a,b){
    const inside=(p,q)=>{const x=(p.x0+p.x1)/2,y=(p.y0+p.y1)/2;return x>q.x0&&x<q.x1&&y>q.y0&&y<q.y1},real=a.filter(t=>/[가-힣A-Za-z0-9*]/.test(t.t));
    const over=(p,q)=>Math.min(p.x1,q.x1)-Math.max(p.x0,q.x0)>0&&Math.min(p.y1,q.y1)-Math.max(p.y0,q.y0)>Math.min(p.y1-p.y0,q.y1-q.y0)*.5,num=t=>t.replace(/\D/g,'');
    // 두 번째는 금액으로 제대로 읽혔는데 첫 번째는 엉뚱한 글자면 바꾸고, 둘 다 금액인데 값이 다르면 표시해 둔다
    let base=real;
    for(const t of b)if(PM.test(t.t)&&t.conf>40){
      const o=base.filter(q=>over(t,q)&&!/^[원윈웬왼]$/.test(q.t)),ok=o.filter(q=>PM.test(q.t));
      if(ok.length){if(ok.some(q=>num(q.t)!==num(t.t)))ok.forEach(q=>q.alt=num(t.t))}
      else if(o.length&&!o.some(q=>/[가-힣]{2}/.test(q.t))){base=base.filter(q=>!o.includes(q));base.push({...t,swap:num(o.map(q=>q.t).join(''))!==num(t.t)})}
    }
    return[...base,...b.filter(t=>t.conf>40&&/[가-힣A-Za-z0-9]/.test(t.t)&&!base.some(q=>inside(t,q)||inside(q,t)))];
  }
  function lines(w){
    // 아이콘을 글자로 잘못 읽은 큰 조각은 줄 묶기를 방해하니 뺀다
    const hs=w.map(t=>t.y1-t.y0).sort((a,b)=>a-b),mid=hs[hs.length>>1]||1;
    const u=w.filter(t=>/[가-힣A-Za-z0-9]/.test(t.t)?t.t.length>2||t.y1-t.y0<mid*2.4:t.y1-t.y0<mid*1.4).sort((a,b)=>(a.y0+a.y1)-(b.y0+b.y1)),out=[];
    for(const t of u){
      const cy=(t.y0+t.y1)/2,h=t.y1-t.y0,l=out.find(l=>Math.abs(cy-l.cy)<Math.min(Math.max(h,mid*.6),l.h)*.5);
      if(l){l.w.push(t);l.cy+=(cy-l.cy)/l.w.length;l.h=Math.max(l.h,h);l.y0=Math.min(l.y0,t.y0);l.y1=Math.max(l.y1,t.y1)}else out.push({w:[t],cy,h,y0:t.y0,y1:t.y1});
    }
    out.forEach(l=>l.w.sort((a,b)=>a.x0-b.x0));
    return out.sort((a,b)=>a.y0-b.y0);
  }
  // 글자 읽는 프로그램은 한글을 한 자씩 띄우는 버릇이 있다. 사진에서 진짜 빈틈을 재서 붙일지 정한다
  function glue(ls,gray){
    const x=gray.getContext('2d',{willReadFrequently:true});
    const midOf=a=>a.sort((p,q)=>p-q)[a.length>>1];
    for(const l of ls)for(let i=1;i<l.w.length;i++){
      const a=l.w[i-1],b=l.w[i],y0=Math.max(0,midOf(l.w.map(t=>t.y0))),h=midOf(l.w.map(t=>t.y1))-y0;
      const ax=Math.min(a.x1,Math.max(a.x0+2,b.x0)),xa=Math.round(Math.max((a.x0+ax)/2,ax-h*.5)),xb=Math.round(Math.min((b.x0+b.x1)/2,b.x0+h*.5));
      if(xb-xa>h*6){b.gap=9;continue}
      if(xb-xa<2||h<4)continue;
      const d=x.getImageData(xa,y0,xb-xa,h).data,W=xb-xa;let run=0,best=0;
      for(let c=0;c<W;c++){let ink=false;for(let y=0;y<h;y++)if(d[(y*W+c)*4]<170){ink=true;break}run=ink?0:run+1;best=Math.max(best,run)}
      b.glue=best<h*.22;b.gap=best/h;
    }
    // "-37,50"과 "0"처럼 쪼개진 숫자는 다시 붙인다
    for(const l of ls)for(let i=l.w.length-1;i>0;i--){
      const a=l.w[i-1],b=l.w[i];
      if(b.gap<.3&&/^[-−–—+]?\d[\d.,]*$/.test(a.t)&&/^[\d.,]+[원윈웬왼]?$/.test(b.t))l.w.splice(i-1,2,{...a,t:a.t+b.t,conf:Math.min(a.conf,b.conf),x1:Math.max(a.x1,b.x1),y0:Math.min(a.y0,b.y0),y1:Math.max(a.y1,b.y1),sym:[...a.sym,...b.sym]});
    }
    return ls;
  }
  const MONEY=/([-−–—+])?\s*(\d+(?:[.,/]+\s?\d+)*)\s*[원윈웬왼]|([-−–—+])\s*(\d{1,3}(?:[.,]+\s?\d{3})+)|(\d{1,3}(?:[.,]+\d{3})+)(?![\d.,:])/g;
  const digits=s=>+s.replace(/\D/g,'');
  const proper=s=>/^\d{1,3}([.,]+\d{3})*$/.test(s.replace(/\s/g,''));

  function dateIn(s,now){
    const day=d=>d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
    let m=s.match(/(?:(20\d\d)\s*[년.\-\/]\s*)?(\d{1,2})\s*[월윌웰결]\s*['‘’`]?(\d{1,2})\s*[일잃]/)||s.match(/(20\d\d)\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})/);
    if(m){
      const mo=+m[2],d=+m[3];if(mo<1||mo>12||d<1||d>31)return null;
      let y=+m[1]||now.getFullYear();if(!m[1]&&new Date(y,mo-1,d)-now>864e5)y--; // 연도가 없으면 가장 가까운 지난 날짜
      const t=new Date(y,mo-1,d);return t.getMonth()===mo-1?day(t):null;
    }
    if(/^\s*오늘/.test(s))return day(now);
    if(/^\s*어제/.test(s))return day(new Date(now.getFullYear(),now.getMonth(),now.getDate()-1));
    return null;
  }
  // "26일 토요일"처럼 달이 없는 날짜. 화면 위의 "12월"로 달을 정하고, 요일이 맞는지로 검산한다
  const WD='일월화수목금토';
  function dayIn(day,wd,head,now,before){
    const list=[],y0=head?.y||now.getFullYear(),m0=head?head.m:now.getMonth()+1;
    for(let k=0;k<2;k++){
      let t=new Date(y0,m0-1-k,day);if(!head?.y&&t-now>864e5)t=new Date(y0-1,m0-1-k,day);
      if(t.getDate()===day&&(!wd||WD[t.getDay()]===wd))list.push(t.getFullYear()+'-'+p2(t.getMonth()+1)+'-'+p2(t.getDate()));
    }
    return(before&&list.find(d=>d<=before))||list[0]||null;
  }
  // 달력에서 고른 날은 숫자 뒤에 옅은 동그라미가 있다: 숫자 바로 위와 멀리 옆의 밝기를 견준다
  function circled(w,gray){
    const x=gray.getContext('2d',{willReadFrequently:true}),h=w.y1-w.y0,cx=(w.x0+w.x1)/2,s=Math.max(2,Math.round(h*.4));
    const avg=(px,py)=>{const d=x.getImageData(Math.max(0,Math.round(px-s/2)),Math.max(0,Math.round(py-s/2)),s,s).data;let n=0;for(let i=0;i<d.length;i+=4)n+=d[i];return n/(d.length/4)};
    const side=cx-h*3>s?cx-h*3:cx+h*3,y=w.y0-h*.7;return avg(side,y)-avg(cx,y)>4;
  }
  // 이름 앞에 붙는 아이콘 찌꺼기를 뗀다
  function nameOf(ws){
    let a=[...ws];const far=a.findLastIndex((x,i)=>i&&x.gap>.6);if(far>0)a=a.slice(far); // 이름 안에는 이렇게 넓은 빈틈이 없다. 앞은 아이콘이다
    while(a.length>1&&(!/[가-힣A-Za-z0-9]/.test(a[0].t)||(a[0].conf<55&&a[0].t.length<=2&&!a[1].glue)||(a[0].t.length===1&&!a[1].glue&&a[1].gap>.5)))a.shift();
    while(a.length&&!/[가-힣A-Za-z0-9)]/.test(a[a.length-1].t))a.pop();
    return a.reduce((s,x,i)=>s+(i&&!(x.glue)?' ':'')+x.t,'').replace(/(^|\s)[6G][5S]25/,'$1GS25').replace(/^(?:64|0?04|CLJ|Cu|cu) ?(?=\S+점$)/,'CU ').replace(/^[^가-힣A-Za-z0-9(]+/,'').trim().slice(0,60);
  }

  const BAL=/잔\s*액|잔\s*고|누\s*적|한\s*도|합\s*계|총|거\s*래\s*후/;
  function parse(ls,now=new Date(),gray=null){
    const found=[];let date=null,head=null,ask='',cal=null;
    ls.forEach((l,li)=>{
      let s='';const at=[];l.w.forEach(w=>{if(s)s+=' ';at.push(s.length);s+=w.t});l.s=s;
      const d=dateIn(s,now);
      const hits=[...s.matchAll(MONEY)].filter(m=>!(m[5]&&/[\d.,:]/.test(s[m.index-1]||'')));l.money=!!hits.length;
      const flat=s.replace(/\s/g,''),wd=(flat.match(/([일월화수목금토])[요묘][일을올읽]/)||[])[1];
      l.days=l.w.map(w=>({...w,t:w.t.replace(/^[([{|]|[)\]}|]$/g,'')})).filter(w=>/^\d{1,2}$/.test(w.t)&&+w.t>0&&+w.t<32); // 고른 날의 동그라미는 괄호로 읽히기도 한다
      l.week=!hits.length&&l.w.filter(w=>/^[가-힣]$/.test(w.t)).length>=5&&new Set(l.w.filter(w=>w.t.length===1&&WD.includes(w.t)).map(w=>w.t)).size>=3&&!/\d|요/.test(flat); // "11일 수요일 평소보다"와 헷갈리지 않게
      l.grid=l.week||(!hits.length&&l.days.length>3&&l.days.length>l.w.length*.6)||hits.filter(h=>h[1]||h[3]).length>1||hits.length>2;
      if(l.week)return;
      if(!head&&!d&&!hits.length){const m=flat.match(/(?:(20\d\d)년)?(\d{1,2})월(?!\d{1,2}일)/);if(m&&+m[2]>=1&&+m[2]<=12)head={y:+m[1]||0,m:+m[2]}}
      const only=!d&&flat.match(/^[^\d가-힣]{0,2}(\d{1,2})[일잃]?([일월화수목금토])[요묘][일을올읽]/)||!d&&!hits.length&&flat.match(/^(\d{1,2})일(?![차치간])/);
      if(only){date=dayIn(+only[1],only[2],head,now,date);ask=only[2]&&head?'':'check';l.date=true;return}
      if(d&&!hits.length){ask='';if(wd&&WD[new Date(d+'T00:00').getDay()]!==wd){date=null;l.date=true;return}date=d;l.date=true;if(found.length&&found[found.length-1].solo&&!found[found.length-1].date)found[found.length-1].date=d;return}
      let from=0;hits.forEach(hit=>{
      const sign=hit[1]||hit[3]||'',num=hit[2]||hit[4]||hit[5],end=hit.index+hit[0].length;
      const first=at.findLastIndex(i=>i<=hit.index+(hit[0].match(/^\s*/)[0].length)),last=at.findLastIndex(i=>i<end);
      const mw=l.w.slice(first,last+1),head=s.slice(at[first],hit.index).trim(),left=l.w.slice(from,first).filter(w=>!/^[원윈웬왼]$/.test(w.t));from=last+1;
      if(head)left.push({...mw[0],t:head});
      found.push({li,line:l,sign:sign==='+'?'+':sign?'-':'',amt:digits(num),good:proper(num)&&!hit[5],conf:Math.min(...mw.map(w=>w.conf)),words:mw,left,name:nameOf(left),date:d||date,ask:d?'':ask,h:Math.max(...mw.map(w=>w.y1-w.y0))});
      if(!nameOf(left))found[found.length-1].solo=true;
      });
    });
    // 화면 위 달력 칸의 하루 합계는 기록이 아니다: 요일 줄 아래, 이름 없는 작은 금액
    const mx=w=>(w.x0+w.x1)/2,mid=a=>a.sort((p,q)=>p-q)[a.length>>1],right=f=>Math.max(...f.words.map(w=>w.x1));
    const g0=ls.findIndex(l=>l.grid),dated0=ls.findIndex(l=>l.date);let g1=-1;
    if(g0>=0&&(dated0<0||g0<dated0)){
      ls.forEach((l,i)=>{if(l.grid&&(dated0<0||i<dated0))g1=i});
      const above=found.filter(f=>f.li<=g1);found.splice(0,above.length);
      cal={w:ls.find(l=>l.week)?.w||[],amts:above.filter(f=>f.li>g0)}; // 달력보다 위에 있는 금액은 이번 달 합계다
    }
    const list=found.filter(f=>!f.solo&&!BAL.test(f.line.s)),named=found[0]?.sign&&!list.some(f=>f.sign)?[]:list,odd=[],top=mid((named.length?named:found).map(f=>f.h))||0,edge=named.length?mid(named.map(right)):0;
    while(found.length&&found[0].solo){
      const f=found[0];
      if(f.h<top*.8)(cal?cal.amts:odd).push(f);else if(named.length&&Math.abs(right(f)-edge)>f.h)odd.push(f);else break;
      found.shift();
    }
    if(cal)cal.days=ls.slice(g0,found.length?found[0].li:ls.length).filter(l=>!l.date&&!l.money).flatMap(l=>l.days);
    if(cal){
      // 날짜 줄이 화면 밖으로 밀린 맨 위 기록: 달력에서 동그라미 친 날, 그리고 하루 합계가 같은 칸으로 날짜를 찾는다
      const none=found.filter(f=>!f.date&&!ls.slice(0,f.li).some(l=>l.date)),wd=w=>cal.w.length===7?WD[cal.w.map((c,i)=>[Math.abs(mx(c)-mx(w)),i]).sort((p,q)=>p[0]-q[0])[0][1]]:null;
      if(none.length){
        const val=w=>w&&dayIn(+w.t,wd(w),head,now,null),ring=gray?cal.days.filter(w=>circled(w,gray)):[],a=ring.length===1?val(ring[0]):null;
        const sum=none.reduce((n,f)=>n+(f.sign==='+'?0:f.amt),0),hit=cal.amts.filter(c=>c.sign!=='+'&&c.amt===sum).map(c=>{
          const x=(Math.min(...c.words.map(w=>w.x0))+right(c))/2;return val(cal.days.filter(w=>w.y1<=c.line.y0&&Math.abs(mx(w)-x)<c.h*2).sort((p,q)=>q.y0-p.y0)[0])}).filter(Boolean);
        const both=a&&hit.includes(a),v=a||(hit.length===1?hit[0]:null);
        if(v)none.forEach(f=>{f.date=v;f.ask=both?'':'cal'}); // 두 가지가 모두 같은 날을 가리킬 때만 그대로 믿는다
      }
    }
    // 부호가 있는 금액이 하나라도 있으면, 부호 없는 금액은 잔액으로 본다. 뺀 금액은 화면에 알려 준다.
    const signed=found.some(f=>f.sign),keep=[],skip=odd.map(f=>f.amt).filter(Boolean);
    const big=Math.max(0,...found.filter(f=>f.sign).map(f=>f.h));let prev=null;
    for(const f of found){
      const under=prev&&f.line.y0-prev.line.y1<prev.h*1.5;prev=null; // 기록 바로 아래 작은 금액은 그 기록의 잔액이다
      const bal=BAL.test(f.line.s);
      const lost=signed&&!f.sign&&!bal&&/[가-힣A-Za-z]/.test(f.name)&&f.h>big*.88; // 부호를 못 읽은 것 같으면 버리지 않고 확인받는다
      if(!f.amt||bal||(signed&&!f.sign&&!lost)){if(f.amt&&!under&&!bal)skip.push(f.amt);continue}
      f.lost=lost;prev=f;
      if(!f.name&&!named.length){const up=ls.slice(0,f.li).reverse().find(l=>!l.money&&!l.date&&f.line.y0-l.y1<f.h*4&&/[가-힣A-Za-z]{2}/.test(l.s.replace(/\s/g,''))&&!/^\d{1,2}:\d\d/.test(l.s));if(up){f.name=nameOf(up.w);f.nw=up.w;f.up=up}}
      keep.push(f);
    }
    // 기록 사이가 유난히 넓은데 날짜 줄이 없으면, 날짜 줄이나 기록을 놓친 것일 수 있다
    const cy=f=>(f.words[0].y0+f.words[0].y1)/2,gaps=keep.slice(1).map((f,i)=>cy(f)-cy(keep[i])),pitch=Math.min(...gaps.filter((g,i)=>g>keep[i].h*1.5));let off=false;
    gaps.forEach((g,i)=>{const f=keep[i+1],dated=ls.slice(keep[i].li,f.li).some(l=>l.date);if(dated)off=false;else if(g>pitch*1.35)off=true;if(off&&f.date)f.ask='check'});
    // 이름은 있는데 금액을 못 읽은 줄이 있으면 조용히 넘기지 않고 알린다
    let miss=found.some(f=>!f.amt&&keep.length&&f.line.y0>keep[0].line.y0),orphan=[];
    if(keep.length>1){
      const xs=keep.map(f=>f.left.length?(w=>w[Math.max(0,w.findLastIndex((x,i)=>i&&x.gap>.6))].x0)(f.left):0).filter(Boolean),nx=xs.length?mid(xs):0,h=mid(keep.map(f=>f.h)),far=isFinite(pitch)?pitch*.62:h*2,start=cal?ls[g1].y1+h*2:dated0>=0?ls[dated0].y1:keep[0].line.y0;
      const got=[...new Set(found.map(f=>f.li))].map(i=>ls[i]),mids=l=>(l.y0+l.y1)/2;
      orphan=ls.filter(l=>!l.date&&!l.money&&l.y0>start&&(l.s.match(/[가-힣]/g)||[]).length>1&&l.w.some(w=>Math.abs(w.x0-nx)<h*.5)&&!got.some(g=>Math.abs(mids(g)-mids(l))<far)&&(/[원윈웬왼]$/.test(l.s)&&l.w[l.w.length-1].x1>edge-h*2||isFinite(pitch)&&keep.some(f=>{const n=Math.abs(cy(f)-mids(l))/pitch;return Math.abs(n-Math.round(n))<.12})));
    }
    const starts=keep.filter(f=>f.left.length&&!BAL.test(f.line.s)).map(f=>f.left[Math.max(0,f.left.findLastIndex((x,i)=>i&&x.gap>.6))].x0);
    const area={edge,h:mid(keep.map(f=>f.h))||0,nx:starts.length>1?mid(starts):null};
    return{keep,skip,miss:miss||!!orphan.length,orphan,area};
  }

  // ---- 금액만 크게 잘라 숫자 전용으로 한 번 더 읽는다. 두 번 읽은 값이 다르면 확인하라고 알린다 ----
  async function verify(w,gray,f){
    const x0=Math.min(...f.words.map(t=>t.x0)),y0=Math.min(...f.words.map(t=>t.y0)),y1=Math.max(...f.words.map(t=>t.y1));
    const last=f.words[f.words.length-1],sy=last.sym.filter(s=>/[원윈웬왼]/.test(s.text));
    const x1=sy.length?sy[sy.length-1].bbox.x0-1:Math.max(...f.words.map(t=>t.x1)),h=y1-y0,k=Math.max(1,64/h),pad=Math.round(h*.45);
    const c=document.createElement('canvas');c.width=Math.max(20,(x1-x0)*k+pad*2*k);c.height=(h+pad*2)*k;
    const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.imageSmoothingQuality='high';
    x.drawImage(gray,x0-2,y0-pad*.4,x1-x0+2,h+pad*.8,(pad-2)*k,pad*.6*k,(x1-x0+2)*k,(h+pad*.8)*k);
    const r=await w.recognize(c,{},{text:true});
    const v=digits(r.data.text);
    if(v&&v!==f.amt&&f.words.some(t=>+t.alt===v)){f.amt=v;return false}
    return v===f.amt;
  }

  // ---- 이름은 있는데 금액이 없는 줄: 금액 자리만 크게 잘라 다시 읽는다. 살려낸 금액은 꼭 확인받는다 ----
  async function rescue(w,gray,ls,a){
    let n=0;const h=a.h,x0=Math.max(0,Math.round(a.edge-h*7)),W=Math.min(gray.width-x0,Math.round(h*7.3));
    await w.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:''});
    for(const l of ls){
      const y=Math.round((l.y0+l.y1)/2-h*.9),H=Math.round(h*1.8),c=document.createElement('canvas');if(y<0||W<20||H<8)continue;c.width=W;c.height=H;
      const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,H);x.drawImage(gray,x0,y,W,H,0,0,W,H);
      const t=(await w.recognize(c,{},{text:true})).data.text.replace(/\s/g,''),m=t.match(/([-−–—+])(\d{1,3}(?:[.,]\d{3})*)[원윈웬왼]/);
      if(!m)continue;
      l.w=l.w.filter(q=>q.x0<x0||/[가-힣]{2}/.test(q.t));
      l.w.push({t:m[0],conf:50,x0:a.edge-h*(m[0].length*.55),x1:a.edge,y0:y+h*.4,y1:y+h*1.4,sym:[],alt:-1,gap:9});n++;
    }
    return n;
  }

  const rowOf=f=>{if(!f.up)return{y0:f.words[0].y0,y1:f.words[0].y1,h:f.h};const a=f.up.w.map(t=>t.y0).sort((p,q)=>p-q),b=f.up.w.map(t=>t.y1).sort((p,q)=>p-q),y0=a[a.length>>1],y1=b[b.length>>1];return{y0,y1,h:Math.max(8,y1-y0)}};

  // ---- 이름도 잘라서 한 번 더 읽고, 더 또렷하게 읽힌 쪽을 쓴다 ----
  async function rename(w,gray,f){
    const src=f.up?f.up.w:f.solo?[]:f.left;if(!src.length)return;
    const far=src.findLastIndex((x,i)=>i&&x.gap>.6),a=f.nw=src.slice(Math.max(0,far)),{y0:ry,y1:rb,h}=rowOf(f),x0=Math.max(0,Math.round(a[0].x0-h*.3)),y0=Math.max(0,Math.round(ry-h*.3)),W=Math.round(Math.max(...a.map(t=>t.x1))+h*.4-x0),H=Math.round(rb-ry+h*.6);
    if(W<8||H<8)return;
    const c=document.createElement('canvas');c.width=W;c.height=H;c.getContext('2d').drawImage(gray,x0,y0,W,H,0,0,W,H);
    const r=await w.recognize(c,{},{blocks:true}),b=wordsOf(r.data.blocks).filter(t=>/[가-힣A-Za-z0-9*]/.test(t.t)).map(t=>({...t,x0:t.x0+x0,x1:t.x1+x0,y0:t.y0+y0,y1:t.y1+y0}));
    if(!b.length)return;
    glue([{w:b}],gray);const n=nameOf(b),avg=l=>l.reduce((s,t)=>s+t.conf*t.t.length,0)/l.reduce((s,t)=>s+t.t.length,0);
    if(n&&n.length>=f.name.length*.7&&avg(b)>avg(a)-1){
      f.nw=b;
      // 글자 수가 같으면 띄어쓰기는 두 번 중 한 번이라도 읽힌 자리에 넣는다
      const p=n.replace(/ /g,''),q=f.name.replace(/ /g,''),at=t=>{const o=new Set();let k=0;for(const c of t)if(c===' ')o.add(k);else k++;return o};
      if(p.length===q.length){const o=new Set([...at(n),...at(f.name)]);f.name=[...p].map((c,i)=>(i&&o.has(i)?' ':'')+c).join('')}else f.name=n;
    }
  }

  // ---- 한글 자료는 영어를 못 읽는다. 영어가 있을 만한 이름만 영어 자료로 다시 읽는다 ----
  // 자주 쓰는 곳. 닮은 글자(G와 O, U와 u)를 헷갈렸을 때 바로잡는 데만 쓴다
  const SHOPS=['CGV','KFC','CU','GS25','KT','LG U+','NAVER PAY','NAVER','Apple','SSG.COM','SSG','BBQ','BHC','IKEA','H&M','S-OIL','NETFLIX','YouTube','Google','KTX','SRT','KORAIL','T map','Tmoney','PAYCO','Spotify','TVING','wavve','Disney+','Steam','ZARA','UNIQLO','VIPS','HOLLYS','KB Pay','SK텔레콤','SK에너지','SK주유소','SK매직','CJ올리브영','CJ제일제당','CJ대한통운','GS칼텍스','GS프레시','GS더프레시','LG유플러스','LG전자','KB국민카드','NH농협','ABC마트','G마켓','W컨셉'].map(n=>{const k=n.search(/[가-힣]/);return{n,en:k<0?n:n.slice(0,k),ko:k<0?'':n.slice(k)}});
  const flat=t=>t.replace(/[\s.\-_]/g,'').toLowerCase();
  const fold=t=>flat(t).replace(/[cgeoq06(]/g,'o').replace(/[vy]/g,'v').replace(/[s5$]/g,'s').replace(/[il1|jt!+)\]]/g,'i').replace(/[b8&]/g,'8').replace(/z/g,'2');
  function shop(texts,rest){
    const r=flat(rest),fit=b=>b.ko?r.startsWith(flat(b.ko)):true;
    for(const t of texts){const b=t&&SHOPS.find(b=>fit(b)&&flat(b.en)===flat(t));if(b)return{en:/[a-z]/.test(t)?b.en:t.trim(),glued:!!b.ko,sure:true}}
    for(const t of texts){const b=t&&SHOPS.find(b=>fit(b)&&fold(b.en)===fold(t));if(b)return{en:b.en,glued:!!b.ko,sure:false}}
    return null;
  }
  // 이름이 실제로 시작하고 끝나는 자리를 사진의 획에서 찾는다. 넓은 빈틈을 만나면 멈춘다(왼쪽은 아이콘, 오른쪽은 금액)
  function extent(gray,base,y0,y1,h,right){
    const L=Math.max(0,Math.round(base-h*3)),W=Math.round(right-L),T=Math.max(0,Math.round(y0-h*.08)),H=Math.round(y1-y0+h*.16);if(W<8||H<4)return null;
    const d=gray.getContext('2d',{willReadFrequently:true}).getImageData(L,T,W,H).data,ink=c=>{for(let y=0;y<H;y++)if(d[(y*W+c)*4]<170)return true;return false};
    let s=Math.max(0,Math.round(base-L-h*.1));while(s<W&&!ink(s))s++;if(s>=W||s>base-L+h*2)return null;
    let a=s,z=s;for(let c=s,run=0;c>=0&&run<h*.42;c--)if(ink(c)){a=c;run=0}else run++;
    for(let c=s,run=0;c<W&&run<h*.8;c++)if(ink(c)){z=c;run=0}else run++;
    // x 근처에서 가장 넓은 빈틈: 영어와 한글 사이를 띄었는지 본다
    const gapAt=x=>{let run=0,best=0;for(let c=Math.max(0,Math.round(x-L-h*.55));c<Math.min(W,x-L+h*.25);c++){run=ink(c)?0:run+1;best=Math.max(best,run)}return best/h};
    return[L+a,L+z+1,gapAt];
  }
  async function latin(gray,keep,a){
    const EN=/^[A-Za-z0-9][A-Za-z0-9 &.,'()\-_*+]*$/,avg=l=>l.reduce((n,t)=>n+t.conf*t.t.length,0)/(l.reduce((n,t)=>n+t.t.length,0)||1);
    for(const f of keep){
      const words=f.nw||f.left||[],{y0:ry,y1:rb,h}=rowOf(f),base=Math.min(!f.up&&a.nx||Infinity,words.length?words[0].x0:Infinity);if(!isFinite(base))continue;
      const box=extent(gray,base,ry,rb,h,f.up?gray.width-2:f.words[0].x0-h*.4);if(!box)continue;
      const[from,to,gapAt]=box,ko=f.name.search(/[가-힣]/),head=(ko<0?f.name:f.name.slice(0,ko)).trim(),fi=words.findIndex(t=>/[가-힣]/.test(t.t)),first=words[fi],rest=ko<0?'':f.name.slice(ko);
      // 첫 한글이 시작하는 자리. 한 낱말 안에 섞여 있으면 글자 위치로 찾는다
      let hx=first?first.x0:null;if(first&&!/^[가-힣]/.test(first.t)){const k=first.sym.findIndex(s=>/[가-힣]/.test(s.text));if(k>0)hx=first.x0+first.sym[k].bbox.x0-first.sym[0].bbox.x0}
      const trust=first?avg(words.slice(fi)):0,part=ko>=0&&hx!==null&&(head||hx-from>h*.6),whole=ko<0||trust<84||head&&rest.replace(/\s/g,'').length<3&&trust<92;
      if(!part&&!whole)continue;
      if(part&&head&&hx-from<h*.4){f.name=rest;if(!whole)continue} // 한글 앞에 글자가 들어갈 자리가 없다: 아이콘을 읽은 것
      let w;try{w=await loadEng()}catch(e){break} // 못 불러와도 나머지는 그대로 쓴다
      await w.setParameters({tessedit_pageseg_mode:'7'});
      const y0=Math.max(0,Math.round(ry-h*.3)),H=Math.round(rb-ry+h*.6),x0=Math.max(0,Math.round(from-h*.2));
      const look=async(end,px)=>{
        const W=Math.round(end-x0),c=document.createElement('canvas'),p=Math.round(h*.4),k=px/h;if(W<8||H<8)return{t:'',c:0};c.width=(W+p*2)*k;c.height=(H+p)*k;
        const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.imageSmoothingQuality='high';x.drawImage(gray,x0,y0,W,H,p*k,p/2*k,W*k,H*k);
        const d=(await w.recognize(c,{},{text:true})).data;return{t:d.text.trim().replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9)+]+$/g,''),c:d.confidence};
      };
      // 크기를 바꿔 읽어 두 번 같으면 믿는다. 갈리면 한 번 더 읽어 많은 쪽을 쓴다
      const vote=async end=>{
        const all=[await look(end,46),await look(end,32)];if(flat(all[0].t)!==flat(all[1].t))all.push(await look(end,60));
        const n=t=>all.filter(q=>flat(q.t)===flat(t)).length,v=[...all].sort((p,q)=>n(q.t)-n(p.t)||q.c-p.c)[0],len=v.t.length/((end-from)/h);
        return{...v,c:Math.max(...all.filter(q=>flat(q.t)===flat(v.t)).map(q=>q.c)),same:n(v.t)>1,all:all.map(q=>q.t),ok:len<3.2&&(v.t.length<3||len>.8)&&(EN.test(v.t)&&/[A-Za-z]/.test(v.t)||!!v.t&&v.t===head)};
      };
      const caps=t=>/^[A-Z]?[cosuvwxzkp]{1,3}$/.test(t)?t.toUpperCase():t; // 대문자와 모양이 같은 글자뿐이면 대문자로 본다
      const good=v=>v.same&&(v.c>=80&&/[A-Z0-9]/.test(v.t)||v.t===head)||v.c>=90&&v.t.length>3;
      if(whole&&!(rest&&SHOPS.some(b=>b.ko&&flat(rest)===flat(b.ko)))){
        const v=await vote(to),b=ko<0||trust<75?shop([...v.all,ko<0?head:''],''):null;
        if(b){f.name=b.en;f.eng=b.sure?90:60;continue}
        if(v.ok&&(ko<0?v.t===head||v.same&&v.t.length>1||v.c>=60:v.c>=Math.max(72,trust-4)||v.same&&v.c>=(trust<75?50:65)&&v.t.length>3)){f.name=v.t.length<4?caps(v.t):v.t;f.eng=good(v)?90:60;continue}
      }
      if(part&&hx-from>=h*.4){
        const v=await vote(hx-h*.05),b=shop([...v.all,head],rest),sp=gapAt(hx)>.21?' ':'';
        if(b){f.name=b.en+(b.glued?'':sp)+rest;f.eng=b.sure?90:60}
        else if(v.ok&&(head?v.same||v.c>=60:v.same&&v.c>=70)){f.name=caps(v.t)+sp+rest;f.eng=good(v)&&first.conf>=75?90:60}
        else{const only=SHOPS.filter(b=>b.ko&&flat(rest).startsWith(flat(b.ko)));if(only.length===1)f.name=only[0].en+rest;f.eng=1} // 앞에 글자가 있는데 못 읽었다: 확인받는다
      }else if(ko<0&&f.name)f.eng=1;
    }
    for(const f of keep)if(f.name&&!f.eng&&f.nw&&f.nw.reduce((n,t)=>n+t.conf,0)/f.nw.length<70)f.eng=1; // 흐릿한 이름은 확인받는다
    // 끝내 못 읽은 짧은 글자는 로고나 영어를 잘못 읽은 것이다
    for(const f of keep)if(!(f.eng>1)&&!/[가-힣]/.test(f.name)&&f.name.length<5)f.name='';
  }

  async function read(blob){
    const w=await load(),{gray,color}=await prepare(blob);
    await w.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:'',preserve_interword_spaces:'0'});
    const r=await w.recognize(gray,{},{blocks:true,text:true});
    await w.setParameters({tessedit_pageseg_mode:'11'});
    const small=document.createElement('canvas'),q=Math.min(1,1000/gray.width);small.width=Math.round(gray.width*q);small.height=Math.round(gray.height*q);
    {const x=small.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(gray,0,0,small.width,small.height)}
    const r2=await w.recognize(small,{},{blocks:true}),up=t=>({...t,x0:t.x0/q,x1:t.x1/q,y0:t.y0/q,y1:t.y1/q,sym:t.sym.map(s=>({text:s.text,bbox:{...s.bbox,x0:s.bbox.x0/q}}))}),ls=glue(lines(fill(wordsOf(r.data.blocks),wordsOf(r2.data.blocks).map(up))),gray),now=new Date();let{keep,skip,miss,orphan,area}=parse(ls,now,gray);
    if(orphan.length&&await rescue(w,gray,orphan,area))({keep,skip,miss}=parse(ls,now,gray));
    await w.setParameters({tessedit_pageseg_mode:'7'});
    for(const f of keep)await rename(w,gray,f);
    await latin(gray,keep,area);
    // 이름을 다시 읽어 보니 잔액이면 기록에서 뺀다
    keep=keep.filter(f=>{if(!BAL.test(f.name)||f.sign)return true;skip.push(f.amt);return false});
    if(!keep.length&&skip.length)miss=true;
    await w.setParameters({tessedit_char_whitelist:'0123456789,+-'});
    for(const f of keep){
      f.v=await verify(w,gray,f);f.sure=f.v&&f.good&&f.conf>=60&&!f.lost&&!f.words.some(w=>w.alt);
      const y=Math.max(0,f.line.y0-f.h*.45),h=Math.min(color.height-y,f.line.y1-f.line.y0+f.h*.9),c=document.createElement('canvas'),k=Math.min(1,640/color.width);
      c.width=color.width*k;c.height=h*k;c.getContext('2d').drawImage(color,0,y,color.width,h,0,0,c.width,c.height);f.crop=c.toDataURL('image/jpeg',.8);
    }
    const all=document.createElement('canvas'),z=Math.min(1,720/color.width);all.width=color.width*z;all.height=color.height*z;all.getContext('2d').drawImage(color,0,0,all.width,all.height);
    return{full:all.toDataURL('image/jpeg',.8),items:keep.map(f=>({amt:f.amt,income:f.sign==='+',name:f.name,date:f.date,ask:f.ask,sure:f.sure,crop:f.crop,named:f.eng?f.eng>=80:/[가-힣]/.test(f.name)})),ls,skip,miss,text:r.data.text};
  }

  // ---- 화면 ----
  const same=(a,b)=>a.date===b.date&&a.amt===b.amt&&!!a.income===!!b.income&&a.name.replace(/\s/g,'')===b.name.replace(/\s/g,'');
  function count(){
    const n=rows.filter(r=>r.on).length;$('shGo').textContent=n?`${n}건 추가`:'추가';$('shGo').disabled=!n||busy;
  }
  function draw(skip,miss){
    const L=$('shList');L.textContent='';
    rows.forEach((r,i)=>{
      const d=document.createElement('div');d.className='shot'+(r.dup||r.pair||r.sure&&r.named&&!r.near&&!r.ask&&!r.noDate?'':' ask');
      d.innerHTML=`<img alt="스크린샷에서 읽은 부분"><p class="flag"></p>
        <label class="chk"><input type="checkbox" id="shOn${i}"><span>이 기록 추가</span></label>
        <div class="two"><div><label for="shA${i}">금액 (원)</label><input id="shA${i}" class="money" inputmode="numeric"></div>
        <div><label for="shK${i}">종류</label><select id="shK${i}"><option value="">쓴 돈</option><option value="1">들어온 돈</option></select></div></div>
        <div class="two"><div><label for="shN${i}">내용</label><input id="shN${i}" maxlength="60"></div><div><label for="shD${i}">날짜</label><input id="shD${i}" type="date"></div></div>`;
      L.append(d);
      d.querySelector('img').src=r.crop;
      const flag=d.querySelector('.flag'),ask=[r.sure?'':'금액',r.noDate||r.ask?'날짜':'',r.named?'':'쓴 곳'].filter(Boolean);
      const f=r.dup?'이미 있는 기록이에요.':r.pair?'들어오고 나간 금액이 같아서 뺐어요.':[r.near?`같은 금액이 이미 있어요(${r.near}).`:'',ask.length?ask.join(', ')+(ask[ask.length-1]==='날짜'?'를':'을')+' 확인해 주세요.':''].filter(Boolean).join(' ');
      flag.textContent=f;flag.hidden=!f;
      const on=$('shOn'+i),A=$('shA'+i),K=$('shK'+i),NM=$('shN'+i),D=$('shD'+i);
      on.checked=r.on;A.value=app.won(r.amt);K.value=r.income?'1':'';NM.value=r.name;D.value=r.date;
      on.onchange=()=>{r.on=on.checked;count()};
      // 금액 칸의 쉼표는 app.js가 넣는다. 여기서는 값만 받는다
      A.addEventListener('input',()=>{r.amt=app.int(A.value)});K.onchange=()=>r.income=!!K.value;NM.oninput=()=>r.name=NM.value.trim();D.onchange=()=>{
        // 날짜 줄을 못 읽은 묶음은 하나만 고치면 이어진 기록도 같이 바꾼다
        const old=r.date,odd=q=>q.noDate||q.ask;r.date=D.value;let n=0;
        if(odd(r)&&D.value)for(let j=i+1;j<rows.length&&odd(rows[j])&&rows[j].date===old;j++){rows[j].date=D.value;$('shD'+j).value=D.value;n++}
        if(n)app.toast(`이어진 ${n}건의 날짜도 같이 바꿨어요.`);
      };
    });
    const note=[miss?'못 읽은 기록이 있을 수 있어요. 사진과 건수를 비교해 주세요.':'',skip.length?`기록이 아닌 것 같아 뺀 금액: ${skip.map(n=>app.won(n)+'원').join(', ')}`:''].filter(Boolean).join(' ');$('shSkip').hidden=!note;$('shSkip').textContent=note;
    count();
  }
  async function open(blob){
    if(busy||!app.ready())return;
    if(!blob||!/^image\//.test(blob.type))return app.toast('사진 파일을 골라 주세요.');
    busy=true;rows=[];draw([]);$('shAll').hidden=true;$('shAll').open=false;$('shT').textContent='스크린샷을 읽는 중이에요';$('shP').textContent='처음에는 준비하느라 조금 더 걸려요.';$('shot').showModal();
    onProgress=m=>{if(m.status==='recognizing text'&&m.progress)$('shP').textContent=`읽는 중 ${Math.round(m.progress*100)}%`};
    try{
      const r=await read(blob);busy=false;if(!$('shot').open)return;
      rows=r.items.map(x=>({...x,noDate:!x.date,date:x.date||app.today()}));
      const pool=app.entries().slice();
      rows.forEach(x=>{const i=pool.findIndex(e=>same(e,x));x.dup=i>=0;if(x.dup)pool.splice(i,1);x.on=!x.dup});
      // 이름만 다르고 날짜와 금액이 같은 기록이 있으면 같은 것인지 물어본다
      rows.forEach(x=>{if(!x.on)return;const i=pool.findIndex(e=>e.date===x.date&&e.amt===x.amt&&!!e.income===!!x.income);if(i>=0){x.near=pool[i].name||'이름 없음';pool.splice(i,1)}});
      // 내 계좌끼리 옮긴 돈: 같은 날 같은 금액이 나가고 들어오면 남은 돈은 그대로다
      rows.forEach(x=>{if(!x.on||x.income||x.noDate)return;const y=rows.find(y=>y.on&&y.income&&y.amt===x.amt&&y.date===x.date);if(y){x.on=y.on=false;x.pair=y.pair=true}});
      $('shT').textContent=rows.length?`${rows.length}건을 읽었어요`:'금액을 찾지 못했어요';
      $('shP').textContent=rows.length?'금액과 날짜가 사진과 같은지 보고 추가를 누르세요. 틀린 곳은 바로 고칠 수 있어요.':'금액이 보이게 다시 찍거나, 직접 적어 주세요.';
      draw(r.skip,r.miss);$('shFull').src=r.full;$('shAll').hidden=false;
    }catch(e){console.error(e);busy=false;$('shT').textContent='읽지 못했어요';$('shP').textContent=worker?'사진 파일이 맞는지 확인하고 다시 골라 주세요.':'인터넷 연결을 확인하고 다시 해 주세요.'}
  }
  async function save(){
    if(busy)return;const list=rows.filter(r=>r.on);
    const i=rows.findIndex(r=>r.on&&(!r.amt||!r.date));if(i>=0){$((rows[i].amt?'shD':'shA')+i).focus();return app.toast(rows[i].amt?'날짜를 적어 주세요.':'금액을 적어 주세요.')}
    busy=true;count();let n=0;
    try{for(const r of list){await app.add({date:r.date,name:r.name,amt:r.amt,income:r.income},n);r.on=false;n++}$('shot').close();app.done(list[0].date,n)}
    catch(e){console.error(e);app.toast(`${n}건만 저장했어요. 다시 눌러 주세요.`)}
    busy=false;count();
  }
  function init(a){
    app=a;
    $('shPick').onclick=()=>$('shFile').click();
    $('shFile').onchange=()=>{const f=$('shFile').files[0];$('shFile').value='';if(f)open(f)};
    $('shGo').onclick=save;$('shNo').onclick=()=>$('shot').close();
    document.addEventListener('paste',ev=>{
      const f=[...(ev.clipboardData?.items||[])].find(i=>i.kind==='file'&&i.type.startsWith('image/'))?.getAsFile();
      if(f&&!document.querySelector('dialog[open]')){ev.preventDefault();open(f)}
    });
  }
  return{init,open,read,parse,dateIn};
})();
