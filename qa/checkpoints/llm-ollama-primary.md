# Checkpoint: llm-ollama-primary (cycle 0, single check)
Original checker: claude-sonnet-subagent, verdict qa/verdicts/llm-ollama-primary.md
Code hashes: packages/providers/src/index.ts blob dfcbd60; packages/providers/tests/ollama.test.ts blob 6bafd15 (HEAD fce4b958, bound head 9feecb55)
Config, fixtures, conftest: none involved. Dependency lock: unchanged by this unit.
Environment: node 24, tsx, run under scripts/vc-testlock.sh.
- `npx tsx --test --test-concurrency=1 tests/ollama.test.ts` (packages/providers): 60 collected, 60 pass.
- `npx tsc --noEmit` (packages/providers): exit 0.
- Falsification C1 in a copy: line 2072 back to `JSON.parse(content)`: 54 pass, 6 fail (twice: LF run and CRLF-preserving run); restored identical.
- Own probe scripts (stubbed fetch): qa/evidence/llm-ollama-primary/probe*.out.txt.
- Live: probe HTTP 200; extraction attempt B HTTP 200, 2998 ms, 3 facts.
