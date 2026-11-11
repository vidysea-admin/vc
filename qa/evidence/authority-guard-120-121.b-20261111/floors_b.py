import importlib.util, json
from pathlib import Path

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('check_b',HERE/'check_b.py')
b=importlib.util.module_from_spec(spec); spec.loader.exec_module(b)
db=['pnpm','--filter','@vc/db','exec','tsx','--test']
engine=['pnpm','--filter','@vc/engine','exec','tsx','--test']
cases=[
 ('A1-selector','packages/db/src/facts.ts',
  '...(input.incarnation === undefined ? {} : { incarnation: input.incarnation === null ? { $exists: false } : input.incarnation }) },',
  '...{} },',
  db+['--test-name-pattern=ISS-120 A1: a held STALE','tests/facts.test.ts']),
 ('A2-private-wiring','packages/engine/src/scribe/nodes.ts',
  'incarnation: options.sessionIncarnation,','incarnation: undefined,',
  engine+['--test-name-pattern=ISS-120 A2 graph:','tests/scribe-persistence.test.ts']),
 ('A3-final-publication','packages/engine/src/scribe/graph.ts',
  'await deadline.run(deps.authorize(latest.studentId, interrupts.length > 0 ? latest.approvedContext ?? [] : undefined, deadline.signal, latest.sessionId));',
  '/* B mutant: original authority not checked at materialized final publication. */',
  engine+['--test-name-pattern=ISS-121 A3: the same race','tests/scribe-erasure-fence.test.ts']),
 ('A4-replay-rotation','packages/db/src/facts.ts',
  '$setOnInsert: {\n        incarnation: randomUUID(),',
  '$set: {\n        incarnation: randomUUID(),',
  engine+['--test-name-pattern=ISS-120 A4: normal','tests/scribe-persistence.test.ts']),
 ('A5-schema-types','packages/db/src/collections.ts',
  'incarnation?: string;','incarnation?: number;',
  ['pnpm','--filter','@vc/db','typecheck']),
]

results=[]
for name,file,old,new,command in cases:
    p=b.COPY/file; original=p.read_bytes(); content=original.decode()
    # Normalize line endings only in memory; restore byte-for-byte in finally.
    old=old.replace('\n','\r\n') if '\r\n' in content else old
    new=new.replace('\n','\r\n') if '\r\n' in content else new
    assert old in content, (name,'target missing')
    green=b.run(name+'-green',command)
    assert green==0,(name,'not green')
    try:
        p.write_bytes(content.replace(old,new,1).encode())
        red=b.run(name+'-red',command)
    finally:
        p.write_bytes(original)
        assert p.read_bytes()==original
    results.append({'criterion':name,'path':file,'before_sha256':b.sha(p),'green_exit':green,'red_exit':red,'restored_byte_equal':True})
    (HERE/'floors.b.json').write_text(json.dumps(results,indent=2))
    assert red!=0 and red!=124,(name,'falsifier survived or timed out')
    print(name,'GREEN / RED / BYTE-RESTORED',flush=True)
print('ALL FIVE FLOOR MUTANTS COMPLETED',flush=True)
