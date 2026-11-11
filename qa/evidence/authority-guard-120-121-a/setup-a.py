import os, pathlib, shutil, subprocess, json, hashlib, datetime
root=pathlib.Path.cwd(); ev=root/'qa/evidence/authority-guard-120-121-a'; cp=ev/'copy'
files=subprocess.check_output(['git','ls-files','packages','scripts','contracts','package.json','pnpm-lock.yaml','pnpm-workspace.yaml','tsconfig.base.json','tsconfig.json'],text=True).splitlines()
inputs={}
for f in files:
 p=root/f
 if not p.is_file(): continue
 dst=cp/f; dst.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(p,dst)
 inputs[f]=hashlib.sha256(p.read_bytes()).hexdigest()
# Reuse installed external packages without install; workspace links point only into this QA copy.
def junction(dst,src):
 dst.parent.mkdir(parents=True,exist_ok=True)
 subprocess.run(['powershell','-NoProfile','-Command',f"New-Item -ItemType Junction -Path '{dst}' -Target '{src}' | Out-Null"],check=True,capture_output=True)
junction(cp/'node_modules',root/'node_modules')
for pkg in (root/'packages').iterdir():
 nm=pkg/'node_modules'
 if not nm.exists(): continue
 for ent in nm.iterdir():
  if ent.name=='.bin': junction(cp/'packages'/pkg.name/'node_modules'/ent.name,ent); continue
  leaves=list(ent.iterdir()) if ent.name.startswith('@') else [ent]
  for leaf in leaves:
   rel=leaf.relative_to(root); dst=cp/rel
   target=cp/'packages'/leaf.name if ent.name=='@vc' else leaf.resolve()
   junction(dst,target)
meta={'start':datetime.datetime.now().astimezone().isoformat(),'head':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),'inputs':inputs,'copy':str(cp),'environment':{'node':subprocess.check_output(['node','--version'],text=True).strip(),'os':os.name}}
(ev/'identity-before.json').write_text(json.dumps(meta,indent=2))
print('QA copy',len(inputs),'files; start',meta['start'])
