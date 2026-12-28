// Self-play: prints lines "q outcome sims stones" for fitting the win-chance curve. Usage: node tools/calibrate.js seed seconds
const E=require('../engine.js')();const g=E.geom(11),seed=+process.argv[2],end=Date.now()+1000*process.argv[3];E.seed(seed*7919+13);
while(Date.now()<end){const b=new Int8Array(121);let me=1,last=-1,rec=[],w=0,n=0;
 for(let i=0;i<1+seed%3;i++){let m;do m=Math.random()*121|0;while(b[m]);b[m]=me;last=m;me=3-me;n++}
 while(!w&&Date.now()<end){let allow=null;
  if(n>7){const s=E.status(g,b,me,70);if(s.proven){w=s.proven===1?me:3-me;break}if(s.must)allow=new Set(s.must)}
  const T=E.Tree(g,b,me,{allow,last,cap:700000});T.run(1e5,5000);const L=T.list(),big=n%4===0;let q=L[0].q;
  if(big){T.run(1e5,40000);q=T.list()[0].q;rec.push([q,me,n])}
  let p=L[0];if(Math.random()<.15&&L[1])p=L[1];b[p.m]=me;last=p.m;me=3-me;n++}
 if(w)for(const [q,m,k] of rec)console.log(q.toFixed(4),m===w?1:0,k)}
