// Phish Market LAN server. Zero dependencies: just Node 16+ (`node server.js`).
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const PORT=process.env.PORT||3000, ROUNDS=3, START=50, MAXP=16;
const PRODUCTS=[['Donut Floatie','Bagel Floatie'],['Soup-Cooling Spoon','Soup-Heating Spoon'],['Pizza Sleeping Bag','Pizza Blanket'],['Inflatable Pants','Inflatable Shorts'],['Ear-Shaped Headphones','Ear-Shaped Earmuffs'],['Personal Shade Cloud','Personal Thunderstorm'],['Anti-Gravity Hover Backpack','Anti-Gravity Hover Suitcase'],['Banana Protector Case','Fresh Banana Peel'],['Toe Hats','Finger Hats'],['Glow-in-the-Dark Socks','Glow-in-the-Dark Sandals'],['Umbrella Hat','Umbrella Socks'],['Self-Stirring Mug','Self-Spilling Mug'],['Pocket Fan Necklace','Pocket Heater Necklace'],['Shoelace Flashlights','Shoelace Candles'],['Pancake Flipping Gloves','Pancake Melting Gloves'],['Backpack Pillow','Backpack Brick']];
const rint=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=rint(0,i);[a[i],a[j]]=[a[j],a[i]]}return a};
const rooms={}, byId={};
const send=(p,t,d={})=>{ if(p.res) p.res.write('data:'+JSON.stringify({t,...d})+'\n\n'); };
const bc=(r,t,d)=>r.players.forEach(p=>send(p,t,d));
const act=r=>r.players.filter(p=>!p.gone);
const stats=r=>({p:r.players.filter(p=>p.ad||!r.started).map(p=>({id:p.id,coins:p.coins,st:p.st,sales:(p.ad&&p.ad.sales)||0,flags:(p.ad&&p.ad.flags)||0,ad:p.ad&&p.ad.d!=null?{real:p.ad.real,name:p.ad.name,surface:p.ad.surface,bad:p.ad.bad,seed:p.ad.seed,d:p.ad.d,cap:p.ad.cap,price:p.ad.price}:null}))});
const lobby=r=>bc(r,'lobby',{host:r.host,rounds:r.rounds,players:r.players.map(p=>({id:p.id,name:p.name,av:p.av}))});

function look(real){ if(real) return {surface:Math.random()<.35?'imperfect':'polished',bad:[]}; return {surface:'scam',bad:shuffle(['user','link','comments']).slice(0,rint(1,2))}; }
function startRound(r){
  const ps=act(r), n=ps.length, prods=shuffle(PRODUCTS.map((_,i)=>i));
  const reals=shuffle([true,false].concat(Array.from({length:n-2},()=>Math.random()<.5)));
  r.phase='ad'; r.shopAds=[];
  ps.forEach((p,i)=>{ const P=PRODUCTS[prods[i]], real=reals[i];
    p.ad={real,name:real?P[0]:(Math.random()<.6?P[1]:P[0]),...look(real),seed:rint(1,1e9),d:null,cap:0,price:15,sales:0,flags:0};
    p.sent=false;p.done=false;p.ready=false;p.chosen=new Set();
    send(p,'round',{round:r.round,name:p.ad.name,real,surface:p.ad.surface,bad:p.ad.bad,seed:p.ad.seed}); });
}
const need=(r,p)=>r.shopAds.filter(a=>a.id!==p.id).length;
function check(r){
  const ps=act(r); if(!ps.length) return;
  if(r.phase==='ad'){
    bc(r,'prog',{n:ps.filter(p=>p.sent).length,total:ps.length});
    if(ps.every(p=>p.sent)){ r.phase='shop';
      r.shopAds=ps.map(p=>({id:p.id,name:p.ad.name,surface:p.ad.surface,bad:p.ad.bad,seed:p.ad.seed,d:p.ad.d,cap:p.ad.cap,price:p.ad.price}));
      ps.forEach(p=>send(p,'shop',{ads:r.shopAds.filter(a=>a.id!==p.id)})); check(r); }
  } else if(r.phase==='shop'){
    bc(r,'prog',{n:ps.filter(p=>p.done).length,total:ps.length});
    if(ps.every(p=>p.done)){ r.phase='end'; ps.forEach(p=>p.ready=false); bc(r,'roundend',stats(r)); }
  } else if(r.phase==='end'){
    bc(r,'prog',{n:ps.filter(p=>p.ready).length,total:ps.length});
    if(ps.every(p=>p.ready)){ if(++r.round<r.rounds) startRound(r); else finish(r); }
  }
}
function finish(r){ r.phase='over'; bc(r,'final',stats(r)); }
function leave(p){
  const r=p.room; if(!r||!byId[p.id]) return; delete byId[p.id]; p.res=null;
  if(r.phase==='lobby') r.players=r.players.filter(x=>x!==p); else p.gone=true;
  const ps=act(r); if(!ps.length){ delete rooms[r.code]; return; }
  if(r.host===p.id) r.host=ps[0].id;
  if(r.phase==='lobby') lobby(r); else if(r.phase!=='over'){ if(ps.length<2) finish(r); else check(r); }
}
function join(b){
  let r; const code=String(b.code||'').toUpperCase();
  if(code){ r=rooms[code]; if(!r) return {err:'Room not found'}; if(r.phase!=='lobby') return {err:'That game already started'}; if(r.players.length>=MAXP) return {err:'Room is full'}; }
  else { let c; do c=Array.from({length:4},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ'[rint(0,23)]).join(''); while(rooms[c]);
    r=rooms[c]={code:c,players:[],phase:'lobby',round:0,rounds:b.fmt==='quick'?1:ROUNDS}; }
  const p={id:Math.random().toString(36).slice(2)+Date.now().toString(36),name:String(b.name||'Player').slice(0,14),av:String(b.av||'').slice(0,30),coins:START,st:{caught:0,phished:0,good:0,oops:0},room:r};
  r.players.push(p); if(!r.host) r.host=p.id; byId[p.id]=p; return {pid:p.id,code:r.code};
}
function action(b){
  const p=byId[b.pid]; if(!p) return {err:'Not in a room'}; const r=p.room;
  switch(b.a){
    case 'start': if(r.host!==p.id||r.phase!=='lobby'||r.players.length<2) return {err:'Cannot start'};
      r.started=true; r.round=0; r.players.forEach(q=>Object.assign(q,{coins:START,st:{caught:0,phished:0,good:0,oops:0}}));
      bc(r,'start',{players:r.players.map(q=>({id:q.id,name:q.name,av:q.av}))}); startRound(r); return {ok:1};
    case 'ad': if(r.phase!=='ad'||p.sent) return {err:'Too late'};
      p.ad.d=String(b.d||''); p.ad.cap=Math.max(0,Math.min(5,b.cap|0)); p.ad.price=[5,15,30].includes(b.price)?b.price:15; p.sent=true; check(r); return {ok:1};
    case 'choose': { const t=byId[b.seller], ch=b.ch; if(r.phase!=='shop'||!t||t===p||!t.ad||p.chosen.has(t.id)||!['buy','skip','flag'].includes(ch)) return {err:'Bad choice'};
      p.chosen.add(t.id); const a=t.ad; let d=0;
      if(ch==='buy'){ t.coins+=a.price; a.sales++; if(a.real){d=5;p.st.good++;} else {d=-a.price;p.st.phished++;} }
      else if(ch==='flag'){ a.flags++; if(a.real){d=-5;p.st.oops++;} else {d=10;p.st.caught++;t.coins-=10;} }
      p.coins+=d; check(r); return {d,real:a.real,coins:p.coins,st:p.st}; }
    case 'shopdone': if(r.phase!=='shop'||p.chosen.size<need(r,p)) return {err:'Not yet'}; p.done=true; check(r); return {ok:1};
    case 'ready': if(r.phase!=='end') return {err:'Not now'}; p.ready=true; check(r); return {ok:1};
  }
  return {err:'Unknown action'};
}

const INDEX=[path.join(__dirname,'public','index.html'),path.join(__dirname,'index.html')].find(f=>fs.existsSync(f));
if(!INDEX){ console.error('\n❌ Could not find index.html. Put it next to server.js (or in a "public" folder beside it).\n'); process.exit(1); }
console.log('Serving game page from: '+INDEX);
http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x');
  if(req.method==='GET'&&u.pathname==='/api/stream'){
    const p=byId[u.searchParams.get('pid')]; if(!p){res.writeHead(404);return res.end();}
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});
    p.res=res; res.write(':ok\n\n'); const hb=setInterval(()=>res.write(':hb\n\n'),15000);
    req.on('close',()=>{clearInterval(hb);leave(p);}); lobby(p.room); return;
  }
  if(req.method==='POST'&&(u.pathname==='/api/join'||u.pathname==='/api/act')){
    let body=''; req.on('data',c=>{body+=c;if(body.length>5e6)req.destroy();});
    req.on('end',()=>{ let b={}; try{b=JSON.parse(body)}catch(e){}
      const out=u.pathname==='/api/join'?join(b):action(b);
      res.writeHead(200,{'Content-Type':'application/json'}); res.end(JSON.stringify(out)); }); return;
  }
  if(req.method==='GET'&&(u.pathname==='/'||u.pathname==='/index.html')){
    fs.readFile(INDEX,(e,buf)=>{ if(e){res.writeHead(500);return res.end('Cannot read index.html');} res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}); res.end(buf); }); return;
  }
  res.writeHead(404); res.end('Not found');
}).listen(PORT,'0.0.0.0',()=>{
  console.log('\n🎣 Phish Market is running! Players on your Wi-Fi/LAN can open:');
  for(const l of Object.values(os.networkInterfaces())) for(const i of l) if(i.family==='IPv4'&&!i.internal) console.log('   http://'+i.address+':'+PORT);
  console.log('   (this computer: http://localhost:'+PORT+')\n');
});
