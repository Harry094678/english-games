/* 新興國小英語課 · 連線層 (Firebase Realtime Database over REST, no SDK, no student login)
   Teacher page: 👥 drawer with room / QR / team assignment / leaderboards.
   Student page (#room=…&db=…): type name → wait for team → play on own tablet; answers go back to the teacher. */
(function(){
"use strict";
const W=window;
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
let TEAMS=[{n:"Team A",c:"#e2581f"},{n:"Team B",c:"#1b8a8f"},{n:"Team C",c:"#7a4fc9"},{n:"Team D",c:"#2f6fd1"},{n:"Team E",c:"#c2185b"},{n:"Team F",c:"#3c8a2e"}];
const NOTEAM={n:"未分隊",c:"#9a8f87"};
const teamOf=i=>TEAMS[i]||NOTEAM;
const tOf=r=>(r&&Number.isInteger(r.team)&&r.team>=0)?r.team:-1;
const newId=()=>"s"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const TS={".sv":"timestamp"};
function normDb(u){u=String(u||"").trim().replace(/\/+$/,"");if(!/^https:\/\/[a-z0-9.-]+\.(firebaseio\.com|firebasedatabase\.app)$/i.test(u)&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(u))return null;return u;}
function qrSvg(text,cell){try{const q=qrcode(0,"M");q.addData(text);q.make();return q.createSvgTag({cellSize:cell||6,margin:2,scalable:true});}catch(e){return "<p>QR Code 無法產生，請改用下方網址</p>";}}

function Fire(db,room){
  const base=`${db}/rooms/${room}`;
  const api={data:{},onchange:null,onstatus:null};
  function setAt(path,val){const parts=path.split("/").filter(Boolean);
    if(!parts.length){api.data=val&&typeof val==="object"?val:{};return;}
    let o=api.data;for(let i=0;i<parts.length-1;i++){if(!o[parts[i]]||typeof o[parts[i]]!=="object")o[parts[i]]={};o=o[parts[i]];}
    const k=parts[parts.length-1];if(val===null)delete o[k];else o[k]=val;}
  let es=null,retry=0;
  function connect(){try{es&&es.close();}catch(e){}
    es=new EventSource(base+".json");
    const st=s=>{api.onstatus&&api.onstatus(s);};
    es.addEventListener("put",e=>{try{const m=JSON.parse(e.data);setAt(m.path,m.data);retry=0;st("ok");api.onchange&&api.onchange();}catch(x){}});
    es.addEventListener("patch",e=>{try{const m=JSON.parse(e.data);Object.keys(m.data||{}).forEach(k=>setAt(m.path.replace(/\/$/,"")+"/"+k,m.data[k]));api.onchange&&api.onchange();}catch(x){}});
    es.addEventListener("cancel",()=>st("denied"));
    es.onerror=()=>{st("retry");if(es.readyState===2){retry++;setTimeout(connect,Math.min(10000,1000*retry));}};}
  async function send(method,path,val){const r=await fetch(`${base}${path?"/"+path:""}.json`,{method,body:JSON.stringify(val)});if(!r.ok)throw new Error("HTTP "+r.status);return r.json();}
  api.put=(p,v)=>send("PUT",p,v);api.patch=(p,v)=>send("PATCH",p,v);api.start=connect;api.stop=()=>{try{es&&es.close();}catch(e){}};
  return api;
}

/* answers: {ok:bool,t} (or {c} checked against round.answer). +1 correct, +1 fastest correct per round. */
function tally(D){
  const roster=D.roster||{},rounds=D.rounds||{},answers=D.answers||{},nT=(D.meta&&D.meta.teams)||2,extra=D.bonus||{};
  const st={};Object.keys(roster).forEach(id=>st[id]={id,name:String(roster[id].name||""),team:tOf(roster[id]),pts:0,right:0});
  Object.keys(answers).forEach(rk=>{const r=rounds[rk]||{};let best=null;
    Object.keys(answers[rk]||{}).forEach(id=>{const a=answers[rk][id],s=st[id];if(!s||!a)return;
      const ok=("ok" in a)?!!a.ok:(a.c===r.answer);
      if(ok){s.right++;s.pts++;if(!best||(a.t||0)<(answers[rk][best].t||0))best=id;}});
    if(best&&st[best]&&!r.noFast){st[best].pts++;}});
  Object.keys(extra).forEach(id=>{if(st[id])st[id].pts+=Number(extra[id])||0;});
  const teams=[];for(let i=0;i<nT;i++)teams.push({i,n:TEAMS[i].n,c:TEAMS[i].c,pts:0,members:0});
  Object.values(st).forEach(s=>{const t=teams[s.team];if(t){t.pts+=s.pts;t.members++;}});
  const tRank=[...teams].sort((a,b)=>b.pts-a.pts);
  const sRank=Object.values(st).sort((a,b)=>b.pts-a.pts||b.right-a.right||a.name.localeCompare(b.name));
  return {st,teams,tRank,sRank};
}
const rankOf=(list,item,key)=>list.filter(x=>x[key]>item[key]).length+1;

const CSS=`
.ol-btn{border:2px solid #1f2622;background:#fff;color:#1f2622;border-radius:999px;padding:8px 14px;font:inherit;font-weight:800;cursor:pointer}
.ol-btn.gold{background:#f2b705}.ol-btn.dark{background:#1f2622;color:#fff}.ol-btn:disabled{opacity:.4;cursor:default}
.ol-btn.sm{padding:3px 10px;font-size:.8rem}
#olDrawer{position:fixed;top:0;right:0;bottom:0;width:340px;max-width:92vw;background:#fffdf9;border-left:3px solid #1f2622;z-index:45;display:flex;flex-direction:column;gap:10px;padding:12px;overflow:auto;font-family:"Noto Sans TC",system-ui,sans-serif;color:#1f2622;box-shadow:-8px 0 24px rgba(0,0,0,.15)}
#olDrawer h3{margin:4px 0 0;font-size:1.05rem}
#olDrawer .row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#olDrawer .muted{color:#6e625a;font-size:.8rem;margin:0}
body.ol-open{padding-right:340px}
body.ol-open #olFloat{right:350px!important}
@media (max-width:900px){body.ol-open{padding-right:0}}
body.ol-host .team{display:none!important}
.ol-prog{font-weight:900;font-size:1.1rem;font-variant-numeric:tabular-nums}
.ol-lb{display:flex;flex-direction:column;gap:6px}
.ol-lbr{display:grid;grid-template-columns:2em 1fr auto;gap:6px;align-items:center;padding:6px 10px;border-radius:10px;color:#fff;font-weight:900}
.ol-lbr b{font-size:1.5rem;font-variant-numeric:tabular-nums}
.ol-lbr small{display:block;font-weight:600;font-size:.72rem;opacity:.9}
.ol-slist{display:flex;flex-direction:column;gap:2px;max-height:260px;overflow:auto;font-variant-numeric:tabular-nums}
.ol-slist div{display:grid;grid-template-columns:1.8em 1fr auto auto;gap:6px;align-items:center;padding:2px 6px;border-radius:6px}
.ol-slist div:nth-child(odd){background:#f6efe8}
.ol-dot{display:inline-block;width:10px;height:10px;border-radius:50%}
.ol-seat{display:flex;flex-direction:column;gap:4px;max-height:300px;overflow:auto}
.ol-sr{display:flex;align-items:center;gap:4px;padding:3px 6px;border-radius:8px;background:#f6efe8}
.ol-sr.new{background:#fff4d6;outline:2px dashed #f2b705}
.ol-sr .nm{flex:1;font-weight:800;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ol-tb{border:2px solid var(--c);color:var(--c);background:#fff;border-radius:999px;font-weight:900;font-size:.75rem;padding:1px 7px;cursor:pointer;font-family:inherit}
.ol-tb[aria-pressed="true"]{background:var(--c);color:#fff}
.ol-x{border:0;background:transparent;color:#6e625a;cursor:pointer;font-size:.95rem}
.ol-ov{position:fixed;inset:0;background:rgba(20,18,16,.62);display:grid;place-items:center;z-index:60;padding:16px;overflow:auto;font-family:"Noto Sans TC",system-ui,sans-serif;color:#1f2622}
.ol-box{background:#fff;border-radius:20px;padding:20px;width:min(560px,100%);display:flex;flex-direction:column;gap:10px;align-items:stretch;max-height:calc(100vh - 32px);overflow:auto}
.ol-box h2{margin:0;font-size:1.4rem}
.ol-box p{margin:0;color:#6e625a;font-size:.9rem;line-height:1.6}
.ol-box input[type=text]{border:2px solid #e2d6cb;border-radius:10px;padding:8px 10px;font:inherit;width:100%}
.ol-qr{display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center}
.ol-qr .code{font-size:2.6rem;font-weight:900;letter-spacing:.2em;line-height:1}
.ol-qr .q{width:min(400px,70vw);aspect-ratio:1}.ol-qr .q svg{width:100%;height:100%}
.ol-qr code{font-size:.72rem;word-break:break-all;color:#6e625a}
.ol-err{color:#c9303f;font-weight:800}
/* student */
#olStu{position:fixed;inset:0;z-index:55;background:#fbf1ea;display:grid;place-items:center;padding:16px;font-family:"Noto Sans TC",system-ui,sans-serif;color:#1f2622}
#olStu .card{background:#fff;border:2px solid #ecdcd0;border-radius:20px;padding:24px;width:min(520px,100%);display:flex;flex-direction:column;gap:12px;align-items:center;text-align:center}
#olStu input{font:inherit;font-size:1.6rem;font-weight:900;text-align:center;border:3px solid #1f2622;border-radius:14px;padding:10px 14px;width:min(340px,100%)}
#olStu .again{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
#olStu .again button{border:2px solid #e2d6cb;background:#fff;border-radius:10px;padding:6px 12px;font:inherit;font-weight:700;cursor:pointer}
#olStu .big{font-size:1.4rem;font-weight:900;line-height:1.5}
#olMe{position:fixed;left:0;right:0;top:0;z-index:40;display:flex;align-items:center;justify-content:space-between;gap:8px;background:#1f2622;color:#fff;padding:8px 12px;border-radius:0 0 14px 14px;font-family:"Noto Sans TC",system-ui,sans-serif;font-weight:800}
#olMe>span:first-child{white-space:nowrap}
#olMe .chip{border-radius:999px;padding:2px 12px;color:#fff}
#olMe .sc{font-variant-numeric:tabular-nums;font-size:.9rem;opacity:.9}
#olVerdict{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);width:min(560px,calc(100% - 28px));border-radius:18px;padding:14px;text-align:center;color:#fff;font-weight:900;font-size:1.6rem;z-index:57;box-shadow:0 10px 30px rgba(0,0,0,.35);font-family:"Noto Sans TC",system-ui,sans-serif}
#olVerdict.ok{background:#1e9a5a}#olVerdict.no{background:#c9303f}#olVerdict.wait{background:#6e625a;font-size:1.2rem}
#olVerdict small{display:block;font-size:.95rem;font-weight:600}
#olQ{position:fixed;inset:52px 0 0 0;z-index:52;background:#fbf1ea;overflow:auto;padding:16px;font-family:"Noto Sans TC",system-ui,sans-serif;color:#1f2622}
#olQ .qc{max-width:640px;margin:0 auto;background:#fff;border:2px solid #ecdcd0;border-radius:20px;padding:18px;display:flex;flex-direction:column;gap:12px;align-items:center;text-align:center}
#olQ .pic{font-size:4.5rem;line-height:1;max-width:220px}#olQ .pic svg{width:180px;height:180px}
#olQ .qq{font-size:1.8rem;font-weight:900}#olQ .zh{color:#6e625a}
#olQ .opts{display:grid;grid-template-columns:1fr 1fr;gap:10px;width:100%}
#olQ .opts button{font:inherit;font-size:1.25rem;font-weight:800;border:3px solid #e2d6cb;background:#fff;border-radius:14px;padding:14px 10px;cursor:pointer;color:#1f2622}
#olQ .opts button.right{border-color:#1e9a5a;background:#e4f6ec}#olQ .opts button.wrong{border-color:#c9303f;background:#fde6e8}
#olQ .opts button:disabled{cursor:default}
@media (max-width:480px){#olQ .opts{grid-template-columns:1fr}}
body.ol-stu{padding-top:52px!important}
body.ol-stu #cmBar,body.ol-stu .cm-verdict,body.ol-stu #cmVerdict{display:none!important}
body.ol-closed .team button,body.ol-closed .ol-lockable button{pointer-events:none}
`;
function addCSS(){const s=document.createElement("style");s.textContent=CSS;document.head.appendChild(s);}

const H=new URLSearchParams(location.hash.slice(1));
const OL={get TEAMS(){return TEAMS},teamOf,tOf,esc,tally,isStudent:!!H.get("room")};
W.OL=OL;
let customTeams=false;
OL.setTeams=list=>{TEAMS=list.map(t=>({n:t.n,c:t.c}));customTeams=true;};
const lab=i=>customTeams?String(i+1):TEAMS[i].n.slice(-1);
/* first-correct team etc. for round n, from the students' answers */
OL.teamResults=(D,n)=>{const R=D.roster||{},A=(D.answers&&D.answers["r"+n])||{};const by={};let first=-1,ft=Infinity,firstName="";
  Object.keys(A).forEach(id=>{const t=tOf(R[id]);if(t<0)return;const a=A[id];(by[t]=by[t]||{ok:0,no:0,names:[]});if(a.ok){by[t].ok++;by[t].names.push(R[id].name);if((a.t||0)<ft){ft=a.t||0;first=t;firstName=R[id].name;}}else by[t].no++;});
  return {first,firstName,correct:Object.keys(by).map(Number).filter(t=>by[t].ok>0),answered:Object.keys(by).map(Number),by};};

/* ======================= TEACHER ======================= */
function teacher(cfg){
  addCSS();
  let db=normDb(store.get("aq-db"))||normDb("https://shinshing-english-default-rtdb.asia-southeast1.firebasedatabase.app"),room=store.get("aq-room-"+cfg.id),F=null,D={};
  let tools=cfg.floatTools?null:document.querySelector(cfg.toolsSel||".tools");
  if(!tools){tools=document.createElement("div");tools.id="olFloat";tools.style.cssText="position:fixed;top:8px;right:8px;z-index:44;display:flex;gap:6px;flex-wrap:wrap";document.body.appendChild(tools);}
  const bOpen=document.createElement("button");bOpen.className="ol-btn";bOpen.id="olOpen";bOpen.textContent="👥 分隊・排行";
  const bQR=document.createElement("button");bQR.className="ol-btn gold";bQR.id="olQR";bQR.textContent="📱 學生 QR";
  tools.insertBefore(bQR,tools.firstChild);tools.insertBefore(bOpen,tools.firstChild);
  const old=$("cmQRBtn");if(old)old.remove();
  const dr=document.createElement("aside");dr.id="olDrawer";dr.hidden=true;
  dr.innerHTML=`<div class="row" style="justify-content:space-between"><b style="font-size:1.15rem">👥 連線遊戲</b><button class="ol-btn sm" id="olClose">收起 ▶</button></div>
    <div id="olConn" class="ol-err" hidden></div>
    <div class="row"><span>房號 <b id="olRoom">—</b></span><button class="ol-btn sm" id="olSet">⚙ 設定</button></div>
    <div class="ol-prog" id="olProg"></div>
    <div class="row">${cfg.noReveal?"":'<button class="ol-btn sm dark" id="olReveal">結束這題（公布答案）</button>'}<label class="muted"><input type="checkbox" id="olHide" checked> 大螢幕隱藏隊伍答題板</label></div>
    <h3 id="olSeatH">學生分隊</h3>
    <div class="row"><button class="ol-btn sm" id="olAuto">未分隊的隨機分配</button><span class="muted">隊伍數</span><span id="olTC" class="row"></span></div>
    <div class="ol-seat" id="olSeat"></div>
    <h3>隊伍排行榜</h3><div class="ol-lb" id="olLb"></div>
    <h3>個人排行</h3><div class="ol-slist" id="olStuL"></div>
    <p class="muted">${esc(cfg.scoreNote||"答對 +1；每題最快答對的人再 +1。")}</p>`;
  document.body.appendChild(dr);
  const openDr=v=>{dr.hidden=!v;document.body.classList.toggle("ol-open",v);store.set("ol-drawer",v?"1":"0");};
  bOpen.onclick=()=>openDr(dr.hidden);$("olClose").onclick=()=>openDr(false);
  $("olSet").onclick=settings;bQR.onclick=()=>{if(!db||!room)return settings();qrPop();};
  const hide=$("olHide");hide.checked=store.get("ol-hide")!=="0";
  const applyHide=()=>{document.body.classList.toggle("ol-host",!!(F&&hide.checked&&!cfg.keepBoards));store.set("ol-hide",hide.checked?"1":"0");};
  hide.onchange=applyHide;if(cfg.keepBoards)hide.parentElement.hidden=true;
  if($("olReveal"))$("olReveal").onclick=()=>OL.closeRound();
  $("olAuto").onclick=async()=>{if(!F)return;const R=D.roster||{},k=(D.meta&&D.meta.teams)||2,sizes=Array(k).fill(0),up={};
    Object.keys(R).forEach(id=>{const t=tOf(R[id]);if(t>=0&&t<k)sizes[t]++;});
    Object.keys(R).filter(id=>tOf(R[id])<0).sort(()=>Math.random()-.5).forEach(id=>{const t=sizes.indexOf(Math.min(...sizes));sizes[t]++;up["roster/"+id+"/team"]=t;});
    if(Object.keys(up).length)F.patch("",up).catch(showErr);};
  function showErr(e){const c=$("olConn");c.hidden=false;c.textContent="⚠ 連線失敗："+(e&&e.message||e);}
  function studentURL(){return location.href.split("#")[0].split("?")[0]+"#room="+room+"&db="+encodeURIComponent(db);}
  async function openRoom(code,fresh){
    if(F)F.stop();room=code;store.set("aq-room-"+cfg.id,code);$("olRoom").textContent=code;
    F=Fire(db,room);D=F.data;
    F.onchange=()=>{D=F.data;render();cfg.onData&&cfg.onData(D);};
    let first=true;
    F.onstatus=s=>{if(s==="ok"){$("olConn").hidden=true;if(first){first=false;if(pending){const p=pending;pending=null;OL.publish(p);}}}else if(s==="denied")showErr("沒有讀寫權限");};
    if(fresh)await F.put("",{meta:{game:cfg.id,teams:fresh.teams||cfg.defaultTeams||2,created:TS},roster:fresh.roster||{}});
    F.start();applyHide();
  }
  const newCode=()=>String(1000+Math.floor(Math.random()*9000));
  OL.F=()=>F;OL.D=()=>D;
  let pending=null;
  OL.publish=async(round)=>{if(!F||!D.meta){pending=round;return null;}const n=(Number(D.cur)||0)+1;
    try{await F.patch("",{["rounds/r"+n]:Object.assign({open:true,t:TS},round),cur:n});}catch(e){showErr(e);}return n;};
  OL.closeRound=async()=>{if(!F||!D.cur)return;cfg.onReveal&&cfg.onReveal();try{await F.patch("rounds/r"+D.cur,{open:false});}catch(e){showErr(e);}};
  OL.setState=(v)=>F?F.put("game",v).catch(()=>{}):null;
  OL.teamCount=()=>(D.meta&&D.meta.teams)||2;
  OL.setTeamCount=k=>{if(!F)return;const R=D.roster||{},up={"meta/teams":k};Object.keys(R).forEach(id=>{if(tOf(R[id])>=k)up["roster/"+id+"/team"]=-1;});F.patch("",up).catch(showErr);};
  OL.refresh=()=>render();
  OL.qr=()=>{if(!db||!room)return settings();qrPop();};
  function render(){
    const meta=D.meta||{},nT=meta.teams||2,roster=D.roster||{},ids=Object.keys(roster);
    const r=D.rounds&&D.rounds["r"+D.cur],ans=(r&&D.answers&&D.answers["r"+D.cur])||{};
    const T=tally(D);
    if(cfg.progress)$("olProg").textContent=cfg.progress(D,T);
    else if(r){const n=Object.keys(ans).filter(id=>roster[id]).length,ok=Object.keys(ans).filter(id=>roster[id]&&ans[id].ok).length;
      $("olProg").textContent=`Round ${D.cur}：已作答 ${n} / ${ids.filter(id=>tOf(roster[id])>=0).length} 人，答對 ${ok} 人`+(r.open?"":"（已結束）");}
    else $("olProg").textContent=ids.length?`已加入 ${ids.length} 人`:"還沒有學生加入：按「📱 學生 QR」";
    if($("olReveal"))$("olReveal").disabled=!(r&&r.open);
    const tc=$("olTC");tc.innerHTML="";tc.parentElement.querySelector(".muted").hidden=!!cfg.fixedTeams;
    if(!cfg.fixedTeams)for(let k=2;k<=Math.min(6,TEAMS.length);k++){const b=document.createElement("button");b.className="ol-btn sm"+(k===nT?" dark":"");b.textContent=k;
      b.onclick=()=>{if(!F)return;const up={"meta/teams":k};ids.forEach(id=>{if(tOf(roster[id])>=k)up["roster/"+id+"/team"]=-1;});F.patch("",up).catch(showErr);};tc.appendChild(b);}
    const waiting=ids.filter(id=>tOf(roster[id])<0).length;
    $("olSeatH").textContent=`學生分隊（${ids.length} 人${waiting?`，${waiting} 人待分隊`:""}）`;
    const seat=$("olSeat");seat.innerHTML=ids.length?"":'<p class="muted">學生掃 QR Code 輸入名字後，會出現在這裡。</p>';
    ids.sort((x,y)=>(tOf(roster[x])<0?0:1)-(tOf(roster[y])<0?0:1)||(roster[x].joined||0)-(roster[y].joined||0)).forEach(id=>{
      const t=tOf(roster[id]),row=document.createElement("div");row.className="ol-sr"+(t<0?" new":"");
      const nm=document.createElement("span");nm.className="nm";nm.textContent=roster[id].name;row.appendChild(nm);
      for(let i=0;i<nT;i++){const b=document.createElement("button");b.className="ol-tb";b.style.setProperty("--c",TEAMS[i].c);b.textContent=lab(i);b.title=TEAMS[i].n;
        b.setAttribute("aria-pressed",t===i);b.onclick=()=>F.put("roster/"+id+"/team",i).catch(showErr);row.appendChild(b);}
      const x=document.createElement("button");x.className="ol-x";x.textContent="✕";x.title="移除";
      x.onclick=()=>{if(confirm(`把「${roster[id].name}」從名單移除？`))F.put("roster/"+id,null).catch(showErr);};row.appendChild(x);seat.appendChild(row);});
    const lb=$("olLb");lb.innerHTML="";
    (cfg.teamBoard?cfg.teamBoard(D,T):T.tRank).forEach((t,i,arr)=>{const d=document.createElement("div");d.className="ol-lbr";d.style.background=t.c;
      d.innerHTML=`<span>${rankOf(arr,t,"pts")}</span><span>${esc(t.n)}<small>${t.members} 人${t.sub?" · "+esc(t.sub):""}</small></span><b>${esc(t.label!=null?t.label:t.pts)}</b>`;lb.appendChild(d);});
    const su=$("olStuL");su.innerHTML="";su.hidden=su.previousElementSibling.hidden=!!cfg.noIndividual;
    T.sRank.forEach(s=>{const d=document.createElement("div");const a=ans[s.id];
      d.innerHTML=`<span>${rankOf(T.sRank,s,"pts")}</span><span><i class="ol-dot" style="background:${teamOf(s.team).c}"></i> ${esc(s.name)}</span><span>${r?(a?(a.ok?"○":"✕"):"…"):""}</span><b>${s.pts}</b>`;su.appendChild(d);});
  }
  function settings(){
    const ov=document.createElement("div");ov.className="ol-ov";
    ov.innerHTML=`<div class="ol-box"><h2>⚙ 連線設定</h2>
      <b>Firebase 資料庫網址（每台電腦設定一次，所有遊戲共用）</b>
      <input type="text" id="olDb" placeholder="https://xxxx-default-rtdb.asia-southeast1.firebasedatabase.app" value="${esc(db||"")}">
      <div class="row"><button class="ol-btn dark" id="olDbSave">儲存並連線</button><span id="olDbMsg"></span></div>
      <b>房間</b><p>目前房號：${esc(room||"—")}。開新房間後名單、分隊會保留，分數重來；學生要重新掃新的 QR Code。</p>
      <div class="row"><button class="ol-btn" id="olNew">開新房間</button><button class="ol-btn" id="olReset">分數歸零（保留房間與分隊）</button></div>
      <div class="row" style="justify-content:flex-end"><button class="ol-btn dark" id="olDone">完成</button></div></div>`;
    document.body.appendChild(ov);const close=()=>ov.remove();$("olDone").onclick=close;ov.onclick=e=>{if(e.target===ov)close();};
    $("olDbSave").onclick=async()=>{const v=normDb($("olDb").value);const m=$("olDbMsg");
      if(!v){m.innerHTML='<span class="ol-err">網址格式不對</span>';return;}m.textContent="測試中…";
      try{const r=await fetch(v+"/rooms/ping.json",{method:"PUT",body:JSON.stringify({t:TS})});if(!r.ok)throw new Error("HTTP "+r.status);await fetch(v+"/rooms/ping.json",{method:"DELETE"});
        db=v;store.set("aq-db",v);m.textContent="✔ 連線成功";if(room)await openRoom(room);else await openRoom(newCode(),{});}
      catch(e){m.innerHTML='<span class="ol-err">連不上（'+esc(e.message)+'）</span>';}};
    $("olNew").onclick=async()=>{if(!db)return;const R=D.roster||{},keep={};Object.keys(R).forEach(id=>keep[id]={name:R[id].name,team:tOf(R[id]),joined:R[id].joined||0});
      try{await openRoom(newCode(),{roster:keep,teams:(D.meta&&D.meta.teams)||2});close();qrPop();cfg.onNewRoom&&cfg.onNewRoom();}catch(e){showErr(e);}};
    $("olReset").onclick=async()=>{if(!F)return;if(!confirm("所有分數歸零，確定嗎？"))return;try{await F.patch("",{answers:null,rounds:null,cur:null,bonus:null,game:null});close();cfg.onNewRoom&&cfg.onNewRoom();}catch(e){showErr(e);}};
  }
  function qrPop(){const url=studentURL(),ov=document.createElement("div");ov.className="ol-ov";
    ov.innerHTML=`<div class="ol-box ol-qr"><h2>學生掃描加入</h2><div>房號</div><div class="code">${esc(room)}</div><div class="q">${qrSvg(url,8)}</div><code></code><p>掃描後輸入自己的名字就能加入，不用登入。老師在「👥 分隊・排行」幫大家分隊。</p><button class="ol-btn dark" id="olQClose">關閉</button></div>`;
    ov.querySelector("code").textContent=url;document.body.appendChild(ov);const close=()=>ov.remove();$("olQClose").onclick=close;ov.onclick=e=>{if(e.target===ov)close();};
    openDr(true);}
  document.addEventListener("keydown",e=>{if(e.key==="Escape")document.querySelectorAll(".ol-ov").forEach(o=>o.remove());});
  if(store.get("ol-drawer")==="1")openDr(true);
  if(db&&room)openRoom(room);else if(db)openRoom(newCode(),{}).catch(showErr);
  render();
}

/* ======================= STUDENT ======================= */
function student(cfg){
  addCSS();document.body.classList.add("ol-stu");
  const room=H.get("room"),db=normDb(H.get("db")),KEY="aq-me-"+room;
  const ov=document.createElement("div");ov.id="olStu";ov.innerHTML='<div class="card"><div class="big">連線中…</div></div>';document.body.appendChild(ov);
  if(!db){ov.querySelector(".card").innerHTML='<div class="big">連結不完整，請重新掃老師的 QR Code。</div>';return;}
  const bar=document.createElement("div");bar.id="olMe";bar.hidden=true;document.body.appendChild(bar);
  let me=store.get(KEY),F=Fire(db,room),D={},started=false;
  OL.me=()=>me;OL.D=()=>D;OL.F=()=>F;
  OL.answer=async(n,val)=>{if(!me||!n)return;const a=D.answers&&D.answers["r"+n];if(a&&a[me])return;try{await F.put("answers/r"+n+"/"+me,Object.assign({t:TS},val));}catch(e){}};
  OL.verdict=(ok,sub)=>{let v=$("olVerdict");if(!v){v=document.createElement("div");v.id="olVerdict";document.body.appendChild(v);}
    v.className=ok===null?"wait":(ok?"ok":"no");v.innerHTML="";v.appendChild(document.createTextNode(ok===null?sub:(ok?"✔ 答對了！":"✘ 答錯了")));
    if(ok!==null){const s=document.createElement("small");s.textContent=sub||"等老師出下一題";v.appendChild(s);}};
  OL.clearVerdict=()=>{const v=$("olVerdict");if(v)v.remove();};
  F.onchange=()=>{D=F.data;render();cfg.onData&&cfg.onData(D);};
  F.onstatus=s=>{if(s==="denied")ov.querySelector(".card").innerHTML='<div class="big">無法連線，請告訴老師。</div>';};
  F.start();
  setTimeout(()=>{if(!D.meta)ov.querySelector(".card").innerHTML=`<div class="big">找不到房間 ${esc(room)}，請重新掃老師的 QR Code。</div>`;},12000);
  function render(){
    if(!D.meta)return;const roster=D.roster||{};
    if(me&&!roster[me]){me=null;store.del(KEY);}
    if(!me)return join();
    const mine=roster[me],t=tOf(mine),tm=teamOf(t);
    const T=tally(D),s=T.st[me],team=T.teams[t];
    bar.hidden=false;
    bar.innerHTML=`<span>${esc(mine.name)} <span class="chip" style="background:${tm.c}">${esc(tm.n)}</span></span><span class="sc">${cfg.myScore?esc(cfg.myScore(D,me,t)):(s?`我 ${s.pts} 分 · 隊伍 ${team?team.pts:0} 分（第 ${team?rankOf(T.tRank,team,"pts"):"-"} 名）`:"")}</span><button class="ol-btn sm" id="olChg">換人</button>`;
    $("olChg").onclick=()=>{me=null;store.del(KEY);OL.clearVerdict();render();};
    if(t<0){ov.hidden=false;ov.querySelector(".card").innerHTML=`<div class="big">嗨，${esc(mine.name)}！👋<br>等老師幫你分隊…</div>`;return;}
    if(!started){started=true;cfg.start&&cfg.start();}
    const r=D.rounds&&D.rounds["r"+D.cur];
    if(cfg.custom){ov.hidden=true;cfg.custom(D,me,t);return;}
    if(!r){ov.hidden=false;ov.querySelector(".card").innerHTML='<div class="big">準備好了！等老師出題 👀</div>';return;}
    ov.hidden=true;
    cfg.round(r,Number(D.cur),D.answers&&D.answers["r"+D.cur]&&D.answers["r"+D.cur][me],t);
  }
  function join(){
    bar.hidden=true;ov.hidden=false;
    const roster=D.roster||{},ids=Object.keys(roster).sort((a,b)=>String(roster[a].name).localeCompare(String(roster[b].name),"zh-Hant"));
    const c=ov.querySelector(".card");
    c.innerHTML=`<div style="font-size:.95rem;color:#6e625a">${esc(document.title)}</div><div class="big">輸入你的名字</div><input id="olNm" maxlength="12" autocomplete="off" placeholder="例如：王小明"><button class="ol-btn dark" id="olJoin" style="font-size:1.2rem;padding:10px 28px">加入遊戲</button><div class="ol-err" id="olJMsg"></div>${ids.length?'<div style="color:#6e625a;font-size:.9rem">之前加入過？點自己的名字回來：</div><div class="again" id="olAgain"></div>':""}`;
    const ag=$("olAgain");if(ag)ids.forEach(id=>{const b=document.createElement("button");b.textContent=roster[id].name;b.onclick=()=>{me=id;store.set(KEY,id);render();};ag.appendChild(b);});
    const go=async()=>{const nm=$("olNm").value.trim().slice(0,12);if(!nm){$("olJMsg").textContent="請先輸入名字";return;}
      const R=D.roster||{},hit=Object.keys(R).find(id=>R[id].name===nm);if(hit){me=hit;store.set(KEY,hit);render();return;}
      const id=newId();$("olJoin").disabled=true;
      try{await F.put("roster/"+id,{name:nm,team:-1,joined:TS});me=id;store.set(KEY,id);render();}catch(e){$("olJMsg").textContent="加入失敗，請再試一次";$("olJoin").disabled=false;}};
    $("olJoin").onclick=go;$("olNm").onkeydown=e=>{if(e.key==="Enter")go();};
  }
}

OL.room=function(peerId){
  const cbs=[];let list=[];
  const api={
    presence(obj){const F=OL.F&&OL.F();if(!F)return Promise.resolve();return F.put("peers/"+(typeof peerId==="function"?peerId():peerId),{p:JSON.stringify(obj),t:TS});},
    onPeers(fn){cbs.push(fn);},
    peers(){return list;},
    _tick(D){const P=D.peers||{};const me=typeof peerId==="function"?peerId():peerId;
      const peers=Object.keys(P).map(k=>{let pr=null;try{pr=JSON.parse(P[k].p);}catch(e){}return {peer:k,presence:pr,updatedAt:P[k].t||0,sameTab:k===me};});list=peers;
      cbs.forEach(f=>{try{f({peers});}catch(e){console.error(e);}});}
  };
  return api;
};
/* ===== adapter for host-judged games whose tablets open a 4-digit code (Guillotine / Siege / Word Quest) ===== */
OL.padGame=function(o){
  // o:{id, teamName(i), colors, getG, show, showPad, openCode(code), onResults(D,res,n), scoreNote, teamBoard}
  OL.setTeams(o.colors.map((c,i)=>({n:o.teamName(i),c})));
  if(OL.isStudent){
    let shown=0,cur=0,sent=0;
    const v=document.getElementById("cpVerdict");
    new MutationObserver(()=>{if(!cur||sent===cur||v.hidden)return;const ok=v.classList.contains("ok"),no=v.classList.contains("no");if(!ok&&!no)return;sent=cur;OL.answer(cur,{ok});}).observe(v,{attributes:true,childList:true});
    OL.run({student:{round(r,n,mine,t){
      if(shown!==n){shown=n;cur=0;OL.clearVerdict();o.showPad();const sel=document.getElementById("cpTeam");sel.value=String(t);sel.disabled=true;
        o.openCode(String(r.code));cur=n;const nx=document.getElementById("cpNext");if(nx)nx.hidden=true;window.scrollTo(0,0);}
      if(mine)sent=n;
      document.querySelectorAll("#cpCard button").forEach(b=>{if(mine||!r.open)b.disabled=true;});
      if(!mine&&!r.open)OL.verdict(null,"這題已經結束，等下一題");else if(r.open||mine)OL.clearVerdict();
    }}});
    return;
  }
  let lastPub=null;
  OL.hostPublish=()=>{const G=o.getG();if(G&&G.q&&G.q.code&&G.q.code!==lastPub){lastPub=G.q.code;OL.publish({code:G.q.code});}};
  OL.run({id:o.id,fixedTeams:true,keepBoards:true,floatTools:true,scoreNote:o.scoreNote,teamBoard:o.teamBoard,
    onData:D=>{const G=o.getG();if(!G||G.over||!G.q)return;const n=Number(D.cur),r=D.rounds&&D.rounds["r"+n];if(!r||Number(r.code)!==G.q.code)return;o.onResults(D,OL.teamResults(D,n),n);},
    progress:(D,T)=>{const G=o.getG();if(!G)return "請先在大螢幕設定隊伍數並開始遊戲";const n=Number(D.cur);if(!n)return "等老師出題";const res=OL.teamResults(D,n);
      return `Round ${n}：${res.first>=0?"最快答對 "+TEAMS[res.first].n+"（"+res.firstName+"）":"還沒有人答對"}；答對的隊：${res.correct.map(i=>i+1).join("、")||"—"}`;}});
};
/* simple multiple-choice card on the student tablet: q={pic,q,zh,opts,ans(null = any answer counts),say} */
let mcqN=0;
OL.mcq=function(n,mine,open,q){
  let box=document.getElementById("olQ");if(!box){box=document.createElement("div");box.id="olQ";document.body.appendChild(box);}
  box.hidden=false;
  if(mcqN!==n){mcqN=n;OL.clearVerdict();
    box.innerHTML=`<div class="qc"><div class="pic"></div><div class="qq"></div><div class="zh"></div><div class="opts"></div>${q.say?'<button class="ol-btn" id="olSay">🔊 再聽一次</button>':""}</div>`;
    const pic=box.querySelector(".pic");if(q.picHTML)pic.innerHTML=q.picHTML;else pic.textContent=q.pic||"";
    box.querySelector(".qq").textContent=q.q||"";box.querySelector(".zh").textContent=q.zh||"";
    const op=box.querySelector(".opts");
    q.opts.forEach(o=>{const b=document.createElement("button");b.textContent=o;b.onclick=()=>{
      const ok=q.ans==null?true:o===q.ans;op.querySelectorAll("button").forEach(x=>{x.disabled=true;if(q.ans!=null&&x.textContent===q.ans)x.classList.add("right");});
      if(!ok)b.classList.add("wrong");else if(q.ans==null)b.classList.add("right");
      OL.answer(n,{ok,c:o});OL.verdict(q.ans==null?true:ok,q.ans==null?"已送出":"");};op.appendChild(b);});
    const sb=document.getElementById("olSay");if(sb)sb.onclick=()=>{try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(q.say);u.lang="en-US";u.rate=.85;speechSynthesis.speak(u);}catch(e){}};
    window.scrollTo(0,0);
  }
  const bs=box.querySelectorAll(".opts button");
  if(mine||!open)bs.forEach(x=>{x.disabled=true;if(q.ans!=null&&x.textContent===q.ans&&!open)x.classList.add("right");if(mine&&x.textContent===mine.c&&!x.classList.contains("right"))x.classList.add(mine.ok?"right":"wrong");});
  if(mine)OL.verdict(q.ans==null?true:!!mine.ok,q.ans==null?"已送出":"");else if(!open)OL.verdict(null,"這題已經結束，等下一題");
};
OL.hideMcq=()=>{const b=document.getElementById("olQ");if(b)b.hidden=true;};
OL.run=function(cfg){if(OL.isStudent)student(cfg.student||{});else teacher(cfg);};

/* ===== adapter for the 4-digit "question-code" games (Showdown / Lab / Review / Battle) ===== */
OL.codeGame=function(o){
  // o: {id, A, encode, K, run, orig, setNewRound, startTablet(bool)}
  const A=o.A;
  if(!OL.isStudent){
    const wrapped=function(...args){
      const g=A.guard&&A.guard();
      if(g){o.orig.apply(null,args);return;}
      const prevKey=A.getKey(),prevRound=A.getRound();let code,tries=0;
      do{code=o.encode(A.getCombo(),Math.floor(Math.random()*o.K));A.setKey("");o.run(code,args);}while(prevKey&&A.getKey()===prevKey&&++tries<8);
      A.setRound(prevRound+1);
      OL.publish&&OL.publish({code,combo:A.getCombo()});
    };
    o.setNewRound(wrapped);
    OL.run({id:o.id});
    wrapped(false);
    return;
  }
  // student
  o.setNewRound(function(){});
  document.body.classList.add("cm-tablet");
  const my=A.teams[0];let shown=0,obs=null,cur=0;
  function watch(){
    document.querySelectorAll(".team").forEach(el=>el.classList.toggle("cm-mine",el.id==="team"+my));
    if(obs)obs.disconnect();const stEl=$("st"+my);if(!stEl)return;
    obs=new MutationObserver(()=>{const t=stEl.textContent||"";if(!cur)return;
      if(t.includes("✔")){OL.answer(cur,{ok:true});OL.verdict(true);}else if(t.includes("✘")){OL.answer(cur,{ok:false});OL.verdict(false);}});
    obs.observe(stEl,{childList:true,characterData:true,subtree:true});
  }
  OL.run({student:{round(r,n,mine){
    if(n!==shown){shown=n;cur=0;OL.clearVerdict();
      A.setCombo(Number(r.combo)||0);A.setKey("");if(A.setTeamsMax)A.setTeamsMax();
      o.run(Number(r.code),[false]);A.setRound&&A.setRound(n);document.body.classList.remove("cm-wait");watch();cur=n;
      window.scrollTo(0,0);}
    document.body.classList.toggle("ol-closed",!r.open||!!mine);
    if(mine)OL.verdict(!!mine.ok);else if(!r.open)OL.verdict(null,"這題已經結束，等下一題");
  }}});
};
})();
