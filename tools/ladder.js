// Bot against the bot one level up. node tools/ladder.js level seconds seed
const E=require('../engine.js')(),g=E.geom(11),lv=+process.argv[2],end=Date.now()+1000*process.argv[3];E.seed(+process.argv[4]*77+5);let up=0,n=0,k=+process.argv[4];
while(Date.now()<end){const b=new Array(121).fill(0);let me=1,last=[33,55,24,99][k%4];b[last]=1;me=2;const hi=1+(k++%2);let w=0;
 while(!w&&Date.now()<end){const r=E.botMove(11,b,me,me===hi?lv+1:lv,last);b[r.m]=me;last=r.m;if(E.winPath(g,Int8Array.from(b),me))w=me;else if(r.proven===1&&(me===hi?lv+1:lv)>=3)w=me;me=3-me}
 if(w){n++;if(w===hi)up++}}
console.log(`level ${lv+2} beat level ${lv+1}: ${up} of ${n}`)
