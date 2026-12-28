// Checks the engine: connection-search claims against brute force on 4x4, and speed / opening sanity on 11x11.
const E=require('../engine.js')();
// brute force 4x4
{const g=E.geom(4),tt=new Map();
 const bf=(b,me)=>{const k=b.join('')+me;if(tt.has(k))return tt.get(k);let r;if(E.winPath(g,b,3-me))r=-1;else{r=-1;for(let i=0;i<16;i++)if(!b[i]){b[i]=me;const v=bf(b,3-me);b[i]=0;if(v===-1){r=1;break}}}tt.set(k,r);return r};
 let bad=0,claims=0,n=0,dead=0,mustbad=0;
 for(let t=0;t<6000;t++){const b=new Int8Array(16),k=2+Math.random()*7|0;for(let j=0;j<k;j++){let i;do i=Math.random()*16|0;while(b[i]);b[i]=1+j%2}
  if(E.winPath(g,b,1)||E.winPath(g,b,2))continue;const me=k%2+1,true_=bf(Array.from(b),me);n++;
  const s=E.status(g,b,me,100);if(s.proven){claims++;if(s.proven!==true_)bad++}
  if(s.must)for(let i=0;i<16;i++)if(!b[i]&&!s.must.includes(i)){const c=Array.from(b);c[i]=me;if(bf(c,3-me)===-1)mustbad++}
  for(let i=0;i<16;i++)if(!b[i]&&E.isDead(g,b,i)){const c=Array.from(b),d=Array.from(b);c[i]=1;d[i]=2;if(bf(c,me)!==bf(d,me))dead++}}
 console.log({positions:n,claims,bad,mustbad,dead});
 if(bad||mustbad||dead)process.exitCode=1}
{const g=E.geom(11),b=new Int8Array(121);
 const T=E.Tree(g,b,1,{});console.log('sims in 2s',T.run(2000,1e9),T.list().slice(0,4).map(x=>[E.name(x.m,11),x.v,x.q.toFixed(3)]).join(' | '));
 // templates: single red stone at row r from bottom, empty board
 for(const [r,c] of [[9,5],[8,5],[7,5],[6,5]]){const x=new Int8Array(121);x[r*11+c]=1;const t=Date.now(),H=E.connections(g,x,1,{ms:3000});const v=H.get(r*11+c,122);console.log('row',11-r,v?E.cells(v).map(i=>E.name(i,11)).join(' '):'none',H.steps,H.timeout,Date.now()-t+'ms')}}
