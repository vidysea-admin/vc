# Gate: the Gemini monthly spending cap is reached
Opened: 2026-11-25T12:55:11+05:30 (maker tick; time read from the shell)
Blocks: every model call of the local VC (answers, the safety screen, memory, language routing, web grounding). Step 2 repairs cannot be measured while it lasts. A deployed VC on the same Google project would fail the same way.

## Facts (25 Nov, two synthetic calls, about 1 s each; no key value was displayed)
- Gemini answers HTTP 429 `RESOURCE_EXHAUSTED`: the project "has exceeded its monthly spending cap".
- Settings involved: `VC_LLM_PROVIDER`, `VC_LLM_MODEL`, `GEMINI_API_KEY`.
- It is a spend cap on the Google project, not a per-minute limit, so a retry or a short wait does not clear it.
- Today's walk failures that follow from it: the careers answer replaced by the crisis text, memory not saved, answers without a source (qa/evidence/t057-demo.md, Root causes).
- Not known: when the cap was reached; whether the settings copy mailed to the vendor uses the same key (that copy is never opened).

## Options
- **(a) [recommended]** Raise the spending cap for that Google project. Needs whoever owns its billing.
- **(b)** Put a key from another project with headroom into `GEMINI_API_KEY`. The owner edits the settings file; the maker never handles the value.
- **(c)** Wait for the monthly reset. Chat answers cannot be tested until then.

## Answer format
"a", "b" or "c" in chat, or "done" once the cap is raised. The maker appends `Answered:` here and re-runs the two-call check.

Answered: 2026-11-25 — a different provider, none of a/b/c as written — owner in chat, about 13:00 IST: "jab tak gemini nhi hai use OLLama api key and make it primary". Ollama becomes the primary model provider until Gemini is available again. The cap itself is not raised by this answer, so parts that only Gemini provides stay down. D-153 item 1; queue row `llm-ollama-primary`.

## Done, 2026-11-25 (local settings file only; D-154 item 1)
- Changed by name, no value displayed:
  - `VC_LLM_PROVIDER`: gemini -> litellm. `VC_LLM_MODEL`: gemini-2.5-flash -> glm-5.3-flash.
  - New: `VC_LLM_BASE_URL` (the Ollama OpenAI-style address), `VC_CONCERN_MODEL` (glm-5.3-flash), `VC_LLM_API_KEY` (the same value as `OLLAMA_API_KEY`, copied inside the file).
  - `VC_TEXT_CHAIN` was already set. It is no longer ignored, so the student surfaces use it.
- To go back to Gemini: delete the marked block at the end of the file and uncomment the two earlier lines.
- Verified through the launcher's own loaders, six synthetic calls:

  | Role | Route | Result |
  |---|---|---|
  | Safety screen, ordinary careers sentence | base provider, glm-5.3-flash | clear, 3.1 s |
  | Safety screen, invented crisis sentence | base provider, glm-5.3-flash | flagged by the model, 3.7 s |
  | Answer draft | text chain, first model | passes, 2.3 s |
  | Language detection, Hinglish | text chain, first model | correct, 1.1 s (its limit is 1.5 s) |
  | Student fact extraction (memory) | text chain, both models | failed at first; **passes** after commit f61272e7 (first model in the chain, 3.7 s, 2 facts kept) |

- Why memory failed: both models wrap their JSON in a code fence, and the native Ollama provider parsed the reply without removing it (packages/providers/src/index.ts:2071). The other provider path already removed the fence. Fixed in commit f61272e7 (queue row `llm-ollama-primary`, manifest `qa/manifests/llm-ollama-primary.md`): the native provider now uses the same reply parser, and a live extraction passes the schema. Senior review: Approve. The checker's verdict is still to come.
- Stays down: web grounding and voice. Both are Gemini-only and both were already off in the local file.
- Not covered: the monthly cap setting covers the text chain only. Safety-screen, summary and card calls are not metered.
- Not tested: Hindi in Devanagari; rewriting, summaries and cards (same two routes).
- The deployed service is unchanged so far. The owner approved Ollama for the live server too, until Gemini is back (2026-11-25, D-155 item 2; before that, D-122 covered the local demo only). The live server needs two things: a build that contains f61272e7, and the same settings from the vendor. The vendor gets the setting names in one mail, sent only after the owner approves its text. The processor register line is with the checker (qa/feedback-inbox.md).
