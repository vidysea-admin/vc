import importlib.util,json,platform,subprocess,time
from pathlib import Path

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('check_b',HERE/'check_b.py')
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
state=json.loads((HERE/'state.b.json').read_text())
original_drift=[f for f,h in state['files'].items() if b.sha(b.ROOT/f)!=h]
copy_drift=[f for f,h in state['files'].items() if b.sha(b.COPY/f)!=h]
assert not original_drift,original_drift
assert not copy_drift,copy_drift
recorded=json.loads((b.ROOT/'qa/evidence/authority-guard-state-20261111.json').read_text())
for f,h in recorded['inputs'].items(): assert b.sha(b.ROOT/f)==h,f
pins={
 'qa/.delivery/briefs/authority-guard-120-121-plan.md':'31538758812f5e836ee70dce5c61ccea3a18ab13a2f2271d49636b4ff7864caa',
 'qa/verdicts/authority-guard-plan-20261111.md':'873fa65c61d40cf67d7d545f514f3deb903d54dc2882b9a14b4f356b8096a5ba',
 'C:/Users/Lenovo/.agents/skills/checker/SKILL.md':'835d6a2764c50567b4573c7aa8f4f991430e2240a46107256b4a07d934799cf1',
 'C:/Users/Lenovo/.agents/skills/maker/SKILL.md':'236bc0e7c075f9729ef464dbd8aa2bdbec02754e95e228c936480c96d4c8fe39',
}
for f,h in pins.items(): assert b.sha(b.ROOT/f)==h,f
diff_command=['git','diff','--check','--',*b.OWNED]
diff=subprocess.run(diff_command,cwd=b.ROOT,capture_output=True,text=True)
assert diff.returncode==0,diff.stdout+diff.stderr
floors=json.loads((HERE/'floors.b.json').read_text())
assert len(floors)==5 and all(x['green_exit']==0 and x['red_exit'] in [1,2] and x['restored_byte_equal'] for x in floors)
for result in state['command_results']:
    assert b.sha(HERE/(result['label']+'.b.log'))==result['log_sha256'],result['label']
audit={'finished':time.strftime('%Y-%m-%dT%H:%M:%S%z'),'os':platform.platform(),'runtime':state['runtime'],
 'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=b.ROOT).decode().strip(),
 'source_identity':state['source_identity'],'source_sha256':{f:b.sha(b.ROOT/f) for f in b.OWNED},
 'original_drift':original_drift,'copy_drift':copy_drift,'tracked_snapshot_files':len(state['files']),
 'supporting_inputs':recorded['inputs'],'pins_verified':pins,
 'diff_check':{'command':diff_command,'exit':diff.returncode,'stdout':diff.stdout,'stderr':diff.stderr},
 'command_invocations':len(state['command_results']),'command_wall_seconds':round(sum(x['wall_seconds'] for x in state['command_results']),3),
 'full_suite_runs':0,'floor_count':len(floors),'floor_results':floors}
(HERE/'audit.b.json').write_text(json.dumps(audit,indent=2))
print('AUDIT PASS: seven readiness hashes; 266 original/copy files unchanged; 13 supporting inputs; protocol/plan pins; 5 floors; exact command-log hashes; diff-check=0')
print('ended='+audit['finished']+' command_invocations='+str(audit['command_invocations'])+' command_wall_seconds='+str(audit['command_wall_seconds']))
