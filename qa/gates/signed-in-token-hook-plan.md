# Gate: approve the signed-in token plan (D-152 item 1)
Opened: 2026-11-25T12:55:11+05:30 (maker tick; time read from the shell)
Blocks: every line of code for `signed-in-token-hook` (qa/QUEUE.md). A multi-file login change needs the owner's approval of the written plan first.

## Question
Is the plan in `docs/features/signed-in-token-hook/plan.md` approved, with these seven defaults?

| # | Question | Recommended default |
|---|---|---|
| 1 | Vidysea has no record of guardian consent. What do Vidysea students under 18 get? | They can chat, but nothing they write is stored and they have no memory or past chats, until Vidysea records consent |
| 2 | Pathlynks consent: only "granted", or also schools where the consent step is switched off? | Only "granted" |
| 3 | Token lifetime | 10 minutes; VC refuses anything over 15 |
| 4 | How VC gets each site's public key | A fixed list on the partner record, added with the CLI; a key address later |
| 5 | Who makes each site's key pair and who registers the public key | Each site team makes and keeps its private key; VC ops add the public key |
| 6 | Calls with a valid token but no browser address (scripts) | Allowed |
| 7 | After the build, close the "token issuer and key rotation" question in docs/intent.md:66 and ARCHITECTURE.md Q5 | Yes, through a new decisions entry that authorizes those sections |

## Answer format
"ok" in chat accepts the plan with all seven defaults. Otherwise name the numbers to change. The maker appends `Answered:` here before any code.

Answered: 2026-11-25 — the plan goes ahead; questions 1 and 2 are parked — owner in chat, about 13:00 IST: "leave the concent thing for now , this is not our take, ye sing in k time dekh loo otherwise , and vidysea mai nhi hai kyuki mostly the user there are all 18+ and this one is really not taking any such recommendations or data for personal prefrences".
- The maker's reading: no new consent work, and no change to VC's existing consent rule. The site's token states what the site already knows, which is what the defaults for 1 and 2 already do.
- He did not say "ok" in that word. He raised no objection to the plan or to defaults 3 to 7, and the maker told him it reads the reply as the go-ahead.
- D-153 item 4.
