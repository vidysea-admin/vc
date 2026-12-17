# Verdict: FAIL

Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
Head: `013be784f3b6dd465081bd233cba808d4b366513`
Base: `ade21b393448c69c21dc024f551669ac86a1b5d9`
Tier: L
Checker: vc-compare17-c0-b

## Blocking finding — B2 Hindi Course Compare guidance

An explicit Hindi Course Compare request falls through to generic personal-advice sign-in guidance when the guest classifier is unavailable.

| Synthetic guest request | Actual result |
|---|---|
| कॉलेज की तुलना कहाँ करूँ? | `ok`, College Compare URL and Hindi sign-in guidance |
| कोर्स की तुलना कहाँ करूँ? | `sign_in_required`, generic advice, empty sources |
| कोर्स की तुलना कहाँ करें? | Same failure |
| मैं कोर्स की तुलना कहाँ कर सकता हूँ? | Same failure |

`packages/engine/src/tools/catalog.ts:1139–1143` has a Hindi location rule for College Compare but lacks the corresponding Course Compare rule. Consequently, `toolLocation()` returns undefined at `packages/engine/src/student/graph.ts:5270`.

The configured synthetic general classifier produced Course Compare guidance. The missing deterministic route remains reproducible without it. This is an existing coverage gap affecting the requested acceptance criterion. No authentication bypass was observed.

## Independent execution

From `packages/engine`:

```powershell
node --import tsx --test --test-reporter=tap --test-concurrency=1 --test-name-pattern="Compare|compare|public tool|tool-refresh|guest tool|tool promo|University Finder|student-only|signed-in|guest ask|recipe" tests/navigate.test.ts tests/tool-catalog.test.ts tests/guest-tool-promo.test.ts tests/pathlynks-tools.test.ts tests/ingest-routes.test.ts tests/signed-in-partner-tools.test.ts
```

```text
# tests 56
# pass 56
# fail 0
# cancelled 0
# skipped 0
# duration_ms 38773.3502
exit=0
```

Additional independent synthetic checks confirmed:

- Both Compare pages suppress guest automatic navigation.
- Both signed-in Vidysea commands open their correct destinations.
- University Finder remains public and PathLynks Career Compare retains its destination.
- Across 24 anonymous API graph and schema probes, no forbidden writes occurred. Disabled invitations suppressed sign-in wording and signed-in tool cards.
- Explicit Compare URLs can remain in invite-off messages as manually selectable links.

## Falsification and reproduction

From `apps/api`:

```powershell
$OutputEncoding=[System.Text.UTF8Encoding]::new($false)
@'
import {buildAnonymousGraphDeps as deps} from './src/anonymous.ts';
import {recordingKb,kbAnswerProvider,SKILLS_DIR,SPEAKERS,NOW} from './tests/anonymous-fixtures.ts';
import {runStudentTurn} from '@vc/engine';
import assert from 'node:assert/strict';
const d=deps({kb:recordingKb(),provider:kbAnswerProvider(),skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,counter:{increment:async()=>{}}});
for(const [text,label] of [['कॉलेज की तुलना कहाँ करूँ?','College'],['कोर्स की तुलना कहाँ करूँ?','Course']]){
 const {response:r}=await runStudentTurn(d,{mode:'anonymous',publicPartner:'vidysea-dev',text,invite:true});
 console.log(text,r.state,r.sources.map(s=>s.url));
 assert.equal(r.hostAction,undefined);
 assert.ok(r.message.includes(label+' Compare') && /साइन[ -]?इन/u.test(r.message));
}
'@ | node --import tsx --input-type=module
```

```text
कॉलेज की तुलना कहाँ करूँ? ok [ 'https://dev-new.vidysea.com/college-compare' ]
कोर्स की तुलना कहाँ करूँ? sign_in_required []
AssertionError [ERR_ASSERTION]: false == true
exit=1
```

A separate in-memory falsification injected a Compare `hostAction` into a copied response. The guard rejected it and accepted the original response again. No source mutation occurred.

## Evidence limits

All seven changed file hashes matched the supplied handoff. HEAD remained unchanged.

Existing TAP reports showed 260/260 engine, 54/54 API and 45/45 expanded catalog tests passing. These are maker evidence. I independently reran the 56 focused tests above. The shared lock required a filesystem write that the sandbox denied, and escalation approval failed. I therefore did not rerun the complete API file or claim independent HTTP-level acceptance.

No full suite, external calls, credentials, real student data, edits or deployment.

**Required repair:** Add deterministic Hindi Course Compare location coverage and demonstrate correct tool-specific guidance with invitations enabled, suppression with invitations disabled, and no guest automatic navigation.

Metrics: start=2026-12-17T14:06:53+05:30 end=2026-12-17T14:13:41+05:30 wall_min=6.8 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=14 check_min=6.8 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=408 mutants=1 defects_unit=1 defects_6c=0
