const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib'),{Server}=require('socket.io');
const page=fs.readFileSync(path.join(__dirname,'index.html.gz'));
const server=http.createServer((req,res)=>{const url=req.url.split('?')[0];
 if(url!=='/'&&url!=='/index.html'){res.writeHead(404);return res.end();}
 const gz=/gzip/.test(req.headers['accept-encoding']||'');
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache',...(gz?{'Content-Encoding':'gzip'}:{})});
 res.end(gz?page:zlib.gunzipSync(page));});
const io=new Server(server,{maxHttpBufferSize:2e6});
const users=new Map(),codes=new Map();let waiting=[];const board=new Map();
const str=(v,d)=>String(v||d).slice(0,14);
const list=()=>io.emit('players',[...users].map(([id,u])=>({id,name:u.name,avatar:u.avatar,points:u.points,busy:!!u.room})));
const to=(r,e,d)=>r.p.forEach(id=>io.to(id).emit(e,d));
// Tiempos en segundos
const BAN_SECONDS=15, PICK_SECONDS=15;
const ALL=['Goku','Luffy','Gojo','Hanami','Naruto','Yuji','Sukuna','Mahoraga','Naoya','Mahito'];
const size=r=>r.mode==='2v2'?2:1;
const stop=r=>{clearTimeout(r.timer);r.timer=null;};
// Si el bloqueo te deja sin personajes suficientes, se habilitan los tuyos
const allowed=(r,i)=>{const l=r.owned[i].filter(n=>!r.banned.includes(n));for(const n of r.owned[i]){if(l.length>=size(r))break;if(!l.includes(n))l.push(n);}return l;};
const names=r=>r.p.map(x=>({name:users.get(x).name,avatar:users.get(x).avatar,fx:users.get(x).fx}));
const ask=r=>{stop(r);Object.assign(r,{phase:'ban',live:false,again:[false,false],bans:[undefined,undefined],owned:[['Goku'],['Goku']],prev:[[],[]],score:[0,0],banned:[]});
 r.p.forEach((id,you)=>io.to(id).emit('ban',{you,mode:r.mode,players:names(r),secs:BAN_SECONDS}));
 r.timer=setTimeout(()=>choose(r),BAN_SECONDS*1000+1500);};
const choose=r=>{stop(r);if(r.phase==='ban')r.banned=[...new Set(r.bans.filter(Boolean))];r.phase='pick';r.live=false;r.picks=[null,null];
 r.p.forEach((id,you)=>io.to(id).emit('pick',{you,mode:r.mode,players:names(r),banned:r.banned,allowed:allowed(r,you),prev:r.prev[you],score:r.score,need:r.need,secs:PICK_SECONDS}));
 r.timer=setTimeout(()=>{for(const i of [0,1])if(!r.picks[i])r.picks[i]=[...new Set([...r.prev[i],...allowed(r,i)])].filter(n=>allowed(r,i).includes(n)).slice(0,size(r));start(r);},PICK_SECONDS*1000+1500);};
const start=r=>{stop(r);r.phase='fight';r.prev=r.picks.map(p=>[...p]);r.i=[0,0];next(r,null,0);};
const pair=(a,b,mode)=>{const A=users.get(a),B=users.get(b);if(!A||!B||A.room||B.room||a===b)return false;leave(a);leave(b);const r={p:[a,b],mode,need:2};A.room=B.room=r;ask(r);list();return true;};
const unqueue=id=>{waiting=waiting.filter(w=>w.id!==id);};
function leave(id){unqueue(id);for(const [c,h] of codes)if(h.id===id)codes.delete(c);
 const u=users.get(id),r=u&&u.room;if(!r)return;stop(r);if(r.mode==='rank'){if(!r.ended){r.ended=true;r.p.forEach((x,i)=>{if(x!==id)io.to(x).emit('over',{winner:i,score:r.score});});}r.p.forEach(x=>{const o=users.get(x);if(o)o.room=null;});return list();}for(const x of r.p){const o=users.get(x);if(o)o.room=null;if(x!==id)io.to(x).emit('left');}list();}
const next=(r,keep,hp)=>{r.live=true;to(r,'round',{fighters:[r.picks[0][r.i[0]],r.picks[1][r.i[1]]],keep,hp,score:r.score});};
io.on('connection',s=>{
 const id=s.id,me=()=>users.get(id);
 const on=(e,f)=>s.on(e,d=>{if(e==='hello'||me())f(d||{});});
 on('hello',d=>{users.set(id,{room:null,...me(),name:str(d.name,'Jugador'),avatar:str(d.avatar,'Goku'),points:Math.max(0,+d.points||0),fx:String(d.fx||'').slice(0,10),title:String(d.title||'').slice(0,30)});
  const u=me();if(d.pid){board.set(String(d.pid).slice(0,20),{name:u.name,avatar:u.avatar,title:u.title,points:u.points,fx:u.fx});}list();});
 on('top',()=>s.emit('top',[...board.values()].sort((a,b)=>b.points-a.points).slice(0,50)));
 on('unqueue',()=>unqueue(id));
 on('rank',d=>{leave(id);const w={id,hero:str(d.hero,'Goku'),ban:str(d.ban,''),rank:+d.rank||0};
  const o=waiting.find(o=>o.id!==id&&o.rank===w.rank&&users.get(o.id)&&!users.get(o.id).room);
  if(!o)return waiting.push(w);unqueue(o.id);const r={p:[o.id,id],mode:'rank',need:w.rank>=9?2:1,score:[0,0]};
  r.p.forEach((x,you)=>{users.get(x).room=r;io.to(x).emit('ranked',{you,players:names(r)});});if(w.rank>=6)ask(r);else{r.picks=[[o.hero],[w.hero]];start(r);}list();});
 on('leave',()=>leave(id));
 on('create',d=>{leave(id);const c=Math.random().toString(36).slice(2,8).toUpperCase().padEnd(6,'X');codes.set(c,{id,mode:d.mode==='2v2'?'2v2':'1v1'});s.emit('code',c);});
 on('join',d=>{const h=codes.get(d.code);if(!h||h.id===id)return s.emit('err','Esa sala no existe.');if(h.mode==='2v2'&&!d.two)return s.emit('err','Necesitas al menos 2 personajes.');if(!pair(h.id,id,h.mode))s.emit('err','No se pudo entrar.');});
 on('invite',d=>{const t=users.get(d.to);if(!t||t.room)return;me().invited={to:d.to,mode:d.mode==='2v2'?'2v2':'1v1'};io.to(d.to).emit('invited',{from:id,name:me().name,mode:me().invited.mode});});
 on('accept',d=>{const h=users.get(d.from);if(!h||!h.invited||h.invited.to!==id||!pair(d.from,id,h.invited.mode))s.emit('err','El reto ya no está disponible.');});
 on('ban',d=>{const r=me().room;if(!r||r.phase!=='ban')return;const i=r.p.indexOf(id);if(r.bans[i]!==undefined)return;
  r.bans[i]=ALL.includes(d.name)?d.name:null;const own=Array.isArray(d.owned)?ALL.filter(n=>d.owned.includes(n)):[];if(own.length)r.owned[i]=own;
  if(r.bans[0]!==undefined&&r.bans[1]!==undefined)choose(r);});
 on('picks',d=>{const r=me().room;if(!r||r.phase!=='pick')return;const i=r.p.indexOf(id),n=size(r),ok=allowed(r,i),l=Array.isArray(d.list)?d.list.slice(0,n):[];
  if(l.length!==n||new Set(l).size!==n||!l.every(x=>ok.includes(x)))return;r.picks[i]=l;if(r.picks[0]&&r.picks[1])start(r);});
 on('state',d=>{const r=me().room;if(r&&r.live&&r.p[0]===id)io.to(r.p[1]).volatile.emit('state',d);});
 on('round-over',d=>{const r=me().room;if(!r||!r.live||r.p[0]!==id)return;r.live=false;const lose=d.loser===0?0:1,win=1-lose;let end=true,keep=null;
  if(r.mode==='2v2'&&r.i[lose]<1){r.i[lose]++;keep=win;end=false;}
  let nueva=false;
  if(end){r.score[win]++;end=r.score[win]>=r.need;nueva=!end;r.ended=end;}
  if(end){r.phase='end';to(r,'over',{winner:win,score:r.score});if(r.mode==='rank')r.p.forEach(x=>{const o=users.get(x);if(o)o.room=null;});return;}
  setTimeout(()=>{if(users.get(r.p[0])?.room===r)if(nueva)choose(r);else next(r,keep,+d.hp||1);},1500);});
 on('rematch',()=>{const r=me().room;if(!r||r.phase!=='end')return;r.again[r.p.indexOf(id)]=true;if(r.again[0]&&r.again[1])ask(r);});
 s.on('disconnect',()=>{leave(id);users.delete(id);list();});
});
server.listen(process.env.PORT||3000,()=>console.log('Juego online listo'));
