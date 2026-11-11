import hashlib, json, os, shutil, subprocess, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent
COPY = OUT / 'copy'
BASH = 'C:/Program Files/Git/bin/bash.exe'
OWNED = ['packages/db/src/collections.ts', 'packages/db/src/facts.ts', 'packages/engine/src/scribe/nodes.ts', 'packages/engine/src/scribe/graph.ts', 'packages/db/tests/facts.test.ts', 'packages/engine/tests/scribe-persistence.test.ts', 'packages/engine/tests/scribe-erasure-fence.test.ts']

def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()

def prepare():
    assert ROOT.as_posix() == 'D:/vc/.worktrees/vc-completion', ROOT
    assert not COPY.exists()
    recorded = json.loads((ROOT/'qa/evidence/authority-guard-state-20261111.json').read_text())
    for f in OWNED: assert sha(ROOT/f) == recorded['source'][f]['sha256'], f
    tracked = subprocess.check_output(['git','ls-files','-z','packages','skills','contracts','scripts/vc-testlock.sh','package.json','pnpm-lock.yaml','pnpm-workspace.yaml','tsconfig.base.json'], cwd=ROOT).decode().split('\0')
    hashes = {}
    for f in filter(None, tracked):
        p = ROOT/f
        if not p.is_file() or any(x in p.parts for x in ['node_modules','dist','.env']): continue
        q = COPY/f; q.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(p,q); hashes[f] = sha(p)
    # Reuse installed external dependencies; every @vc link resolves to this private copy.
    for pkg in [Path('.')] + [Path('packages')/x.name for x in (ROOT/'packages').iterdir() if x.is_dir()]:
        src = ROOT/pkg/'node_modules'; dest = COPY/pkg/'node_modules'
        if not src.is_dir(): continue
        dest.mkdir(parents=True,exist_ok=True)
        for p in src.iterdir():
            if p.name == '@vc':
                (dest/'@vc').mkdir(exist_ok=True)
                for link in p.iterdir():
                    target = COPY/'packages'/link.name
                    assert target.is_dir(), target
                    subprocess.run(['cmd','/c','mklink','/J',str(dest/'@vc'/link.name),str(target)],check=True,capture_output=True)
            elif p.is_dir():
                subprocess.run(['cmd','/c','mklink','/J',str(dest/p.name),str(p.resolve())],check=True,capture_output=True)
            elif p.is_file(): shutil.copy2(p,dest/p.name)
    state = {'started':time.strftime('%Y-%m-%dT%H:%M:%S%z'), 'root':str(ROOT),'copy':str(COPY),'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT).decode().strip(),'source_identity':recorded['source_identity'],'files':hashes,'runtime':subprocess.check_output(['node','--version']).decode().strip(),'command_results':[]}
    (OUT/'state.b.json').write_text(json.dumps(state,indent=2))
    print('COPY READY',len(hashes),'files; seven manifest hashes matched',flush=True)

def run(label,args,timeout=180):
    command=[BASH,str(ROOT/'scripts/vc-testlock.sh'),*args]
    start=time.time(); log=OUT/(label+'.b.log')
    with log.open('w',encoding='utf-8') as f:
        f.write('cwd='+str(COPY)+'\ncommand='+json.dumps(command)+'\n'); f.flush()
        p=subprocess.Popen(command,cwd=COPY,stdout=f,stderr=subprocess.STDOUT)
        try: rc=p.wait(timeout)
        except subprocess.TimeoutExpired:
            subprocess.run(['taskkill','/PID',str(p.pid),'/T','/F'],capture_output=True)
            rc=124
        elapsed=round(time.time()-start,3)
        f.write('\nexit='+str(rc)+' wall_seconds='+str(elapsed)+'\n')
    state=json.loads((OUT/'state.b.json').read_text()); state['command_results'].append({'label':label,'command':command,'exit':rc,'wall_seconds':elapsed,'log_sha256':sha(log)})
    (OUT/'state.b.json').write_text(json.dumps(state,indent=2))
    print(label,'exit',rc,'seconds',elapsed,flush=True)
    return rc

if __name__=='__main__':
    prepare()
    run('db-green',['pnpm','--filter','@vc/db','exec','tsx','--test','tests/facts.test.ts','tests/db-scope.test.ts'])
    run('engine-green',['pnpm','--filter','@vc/engine','exec','tsx','--test','tests/scribe-persistence.test.ts','tests/scribe-erasure-fence.test.ts'])
    run('db-types-green',['pnpm','--filter','@vc/db','typecheck'])
    run('engine-types-green',['pnpm','--filter','@vc/engine','typecheck'])
    run('contracts-green',['python','contracts/verify_contracts.py'])
