import pathlib,hashlib,json,subprocess,shutil,datetime
root=pathlib.Path.cwd(); ev=root/'qa/evidence/authority-guard-120-121-a'; cp=ev/'copy'
db=cp/'packages/db/tests/facts.test.ts'
db.write_text(db.read_text()+r'''

test("checker A independent: original summary identity is a driver predicate and stale settlement preserves the exact replacement", { timeout: 10000 }, async (t) => {
  const {db, fakeDb}=setup(); const c=fakeDb.collection<SessionRow>(COLLECTION_NAMES.sessions);
  const who={sessionId:"checker-a-row",studentId:"checker-a-student",threadId:"checker-a-thread"};
  await ensureScribeSessionRow(db,who); const old=await c.findOne({_id:who.sessionId});
  assert.equal(typeof old?.incarnation,"string");
  const original=c.updateOne.bind(c); let release!:()=>void; let entered!:()=>void;
  const held=new Promise<void>(r=>release=r); const reached=new Promise<void>(r=>entered=r);
  let selector:unknown;
  c.updateOne=(async (...args:Parameters<typeof original>)=>{
    if ((args[1] as {$set?:{summary?:string}}).$set?.summary==="checker-a-stale") {selector=args[0];entered();await held;}
    return original(...args);
  }) as typeof original;
  t.after(()=>{release();c.updateOne=original;});
  const stale=recordApprovedSessionSummary(db,{...who,summary:"checker-a-stale",incarnation:old!.incarnation as string}).then(value=>({value}),error=>({error}));
  await reached;
  assert.equal((selector as {incarnation?:unknown}).incarnation,old!.incarnation,"A-owned oracle: actual summary selector carries captured identity");
  await c.deleteMany({_id:who.sessionId}); await ensureScribeSessionRow(db,who);
  await recordApprovedSessionSummary(db,{...who,summary:"checker-a-winner"});
  const before=JSON.stringify(await c.findOne({_id:who.sessionId})); release(); const out=await stale;
  assert.ok("error" in out && out.error instanceof SessionRowMissingError,"stale driver is refused by row identity");
  assert.equal(JSON.stringify(await c.findOne({_id:who.sessionId})),before,"entire independent winner preserved");
});
''')
e=cp/'packages/engine/tests/scribe-erasure-fence.test.ts'
e.write_text(e.read_text()+r'''

for (const mode of ["start", "resume", "recover", "inspect", "replay"] as const) {
 test(`checker A independent: ${mode} cannot publish held old state after verified purge/regrant`, {timeout:10000}, async t=>{
  const h=makeHarness({tenantId:"scribe-test",saver:"mongo"}); const threadId=`checker-a-${mode}`;
  if(mode!=="start") { const first=await startScribe(h.graph,baseInput(),{threadId});assert.equal(first.kind,"awaiting_approval"); }
  if(mode==="replay") await resumeScribe(h.graph,{action:"approve"},{threadId});
  const state=h.graph.getState.bind(h.graph); let release!:()=>void;let enter!:()=>void;let once=false;
  const gate=new Promise<void>(r=>release=r), reached=new Promise<void>(r=>enter=r);
  h.graph.getState=(async(...args:Parameters<typeof state>)=>{const old=await state(...args);if(!once){once=true;enter();await gate;}return old;}) as typeof state;
  t.after(()=>{release();h.graph.getState=state;});
  const running=(mode==="start"?startScribe(h.graph,baseInput(),{threadId}):mode==="inspect"?inspectScribe(h.graph,threadId):resumeScribe(h.graph,mode==="recover"?null:{action:"approve"},{threadId})).then(value=>({value}),error=>({error}));
  await reached;
  const rows=h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.sessions); const oldIdentity=rows.all()[0]?.incarnation;
  assert.equal(typeof oldIdentity,"string"); await eraseAndRelease(h);
  assert.equal(rows.size(),0,"A-owned oracle: old row absent before regrant"); assert.equal(h.facts.size()+h.edges.size(),0);
  regrant(h); const newer=await startScribe(h.graph,baseInput(),{threadId}); assert.equal(newer.kind,"awaiting_approval");
  assert.equal(typeof rows.all()[0]?.incarnation,"string");assert.notEqual(rows.all()[0]?.incarnation,oldIdentity);
  const rowBytes=JSON.stringify(rows.all()), checkpoint=await state({configurable:{thread_id:threadId}});
  release(); const got=await running;
  if("error" in got) assert.ok(got.error instanceof ProviderAuthorizationRefusedError,"A-owned oracle: refusal class");
  else assert.deepEqual(got.value,{kind:"fenced"},"A-owned oracle: no private request/result/decision publication");
  assert.equal(JSON.stringify(rows.all()),rowBytes,"A-owned oracle: replacement row unchanged");
  assert.deepEqual(await state({configurable:{thread_id:threadId}}),checkpoint,"A-owned oracle: replacement checkpoint unchanged");
  assert.equal(h.facts.size()+h.edges.size(),0);assert.equal(h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.scribe_resolutions).size(),0);
 });
}
''')
print('Appended 6 checker-A controls only inside QA copy')
