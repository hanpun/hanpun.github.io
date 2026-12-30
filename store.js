'use strict';
// 기록을 이 기기의 브라우저(localStorage)에만 저장한다. 서버로 보내는 코드는 없다.
const HanpunStore=(()=>{
  const MAX=1e12;
  // 아이디마다 자리(slot)가 하나씩 있다. 0번은 아이디 기능이 생기기 전부터 쓰던 자리라 이름을 바꾸지 않는다.
  const keyOf=s=>s?'hanpun:v1:'+s:'hanpun:v1',nameKey=s=>'hanpun:id:'+s,bkKey=s=>s?'hanpun:backup:'+s:'hanpun:backup';
  const copy=x=>JSON.parse(JSON.stringify(x));
  const err=(code,e)=>Object.assign(e instanceof Error?e:new Error(code),{code});
  const day=s=>{const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(s);if(!m)return false;const d=new Date(+m[1],m[2]-1,+m[3]);return d.getMonth()===m[2]-1&&d.getDate()===+m[3]};
  const need=(ok,what)=>{if(!ok)throw err('broken',new Error('잘못된 값: '+what))};
  const won=(n,what)=>{need(Number.isInteger(n)&&n>=0&&n<=MAX,what);return n};
  const theme=t=>t&&[t.bg,t.ui].every(c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c))?{bg:t.bg,ui:t.ui}:null;
  const text=(s,what)=>{need(typeof s==='string'&&s.length<=200,what);return s};
  const rows=(a,what)=>{need(Array.isArray(a)&&a.length<=200,what);return a.map(x=>({name:text(x.name,what),amt:won(x.amt,what)}))};
  // 저장본과 백업 파일을 한 줄씩 확인하고, 아는 항목만 새로 만들어 돌려준다
  function check(raw){
    need(raw&&raw.app==='hanpun'&&raw.v===1&&raw.docs&&typeof raw.docs==='object','파일 형식');
    const out={};
    for(const [path,d] of Object.entries(raw.docs)){
      const [kind,id,more]=path.split('/');need(id&&more===undefined&&/^[\w-]{1,60}$/.test(id)&&d&&typeof d==='object',path);
      if(kind==='entries'){need(day(d.date)&&d.amt>0,path);out[path]={date:d.date,name:text(d.name,path),amt:won(d.amt,path),income:d.income===true,at:Number.isFinite(d.at)?d.at:0}}
      else if(kind==='plans'){need(day(id+'-01'),path);out[path]={...Object.fromEntries(['salary','invest','lunchPrice','lunchDays','lunchPoint'].map(k=>[k,won(d[k]??0,path+' '+k)])),fixed:rows(d.fixed??[],path),plus:rows(d.plus??[],path),...(d.safe===undefined?{}:{safe:rows(d.safe,path)})}} // safe가 없으면 적금과 투자를 한 칸에 적던 때의 계획이다
      else if(kind==='adjust'){need(day(id+'-01')&&['carry','spread','invest'].includes(d.way),path);out[path]={way:d.way}}
      else if(path==='settings/main')out[path]={carry:d.carry!==false,seen:d.seen===2?2:0,setup:d.setup===true,...(Number.isInteger(d.start)&&d.start>0&&d.start<32?{start:d.start}:{}),...(d.cat===false?{cat:false}:{}),...(theme(d.theme)?{theme:theme(d.theme)}:{})};
      else need(false,path);
    }
    return out;
  }
  // ---- 아이디: 잠금이 아니라 누구의 기록인지 가르는 이름표다 ----
  const clean=s=>String(s).normalize('NFC').replace(/\s+/g,' ').trim(),same=s=>clean(s).toLowerCase();
  function list(){
    const slots=new Set();
    for(let i=0;i<localStorage.length;i++){const m=/^hanpun:(?:v1|v1:(\d+)|id:(\d+))$/.exec(localStorage.key(i));if(m)slots.add(+(m[1]??m[2]??0))}
    return[...slots].sort((a,b)=>a-b).map(slot=>({slot,name:localStorage.getItem(nameKey(slot))||''}));
  }
  const find=name=>list().find(x=>x.name&&same(x.name)===same(name));
  const rename=(slot,name)=>{try{localStorage.setItem(nameKey(slot),clean(name))}catch(e){throw err('quota_exceeded',e)}};
  // 아이디 없이 쓰던 기록이 있으면 그 자리를 이어받고, 없으면 새 자리를 만든다
  function create(name){
    const L=list(),slot=L.find(x=>!x.name)?.slot??(L.length?Math.max(...L.map(x=>x.slot))+1:0);
    rename(slot,name);return slot;
  }
  const drop=slot=>[keyOf(slot),keyOf(slot)+':broken',nameKey(slot),bkKey(slot)].forEach(k=>localStorage.removeItem(k));
  function open(slot=0){
    const KEY=keyOf(slot),subs=[];
    localStorage.setItem(KEY+':test','1');localStorage.removeItem(KEY+':test'); // 저장이 막힌 브라우저면 여기서 바로 알 수 있다
    const load=()=>{const s=localStorage.getItem(KEY);if(!s)return{};try{return check(JSON.parse(s))}catch(e){throw err('broken',e)}};
    let docs=load();
    const pack=d=>({app:'hanpun',v:1,docs:d});
    const save=d=>{try{localStorage.setItem(KEY,JSON.stringify(pack(d)))}catch(e){throw err('quota_exceeded',e)}docs=d;subs.forEach(f=>f())};
    // 다른 탭에서 저장한 내용을 덮어쓰지 않도록, 쓰기 직전에 항상 다시 읽는다
    const write=change=>{const d=load();change(d);save(d)};
    const snap=p=>({id:p.split('/')[1],exists:p in docs,data:()=>p in docs?copy(docs[p]):undefined});
    const watch=f=>{subs.push(f);setTimeout(f,0)};
    addEventListener('storage',e=>{if(e.key===KEY||e.key===null){docs=load();subs.forEach(f=>f())}});
    return{
      doc:p=>({
        set:async v=>write(d=>{d[p]=check(pack({[p]:v}))[p]}),
        delete:async()=>write(d=>{delete d[p]}),
        onSnapshot:f=>watch(()=>f(snap(p)))}),
      collection:c=>({onSnapshot:f=>watch(()=>f({docs:Object.keys(docs).filter(k=>k.startsWith(c+'/')).sort().map(snap)}))}),
      // 여러 건을 한 번에 넣고 지운다. 중간에 멈춰 일부만 바뀌는 일이 없다
      bulk:async(set,del=[])=>write(d=>{Object.assign(d,check(pack(set)));del.forEach(p=>{delete d[p]})}),
      dump:()=>pack(load()),
      replace:d=>save(check(pack(d)))};
  }
  // 깨진 저장본은 따로 남겨 두고, 백업으로 새로 시작한다
  function recover(d,slot=0){const KEY=keyOf(slot);localStorage.setItem(KEY+':broken',localStorage.getItem(KEY)||'');localStorage.setItem(KEY,JSON.stringify({app:'hanpun',v:1,docs:d}))}
  return{open,check,recover,clean,list,find,rename,create,drop,bkKey};
})();
