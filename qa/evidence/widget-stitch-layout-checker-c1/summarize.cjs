const v={n:"17b70507",o:"443cb6b6",b:"da97efbb"};
const G={};for(const k in v)G[k]=require("./grid-"+v[k]+".json").rows;
const key=r=>[r.kind,r.w,r.h].join("|");
const M={};for(const k in G){M[k]={};for(const r of G[k])M[k][key(r)]=r}
const ok=r=>r.inside&&!r.covered&&!r.clipped&&r.textOk&&r.formInside;
const kinds=["anon","voice","longtitle","auth-chats","auth-mem"];
// 1) required table: width 360
console.log("== W360 table: out/footH/logH (new | 443 | base)");
for(const kind of kinds){for(const h of [300,320,340,345,400,640]){const a=M.n[[kind,360,h].join("|")],b=M.o[[kind,360,h].join("|")],c=M.b[[kind,360,h].join("|")];
console.log(kind.padEnd(10),h,"NEW",a.out,a.footH,a.logH,ok(a)?"OK":"BAD","| 443",b.out,b.footH,b.logH,ok(b)?"ok":"bad","| BASE",c.out,c.footH,c.logH,ok(c)?"ok":"bad")}}
console.log("== regressions vs base (new bad, base ok) and both bad");
const reg=[],both=[],newBadOnly=[];
for(const k in M.n){const a=M.n[k],c=M.b[k];if(!ok(a)){ if(ok(c)) reg.push(k+" new out "+a.out+" base out "+c.out); else both.push(k+" new out "+a.out+" cov "+a.covered+" clip "+a.clipped+" in "+a.inside+" | base out "+c.out+" in "+c.inside+" cov "+c.covered)}}
console.log("REGRESSIONS",reg.length);reg.forEach(x=>console.log(" ",x));
console.log("NEW BAD (also base bad)",both.length);both.forEach(x=>console.log(" ",x));
// count
console.log("new ok count",Object.values(M.n).filter(ok).length,"/",Object.keys(M.n).length,"; 443 ok",Object.values(M.o).filter(ok).length,"; base ok",Object.values(M.b).filter(ok).length);
// style comparison
const fs=new Set();for(const r of G.n.concat(G.o))fs.add(r.helpFont+"/"+r.helpColor+"/"+r.helpOpacity+"/"+r.helpVis);console.log("help styles",[...fs]);
const lh=new Set();for(const r of G.n)lh.add(r.h<=420?"short:"+r.helpLH:"tall:"+r.helpLH);console.log("new LH",[...lh]);
const lho=new Set();for(const r of G.o)lho.add(r.h<=420?"short:"+r.helpLH:"tall:"+r.helpLH);console.log("443 LH",[...lho]);
console.log("max reqs",Math.max(...G.n.map(r=>r.reqs)),"errs",Math.max(...G.n.map(r=>r.errs)));
// tall viewports identical?
let diff=0;for(const k in M.n){const a=M.n[k],o=M.o[k];if(a.h>420&&(a.footH!==o.footH||a.logH!==o.logH||a.out!==o.out||a.sessionsH!==o.sessionsH||a.memoryH!==o.memoryH||a.panelH!==o.panelH))diff++}
console.log("tall (h>420) rows whose geometry differs from 443:",diff);
