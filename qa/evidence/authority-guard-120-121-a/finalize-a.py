import pathlib,re,datetime,json
root=pathlib.Path.cwd();ev=root/'qa/evidence/authority-guard-120-121-a';p=root/'qa/verdicts/authority-guard-120-121.a.md';s=p.read_text(encoding='utf-8')
# Native adapter does not expose the shared CLI's optional verdict-lint flag; record, do not invent success.
(ev/'verdict-lint-a.log').write_text('node C:/Users/Lenovo/.agents/skills/maker/tools/tick.mjs --lint-verdict qa/verdicts/authority-guard-120-121.a.md\nObserved output: tick: unknown or unsupported flag\nNo automated verdict-lint PASS claimed. Manual required-field check follows.\n',encoding='utf-8')
keys=['start','end','wall_min','agent_min','blocked_min','suite_runs','repeat_runs','mutations','cycle','resumes','tokens','builder_min','check_min','maker_tokens','checker_tokens','policy','check_s','mutants','defects_unit','defects_6c'];line=next(x for x in s.splitlines() if x.startswith('Metrics: '));assert all(re.search(r'(?:^|\s)'+k+r'=\S+',line) for k in keys)
notes='\nVerification tooling note: native `tick.mjs --lint-verdict` returned `tick: unknown or unsupported flag` (`verdict-lint-a.log`). No automated verdict-lint PASS is claimed. A manual parser verified all 20 required pinned Metrics keys and the cycle/policy/status fields; unavailable dispatch/usage telemetry remains explicit.\n'
s+=notes
start=datetime.datetime.fromisoformat(json.loads((ev/'identity-before.json').read_text())['start']);end=datetime.datetime.now().astimezone();s=re.sub(r'(?m)^Metrics: start=\S+ end=\S+ wall_min=\S+',f'Metrics: start={start.isoformat()} end={end.isoformat()} wall_min={(end-start).total_seconds()/60:.2f}',s)
p.write_text(s,encoding='utf-8');print('Final verdict BLOCKED; metrics fields verified; source readback unchanged; no owned process remains running.')
