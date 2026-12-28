// Lists the winning moves of a small position. node tools/pos.js N red,cells blue,cells sideToMove
const E=require('../engine.js')();const [,,n,R,B,me]=process.argv,N=+n,g=E.geom(N),b=new Int8Array(N*N),id=s=>(+s.slice(1)-1)*N+s.charCodeAt(0)-97;
R.split(',').filter(Boolean).forEach(s=>b[id(s)]=1);B.split(',').filter(Boolean).forEach(s=>b[id(s)]=2);
const w=[],u=[],tt=new Map();let left=[];
for(const [ms,depth] of [[0,0],[150,2],[700,8]]){const L=ms?left:[...b.keys()].filter(i=>!b[i]);left=[];for(const i of L){b[i]=+me;const v=ms?E.solve(g,b,3-me,{end:Date.now()+ms,ms:50,tt},depth):E.status(g,b,3-me,150).proven;b[i]=0;if(v===-1)w.push(i);else if(!v)left.push(i)}}
u.push(...left.map(i=>E.name(i,N)));w.sort((x,y)=>x-y).forEach((x,i)=>w[i]=E.name(x,N));
const D=[];for(let i=0;i<N*N;i++)if(!b[i]&&E.isDead(g,b,i))D.push(E.name(i,N));
for(let r=0;r<N;r++)console.log(' '.repeat(r)+Array.from(b.slice(r*N,r*N+N)).map(x=>'.RB'[x]).join(' '));
console.log('N',N,'to move',me,'wins:',w.join(' ')||'none','unknown:',u.join(' '),'dead:',D.join(' '))
