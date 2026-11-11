const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const ev = __dirname;
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const started = new Date().toISOString();
const node = process.execPath;
const sourceFiles = ['run-eval.ts','run-h2h.ts','p1-runners.test.ts','dataset.ts','h2h.ts','report.ts','types.ts'];
const identityFiles = [...sourceFiles.map(n=>'packages/engine/evals/'+n),'scripts/vc-testlock.sh','pnpm-lock.yaml','package.json','packages/engine/package.json','contracts/contracts.json','contracts/verify_contracts.py','qa/contracts/counselling-engine.md','qa/evals/scribe/sessions.jsonl'];
const identity = Object.fromEntries(identityFiles.map(p=>[p,hash(fs.readFileSync(path.join(root,p)))]));
fs.writeFileSync(path.join(ev,'identity-before.json'),JSON.stringify({started,node,versions:process.versions,platform:process.platform,identity},null,2));
function exec(label,args,cwd=root){
  const t=Date.now();
  const r=cp.spawnSync(node,args,{cwd,encoding:'utf8',timeout:90000,maxBuffer:1024*1024,env:{...process.env,COREPACK_ENABLE_NETWORK:'0',npm_config_manage_package_manager_versions:'false'}});
  const output=(r.stdout||'')+(r.stderr||'');
  fs.writeFileSync(path.join(ev,label+'.txt'),output+`\nexit=${r.status} signal=${r.signal} duration_ms=${Date.now()-t}\n`);
  if(r.error) throw r.error;
  return {status:r.status,output,seconds:(Date.now()-t)/1000};
}
const mode=process.argv[2];
if(mode==='types'){
  for(const [label,args] of [['types-source',['--noEmit']],['types-evals',['--noEmit','-p','evals/tsconfig.json']],['types-scripts',['--noEmit','-p','scripts/tsconfig.json']]]){
    const r=exec(label,[path.join(root,'node_modules/typescript/bin/tsc'),...args],path.join(root,'packages/engine'));
    console.log(label,JSON.stringify({exit:r.status,seconds:r.seconds}));assert.equal(r.status,0);
  }
} else if(mode==='mutations'){
  const specs=[
    ['E1','run-eval.ts','if (args.real || args.golden !== undefined || args.fixture !== undefined || args.experts !== undefined || args.allowPlaceholderExperts || args.seed !== undefined) {','if (false) {','B22 offline E1:'],
    ['E2','run-h2h.ts','const b22 = gradeB22({ caseIds, walks, rubric: null });','const b22 = gradeB22({ caseIds, walks, rubric });','B22 offline E2:'],
    ['E3','run-h2h.ts','const emptyIds = caseIds.filter((id) => byWalk.has(`${persona}\\u0000${id}`) && byWalk.get(`${persona}\\u0000${id}`)!.trim().length === 0);','const emptyIds: string[] = [];','B22 offline E3:'],
    ['E4','run-h2h.ts','const report = { reportId: b22Hash(b22Canonical(payload)), ...payload };','const report = { reportId: "0".repeat(64), ...payload };','B22 offline E4:'],
    ['E5','run-eval.ts','throw new Error("b22 output destination already exists");','return [join(target, "b22-report.json"), join(target, "b22-report.md")];','B22 offline E5:'],
    ['E6','run-h2h.ts','if (args.evaluation === "counsellor-b22") {','if (args.evaluation === "counsellor-b22") { await deps.realBody?.({} as never);','B22 offline E6:'],
  ];
  const rows=[];
  for(const [id,file,before,after,pattern] of specs){
    const copy=path.join(ev,'copies',id), engine=path.join(copy,'packages/engine'), evals=path.join(engine,'evals');
    fs.mkdirSync(evals,{recursive:true});
    for(const e of fs.readdirSync(path.join(root,'packages/engine/evals'),{withFileTypes:true})){
      if(e.isFile() && /\.(ts|json)$/.test(e.name)) fs.copyFileSync(path.join(root,'packages/engine/evals',e.name),path.join(evals,e.name));
    }
    fs.cpSync(path.join(root,'packages/engine/evals/fixtures'),path.join(evals,'fixtures'),{recursive:true,errorOnExist:true});
    fs.copyFileSync(path.join(root,'package.json'),path.join(copy,'package.json'));
    fs.copyFileSync(path.join(root,'packages/engine/package.json'),path.join(engine,'package.json'));
    fs.symlinkSync(path.join(root,'packages/engine/node_modules'),path.join(engine,'node_modules'),'junction');
    fs.symlinkSync(path.join(root,'packages/engine/src'),path.join(engine,'src'),'junction');
    fs.mkdirSync(path.join(copy,'qa/evals/scribe'),{recursive:true});
    fs.mkdirSync(path.join(copy,'qa/evals/p1/reports'),{recursive:true});
    fs.copyFileSync(path.join(root,'qa/evals/scribe/sessions.jsonl'),path.join(copy,'qa/evals/scribe/sessions.jsonl'));
    const target=path.join(evals,file), bytes=fs.readFileSync(target), text=bytes.toString('utf8');
    assert.equal(text.split(before).length,2,`${id} unique target`);
    const args=['--import','tsx','--test',`--test-name-pattern=${pattern}`,'evals/p1-runners.test.ts'];
    const green=exec(`${id}-green`,args,engine); assert.equal(green.status,0,`${id} baseline/setup must pass`);
    let red,restored;
    try{
      fs.writeFileSync(target,text.replace(before,after));
      red=exec(`${id}-red`,args,engine);
      assert.notEqual(red.status,0,`${id} mutant must fail`);
      assert.match(red.output,/AssertionError|must not call/);
      assert.doesNotMatch(red.output,/ERR_MODULE_NOT_FOUND|SyntaxError|Cannot find module/);
    }finally{
      fs.writeFileSync(target,bytes);restored=hash(fs.readFileSync(target))===hash(bytes);assert.ok(restored);
    }
    rows.push({id,file,pattern,green:green.status,red:red.status,restored,originalSha256:hash(bytes),before,after,seconds:green.seconds+red.seconds});
    fs.writeFileSync(path.join(ev,'mutations.json'),JSON.stringify(rows,null,2));
    console.log(id,'GREEN -> intended RED -> restored',rows.at(-1).seconds);
  }
  for(const [p,sha] of Object.entries(identity)) assert.equal(hash(fs.readFileSync(path.join(root,p))),sha,`bound-tree unchanged: ${p}`);
  fs.writeFileSync(path.join(ev,'identity-after-mutations.json'),JSON.stringify({finished:new Date().toISOString(),identity},null,2));
} else { throw new Error('expected types or mutations'); }
