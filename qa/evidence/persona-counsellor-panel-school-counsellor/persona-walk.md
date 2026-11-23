# school-counsellor (en) - counsellor-panel
Walked by the checker in its own browser on 2026-11-22, demo mode, /sessions/live on 127.0.0.1:3193. Raw record: ../browser-counsellor-panel-2026-11-22-checker/report.json.
| Screen | What they tried | What blocked them | Severity |
|---|---|---|---|
| /sessions/live | the pre-brief 'Already known' (3 profile facts), Sources on a card, the transcript table | profile and KB source ids are not resolved to their fact (spec Q2, not in this unit) | low (known) |
| unknown student id (API) | POST with an id not in the demo | 403 consent_required, no card, nothing read | none |
