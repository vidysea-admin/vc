import pathlib,json,hashlib,subprocess,re,datetime
root=pathlib.Path.cwd();ev=root/'qa/evidence/authority-guard-120-121-a';initial=json.loads((ev/'identity-before.json').read_text());manifest=root/'qa/manifests/authority-guard-120-121.md';text=manifest.read_text(encoding='utf-8')
source={}
for f,h in re.findall(r'`(packages/[^`]+)` SHA256 `([a-f0-9]{64})`',text):
 raw=(root/f).read_bytes();actual=hashlib.sha256(raw).hexdigest();assert actual==h,(f,'manifest pin differs');assert initial['inputs'][f]==actual
 source[f]={'sha256':actual,'lf_sha256':hashlib.sha256(raw.replace(b'\r\n',b'\n')).hexdigest()}
assert len(source)==7
changed=[f for f,h in initial['inputs'].items() if not (root/f).exists() or hashlib.sha256((root/f).read_bytes()).hexdigest()!=h]
assert not changed,changed
skills=subprocess.check_output(['git','ls-files','skills'],text=True).splitlines()
fixtures={f:hashlib.sha256((root/f).read_bytes()).hexdigest() for f in skills}
for f,h in fixtures.items():assert hashlib.sha256((ev/'copy'/f).read_bytes()).hexdigest()==h
commands={}
for label,args in [('policy',['node','C:/Users/Lenovo/.agents/skills/maker/tools/tick.mjs','--policy-check']),('manifest-lint',['node','C:/Users/Lenovo/.agents/skills/maker/tools/tick.mjs','--lint-manifest','qa/manifests/authority-guard-120-121.md']),('scope',['git','diff','--check','--',*source])]:
 r=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.STDOUT);(ev/(label+'-a.log')).write_bytes(r.stdout);commands[label]={'args':args,'exit':r.returncode,'output':r.stdout.decode('utf-8','replace')}
summary={'recorded_at':datetime.datetime.now().astimezone().isoformat(),'head':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),'status_ready':bool(re.search(r'^Status: ready-for-check$',text,re.M)),'manifest_sha256':hashlib.sha256(manifest.read_bytes()).hexdigest(),'source':source,'source_digest_definition':'sha256 UTF8 sorted path + space + raw SHA256 joined by LF','source_digest':hashlib.sha256('\n'.join(f+' '+d['sha256'] for f,d in sorted(source.items())).encode()).hexdigest(),'all_initial_tracked_inputs_unchanged':True,'input_file_count':len(initial['inputs']),'skill_fixture_hashes':fixtures,'commands':commands,'qa_control_tests':{f:hashlib.sha256((ev/'copy'/f).read_bytes()).hexdigest() for f in ['packages/db/tests/facts.test.ts','packages/engine/tests/scribe-erasure-fence.test.ts']}}
(ev/'identity-final-a.json').write_text(json.dumps(summary,indent=2),encoding='utf-8')
print('Verified HEAD, seven pinned raw hashes, all',len(initial['inputs']),'original inputs unchanged,',len(fixtures),'skill fixtures. Source digest',summary['source_digest'])
print('policy exit',commands['policy']['exit'],'manifest lint exit',commands['manifest-lint']['exit'],'scoped diff check exit',commands['scope']['exit'])
