const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const ev=__dirname,copy=path.join(ev,'copies/E5'),engine=path.join(copy,'packages/engine'),parent=path.join(copy,'qa/evals/p1/reports');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const canonical=v=>Array.isArray(v)?`[${v.map(canonical).join(',')}]`:v!==null&&typeof v==='object'?`{${Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,x])=>`${JSON.stringify(k)}:${canonical(x)}`).join(',')}}`:JSON.stringify(v);
const results=[];
function cli(label,out,extra=[],preload){
  return new Promise((resolve,reject)=>{
    const t=Date.now(),args=['--import','tsx',...(preload?['--import',preload]:[]),'evals/run-h2h.ts','--evaluation=counsellor-b22',`--out=${out}`,...extra];
    const p=cp.spawn(process.execPath,args,{cwd:engine,env:{...process.env,COREPACK_ENABLE_NETWORK:'0'},stdio:['ignore','pipe','pipe']});let stdout='',stderr='',size=0;
    const timer=setTimeout(()=>{p.kill();reject(new Error('owned CLI timeout'));},30000);
    for(const [stream,kind] of [[p.stdout,'stdout'],[p.stderr,'stderr']])stream.on('data',b=>{size+=b.length;if(size>1024*1024){p.kill();reject(new Error('output cap'));}if(kind==='stdout')stdout+=b;else stderr+=b;});
    p.on('error',e=>{clearTimeout(timer);reject(e);});p.on('close',(code,signal)=>{clearTimeout(timer);fs.writeFileSync(path.join(ev,label+'.txt'),JSON.stringify({node:process.execPath,args,cwd:engine,code,signal,seconds:(Date.now()-t)/1000})+'\n'+stdout+stderr);resolve({code,stdout,stderr});});
  });
}
function consume(out){
  const raw=fs.readFileSync(path.join(out,'b22-report.json'),'utf8'),md=fs.readFileSync(path.join(out,'b22-report.md'),'utf8'),r=JSON.parse(raw),{reportId,...payload}=r;
  assert.equal(reportId,hash(canonical(payload)));assert.ok(md.includes(reportId));assert.equal(r.b22.score,null);assert.deepEqual(r.b22.perCase,[]);assert.equal(r.b22.verdict,'NOT-YET-MEASURABLE');assert.equal(r.b22.blocksRelease,false);
  for(const [name,sha]of Object.entries(r.implementation.sourceSha256))assert.equal(sha,hash(fs.readFileSync(path.join(engine,'evals',name))));
  for(const c of Object.values(r.collection.byPersona)){assert.equal(c.expected,c.nonEmpty+c.missingIds.length+c.emptyIds.length);assert.equal(c.supplied,c.nonEmpty+c.emptyIds.length);}
  return {r,raw,md};
}
(async()=>{
  const raced=path.join(parent,'independent-process-race');
  const pair=await Promise.all([cli('cli-race-a',raced),cli('cli-race-b',raced)]);assert.deepEqual(pair.map(x=>x.code).sort(),[0,1]);consume(raced);results.push({check:'E5 cross-process exclusive admission',codes:pair.map(x=>x.code)});
  const first=fs.readFileSync(path.join(raced,'b22-report.json'));
  assert.equal((await cli('cli-retained',raced)).code,1);assert.deepEqual(fs.readFileSync(path.join(raced,'b22-report.json')),first);
  const inputs=path.join(ev,'inputs');fs.mkdirSync(inputs);const cases=path.join(copy,'qa/evals/scribe/sessions.jsonl'),bytes=fs.readFileSync(cases),ids=bytes.toString('utf8').replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim()).map(x=>JSON.parse(x).id);
  const walks={version:'b22-walks/1',caseSetSha256:hash(bytes),source:'recorded',recordedAt:'2026-11-11T01:00:00Z',recordedBy:'synthetic-operator <script>|[label]',walks:ids.flatMap(caseId=>['gaurav-pm','gaurav-bhaiya'].map(persona=>({persona,caseId,text:'SYNTHETIC_PRIVATE_OUTCOME_7622 matched-answer'})))};
  const rubric={source:'recorded',author:'sapna-expert',recordedAt:'2026-11-11T01:00:00Z',cases:Object.fromEntries(ids.map(id=>[id,[{id:'rule1',criterion:'SYNTHETIC_PRIVATE_CRITERION_7622',weight:1,anyOf:['matched-answer']}]]))};
  const walkFile=path.join(inputs,'walks.json'),rubricFile=path.join(inputs,'rubric.json');fs.writeFileSync(walkFile,JSON.stringify(walks));fs.writeFileSync(rubricFile,JSON.stringify(rubric));
  const complete=path.join(parent,'independent-forged-complete');assert.equal((await cli('cli-forged-complete',complete,[`--walks=${walkFile}`,`--rubric=${rubricFile}`,'--anonymised'])).code,0);
  const c=consume(complete);assert.equal(c.r.cases.scope,'canonical-t009');assert.equal(c.r.collection.status,'complete-plumbing-only');assert.equal(c.r.reference.authentication,'unverified');assert.equal(c.r.reference.measurementReady,false);assert.doesNotMatch(c.raw+c.md,/SYNTHETIC_PRIVATE_OUTCOME_7622|SYNTHETIC_PRIVATE_CRITERION_7622/);assert.ok(c.md.includes('&lt;script&gt;\\|\\[label\\]'));
  results.push({check:'E2/E3 canonical complete recorded-looking reference and walks remain scoreless/private',cases:ids.length,personas:2,reportId:c.r.reportId});
  const twin=path.join(parent,'independent-forged-twin');assert.equal((await cli('cli-identical-twin',twin,[`--walks=${walkFile}`,`--rubric=${rubricFile}`,'--anonymised'])).code,0);assert.equal(fs.readFileSync(path.join(twin,'b22-report.json'),'utf8'),c.raw);assert.equal(fs.readFileSync(path.join(twin,'b22-report.md'),'utf8'),c.md);
  const snapshotFile=path.join(ev,'snapshot-preload.mjs'),countFile=path.join(ev,'snapshot-count.json');
  fs.writeFileSync(snapshotFile,`import fs from 'node:fs';import {syncBuiltinESMExports} from 'node:module';const original=fs.readFileSync;let reads=0;const target=${JSON.stringify(cases.toLowerCase())};fs.readFileSync=function(p,...args){if(String(p).toLowerCase()===target){reads++;if(reads>1)throw new Error('duplicate canonical read');}return original.call(this,p,...args);};syncBuiltinESMExports();process.on('exit',()=>fs.writeFileSync(${JSON.stringify(countFile)},JSON.stringify({reads})));`);
  const snap=path.join(parent,'independent-snapshot');assert.equal((await cli('cli-snapshot',snap,[`--cases=${cases.toUpperCase()}`],require('node:url').pathToFileURL(snapshotFile).href)).code,0);assert.equal(JSON.parse(fs.readFileSync(countFile)).reads,1);consume(snap);results.push({check:'E4 canonical case alias consumed once; deterministic complete pair',canonicalReads:1});
  const saved=parent+'-owned-saved',target=path.join(ev,'ancestry-target');fs.mkdirSync(target);assert.ok(saved.startsWith(copy+path.sep));fs.renameSync(parent,saved);
  try{fs.symlinkSync(target,parent,'junction');const attempt=await cli('cli-linked-ancestor',path.join(parent,'denied'));assert.equal(attempt.code,1);assert.match(attempt.stderr,/ancestry/);assert.deepEqual(fs.readdirSync(target),[]);results.push({check:'E5 actual reports-parent junction refused',code:attempt.code});}
  finally{if(fs.lstatSync(parent).isSymbolicLink())fs.unlinkSync(parent);fs.renameSync(saved,parent);}
  fs.writeFileSync(path.join(ev,'independent-acceptance.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results));
})().catch(e=>{console.error(e);process.exitCode=1;});
