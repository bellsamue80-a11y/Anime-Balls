const http=require('http'),fs=require('fs'),path=require('path'),{Server}=require('socket.io');
const GAME=path.join(__dirname,'index_html.gz');
const web=http.createServer((req,res)=>{const url=req.url.split('?')[0];
 if(url!=='/'&&url!=='/index.html'){res.writeHead(404);return res.end();}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Encoding':'gzip','Cache-Control':'no-cache'});
 fs.createReadStream(GAME).pipe(res);});
const io=new Server(web,{maxHttpBufferSize:4e6});
const queue=[],codes=new Map(),top=new Map();
const txt=(v,n)=>String(v??'').slice(0,n);
const pub=s=>s.data.p;
const list=()=>[...io.sockets.sockets.values()].filter(pub).map(s=>({id:s.id,name:pub(s).name,avatar:pub(s).avatar,points:pub(s).points,busy:!!s.data.room,off:false}));
const refresh=()=>io.emit('players',list());
function drop(s){ // sale de colas, salas e invitaciones
 const q=queue.indexOf(s);if(q>=0)queue.splice(q,1);
 codes.delete(s.data.code);s.data.code=null;s.data.invite=null;
 const r=s.data.room;if(!r)return;clearTimeout(r.timer);
 for(const o of r.s){o.data.room=null;if(o!==s)o.emit('left');}
}
function makeRoom(a,b,mode){drop(a);drop(b);const r={s:[a,b],mode};a.data.room=b.data.room=r;refresh();return r;}
const info=r=>r.s.map(pub);
const later=(r,ms,fn)=>{clearTimeout(r.timer);r.timer=setTimeout(fn,ms);};
function ban(r){r.phase='ban';r.score=[0,0];r.bans=[null,null];r.prev=[[],[]];r.again=[];
 r.s.forEach((s,i)=>s.emit('ban',{you:i,mode:r.mode,players:info(r),secs:20}));
 later(r,25000,()=>pick(r));}
function pick(r){r.phase='pick';r.picks=[null,null];const banned=r.bans.map(b=>b&&b.name).filter(Boolean);
 r.allowed=r.bans.map(b=>{const a=((b&&b.owned)||['Goku']).filter(n=>!banned.includes(n));return a.length?a:['Goku'];});
 r.s.forEach((s,i)=>s.emit('pick',{you:i,mode:r.mode,players:info(r),secs:20,allowed:r.allowed[i],banned,score:r.score,need:r.mode==='2v2'?1:2,prev:r.prev[i]}));
 later(r,25000,()=>begin(r));}
function begin(r){const n=r.mode==='2v2'?2:1;
 r.prev=r.allowed.map((a,i)=>{const sel=(r.picks[i]||[]).filter(x=>a.includes(x)).slice(0,n);while(sel.length<n)sel.push(a[sel.length%a.length]);return sel;});
 r.index=[0,0];round(r,null,0);}
function round(r,keep,hp){r.phase='fight';clearTimeout(r.timer);
 const fighters=r.prev.map((p,i)=>p[r.index[i]]);
 r.s.forEach(s=>s.emit('round',{fighters,score:r.score,keep,hp}));}
function finish(r,winner){r.phase='over';r.s.forEach(s=>s.emit('over',{winner,score:r.score}));
 if(r.mode==='rank'){for(const s of r.s)s.data.room=null;refresh();}}
io.on('connection',s=>{
 s.on('hello',d=>{if(!d)return;const p={name:txt(d.name,14)||'Jugador',avatar:txt(d.avatar,40),points:Math.max(0,+d.points||0),title:txt(d.title,40),fx:txt(d.fx,40)};
  s.data.p=p;top.set(txt(d.pid,60)||s.id,p);refresh();});
 s.on('create',d=>{if(!pub(s))return;drop(s);let c;do c=Math.random().toString(36).slice(2,7).toUpperCase();while(codes.has(c));
  codes.set(c,{s,mode:d&&d.mode==='2v2'?'2v2':'1v1'});s.data.code=c;s.emit('code',c);});
 s.on('join',d=>{const h=d&&codes.get(d.code);if(!pub(s))return;
  if(!h||h.s===s)return s.emit('err','Código no encontrado.');
  if(h.mode==='2v2'&&!d.two)return s.emit('err','Necesitas 2 personajes para 2 contra 2.');
  ban(makeRoom(h.s,s,h.mode));});
 s.on('invite',d=>{const o=d&&io.sockets.sockets.get(d.to);if(!o||o===s||!pub(s)||o.data.room)return;
  s.data.invite={to:o.id,mode:d.mode==='2v2'?'2v2':'1v1'};o.emit('invited',{from:s.id,name:pub(s).name,mode:s.data.invite.mode});});
 s.on('accept',d=>{const o=d&&io.sockets.sockets.get(d.from),v=o&&o.data.invite;
  if(!v||v.to!==s.id||o.data.room||!pub(s))return s.emit('err','La invitación ya no está disponible.');ban(makeRoom(o,s,v.mode));});
 s.on('rank',d=>{if(!pub(s)||!d)return;drop(s);s.data.hero=txt(d.hero,20)||'Goku';
  const o=queue.shift();if(!o){queue.push(s);return;}
  const r=makeRoom(o,s,'rank');r.score=[0,0];r.prev=[[o.data.hero],[s.data.hero]];r.index=[0,0];
  r.s.forEach((x,i)=>x.emit('ranked',{you:i,players:info(r)}));later(r,2500,()=>round(r,null,0));});
 s.on('unqueue',()=>{const q=queue.indexOf(s);if(q>=0)queue.splice(q,1);});
 const side=()=>{const r=s.data.room;return r?[r,r.s.indexOf(s)]:[null,-1];};
 s.on('ban',d=>{const[r,i]=side();if(!r||r.phase!=='ban'||!d)return;
  r.bans[i]={name:d.name,owned:Array.isArray(d.owned)?d.owned.slice(0,20):['Goku']};if(r.bans[0]&&r.bans[1])pick(r);});
 s.on('picks',d=>{const[r,i]=side();if(!r||r.phase!=='pick'||!d||!Array.isArray(d.list))return;
  r.picks[i]=d.list.slice(0,2);if(r.picks[0]&&r.picks[1])begin(r);});
 s.on('aim',d=>{const[r,i]=side();if(r)r.s[1-i].emit('aim',d);});
 s.on('state',d=>{const[r,i]=side();if(r&&i===0)r.s[1].volatile.emit('state',d);});
 s.on('round-over',d=>{const[r,i]=side();if(!r||i!==0||r.phase!=='fight'||!d)return;
  const loser=d.loser?1:0,w=1-loser;r.phase='wait';r.score[w]++;
  if(r.mode==='rank')return finish(r,w);
  if(r.mode==='2v2'){if(++r.index[loser]>=2)return finish(r,w);return later(r,2500,()=>round(r,w,+d.hp||1));}
  if(r.score[w]>=2)return finish(r,w);later(r,2500,()=>pick(r));});
 s.on('rematch',()=>{const[r,i]=side();if(!r||r.phase!=='over')return;r.again[i]=true;if(r.again[0]&&r.again[1])ban(r);});
 s.on('top',()=>s.emit('top',[...top.values()].sort((a,b)=>b.points-a.points).slice(0,50)));
 s.on('leave',()=>{drop(s);refresh();});
 s.on('disconnect',()=>{drop(s);refresh();});
});
const PORT=process.env.PORT||3000;web.listen(PORT,()=>console.log('Anime Balls en puerto '+PORT));
