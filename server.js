const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib'),{Server}=require('socket.io');
const page=fs.readFileSync(path.join(__dirname,'index.html.gz'));
const server=http.createServer((req,res)=>{
 const url=req.url.split('?')[0];
 if(url!=='/'&&url!=='/index.html'){res.writeHead(404);return res.end();}
 const gz=/gzip/.test(req.headers['accept-encoding']||'');
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache',...(gz?{'Content-Encoding':'gzip'}:{})});
 res.end(gz?page:zlib.gunzipSync(page));
});
const io=new Server(server,{maxHttpBufferSize:2e6});
const rooms=new Map();
const letters='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode=()=>{let c;do{c=Array.from({length:6},()=>letters[Math.random()*letters.length|0]).join('');}while(rooms.has(c));return c;};
const fighter=c=>String(c||'Goku').slice(0,20);
io.on('connection',s=>{
 const leave=()=>{const r=rooms.get(s.data.code);if(!r)return;s.leave(s.data.code);
  io.to(s.data.code).emit('match-ended');
  if(r.host===s.id){io.to(s.data.code).emit('room-error',{message:'El anfitrión salió de la sala.'});rooms.delete(s.data.code);}
  else{r.guest=null;io.to(s.data.code).emit('room-update',{count:1});}
  s.data.code=null;};
 s.on('create-room',d=>{leave();const code=newCode();rooms.set(code,{host:s.id,guest:null,fighters:[fighter(d&&d.character)]});s.data.code=code;s.join(code);s.emit('room-created',{code});});
 s.on('join-room',d=>{const code=String(d&&d.code||'').toUpperCase(),r=rooms.get(code);
  if(!r)return s.emit('room-error',{message:'Esa sala no existe.'});
  if(r.guest||r.host===s.id)return s.emit('room-error',{message:'La sala está llena.'});
  leave();r.guest=s.id;r.fighters[1]=fighter(d.character);s.data.code=code;s.join(code);s.emit('room-joined',{code});io.to(code).emit('room-update',{count:2});});
 s.on('start-match',()=>{const r=rooms.get(s.data.code);if(r&&r.host===s.id&&r.guest)io.to(s.data.code).emit('match-start',{fighters:r.fighters});});
 s.on('battle-state',d=>{const r=rooms.get(s.data.code);if(r&&r.host===s.id&&d)s.to(s.data.code).volatile.emit('battle-state',d.state);});
 s.on('disconnect',leave);
});
server.listen(process.env.PORT||3000,()=>console.log('Juego online listo'));
