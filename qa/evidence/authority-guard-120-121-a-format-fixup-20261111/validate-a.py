import datetime
import hashlib
import json
import pathlib
import re
import subprocess
import time

ROOT = pathlib.Path(__file__).resolve().parents[3]
OUT = pathlib.Path(__file__).resolve().parent
OLD = ROOT / 'qa/evidence/authority-guard-120-121-a'
START = datetime.datetime.now().astimezone().isoformat()
T0 = time.monotonic()

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def command(label, args):
    t = time.monotonic()
    result = subprocess.run(args, cwd=ROOT, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, timeout=60)
    log = OUT / (label + '-a.log')
    log.write_bytes(result.stdout)
    return dict(argv=args, cwd=str(ROOT), exit=result.returncode,
                output=result.stdout.decode('utf-8', 'replace'),
                log=str(log.relative_to(ROOT)), sha256=sha(log),
                seconds=round(time.monotonic() - t, 3))

before = json.loads((OLD / 'identity-before.json').read_text())
final = json.loads((OLD / 'identity-final-a.json').read_text())
manifest = ROOT / 'qa/manifests/authority-guard-120-121.md'
verdict = ROOT / 'qa/verdicts/authority-guard-120-121.a.md'
assert not (OUT / 'verdict-before-format-fixup-a.md').exists(), 'Preserve existing evidence'
(OUT / 'verdict-before-format-fixup-a.md').write_bytes(verdict.read_bytes())
(OUT / 'manifest-at-format-fixup-a.md').write_bytes(manifest.read_bytes())
text = manifest.read_text(encoding='utf-8')
assert re.search(r'^Status: ready-for-check$', text, re.M)
assert re.search(r'^Fix cycle: 0\b', text, re.M)
assert 'Policy-Version: proportional-verification/2026-10-19.17' in text
assert 'Adapter: codex-native/2026-10-05.3' in text
assert 'Dual check: required' in text

bad = [f for f, h in before['inputs'].items() if sha(ROOT / f) != h]
assert not bad, bad
expected_copy = dict(before['inputs'])
expected_copy.update(final['qa_control_tests'])
expected_copy.update(final['skill_fixture_hashes'])
copies = [OLD / 'copy'] + [OLD / ('mutant-' + label) for label in
          ['A1-selector', 'A2-wiring', 'A3-publication', 'A4-legacy', 'A5-types']]
copy_checks = {}
for copy in copies:
    bad = [f for f, h in expected_copy.items() if sha(copy / f) != h]
    assert not bad, (str(copy), bad)
    copy_checks[str(copy.relative_to(ROOT))] = dict(files=len(expected_copy), mismatches=[])
for f, h in final['skill_fixture_hashes'].items():
    assert sha(ROOT / f) == h
pins = dict(re.findall(r'`(packages/[^`]+)` SHA256 `([a-f0-9]{64})`', text))
assert len(pins) == 7
for f, h in pins.items():
    assert sha(ROOT / f) == h == before['inputs'][f]
digest = hashlib.sha256('\n'.join(f + ' ' + h for f, h in sorted(pins.items())).encode()).hexdigest()
assert digest == final['source_digest']

links = re.findall(r"-Path '([^']+)' -Target '([^']+)'", (OLD / 'junctions-a.ps1').read_text())
assert links
bad = [(a, b) for a, b in links if pathlib.Path(a).resolve() != pathlib.Path(b).resolve()]
assert not bad, bad
commands = {}
commands['head'] = command('head', ['git', 'rev-parse', 'HEAD'])
assert commands['head']['output'].strip() == before['head'] == final['head']
commands['node'] = command('node', ['node', '--version'])
assert commands['node']['output'].strip() == before['environment']['node']
assert before['environment']['os'] == 'nt'
commands['policy'] = command('policy', ['node', 'C:/Users/Lenovo/.agents/skills/maker/tools/tick.mjs', '--policy-check'])
commands['manifest-lint'] = command('manifest-lint', ['node', 'C:/Users/Lenovo/.agents/skills/maker/tools/tick.mjs', '--lint-manifest', str(manifest.relative_to(ROOT))])
commands['scope'] = command('scope', ['git', 'diff', '--check', '--', *pins])
assert all(c['exit'] == 0 for c in commands.values()), commands
protocols = {
    'checker': ('835d6a2764c50567b4573c7aa8f4f991430e2240a46107256b4a07d934799cf1'),
    'maker': ('236bc0e7c075f9729ef464dbd8aa2bdbec02754e95e228c936480c96d4c8fe39'),
}
for name, h in protocols.items():
    assert sha(pathlib.Path('C:/Users/Lenovo/.agents/skills') / name / 'SKILL.md') == h
plans = {
    'qa/.delivery/briefs/authority-guard-120-121-plan.md': '31538758812f5e836ee70dce5c61ccea3a18ab13a2f2271d49636b4ff7864caa',
    'qa/verdicts/authority-guard-plan-20261111.md': '873fa65c61d40cf67d7d545f514f3deb903d54dc2882b9a14b4f356b8096a5ba',
}
for f, h in plans.items():
    assert sha(ROOT / f) == h

falsifications = json.loads((OLD / 'falsification-a.json').read_text())
assert len(falsifications) == 5
for row in falsifications:
    assert row['green']['exit'] == row['restored']['exit'] == 0
    assert row['red']['exit'] in [1, 2]
    assert row['restored_byte_identical']
    assert sha(pathlib.Path(row['green']['cwd']) / row['path']) == row['sha256_before'] == row['sha256_restored']
    for stage in ['green', 'red', 'restored']:
        assert row[stage]['command'][1] == 'scripts/vc-testlock.sh'

logs = ['db-green-a.log', 'engine-green-fixtures-a.log', 'db-types-a.log',
        'engine-types-a.log', 'contracts-a.log', 'own-db-executed-a.log',
        'own-engine-executed-a.log']
logs += [row[stage]['log'] for row in falsifications for stage in ['green', 'red', 'restored']]
log_evidence = {name: dict(sha256=sha(OLD / name), tail=(OLD / name).read_text(errors='replace').splitlines()[-9:]) for name in logs}
for name, count in [('db-green-a.log', 74), ('engine-green-fixtures-a.log', 66),
                    ('own-db-executed-a.log', 1), ('own-engine-executed-a.log', 5)]:
    body = (OLD / name).read_text(errors='replace')
    for metric, expected in [('tests', count), ('pass', count), ('fail', 0), ('cancelled', 0), ('skipped', 0)]:
        assert re.search(r'\b' + metric + r'\s+' + str(expected) + r'\b', body), (name, metric)
record = dict(start=START, end=datetime.datetime.now().astimezone().isoformat(),
              measured_validation_seconds=round(time.monotonic() - T0, 3),
              previous_verdict_sha256=sha(OUT / 'verdict-before-format-fixup-a.md'),
              manifest_sha256=sha(manifest), head=before['head'], source=pins,
              source_digest=digest, initial_inputs=before['inputs'],
              unchanged_original_inputs=len(before['inputs']),
              unchanged_skill_fixtures=len(final['skill_fixture_hashes']),
              qa_copies=copy_checks, recorded_dependency_links_verified=len(links),
              runtime=before['environment'], protocols=protocols, plans=plans,
              commands=commands, reused_own_log_evidence=log_evidence,
              reused_own_falsification_evidence=falsifications,
              product_test_reexecutions=0, typecheck_reexecutions=0,
              full_suite_runs=0, peer_evidence_read=False,
              note='Same checker A format repair. Reuse own evidence under unchanged source/config/fixture/lock/runtime/selection identity; no builder or peer results substituted. Dependency graph target paths and lock identity checked, not a claim of historical transitive-package blob hashing.')
(OUT / 'revalidation-a.json').write_text(json.dumps(record, indent=2), encoding='utf-8')
print('Ready cycle 0; lint/policy/scope exit 0; original inputs 259 + fixtures 16 unchanged; six QA trees verified.')
print('Own evidence: 140 affected + 6 independent controls; two typechecks; validator; five GREEN/RED/restored floors reused.')
print('Manifest SHA256', record['manifest_sha256'])
print('A source digest', digest)
print('Recorded dependency links verified', len(links))
