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
const ask=r=>{r.picks=[null,null];r.again=[false,false];r.live=false;r.p.forEach((id,you)=>io.to(id).emit('pick',{you,mode:r.mode,players:r.p.map(x=>({name:users.get(x).name,avatar:users.get(x).avatar}))}));};
const pair=(a,b,mode)=>{const A=users.get(a),B=users.get(b);if(!A||!B||A.room||B.room||a===b)return false;leave(a);leave(b);const r={p:[a,b],mode};A.room=B.room=r;ask(r);list();return true;};
const unqueue=id=>{waiting=waiting.filter(w=>w.id!==id);};
function leave(id){unqueue(id);for(const [c,h] of codes)if(h.id===id)codes.delete(c);
 const u=users.get(id),r=u&&u.room;if(!r)return;if(r.mode==='rank'){if(!r.ended){r.ended=true;r.p.forEach((x,i)=>{if(x!==id)io.to(x).emit('over',{winner:i,score:r.score});});}r.p.forEach(x=>{const o=users.get(x);if(o)o.room=null;});return list();}for(const x of r.p){const o=users.get(x);if(o)o.room=null;if(x!==id)io.to(x).emit('left');}list();}
const next=(r,keep,hp)=>{r.live=true;to(r,'round',{fighters:[r.picks[0][r.i[0]],r.picks[1][r.i[1]]],keep,hp,score:r.score});};
io.on('connection',s=>{
 const id=s.id,me=()=>users.get(id);
 const on=(e,f)=>s.on(e,d=>{if(e==='hello'||me())f(d||{});});
 on('hello',d=>{users.set(id,{room:null,...me(),name:str(d.name,'Jugador'),avatar:str(d.avatar,'Goku'),points:Math.max(0,+d.points||0),title:String(d.title||'').slice(0,30)});
  const u=me();if(d.pid){board.set(String(d.pid).slice(0,20),{name:u.name,avatar:u.avatar,title:u.title,points:u.points});}list();});
 on('top',()=>s.emit('top',[...board.values()].sort((a,b)=>b.points-a.points).slice(0,50)));
 on('unqueue',()=>unqueue(id));
 on('rank',d=>{leave(id);const w={id,hero:str(d.hero,'Goku'),ban:str(d.ban,''),rank:+d.rank||0};
  const o=waiting.find(o=>o.id!==id&&o.rank===w.rank&&o.hero!==w.ban&&w.hero!==o.ban&&users.get(o.id)&&!users.get(o.id).room);
  if(!o)return waiting.push(w);unqueue(o.id);const r={p:[o.id,id],mode:'rank',need:w.rank>=9?2:1,picks:[[o.hero],[w.hero]],i:[0,0],score:[0,0]};
  r.p.forEach((x,you)=>{users.get(x).room=r;io.to(x).emit('ranked',{you,players:r.p.map(y=>({name:users.get(y).name,avatar:users.get(y).avatar}))});});next(r,null,0);list();});
 on('leave',()=>leave(id));
 on('create',d=>{leave(id);const c=Math.random().toString(36).slice(2,8).toUpperCase().padEnd(6,'X');codes.set(c,{id,mode:d.mode==='2v2'?'2v2':'1v1'});s.emit('code',c);});
 on('join',d=>{const h=codes.get(d.code);if(!h||h.id===id)return s.emit('err','Esa sala no existe.');if(h.mode==='2v2'&&!d.two)return s.emit('err','Necesitas al menos 2 personajes.');if(!pair(h.id,id,h.mode))s.emit('err','No se pudo entrar.');});
 on('invite',d=>{const t=users.get(d.to);if(!t||t.room)return;me().invited={to:d.to,mode:d.mode==='2v2'?'2v2':'1v1'};io.to(d.to).emit('invited',{from:id,name:me().name,mode:me().invited.mode});});
 on('accept',d=>{const h=users.get(d.from);if(!h||!h.invited||h.invited.to!==id||!pair(d.from,id,h.invited.mode))s.emit('err','El reto ya no está disponible.');});
 on('picks',d=>{const r=me().room;if(!r||r.live)return;const i=r.p.indexOf(id),n=r.mode==='2v2'?2:1,l=Array.isArray(d.list)?d.list.slice(0,n).map(x=>str(x,'Goku')):[];
  if(l.length!==n||new Set(l).size!==n)return;r.picks[i]=l;if(r.picks[0]&&r.picks[1]){r.i=[0,0];r.score=[0,0];next(r,null,0);}});
 on('state',d=>{const r=me().room;if(r&&r.live&&r.p[0]===id)io.to(r.p[1]).volatile.emit('state',d);});
 on('round-over',d=>{const r=me().room;if(!r||!r.live||r.p[0]!==id)return;r.live=false;const lose=d.loser===0?0:1,win=1-lose;let end=true,keep=null;
  if(r.mode==='2v2'&&r.i[lose]<1){r.i[lose]++;keep=win;end=false;}
  if(r.mode==='rank'){r.score[win]++;end=r.score[win]>=r.need;r.ended=end;}
  if(end){to(r,'over',{winner:win,score:r.score});if(r.mode==='rank')r.p.forEach(x=>{const o=users.get(x);if(o)o.room=null;});return;}
  setTimeout(()=>{if(users.get(r.p[0])?.room===r)next(r,keep,+d.hp||1);},1500);});
 on('rematch',()=>{const r=me().room;if(!r||r.live)return;r.again[r.p.indexOf(id)]=true;if(r.again[0]&&r.again[1])ask(r);});
 s.on('disconnect',()=>{leave(id);users.delete(id);list();});
});
server.listen(process.env.PORT||3000,()=>console.log('Juego online listo'));
