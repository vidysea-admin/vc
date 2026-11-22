# T-069 kb-content-query: senior review (returned 2026-11-22, about 11:17 IST)

Reviewer: senior-software-engineer agent, fresh context, read-only. Diff da97efbb..d7f95b99.
Verdict: Warning. No "fix before merge" finding.
Reviewer ran `tsx --test tests/student-port.test.ts tests/kb-client.test.ts` once: 61 pass, 0 fail.
This file is the maker's copy, kept outside the repo until close-out. It is the reviewer's report, shortened; nothing here is a checker verdict.

## Findings (most severe first; all marked "can wait")
1. medium, `mcp/university-kb/src/source-kind.ts:194-202`. The filler list removes two words that are content in counselling questions.
   - "it": "What is the scope of IT in Canada?" sends "scope canada".
   - "may": "May intake in Canada for MS" sends "intake canada ms".
   - Lower risk: "no", "not" ("No GRE universities" sends "gre universities"). The lexical search cannot use negation, and the model still gets the full question.
   - No harm found for "best", "good", "after", "before", "in". "us" is not in the list.
   - Suggested fix: drop "it" and "may" from the list.
2. medium, `kb-client.ts:538` with `:527` and `apps/api/src/main.ts:147-152`. The /search wait is min(timeoutMs, cap). The client's default timeoutMs is 8000, and main.ts passes timeoutMs only when VC_KB_TIMEOUT_MS is set. So setting only VC_KB_SEARCH_TIMEOUT_CAP_MS=12000 still gives 8000.
   - Suggested fix: say in `.env.example:128` that both variables must be raised.
   - Related, older than this diff: `.env.example:126` says VC_KB_TIMEOUT_MS "Unset = 10000"; the code default is 8000.
3. low, `source-kind.ts:215`. The trim regex is quadratic on a long run of non-letter characters inside a word (measured by the reviewer: 20000 chars 262 ms, 100000 chars 6.5 s). Turn text is capped at 4000 (`student-api.ts:144`), about 10 ms worst case. The function is exported.
4. low. A 20 s /search wait plus /route (3.5 s) leaves about 1.5 s of the 25 s turn deadline (`chat.ts:155`). Suggest noting a practical ceiling of about 15 s in the doc. No code change needed.
5. low, `source-kind.ts`. Lowercasing and trailing-"'s" removal are applied without proof that the KB's lexical match is case-insensitive.

## Checked and found correct
- Apostrophes (straight and curly), possessives, numbers, "12th", "10+2", "a-levels", "20,000", an email, "node.js", Devanagari with vowel signs, tabs, newlines, repeated spaces, NBSP.
- Cannot return an empty string; no input found that throws. An all-filler question goes to /search at full length (intended, tested).
- "C++" and "C#" become "c"; ".NET" becomes "net".
- A word the user did not type: only the lowercased and the 's-stripped form.
- Wait setting: order option, env, 4000. 0, negative, fractional, empty, "abc" fall to the next source. 20000 maximum on every source. /ask stays 4000, /route stays 3500. Breaker unchanged.
- Callers: `main.ts:157` (anonymous) and `main.ts:176` (signed-in) both use the changed call. The anonymous route stays search-only.
- The MCP `search_kb` tool (`index.ts:268-308`), `scripts/demo.ts:110` and `packages/engine/evals/coverage.ts` call client.search with the raw query: no content words, but the MCP tool does get the new wait setting. No test covers that.
- Nothing found that logs, counts, caches or compares the query text after this point.
- Behaviour shift: DEFAULT_SEARCH_SCORE_THRESHOLD is 1.0 (`graph.ts:834`). With fewer query words, more turns reach 1.0. Nothing in the diff measures this.

## Tests
- The new tests assert what reaches a fake KB server (`q`, route on and off) and the actual setTimeout delays. No existing assertion removed or weakened.
- Missing: "IT" / "May"; the anonymous client with the env wait setting; the MCP `search_kb` path; breaker opening on a timeout at the raised wait; very long or punctuation-heavy input.

## Open questions
- Is the KB's lexical /search case-insensitive?
- Does the KB split words on hyphens and slashes?
