'use strict';
// 스크린샷에서 금액, 쓴 곳, 날짜를 읽는다. 읽기는 전부 이 기기 안에서 하고, 사진은 저장하거나 보내지 않는다.
const HanpunShot=(()=>{
  const $=i=>document.getElementById(i),p2=n=>String(n).padStart(2,'0');
  const url=p=>new URL(p,document.baseURI).href;
  let engWorker=null,worker=null,app=null,rows=[],head='',busy=false,onProgress=()=>{};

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
  function prepare(im,top,H){
    const k=Math.min(3,Math.max(1,1400/im.width),Math.sqrt(16e6/(im.width*H)));
    const c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(H*k);
    const x=c.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.drawImage(im,0,top,im.width,H,0,0,c.width,c.height);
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
  // carry: 앞 조각에서 이어지는 날짜. 이어 읽는 조각에는 화면 위 달력이 없다
  function parse(ls,now=new Date(),gray=null,carry=null){
    const found=[];let date=carry?.date||null,head=carry?.head||null,ask=carry?.ask||'',cal=null;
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
      if(only){
        // 여러 달을 이어 읽으면 화면 위의 달과 멀어진다. 그때는 바로 앞 날짜의 달에서 찾는다
        let t=dayIn(+only[1],only[2],head,now,date);
        if(date&&(!t||t>date)){const u=dayIn(+only[1],only[2],{y:+date.slice(0,4),m:+date.slice(5,7)},now,date);if(u&&u<=date)t=u}
        date=t;ask=only[2]&&head?'':'check';l.date=true;return}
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
    const g0=carry?-1:ls.findIndex(l=>l.grid),dated0=ls.findIndex(l=>l.date);let g1=-1;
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
      const xs=keep.map(f=>f.left.length?(w=>w[Math.max(0,w.findLastIndex((x,i)=>i&&x.gap>.6))].x0)(f.left):0).filter(Boolean),nx=xs.length?mid(xs):0,h=mid(keep.map(f=>f.h)),far=isFinite(pitch)?pitch*.62:h*2,start=carry?0:cal?ls[g1].y1+h*2:dated0>=0?ls[dated0].y1:keep[0].line.y0;
      const got=[...new Set(found.map(f=>f.li))].map(i=>ls[i]),mids=l=>(l.y0+l.y1)/2;
      orphan=ls.filter(l=>!l.date&&!l.money&&l.y0>start&&(l.s.match(/[가-힣]/g)||[]).length>1&&l.w.some(w=>Math.abs(w.x0-nx)<h*.5)&&!got.some(g=>Math.abs(mids(g)-mids(l))<far)&&(/[원윈웬왼]$/.test(l.s)&&l.w[l.w.length-1].x1>edge-h*2||isFinite(pitch)&&keep.some(f=>{const n=Math.abs(cy(f)-mids(l))/pitch;return Math.abs(n-Math.round(n))<.12})));
    }
    const starts=keep.filter(f=>f.left.length&&!BAL.test(f.line.s)).map(f=>f.left[Math.max(0,f.left.findLastIndex((x,i)=>i&&x.gap>.6))].x0);
    const area={edge,h:mid(keep.map(f=>f.h))||0,nx:starts.length>1?mid(starts):null};
    const z=found[found.length-1];
    return{keep,skip,miss:miss||!!orphan.length,orphan,area,end:{head,date:date||(ls.some(l=>l.date)?null:z?.date||null),ask:date?ask:z?.ask||''}};
  }

  // ---- 펼친 달력 한 장: 날짜마다 적힌 하루 합계를 읽는다 ----
  function calendar(ls,now){
    const mx=w=>(w.x0+w.x1)/2,my=l=>(l.y0+l.y1)/2,mid=a=>[...a].sort((p,q)=>p-q)[a.length>>1],wds=l=>l.w.filter(w=>w.t.length===1&&WD.includes(w.t));
    const wi=ls.findIndex(l=>new Set(wds(l).map(w=>w.t)).size>=4);if(wi<0)return null;
    // 요일 글자의 자리로 일곱 칸의 가운데를 구한다
    const p=wds(ls[wi]).map(w=>[WD.indexOf(w.t),mx(w)]),sl=[];p.forEach((a,i)=>p.slice(i+1).forEach(b=>{if(a[0]!==b[0])sl.push((b[1]-a[1])/(b[0]-a[0]))}));
    const b=mid(sl),a=mid(p.map(q=>q[1]-b*q[0])),col=w=>{const c=Math.round((mx(w)-a)/b);return b>0&&c>=0&&c<7&&Math.abs(mx(w)-a-b*c)<b*.45?c:-1};
    // "100만"처럼 만 원 아래를 줄여 적은 금액. 정확한 금액은 총액에서 거꾸로 구한다
    const brief=s=>{const m=s.match(/^\D{0,2}(\d[\d.,]{0,6})만/);return m?digits(m[1])*1e4:0};
    // 작은 글씨의 7은 "/"로 읽히곤 한다: "-/600"은 -7,600
    const cash=s=>{const m=s.match(/^[^\d+]*?[\/|][.,]?(\d{3}(?:[.,]+\d{3})*)(?!\d)/);return m?+('7'+m[1].replace(/\D/g,'')):digits(s)};
    let mo=0,yr=0,total=null,plain=null,signs=0;
    for(const l of ls.slice(0,wi)){const m=l.w.map(w=>w.t).join('').match(/(?:(20\d\d)\D?)?(\d{1,2})월(?!\d{1,2}일)/);if(!mo&&m&&+m[2]>0&&+m[2]<13){mo=+m[2];yr=+m[1]||0}const t=l.w.find(w=>/^[-−–—]\d[\d.,/]{2,}[원윈웬왼]?$/.test(w.t));if(t&&total===null)total=digits(t.t);
      for(const w of l.w){const u=w.t.match(/^[^\d\-−–—+]?(\d{1,3}(?:[.,]+\d{3})+)[원윈웬왼]?\D{0,2}$/);if(u&&(!plain||w.y1-w.y0>plain.h))plain={h:w.y1-w.y0,v:digits(u[1])}}}
    const signed=total!==null;if(!signed&&plain)total=plain.v; // 빼기 표시가 없으면 가장 크게 적힌 금액이 총액이다
    const rows=[];let stop=Math.max(...ls.map(l=>l.y1));const text=w=>w.t.replace(/[원윈웬왼]/g,'');
    for(const l of ls.slice(wi+1)){
      if(l.w.some(w=>(text(w).replace(/\d[\d.,]*만/g,'').match(/[가-힣]/g)||[]).length>1)){stop=l.y0;break} // 달력이 끝나고 목록이 시작된다
      const d=l.w.map(w=>[col(w),w.t.replace(/[^\d]/g,''),w]).filter(([c,t,w])=>c>=0&&/^\d{1,2}$/.test(t)&&+t>0&&+t<32&&!/[-−–—+원윈웬왼만]/.test(w.t)),m=l.w.filter(w=>/\d/.test(w.t)&&(/^[-−–—+]|\d만/.test(w.t)||digits(w.t)>99));
      if(d.length&&!m.length)rows.push({y:my(l),days:d.map(([c,t])=>[c,+t]),amts:[]});else if(rows.length&&m.length)rows[rows.length-1].amts.push(l);
    }
    if(rows.length<3)return null;
    const P=mid(rows.slice(1).map((r,i)=>r.y-rows[i].y).sort((p,q)=>p-q).slice(0,Math.max(1,rows.length-1))),at=r=>Math.round((r.y-rows[0].y)/P),ny=now.getFullYear(),nm=now.getMonth()+1;
    // 읽은 날짜 숫자가 요일 자리와 가장 잘 맞는 달을 고른다
    const day=(y,m,k,c)=>new Date(y,m-1,1-new Date(y,m-1,1).getDay()+k*7+c);let best=null,seen=rows.reduce((n,r)=>n+r.days.length,0);
    const tries=mo?[[yr||(mo>nm?ny-1:ny),mo],...(yr?[]:[[(mo>nm?ny-1:ny)-1,mo]])]:[[ny,nm],nm>1?[ny,nm-1]:[ny-1,12]];
    for(const[y,m]of tries)for(let k=0;k<3;k++){const n=rows.reduce((s,r)=>s+r.days.filter(([c,d])=>day(y,m,k+at(r),c).getDate()===d).length,0);if(!best||n>best.n)best={y,m,k,n}}
    if(best.n<3||best.n<seen*.6)return null;
    // 날짜 숫자를 못 읽은 줄은 간격으로 자리를 채워 두고, 검산할 때 칸을 직접 읽는다
    const need=Math.ceil((new Date(best.y,best.m-1,1).getDay()+new Date(best.y,best.m,0).getDate())/7),first=rows[0];
    const y0=first.y,line=r=>Math.round((r.y-y0)/P);
    for(let i=-best.k;best.k+i<need&&y0+P*(i+.6)<stop;i++)if(y0+P*i>ls[wi].y1&&!rows.some(r=>line(r)===i))rows.push({y:y0+P*i,days:[],amts:[]});
    rows.sort((p,q)=>p.y-q.y);best.k+=line(rows[0]);
    for(const r of rows)for(const l of[...r.amts]){const t=rows.filter(q=>q.y<my(l)).pop();if(t&&t!==r){r.amts.splice(r.amts.indexOf(l),1);t.amts.push(l)}}
    const{y,m,k}=best,iso=d=>d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate()),cells=[],last=iso(now);let lost=false;
    rows.forEach(r=>{for(let c=0;c<7;c++){const d=day(y,m,k+at(r),c);if(d.getMonth()===m-1&&iso(d)<=last)cells.push({date:iso(d),out:0,x:a+b*c,y:r.y})}
      for(const l of r.amts){if(my(l)-r.y>P*.95){lost=true;continue}const by={};l.w.forEach(w=>{const c=col(w),t=text(w);if(c>=0&&/[\d+\-−–—만]/.test(t))by[c]=(by[c]||'')+t});
        for(const c in by){const q=cells.find(q=>q.y===r.y&&Math.abs(q.x-a-b*c)<1),s=brief(by[c]),v=s||cash(by[c]);if(/^[-−–—+]/.test(by[c]))signs++;if(q&&v&&!/^\+/.test(by[c])){if(q.out)q.odd=true;q.out=v;if(s)q.about=s}}}});
    const end=iso(new Date(y,m,0));
    return{y,m,total,src:signed||signs>1?'토스':'은행',brief,cash,P,b,cells,lost,end:end<last?end:last,rest:cells.length&&cells[cells.length-1].date<(end<last?end:last)?cells[cells.length-1].date:''};
  }
  // 날짜별 합이 맨 위 총액과 1원까지 같으면 모두 맞게 읽은 것이다. 다르면 칸마다 잘라 여러 방법으로 다시 읽고, 총액과 맞는 조합을 찾는다
  async function proof(w,gray,cal){
    const sum=()=>cal.cells.reduce((s,c)=>s+c.out,0),short=()=>cal.cells.filter(c=>c.about);if(cal.total!==null&&sum()===cal.total&&!cal.cells.some(c=>c.odd||c.about)){cal.ok=cal.fit=true;return cal}
    // 한 칸만 잘라 읽는다. 흐린 회색 글자는 진하게 한다. v는 금액이고, 쓴 돈이 없으면 0, 글자는 있는데 못 읽었으면 null이다. s는 "100만"처럼 줄여 적은 금액
    const peek=async(W,q,wide,eng)=>{
      const x0=Math.max(0,Math.round(q.x-cal.b*.5)),y0=Math.round(q.y+cal.P*.27),wd=Math.min(gray.width-x0,Math.round(cal.b)),h=Math.min(gray.height-y0,Math.round(cal.P*.45)),k=wide/gray.width;if(wd<20||h<10)return null;
      const c=document.createElement('canvas');c.width=(wd+20)*k;c.height=(h+20)*k;const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.imageSmoothingQuality='high';x.drawImage(gray,x0,y0,wd,h,10*k,10*k,wd*k,h*k);
      const m=x.getImageData(0,0,c.width,c.height),d=m.data,top=Math.round(h*.08*k+10*k)*c.width*4;let lo=255,ink=0,v=null,s=0,plus=false;for(let i=0;i<d.length;i+=4){if(d[i]<lo)lo=d[i];if(i>=top&&d[i]<190)ink++}if(ink<20)return{v:0,s,empty:true};
      for(let i=0;i<d.length;i+=4)d[i]=d[i+1]=d[i+2]=(d[i]-lo-10)*255/(235-lo);x.putImageData(m,0,0);
      for(const l of(await W.recognize(c,{},{text:true})).data.text.split('\n')){
        const u=l.replace(/\s/g,'');if(/^\D*\+/.test(u)){plus=true;continue}
        if(eng){ // 영어 자료는 끝의 "원"을 숫자 하나로 읽는다. 쉼표 뒤 세 자리까지만 쓰고, 쉼표가 없으면 끝 숫자를 뗀다
          const t=u.match(/^-?(\d{1,3}(?:,\d{3})+)/),n=u.match(/^-?([1-9]\d+)$/);if(t)v=digits(t[1]);else if(n&&(cal.src!=='토스'||n[1].length>3))v=+(cal.src==='토스'?n[1].slice(0,-1):n[1]);
        }else{const t=u.match(/^([^\d+]*?[-−–—]?\d[\d.,/]*)/);if(t){s=cal.brief(u);v=s||cal.cash(t[1])||v}}
      }
      return{v:v===null&&plus?0:v,s};
    };
    const times=(q,v)=>q.seen.filter(x=>x===v).length-(v===0&&q.dim?1:0),vals=q=>[...new Set(q.seen)].map(v=>[v,times(q,v)]).sort((a,b)=>b[1]-a[1]||!!b[0]-!!a[0]),firm=q=>{const[a,b]=vals(q);return q.seen.length>1&&a[1]>1&&a[1]-(b?b[1]:0)>1||q.empty};
    // 다르게 읽힌 날은 총액에 들어맞는 쪽을 고른다. 들어맞는 것이 여럿이면 여러 번 똑같이 읽힌 값을 고르고, 그래도 비기면 고르지 않는다
    const solve=()=>{
      if(cal.total===null)return false;const odd=cal.cells.filter(q=>vals(q).length>1),n=short().length,rest=cal.cells.reduce((s,q)=>s+(odd.includes(q)?0:q.seen[0]),0),hit=s=>{const r=cal.total-s;return n?r>=-5000*n&&r<1e4*n:!r};
      let S=new Map([[rest,{c:0,p:null,tie:false}]]);
      for(const q of odd){const N=new Map();for(const[s,a]of S)for(const[v,k]of vals(q)){if(s+v>cal.total+5000*n)continue;const c=a.c+k,o=N.get(s+v);if(!o||c>o.c)N.set(s+v,{c,p:[v,a.p],tie:a.tie});else if(c===o.c)o.tie=true}S=N;if(S.size>1e5)return false}
      let best=null;for(const[s,a]of S)if(hit(s)){if(!best||a.c>best.c)best={...a};else if(a.c===best.c)best.tie=true}
      if(!best||best.tie)return false;cal.cells.forEach(q=>q.out=q.seen[0]);let p=best.p;for(const q of[...odd].reverse()){q.out=p[0];p=p[1]}return true;
    };
    // 한글 자료와 영어 자료는 틀리는 자리가 달라서 번갈아 읽는다. 총액과 맞으면 멈춘다
    // 줄여 적은 날이 있으면 총액에 몇천 원의 틈이 생겨 작은 실수가 숨는다. 그때는 적어도 세 번 읽고, 날마다 두 번 넘게 더 많이 나온 값만 믿는다
    await w.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:''});for(const q of cal.cells)q.seen=[q.out];let E=null,good=false;
    for(const[i,[eng,wide]]of[[0,1960],[1,1960],[0,1400],[1,2300],[0,2800],[1,1400]].entries()){
      if(eng&&!E){E=await loadEng().catch(e=>{console.error(e);return null});if(E)await E.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:'0123456789,-+',preserve_interword_spaces:'0'})}
      if(eng&&!E)continue;
      for(const q of cal.cells)if(!q.empty&&!(eng&&q.about)&&!(short().length&&i>1&&firm(q))){const r=await peek(eng?E:w,q,wide,eng);if(!r)continue;if(r.empty&&!q.out)q.empty=true;if(r.v===null)q.dim=true;else if(r.s&&!q.about){q.about=r.v;q.seen=[r.v]}else q.seen.push(r.v)} // 줄여 적은 것을 숫자로만 잘못 읽었으면 줄여 적은 쪽이 맞다
      const n=short().length;good=(!n||i>0)&&solve();if(good&&(!n||cal.cells.every(q=>q.about||firm(q)&&vals(q)[0][0]===q.out)))break;
    }
    if(E)await E.setParameters({tessedit_char_whitelist:''}); // 다음에 이름을 읽을 때 숫자만 읽지 않게 되돌린다
    const n=short().length;cal.fit=good;for(const q of cal.cells){if(!good)q.out=vals(q)[0][0];if((!good||n)&&!q.about&&!(firm(q)&&vals(q)[0][0]===q.out))q.unsure=true}
    cal.ok=good&&!cal.cells.some(q=>q.unsure);
    return cal;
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

  async function scan(im,top=0,H=im.height,carry=null,alone=false){
    const w=await load(),{gray,color}=prepare(im,top,H);
    await w.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:'',preserve_interword_spaces:'0'});
    const r=await w.recognize(gray,{},{blocks:true,text:true});
    await w.setParameters({tessedit_pageseg_mode:'11'});
    const small=document.createElement('canvas'),q=Math.min(1,1000/gray.width);small.width=Math.round(gray.width*q);small.height=Math.round(gray.height*q);
    {const x=small.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(gray,0,0,small.width,small.height)}
    const r2=await w.recognize(small,{},{blocks:true}),up=t=>({...t,x0:t.x0/q,x1:t.x1/q,y0:t.y0/q,y1:t.y1/q,sym:t.sym.map(s=>({text:s.text,bbox:{...s.bbox,x0:s.bbox.x0/q}}))}),ls=glue(lines(fill(wordsOf(r.data.blocks),wordsOf(r2.data.blocks).map(up))),gray),now=new Date(),cal=carry?null:calendar(ls,now);
    const page=()=>{const all=document.createElement('canvas'),z=Math.min(1,720/color.width);all.width=color.width*z;all.height=color.height*z;all.getContext('2d').drawImage(color,0,0,all.width,all.height);return all.toDataURL('image/jpeg',.8)};
    if(cal){
      await proof(w,gray,cal);
      // 총액이 이미 맞으면 숫자가 안 보인 끝의 며칠은 쓴 돈이 없는 날이다
      if(cal.ok&&cal.rest){for(let d=+cal.rest.slice(8)+1;d<=+cal.end.slice(8);d++)cal.cells.push({date:cal.rest.slice(0,8)+p2(d),out:0,x:0,y:-1});cal.rest=''}
      for(const q of cal.cells){if(q.y<0)continue;const y=Math.max(0,q.y-cal.P*.3),c=document.createElement('canvas'),k=Math.min(1,640/color.width);c.width=color.width*k;c.height=cal.P*k;c.getContext('2d').drawImage(color,0,y,color.width,cal.P,0,0,c.width,c.height);q.crop=cal.cells.find(p=>p.y===q.y&&p.crop)?.crop||c.toDataURL('image/jpeg',.8)}
      if(alone)return{cal,ls,full:page(),items:[],skip:[],miss:false,end:null};
    }
    let{keep,skip,miss,orphan,area,end}=parse(ls,now,gray,carry);
    if(orphan.length&&await rescue(w,gray,orphan,area))({keep,skip,miss,end}=parse(ls,now,gray,carry));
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
    return{cal,full:page(),items:keep.map(f=>({amt:f.amt,income:f.sign==='+',name:f.name,date:f.date,ask:f.ask,sure:f.sure,crop:f.crop,named:f.eng?f.eng>=80:/[가-힣]/.test(f.name)})),ls,skip,miss,end,text:r.data.text};
  }
  const read=async blob=>scan(await createImageBitmap(blob));

  // ---- 사진 여러 장 잇기: 화면 그림이 똑같이 겹치는 자리를 찾아, 겹친 곳은 한 번만 읽는다 ----
  // 이름과 금액으로 견주면 같은 날 두 번 쓴 똑같은 기록이 하나로 줄어들 수 있다
  const BL=48;
  // 가로 한 줄을 48칸의 밝기로 줄인다. ink는 바탕색이 아닌 줄
  function sign(im){
    const W=im.width,H=im.height,S=1024,bw=Math.max(1,Math.floor(W*.97/BL)),f=new Float32Array(H*BL),g=new Float32Array(H*BL),ink=new Uint8Array(H),txt=new Uint8Array(H),hist=new Uint32Array(257),c=document.createElement('canvas');c.width=W;
    for(let t=0;t<H;t+=S){
      const h=Math.min(S,H-t);c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,t,W,h,0,0,W,h);const a=x.getImageData(0,0,W,h).data;
      for(let y=0;y<h;y++)for(let b=0;b<BL;b++){let s=0,p=(y*W+b*bw)*4;for(let i=0;i<bw;i++,p+=4)s+=a[p]*77+a[p+1]*150+a[p+2]*29;s/=bw*256;f[(t+y)*BL+b]=s;hist[Math.round(s)]++}
    }
    let bg=0;for(let i=1;i<257;i++)if(hist[i]>hist[bg])bg=i;
    for(let y=0;y<H;y++){const u=Math.max(0,y-1)*BL,v=Math.min(H-1,y+1)*BL;for(let b=0;b<BL;b++){const p=y*BL+b;g[p]=(f[u+b]+2*f[p]+f[v+b])/4;if(Math.abs(f[p]-bg)>7){ink[y]=1;if(b>9)txt[y]=1}}} // txt: 왼쪽 아이콘을 뺀 글자 줄
    // 밝기가 많이 바뀌는 칸부터 견주면 다른 줄을 빨리 걸러낸다
    const va=Array(BL).fill(0);for(let y=0;y<H;y+=3)for(let b=0;b<BL;b++)va[b]+=Math.abs(f[y*BL+b]-bg);
    return{g,ink,txt,ord:Uint8Array.from([...va.keys()].sort((p,q)=>va[q]-va[p]))};
  }
  const mix=(g,k,step)=>{const o=new Float32Array(g.length),n=g.length;for(let i=0;i<n;i++)o[i]=step?(g[i]+g[i+BL<n?i+BL:i])/2:(g[i-BL<0?i:i-BL]+k*g[i]+g[i+BL<n?i+BL:i])/(k+2);return o};
  const eqRow=(a,b,y,z)=>{const p=y*BL,q=z*BL,o=a.ord,g=a.g,h=b.g;for(let i=0;i<BL;i++){const c=o[i],d=g[p+c]-h[q+c];if(d>12||d<-12)return false}return true};
  const twin=(a,b)=>{if(a.w!==b.w||a.h!==b.h)return false;let n=0,m=0;for(let y=0;y<a.h;y++)if(a.ink[y]||b.ink[y]){n++;if(eqRow(a,b,y,y))m++}return m>n*.92}; // 같은 사진을 두 번 고른 것
  // b가 a의 아래로 이어지는 자리. a의 y줄이 b의 y-d줄과 같다
  function match(a,b){
    if(a.w!==b.w||a.w<200)return null;
    const v=fit(a,b);if(v&&!v.thin)return v;
    // 크기를 줄여 보낸 사진은 겹치는 자리가 반 줄 어긋난다. b를 반 줄 밀어서 한 번 더 맞춰 본다
    for(const p of[a,b])if(!p.soft){p.soft={...p,g:mix(p.g,1)};p.half={...p,g:mix(p.soft.g,0,true)}}
    let w=v;for(const u of[fit(a.soft,b.soft),fit(a.soft,b.half)])if(u&&(!w||u.score>w.score*(w===v?1.3:1)))w=u;return w;
  }
  function fit(a,b){
    const H=a.h,min=Math.max(30,a.w*.06);const fits=[];let bar=0,best=null;
    if(a.h===b.h)for(let y=H-1,s=0,m=0;y>H*.8;y--){if(!a.ink[y]&&!b.ink[y])continue;s+=eqRow(a,b,y,y)?1:-2;if(s>m){m=s;bar=H-y}} // 화면 아래에 늘 떠 있는 막대
    // 화면 위에 늘 떠 있는 부분(제목, 달력)의 끝: 두 사진에서 같은 자리가 똑같은 마지막 곳
    let hb=0;for(let y=0,s=0,lim=Math.min(H,b.h)*.6;y<lim;y++){if(!a.ink[y]&&!b.ink[y])continue;if(eqRow(a,b,y,y)){if(++s>=a.w*.007)hb=y+1}else s=0}
    const need=min*.12;
    for(let d=1;d<H-min;d++){
      const end=Math.min(H,d+b.h);let q=0;for(let y=d;y<end&&q<need;y+=5)if(a.ink[y]&&b.ink[y-d]&&eqRow(a,b,y,y-d))q++;if(q<need)continue; // 다섯 줄에 하나씩만 먼저 본다
      let s=0,from=-1,m=0,m0=0,m1=0,t=0;
      for(let y=d;y<end;y++){const i=a.ink[y],j=b.ink[y-d];if(!i&&!j)continue;if(i&&j&&eqRow(a,b,y,y-d)){if(from<0)from=y;if(++s>m){m=s;m0=from;m1=y}}else if((s-=2)<=0){s=0;from=-1}}
      if(m<min)continue;
      for(let y=m1+1;y<end-bar;y++)if((a.ink[y]||b.ink[y-d])&&!eqRow(a,b,y,y-d))t++; // 겹쳤다면 a의 맨 아래까지 같아야 한다
      for(let y=d+hb;y<m0;y++)if((a.ink[y]||b.ink[y-d])&&!eqRow(a,b,y,y-d))t++; // b의 목록 맨 위부터도 같아야 한다
      const score=m-t/2;if(score<min*.6)continue;
      if(t<a.w*.05+m*.15)fits.push(d);if(!best||score>best.score)best={d,s:m0,e:m1,score,ink:m};
    }
    // 한 줄만 겹쳤거나, 똑같은 기록이 이어져 맞는 자리가 여러 곳이면 건수를 장담할 수 없다
    if(best)best.thin=best.ink<a.w*.16||fits.some(d=>Math.abs(d-best.d)>3);
    return best;
  }
  // 글자가 없는 빈 줄에서만 자른다: 넓은 빈틈일수록, 가운데일수록 좋다
  function gap(blank,from,to,cap){
    let best=null;for(let y=Math.max(0,Math.round(from)),run=0;y<=to+1;y++){if(y<=to&&blank(y))run++;else{if(run){const mid=y-run/2,v=Math.min(run,cap)/cap-Math.abs(mid-(from+to)/2)/(to-from+1)*.5;if(!best||v>best.v)best={v,y:Math.round(mid)}}run=0}}
    return best?.y??null;
  }
  function arrange(P){
    const key=p=>(p.f.name?.match(/\d{6,}/g)||[]).join(''),named=P.every(p=>key(p)&&key(p).length===key(P[0]).length);
    P.sort((a,b)=>named?key(a).localeCompare(key(b)):(a.f.lastModified||0)-(b.f.lastModified||0));
    P=P.filter((p,i)=>!P.slice(0,i).some(q=>twin(q,p)));
    const n=P.length,next=Array(n).fill(-1),prev=Array(n).fill(-1),how=[],memo=new Map(),m=(i,j)=>{const k=i*n+j;if(!memo.has(k))memo.set(k,match(P[i],P[j]));return memo.get(k)};
    const tail=i=>{while(next[i]>=0)i=next[i];return i},link=(i,j,v)=>{if(next[i]>=0||prev[j]>=0||tail(j)===i)return;next[i]=j;prev[j]=i;how[i]=v};
    // 먼저 찍은 차례대로 맞춰 보고, 남은 것끼리만 모두 맞춰 본다
    for(let i=0;i+1<n;i++){const a=m(i,i+1),b=m(i+1,i),up=(b?.score||0)>(a?.score||0),v=up?b:a;if(v&&!v.thin)link(up?i+1:i,up?i:i+1,v)}
    if(n<11&&prev.filter(x=>x<0).length>1){next.fill(-1);prev.fill(-1)} // 차례가 섞였으면 처음부터 모두 맞춰 본다
    const rest=[];for(let i=0;i<n;i++)if(next[i]<0)for(let j=0;j<n;j++)if(i!==j&&prev[j]<0&&tail(j)!==i){const v=m(i,j);if(v)rest.push([i,j,v])}
    rest.sort((a,b)=>a[2].thin-b[2].thin||b[2].score-a[2].score).forEach(r=>link(...r));
    const segs=[];let chain=0,thin=0,seam=false;
    for(let i=0;i<n;i++)if(prev[i]<0){
      let first=true,top=0;
      for(let j=i;j>=0;j=next[j]){
        const a=P[j],v=next[j]>=0?how[j]:null,b=v&&P[next[j]];let end=a.h;
        if(v){
          const no=y=>!a.ink[y]&&!b.ink[y-v.d];let s=v.s,e=v.e;while(s-1>=v.d&&no(s-1))s--;while(e+1<Math.min(a.h,v.d+b.h)&&no(e+1))e++;
          end=gap(no,Math.max(s,top+1),e,a.w*.06)??gap(y=>!a.txt[y]&&!b.txt[y-v.d],Math.max(s,top+1),e,a.w*.06)??Math.max(s,top); // 기록 하나만 걸쳐 있으면 이름 줄과 아랫줄 사이에서 자른다
        }
        // 길게 찍은 사진은 줄이지 않고 원래 크기 그대로 나눠 읽는다
        while(end-top>a.w*2.8){const lo=top+a.w*1.6,hi=top+a.w*2.3,y=gap(y=>!a.ink[y],lo,hi,a.w*.1)??Math.round(hi);segs.push({p:a,y0:top,y1:y,chain,first,seam});first=seam=false;top=y}
        if(a.ink.subarray(top,end).some(Boolean)){segs.push({p:a,y0:top,y1:end,chain,first,seam});first=seam=false}
        if(v?.thin){thin++;seam=true}
        top=v?end-v.d:0;
      }
      chain++;seam=false;
    }
    return{segs,chains:chain,thin,photos:n};
  }
  // 여러 장을 차례로 읽어 한 줄로 모은다
  async function pile(files,alive=()=>true,tell=()=>{}){
    const P=[];let bad=0,done=0,carry=null,im=null,at=null;
    for(const f of files){if(!alive())return null;try{const b=await createImageBitmap(f);P.push({f,w:b.width,h:b.height,...(files.length>1||b.height>b.width*2.8?sign(b):{ink:new Uint8Array(b.height).fill(1)})});b.close()}catch(e){console.error(e);bad++}}
    if(!P.length)throw new Error('image');
    const{segs,chains,thin,photos}=P.length>1||P[0].g?arrange(P):{segs:[{p:P[0],y0:0,y1:P[0].h,chain:0,first:true}],chains:1,thin:0,photos:1};
    for(const p of P)p.g=p.soft=p.half=null;
    const out={items:[],full:[],skip:[],miss:false,chains,thin,photos,bad,segs:segs.length,cals:[]};
    onProgress=m=>{if(m.status==='recognizing text')tell(Math.min(.99,(done+(m.progress||0)*.7)/segs.length))};
    for(const s of segs){
      if(!alive())return null;
      if(at!==s.p){im?.close();im=await createImageBitmap(s.p.f);at=s.p}
      const r=await scan(im,s.y0,s.y1-s.y0,s.first?null:carry||{},segs.length===1);carry=r.end;if(r.cal)out.cals.push(r.cal);done++;tell(done/segs.length);
      if(s.seam){const p=out.items[out.items.length-1],q=r.items[0];if(p)p.seam=true;if(q)q.seam=true}
      out.items.push(...r.items.map(x=>({...x,chain:s.chain})));out.full.push(r.full);out.skip.push(...r.skip);out.miss||=r.miss;
    }
    im?.close();if(out.cals.length<segs.length)out.cals=[]; // 목록 사진이 섞여 있으면 목록으로 읽는다
    // 이어지지 않은 묶음은 최근 날짜부터 놓는다
    const g=[...Array(chains).keys()].map(c=>out.items.filter(x=>x.chain===c)).filter(l=>l.length),top=l=>l.find(x=>x.date)?.date||'';
    if(g.length>1&&g.every(top)){g.sort((p,q)=>top(q).localeCompare(top(p)));out.items=g.flatMap((l,c)=>l.map(x=>({...x,chain:c})))}
    return out;
  }

  // ---- 화면 ----
  const same=(a,b)=>a.date===b.date&&a.amt===b.amt&&!!a.income===!!b.income&&a.name.replace(/\s/g,'')===b.name.replace(/\s/g,'');
  const md=d=>d?`${+d.slice(5,7)}월 ${+d.slice(8)}일`:'날짜 없음',money=r=>(r.income?'+':'−')+app.won(r.amt||0)+'원';
  const LUMP={토스:'토스에서 쓴 돈',은행:'은행에서 쓴 돈'},lump=n=>Object.values(LUMP).includes(n),off=r=>r.dup||r.pair||r.twice,odd=r=>r.noDate||r.ask,check=r=>!r.sure||!r.named||odd(r)||r.seam||r.near&&r.on;
  function count(){
    const l=rows.filter(r=>r.on),n=l.length,s=l.reduce((t,r)=>t+(r.income?r.amt:-r.amt),0);$('shGo').textContent=n?`${n}건 추가`:'추가';$('shGo').disabled=!n||busy;
    if(head)$('shP').textContent=head;else if(rows.length>5)$('shP').textContent=n?`새로 넣을 ${n}건, 합계 ${s<0?'−':'+'}${app.won(Math.abs(s))}원`:'새로 넣을 기록이 없어요.';
  }
  // 읽은 것을 이미 있는 기록과 하나씩 짝지어 새것만 고른다
  function compare(items,entries,today,plan=()=>[],term=d=>d.slice(0,7)){
    let last='';const out=items.map(x=>{const r={...x,noDate:!x.date,date:x.date||x.chain&&last||today};last=r.date;return r}),pool=entries.slice();
    // 이어지지 않은 사진끼리 똑같은 기록이 있으면 겹쳐 찍힌 것으로 본다
    const seen=new Set();out.forEach((x,i)=>{if(!x.chain||x.noDate)return;const j=out.findIndex((y,k)=>k<i&&y.chain<x.chain&&!seen.has(k)&&!y.noDate&&same(x,y));if(j>=0){seen.add(j);x.twice=true}});
    out.forEach(x=>{if(x.twice){x.on=false;return}const i=pool.findIndex(e=>same(e,x));x.dup=i>=0;if(x.dup)pool.splice(i,1);x.on=!x.dup});
    // 날짜와 금액이 같고 이름만 다르면 직접 적어 둔 같은 기록일 때가 많다. 날짜를 모르면 넣되 물어본다
    out.forEach(x=>{if(!x.on)return;const i=pool.findIndex(e=>e.date===x.date&&e.amt===x.amt&&!!e.income===!!x.income);if(i>=0){x.near=pool[i].name||'이름 없음';x.on=!!odd(x);pool.splice(i,1)}});
    // 달력으로 하루 합계를 넣어 둔 날은 그 안에 이미 들어 있다
    out.forEach(x=>{if(x.on&&!x.income&&!odd(x)&&entries.some(e=>e.date===x.date&&lump(e.name))){x.on=false;x.lump=true}});
    // 한 달 계획에 적은 월세나 월급은 용돈에서 이미 계산했으니, 기록으로 또 넣으면 두 번 계산된다
    const used={};out.forEach(x=>{if(!x.on)return;const m=term(x.date),l=used[m]??=plan(m).slice(),i=l.findIndex(p=>p.amt===x.amt&&!!p.income===!!x.income);if(i>=0){x.plan=l[i].name||'이름 없음';x.on=false;l.splice(i,1)}});
    // 내 계좌끼리 옮긴 돈: 같은 날 같은 금액이 나가고 들어오면 남은 돈은 그대로다
    out.forEach(x=>{if(!x.on||x.income||x.noDate)return;const y=out.find(y=>y.on&&y.income&&y.amt===x.amt&&y.date===x.date);if(y){x.on=y.on=false;x.pair=y.pair=true}});
    return out;
  }
  function draw(note){
    const L=$('shList'),many=rows.length>5;L.textContent='';
    const box=(t,l,fold)=>{if(!l.length)return null;const g=document.createElement(fold?'details':'div'),h=document.createElement(fold?'summary':'h3');g.className='mg';h.textContent=`${t} ${l.length}건`;g.append(h);L.append(g);return g};
    const kind=r=>off(r)?3:(r.near||r.plan||r.lump)&&!r.on?2:check(r)?0:1,by=[0,1,2,3].map(k=>rows.filter(r=>kind(r)===k));
    const at=many?[box('확인해 주세요',by[0]),box('새 기록',by[1]),box('이미 적은 것 같은 기록',by[2]),box('넣지 않는 기록',by[3],true)]:[];
    rows.forEach((r,i)=>{
      const k=kind(r),mini=many,d=document.createElement(mini?'details':'div');d.className=mini?'mm'+(k>1?' off':'')+(k?'':' look'):'shot'+(k===0||k===2?' ask':'');
      d.innerHTML=`${mini?'<summary><span><b></b><small></small></span><b class="num"></b></summary>':''}<img alt="스크린샷에서 읽은 부분"><p class="flag"></p>
        <label class="chk"><input type="checkbox" id="shOn${i}"><span>이 기록 추가</span></label>
        <div class="two"><div><label for="shA${i}">금액 (원)</label><textarea rows="1" id="shA${i}" class="ln money" placeholder="0" enterkeyhint="next"></textarea></div>
        <div><label for="shK${i}">종류</label><select id="shK${i}"><option value="">쓴 돈</option><option value="1">들어온 돈</option></select></div></div>
        <div class="two"><div><label for="shN${i}">내용</label><textarea rows="1" id="shN${i}" maxlength="60" class="ln" enterkeyhint="next"></textarea></div><div><label for="shD${i}">날짜</label><input id="shD${i}" type="date"></div></div>`;
      (many?at[k]:L).append(d);
      d.querySelector('img').src=r.crop;if(mini&&!k){const s=d.querySelector('summary');s.prepend(d.querySelector('img'));s.append(d.querySelector('.flag'))} // 확인할 것은 사진과 읽은 값을 바로 견줄 수 있게 붙여 놓는다
      const flag=d.querySelector('.flag'),ask=[r.sure?'':'금액',odd(r)?'날짜':'',r.named?'':'쓴 곳'].filter(Boolean);
      const f=r.twice?'다른 사진에도 있는 기록이라 한 번만 넣어요.':r.dup?'이미 있는 기록이에요.':r.pair?'들어오고 나간 금액이 같아서 뺐어요.':r.lump?'이 날은 달력의 하루 합계로 이미 넣었어요.':[r.plan?`한 달 계획에 적은 돈(${r.plan})과 금액이 같아서 뺐어요. 다른 기록이면 체크하세요.`:'',r.near?r.on?`같은 금액이 이미 있어요(${r.near}).`:`같은 날 같은 금액이 이미 있어서(${r.near}) 뺐어요. 다른 기록이면 체크하세요.`:'',ask.length?ask.join(', ')+(ask[ask.length-1]==='날짜'?'를':'을')+' 확인해 주세요.':'',r.seam?'사진이 조금만 겹쳐요. 똑같은 기록이 몇 번인지 토스와 비교해 주세요.':''].filter(Boolean).join(' ');
      flag.textContent=f;flag.hidden=!f;
      const on=$('shOn'+i),A=$('shA'+i),K=$('shK'+i),NM=$('shN'+i),D=$('shD'+i);
      const head=()=>{if(mini){const[a,b,c]=d.querySelectorAll('summary b,summary small');a.textContent=r.name||'이름 없음';b.textContent=md(r.date)+(r.on?'':r.near||r.plan||r.lump?` · ${r.near||r.plan||'달력 합계'}`:' · 안 넣음');c.textContent=money(r)}count()};
      on.checked=r.on;A.value=r.amt?app.won(r.amt):'';K.value=r.income?'1':'';NM.value=r.name;D.value=r.date;r.show=()=>{D.value=r.date;head()};head();
      on.onchange=()=>{r.on=on.checked;head()};
      // 금액 칸의 쉼표는 app.js가 넣는다. 여기서는 값만 받는다
      A.addEventListener('input',()=>{r.amt=app.int(A.value);head()});K.onchange=()=>{r.income=!!K.value;head()};NM.oninput=()=>{r.name=NM.value.trim();head()};D.onchange=()=>{
        // 날짜 줄을 못 읽은 묶음은 하나만 고치면 이어진 기록도 같이 바꾼다
        const old=r.date;r.date=D.value;let n=0;head();
        if(odd(r)&&D.value)for(let j=i+1;j<rows.length&&odd(rows[j])&&rows[j].date===old;j++){rows[j].date=D.value;rows[j].show();n++}
        if(n)app.toast(`이어진 ${n}건의 날짜도 같이 바꿨어요.`);
      };
    });
    $('shSkip').hidden=!note;$('shSkip').textContent=note;count();
  }
  // 달력 한 장과 비교: 날짜별로 토스와 한푼의 쓴 돈을 견주고, 모자란 만큼만 한 번에 채운다
  // 줄여 적은 날들의 합은 총액에서 나머지 날을 빼면 1원까지 나온다. 이미 적어 둔 금액이 들어맞으면 그대로 두고, 남는 돈을 나머지 날에 나눈다
  function settle(cal,mine){
    const L=cal.cells.filter(q=>q.about);cal.loose=null;if(!L.length)return;L.forEach(q=>q.out=q.about);if(!cal.ok)return;
    let r=cal.loose=cal.total-cal.cells.reduce((s,q)=>s+(q.about?0:q.out),0);
    L.forEach(q=>{const m=mine(q.date);q.kept=L.length>1&&m>=q.about-5000&&m<q.about+1e4;if(q.kept)q.out=m;r-=q.out});
    for(const q of[...L].sort((a,b)=>a.kept-b.kept||b.date.localeCompare(a.date))){const d=Math.max(q.about-5000-q.out,Math.min(q.about+9999-q.out,r));q.out+=d;r-=d}
  }
  function matchDays(cals,entries,plan=()=>[],term=d=>d.slice(0,7)){
    const out=[],used={},sum=d=>entries.reduce((s,e)=>s+(e.date===d&&!e.income?e.amt:0),0);for(const cal of cals){settle(cal,sum);const alone=cal.ok&&cal.cells.filter(q=>q.about).length<2;
      for(const q of cal.cells){const m=term(q.date),l=used[m]??=plan(m).filter(p=>!p.income),mine=sum(q.date),d=q.out-mine,i=d>0?l.findIndex(p=>p.amt===d):-1,r={date:q.date,toss:q.out,mine,amt:Math.abs(d),d,cal,src:cal.src,name:LUMP[cal.src],income:false,about:alone?0:q.about||0,mix:d>0&&entries.some(e=>e.date===q.date&&lump(e.name)&&e.name!==LUMP[cal.src]),unsure:q.unsure,crop:q.crop,on:d>0,had:entries.filter(e=>e.date===q.date&&!e.income)};if(i>=0){r.plan=l[i].name||'이름 없음';r.on=false;l.splice(i,1)}if(r.mix)r.on=false;r.blind=!!q.unsure&&!q.out&&!mine;out.push(r)}} // blind: 글자는 있는데 끝내 못 읽은 날
    return out.sort((a,b)=>b.date.localeCompare(a.date));
  }
  function drawDays(cals,all,planned,left){
    const src=cals[0].src,L=$('shList'),won=n=>app.won(n)+'원',name=[...new Set(cals.map(c=>c.m+'월'))].join(', '),T=all.reduce((s,r)=>s+r.toss,0),M=all.reduce((s,r)=>s+r.mine,0),same=all.filter(r=>!r.d&&!r.blind);
    rows=all.filter(r=>r.d||r.blind);head=`${src} ${won(T)} · 한푼 ${won(M)}`;L.textContent='';
    $('shT').textContent=!rows.length?`${name}은 ${src}${src==='토스'?'와':'과'} 똑같아요`:T===M?`${name} 합계는 같은데 날짜가 달라요`:`${name}, ${won(Math.abs(T-M))} 차이나요`;
    const near=r=>all.filter(x=>x.about&&x.cal===r.cal).sort((a,b)=>a.date.localeCompare(b.date));
    // 묶음 > 날짜 > 사진과 기록으로 접히는 나무 모양. 확인할 날만 펼쳐 두고 나머지는 합계만 보인다
    const box=(t,l,kind)=>{if(!l.length)return;const g=document.createElement('details');g.className='mg tree';g.innerHTML='<summary><span></span><b class="num"></b></summary><div class="kids"></div>';g.open=kind==='check'||kind!=='same'&&l.length<4;L.append(g);
      const[gt,gs]=g.querySelectorAll('summary>*'),add=a=>a.reduce((s,r)=>s+(r.amt||0),0),tally=()=>{const on=l.filter(r=>r.on);gs.textContent=kind==='less'?`${won(add(l))} 더 많음`:kind==='more'||kind==='skip'?on.length?'−'+won(add(on)):'안 넣음':''};gt.textContent=`${t} ${l.length}일`;
      l.forEach(r=>{
        const i=rows.indexOf(r),d=document.createElement('details'),see=kind==='check';d.className='mm'+(see||r.d>0&&!r.plan&&!r.mix?'':' off');d.open=see&&l.length<3;
        d.innerHTML=`<summary><span><b></b><small></small></span><b class="num"></b></summary><div class="kids"><img alt="달력에서 읽은 부분"><p class="flag"></p><dl></dl>`+(r.d>0||r.blind?`<label class="chk"><input type="checkbox" id="shOn${i}"><span>${r.blind?'이 금액':'이 차액'} 추가</span></label>
          <div class="two"><div><label for="shA${i}">금액 (원)</label><textarea rows="1" id="shA${i}" class="ln money" placeholder="0" enterkeyhint="next"></textarea></div><div><label for="shN${i}">내용</label><textarea rows="1" id="shN${i}" maxlength="60" class="ln" enterkeyhint="next"></textarea></div></div>`:'')+'</div>';
        const[a,b,c]=d.querySelectorAll('summary b,summary small'),f=d.querySelector('.flag'),show=()=>{c.textContent=r.blind&&!r.on?'못 읽음':r.d||r.blind?r.d>=0?r.on?'−'+won(r.amt||0):'안 넣음':`${won(r.amt)} 더 많음`:won(r.toss);tally();count()};
        a.textContent=`${md(r.date)} ${WD[new Date(r.date+'T00:00').getDay()]}요일`;b.textContent=[r.unsure?'금액을 확인해 주세요':'',r.d&&(r.mine||r.about)?`${src}\u00a0${r.about?`약\u00a0${r.about/1e4}만원`:won(r.toss)} · 한푼\u00a0${won(r.mine)}`:''].filter(Boolean).join(' · ');b.hidden=!b.textContent;b.classList.toggle('hot',!!r.unsure);if(r.crop)d.querySelector('img').src=r.crop;else d.querySelector('img').remove();
        f.textContent=[r.blind?'금액을 읽지 못했어요. 사진을 보고 적어 주세요.':r.unsure?'사진과 같은지 봐 주세요.':'',r.about&&r.d?`${r.about/1e4}만으로 줄여 적혀 있어요. `+(r.cal.loose===null?'정확한 금액을 적어 주세요.':`${near(r).map(x=>+x.date.slice(8)+'일').join(', ')} 합계는 ${won(r.cal.loose)}이에요.`):'',r.mix?'다른 달력으로 이미 채운 날이에요. 빠진 돈이면 체크하세요.':'',r.plan?`한 달 계획에 적은 돈(${r.plan})과 금액이 같아서 뺐어요.`:'',r.d<0?`${src}보다 많아요. 다른 카드로 쓴 돈이 아니면 두 번 적은 건지 봐 주세요.`:''].filter(Boolean).join(' ');f.hidden=!f.textContent;
        const M=d.querySelector('dl');for(const e of r.had||[])for(const[k,v]of[['dt',e.name||'내용 없음'],['dd','−'+won(e.amt)]]){const n=document.createElement(k);n.textContent=v;M.append(n)}M.hidden=!M.children.length; // 그날 한푼에 적어 둔 것
        if(r.d>0||r.blind){const on=d.querySelector('[type=checkbox]'),A=d.querySelector('.money'),N=d.querySelector('[maxlength]');on.checked=r.on;A.value=r.amt?app.won(r.amt):'';N.value=r.name;on.onchange=()=>{r.on=on.checked;show()};A.addEventListener('input',()=>{r.amt=app.int(A.value);if(r.blind)on.checked=r.on=!!r.amt;show();
            // 줄여 적은 날은 합계가 정해져 있으니, 하나를 고치면 아직 안 고친 날을 맞춘다
            r.typed=true;const l=near(r),x=l.find(x=>x!==r&&x.fix&&!x.typed);if(r.about&&r.cal.loose!==null&&x)x.fix(Math.max(0,r.cal.loose-l.reduce((s,y)=>s+(y===x?0:y.d>0?y.mine+y.amt:y.toss),0)-x.mine))});N.oninput=()=>r.name=N.value.trim();r.fix=n=>{r.amt=n;A.value=app.won(n);show()}}
        show();g.lastChild.append(d);
      })};
    const see=r=>r.blind||r.d&&(r.unsure||r.about),rest0=rows.filter(r=>!see(r));
    box('확인할 날',rows.filter(see),'check');box(`${src}에 더 있는 날`,rest0.filter(r=>r.d>0&&!r.plan&&!r.mix),'more');box('한푼이 더 많은 날',rest0.filter(r=>r.d<0),'less');box('한 달 계획에 있는 돈 같은 날',rest0.filter(r=>r.plan),'skip');box('다른 달력으로 채운 날',rest0.filter(r=>r.mix&&!r.plan),'skip');box('똑같은 날',same,'same');
    // 검산이 안 맞으면 얼마가 다른지 알려 준다: 빠진 하루를 찾기 쉽다
    const gap=cals.length===1&&cals[0].total!==null&&!cals[0].cells.some(q=>q.about)?cals[0].total-cals[0].cells.reduce((s,q)=>s+q.out,0):0;
    const bad=cals.some(c=>!c.ok),rest=cals.find(c=>c.rest)?.rest;
    const note=[rest?`${md(rest)} 뒤는 사진에 안 보여서 비교하지 못했어요.`:bad?cals.some(c=>c.total===null)?'맨 위 총액이 안 보여서 검산하지 못했어요. 금액을 사진과 비교해 주세요.':cals.every(c=>c.ok||c.fit)?'표시한 날의 금액을 사진과 비교해 주세요.':gap?`사진 맨 위 총액보다 ${won(Math.abs(gap))} ${gap>0?'적게':'많게'} 읽었어요. ${won(Math.abs(gap))}이 다른 날을 찾아 주세요.`:'날짜별 합이 맨 위 총액과 달라요. 금액을 사진과 비교해 주세요.':'',left?'같은 달 사진은 한 장만 비교했어요.':'',rows.some(r=>r.on)&&planned?'한 달 계획에 적은 돈이 나간 날은 그만큼 빼 주세요.':''].filter(Boolean).join(' ');
    $('shSkip').hidden=!note;$('shSkip').textContent=note;count();
  }
  let job=0,running=Promise.resolve();
  function open(files){
    if(!app.ready())return;
    const list=[...files].filter(f=>/^image\//.test(f.type));if(!list.length)return app.toast('사진 파일을 골라 주세요.');
    if(list.length>30)return app.toast('한 번에 30장까지 고를 수 있어요.');
    const me=++job,before=running;busy=true;rows=[];head='';draw('');$('shAll').hidden=true;$('shAll').open=false;$('shT').textContent=list.length>1?`사진 ${list.length}장을 읽는 중이에요`:'스크린샷을 읽는 중이에요';$('shP').textContent='처음에는 준비하느라 조금 더 걸려요.';if(!$('shot').open)$('shot').showModal();
    const alive=()=>me===job&&$('shot').open;
    return running=before.then(()=>work(list,alive)).catch(e=>console.error(e));
  }
  async function work(list,alive){
    try{
      if(!alive())return;const r=await pile(list,alive,p=>{if(alive())$('shP').textContent=`읽는 중 ${Math.floor(p*100)}%`});if(!r||!alive())return;
      busy=false;const pics=()=>{$('shFull').replaceChildren(...r.full.map(u=>{const m=new Image();m.alt='불러온 스크린샷';m.src=u;return m}));$('shAll').hidden=false};
      if(r.cals.length){
        // 같은 달 달력이 여러 장이면 두 번 더해지지 않게, 검산이 맞은 한 장만 쓴다
        const cals=[];for(const c of[...r.cals].sort((a,b)=>!!b.ok-!!a.ok))if(!cals.some(x=>x.y===c.y&&x.m===c.m))cals.push(c);
        drawDays(cals,matchDays(cals,app.entries(),app.plan,app.term),[...new Set(cals.flatMap(c=>c.cells.map(q=>app.term(q.date))))].some(m=>app.plan(m).some(p=>!p.income)),r.cals.length>cals.length);return pics()}
      rows=compare(r.items,app.entries(),app.today(),app.plan,app.term);
      $('shT').textContent=rows.length?`${rows.length}건을 읽었어요`:'금액을 찾지 못했어요';
      $('shP').textContent=rows.length?'금액과 날짜가 사진과 같은지 보고 추가를 누르세요. 틀린 곳은 바로 고칠 수 있어요.':'금액이 보이게 다시 찍거나, 직접 적어 주세요.';
      // 이어지지 않는 사진 사이에는 못 찍은 기록이 있을 수 있다
      const cuts=[];rows.forEach((x,i)=>{const p=rows[i-1];if(p&&p.chain!==x.chain)cuts.push(p.date===x.date?md(x.date):`${md(p.date)}과 ${md(x.date)} 사이`)});
      draw([cuts.length?`사진이 이어지지 않는 곳이 있어요(${cuts.join(', ')}). 빠진 기록이 없는지 봐 주세요.`:'',r.bad?`열지 못한 사진이 ${r.bad}장 있어요.`:'',r.miss?'못 읽은 기록이 있을 수 있어요. 사진과 건수를 비교해 주세요.':'',r.skip.length?`기록이 아닌 것 같아 뺀 금액: ${r.skip.map(n=>app.won(n)+'원').join(', ')}`:''].filter(Boolean).join(' '));
      pics();
    }catch(e){if(!alive())return;console.error(e);busy=false;$('shT').textContent='읽지 못했어요';$('shP').textContent=worker?'사진 파일이 맞는지 확인하고 다시 골라 주세요.':'인터넷 연결을 확인하고 다시 해 주세요.'}
  }
  async function save(){
    if(busy)return;const list=rows.filter(r=>r.on);
    const i=rows.findIndex(r=>r.on&&(!r.amt||!r.date));if(i>=0){const el=$((rows[i].amt?'shD':'shA')+i);for(let e=el;e;e=e.parentElement)if(e.tagName==='DETAILS')e.open=true;el.focus();return app.toast(rows[i].amt?'날짜를 적어 주세요.':'금액을 적어 주세요.')}
    busy=true;count();
    try{await app.add(list.map(r=>({date:r.date,name:r.name,amt:r.amt,income:!!r.income})));rows=[];$('shot').close()}
    catch(e){console.error(e);app.toast('저장하지 못했어요. 다시 눌러 주세요.')}
    busy=false;count();
  }
  function init(a){
    app=a;
    $('shPick').onclick=()=>$('shFile').click();
    $('shFile').onchange=()=>{const f=[...$('shFile').files];$('shFile').value='';if(f.length)open(f)};
    $('shGo').onclick=save;$('shNo').onclick=()=>$('shot').close();
    document.addEventListener('paste',ev=>{
      const f=[...(ev.clipboardData?.items||[])].filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);
      if(f.length&&!document.querySelector('dialog[open]')){ev.preventDefault();open(f)}
    });
  }
  return{init,open,read,parse,dateIn,pile,arrange,sign,match,compare,calendar,matchDays};
})();
