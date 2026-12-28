// Verifies every lesson claim that can be proven.
const E=require('../engine.js')(),L=require('../lessons.js');let bad=0;
const ids=(s,N)=>(s||'').split(',').filter(Boolean).map(x=>{const i=(+x.slice(1)-1)*N+x.charCodeAt(0)-97;if(!(i>=0&&i<N*N))throw x;return i});
for(const l of L)l.steps.forEach((s,k)=>{const g=E.geom(s.N),b=new Int8Array(s.N*s.N);const R=ids(s.r,s.N),B=ids(s.b,s.N);R.forEach(i=>b[i]=1);B.forEach(i=>{if(b[i])throw l.id+k+' overlap';b[i]=2});ids(s.hi,s.N);
 const T=s.task;if(!T)return;let msg='ok';
 if(T.tap){for(const i of ids(T.tap,s.N)){if(b[i])msg='occupied';if(T.check==='win'){b[i]=s.me;if(!E.winPath(g,b,s.me)&&E.solve(g,b,3-s.me,{end:Date.now()+3000,ms:200,tt:new Map()},4)!==-1)msg='not proven '+E.name(i,s.N);b[i]=0}
  if(T.check==='dead'&&!E.isDead(g,b,i))msg='not dead '+E.name(i,s.N)}}
 else{const v=E.solve(g,b,T.first,{end:Date.now()+3000,ms:200,tt:new Map()},4);if((T.first===s.me?v:-v)!==1)msg='play task not winning '+v}
 if(msg!=='ok')bad++;console.log(l.id,k+1,msg)});
{const g=E.geom(7),b=new Int8Array(49);const s=L.find(x=>x.id==='ladder').steps[0];ids(s.r,7).forEach(i=>b[i]=1);ids(s.b,7).forEach(i=>b[i]=2);const v=E.solve(g,b,1,{end:Date.now()+3000,ms:200,tt:new Map()},6);console.log('ladder without escape loses:',v===-1);if(v!==-1)bad++}
process.exitCode=bad?1:0
