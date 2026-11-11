import pathlib,os,json,shutil,subprocess,hashlib,datetime
root=pathlib.Path.cwd(); ev=root/'qa/evidence/authority-guard-120-121-a'; base=ev/'copy'
files=list(json.loads((ev/'identity-before.json').read_text())['inputs'])+subprocess.check_output(['git','ls-files','skills'],text=True).splitlines()
links=[]
for label in ['A1-selector','A2-wiring','A3-publication','A4-legacy','A5-types']:
 cp=ev/('mutant-'+label)
 for f in files:
  src=base/f
  if src.is_file():
   dst=cp/f;dst.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(src,dst)
 links.append((cp/'node_modules',root/'node_modules'))
 for pkg in (root/'packages').iterdir():
  nm=pkg/'node_modules'
  if not nm.exists():continue
  for ent in nm.iterdir():
   if ent.name=='.bin':links.append((cp/'packages'/pkg.name/'node_modules'/'.bin',ent));continue
   for leaf in (ent.iterdir() if ent.name.startswith('@') else [ent]):
    target=cp/'packages'/leaf.name if ent.name=='@vc' else leaf.resolve()
    links.append((cp/leaf.relative_to(root),target))
script=[]
for dst,src in links:
 dst.parent.mkdir(parents=True,exist_ok=True)
 script.append(f"New-Item -ItemType Junction -Path '{dst}' -Target '{src}' | Out-Null")
p=ev/'junctions-a.ps1';p.write_text('\n'.join(script),encoding='utf-8')
subprocess.run(['powershell','-NoProfile','-File',str(p)],check=True,capture_output=True)
print('Prepared 5 independent copies;',len(files),'files each;',len(links),'dependency junctions; no installation')
