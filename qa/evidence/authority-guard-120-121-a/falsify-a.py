import pathlib,subprocess,datetime,json,hashlib,os,time
root=pathlib.Path.cwd();ev=root/'qa/evidence/authority-guard-120-121-a';bash='C:/Program Files/Git/bin/bash.exe'
rows=[
('A1-selector','packages/db/src/facts.ts',b'input.incarnation === undefined ? {} : { incarnation: input.incarnation === null ? { $exists: false } : input.incarnation }',b'true ? {} : { incarnation: input.incarnation === null ? { $exists: false } : input.incarnation }',['pnpm','--filter','@vc/db','exec','tsx','--test','--test-name-pattern=held STALE recordApprovedSessionSummary|checker A independent','tests/facts.test.ts']),
('A2-wiring','packages/engine/src/scribe/nodes.ts',b'incarnation: options.sessionIncarnation,',b'incarnation: undefined,',['pnpm','--filter','@vc/engine','exec','tsx','--test','--test-name-pattern=ISS-120 A2 graph','tests/scribe-persistence.test.ts']),
('A3-publication','packages/engine/src/scribe/graph.ts',b'await deadline.run(deps.authorize(latest.studentId, interrupts.length > 0 ? latest.approvedContext ?? [] : undefined, deadline.signal, latest.sessionId));',b'/* checker A falsifier: omit final original-authority authorization */',['pnpm','--filter','@vc/engine','exec','tsx','--test','--test-name-pattern=checker A independent: start|ISS-121 A3: a startScribe','tests/scribe-erasure-fence.test.ts']),
('A4-legacy','packages/db/src/facts.ts',b'input.incarnation === null ? { $exists: false } : input.incarnation',b'input.incarnation === null ? { $exists: true } : input.incarnation',['pnpm','--filter','@vc/db','exec','tsx','--test','--test-name-pattern=ISS-120 A4 positive controls','tests/facts.test.ts']),
('A5-types','packages/db/src/collections.ts',b'incarnation?: string;',b'incarnation?: number;',['pnpm','--filter','@vc/db','typecheck'])]
results=[]
def run(cp,args,log):
 start=time.time();cmd=[bash,'scripts/vc-testlock.sh',*args]
 r=subprocess.run(cmd,cwd=cp,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=180)
 (ev/log).write_bytes(r.stdout)
 return {'command':cmd,'cwd':str(cp),'exit':r.returncode,'seconds':round(time.time()-start,3),'log':log}
for label,f,old,new,args in rows:
 cp=ev/('mutant-'+label);p=cp/f;original=p.read_bytes();assert old in original,(label,'mutation anchor absent')
 result={'criterion':label,'path':f,'sha256_before':hashlib.sha256(original).hexdigest()}
 # Each exact command reaches its assertions on unchanged bytes before falsification.
 result['green']=run(cp,args,label+'-green-a.log');assert result['green']['exit']==0,result
 try:
  p.write_bytes(original.replace(old,new,1)); result['sha256_mutated']=hashlib.sha256(p.read_bytes()).hexdigest()
  result['red']=run(cp,args,label+'-red-a.log')
 finally:
  p.write_bytes(original);result['sha256_restored']=hashlib.sha256(p.read_bytes()).hexdigest();assert p.read_bytes()==original
 result['restored_byte_identical']=True
 assert result['red']['exit']!=0,(label,'surviving mutant')
 # Restored exact command proves red was caused by this falsification, without repeating an affected suite.
 result['restored']=run(cp,args,label+'-restored-a.log');assert result['restored']['exit']==0,result
 results.append(result);(ev/'falsification-a.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
 print(label,'GREEN 0 -> RED',result['red']['exit'],'-> RESTORED 0; bytes identical',flush=True)
