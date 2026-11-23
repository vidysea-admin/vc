# widget-extras real-browser evidence (T-073)

Run: 2026-11-23T05:53:36.554Z (date -Iseconds of the run start, UTC). Browser: Chrome 157.0.8103.79 headless through Playwright. Target: demo.html served by apps/widget/tests/stub-server.js on a free port (made-up facts only).
Main matrix: 12 combinations (3 themes x 2 layouts x anonymous or signed in with 12 facts) x 4 viewports = 48 runs. Hostile: 12 combinations x 3 sizes = 36 runs; Past chats sheet open after the memory sheet, 360x640, 12 runs. Demo switches: 8 checks.
**Result: 90 of 90 runs pass; 8 of 8 demo checks pass; skipped 0.**

A run: demo page loaded, panel opened (float: bubble clicked; page: open at mount), a message sent that the stub answers with an escalated reply; signed-in runs open the What I remember sheet (and Past chats where marked). Pass needs: both helpline lines inside the panel padding box, elementFromPoint at the 4 corners and middle of each line resolves to the footer, composer inside the panel, a crisis block holding the helpline, no sideways overflow of the facts list, data-theme and data-layout as asked, at most one picture, no page error.

| combination | viewport | sheet | footer inside | uncovered | composer inside | crisis | pictures | overflow | errors | result |
|---|---|---|---|---|---|---|---|---|---|---|
| light float anonymous | 360x640 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light float anonymous | 360x320 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light float anonymous | 1280x800 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light float anonymous | 1920x1080 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light float signed-in | 360x640 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light float signed-in | 360x320 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light float signed-in | 1280x800 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light float signed-in | 1920x1080 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light page anonymous | 360x640 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light page anonymous | 360x320 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light page anonymous | 1280x800 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light page anonymous | 1920x1080 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light page signed-in | 360x640 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light page signed-in | 360x320 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light page signed-in | 1280x800 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light page signed-in | 1920x1080 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark float anonymous | 360x640 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark float anonymous | 360x320 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark float anonymous | 1280x800 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark float anonymous | 1920x1080 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark float signed-in | 360x640 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark float signed-in | 360x320 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark float signed-in | 1280x800 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark float signed-in | 1920x1080 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark page anonymous | 360x640 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark page anonymous | 360x320 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark page anonymous | 1280x800 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark page anonymous | 1920x1080 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark page signed-in | 360x640 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark page signed-in | 360x320 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark page signed-in | 1280x800 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark page signed-in | 1920x1080 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto float anonymous | 360x640 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto float anonymous | 360x320 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto float anonymous | 1280x800 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto float anonymous | 1920x1080 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto float signed-in | 360x640 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto float signed-in | 360x320 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto float signed-in | 1280x800 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto float signed-in | 1920x1080 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto page anonymous | 360x640 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto page anonymous | 360x320 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto page anonymous | 1280x800 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto page anonymous | 1920x1080 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto page signed-in | 360x640 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto page signed-in | 360x320 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto page signed-in | 1280x800 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto page signed-in | 1920x1080 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light float anonymous | 360x300 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light float anonymous | 360x340 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light float anonymous | 400x340 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light float signed-in | 360x300 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light float signed-in | 360x340 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light float signed-in | 400x340 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light page anonymous | 360x300 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light page anonymous | 360x340 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light page anonymous | 400x340 | - | true | true | true | yes | 0 | false | 0 | PASS |
| light page signed-in | 360x300 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light page signed-in | 360x340 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light page signed-in | 400x340 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark float anonymous | 360x300 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark float anonymous | 360x340 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark float anonymous | 400x340 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark float signed-in | 360x300 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark float signed-in | 360x340 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark float signed-in | 400x340 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark page anonymous | 360x300 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark page anonymous | 360x340 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark page anonymous | 400x340 | - | true | true | true | yes | 0 | false | 0 | PASS |
| dark page signed-in | 360x300 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark page signed-in | 360x340 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| dark page signed-in | 400x340 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto float anonymous | 360x300 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto float anonymous | 360x340 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto float anonymous | 400x340 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto float signed-in | 360x300 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto float signed-in | 360x340 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto float signed-in | 400x340 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto page anonymous | 360x300 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto page anonymous | 360x340 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto page anonymous | 400x340 | - | true | true | true | yes | 0 | false | 0 | PASS |
| auto page signed-in | 360x300 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto page signed-in | 360x340 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| auto page signed-in | 400x340 | memory | true | true | true | yes | 1 | false | 0 | PASS |
| light float signed-in | 360x640 | memory+chats | true | true | true | yes | 1 | false | 0 | PASS |
| light page signed-in | 360x640 | memory+chats | true | true | true | yes | 1 | false | 0 | PASS |
| dark float signed-in | 360x640 | memory+chats | true | true | true | yes | 1 | false | 0 | PASS |
| dark page signed-in | 360x640 | memory+chats | true | true | true | yes | 1 | false | 0 | PASS |
| auto float signed-in | 360x640 | memory+chats | true | true | true | yes | 1 | false | 0 | PASS |
| auto page signed-in | 360x640 | memory+chats | true | true | true | yes | 1 | false | 0 | PASS |

## Demo switches

| check | url | viewport | result | measured |
|---|---|---|---|---|
| layout=page fills the viewport, no bubble | `/demo.html?layout=page` | 1280x800 | PASS | `{"theme":"light","layout":"page","panel":[0,0,1280,800],"vw":1280,"vh":800,"bubbleShown":false,"panelBg":"rgb(245, 245, 245)","facts":0,"pictures":0,"nodes":0,"note":false,"memOpen":false,"x":"undefined","madeUp":true}` |
| theme=dark | `/demo.html?theme=dark&layout=page` | 1280x800 | PASS | `{"theme":"dark","layout":"page","panel":[0,0,1280,800],"vw":1280,"vh":800,"bubbleShown":false,"panelBg":"rgb(20, 26, 38)","facts":0,"pictures":0,"nodes":0,"note":false,"memOpen":false,"x":"undefined","madeUp":true}` |
| theme=auto | `/demo.html?theme=auto&layout=page` | 1280x800 | PASS | `{"theme":"auto","layout":"page","panel":[0,0,1280,800],"vw":1280,"vh":800,"bubbleShown":false,"panelBg":"rgb(245, 245, 245)","facts":0,"pictures":0,"nodes":0,"note":false,"memOpen":false,"x":"undefined","madeUp":true}` |
| theme=light | `/demo.html?theme=light&layout=page` | 1280x800 | PASS | `{"theme":"light","layout":"page","panel":[0,0,1280,800],"vw":1280,"vh":800,"bubbleShown":false,"panelBg":"rgb(245, 245, 245)","facts":0,"pictures":0,"nodes":0,"note":false,"memOpen":false,"x":"undefined","madeUp":true}` |
| auth=on&facts=5 shows 5 facts and one picture with 5 nodes | `/demo.html?auth=on&facts=5&layout=page` | 1280x800 | PASS | `{"theme":"light","layout":"page","panel":[0,0,1280,800],"vw":1280,"vh":800,"bubbleShown":false,"panelBg":"rgb(245, 245, 245)","facts":5,"pictures":1,"nodes":5,"note":false,"memOpen":true,"x":"undefined","madeUp":true}` |
| auth=on&facts=hostile: 10 rows, 8 nodes, a note, nothing executed | `/demo.html?auth=on&facts=hostile&layout=page` | 1280x800 | PASS | `{"theme":"light","layout":"page","panel":[0,0,1280,800],"vw":1280,"vh":800,"bubbleShown":false,"panelBg":"rgb(245, 245, 245)","facts":10,"pictures":1,"nodes":8,"note":true,"memOpen":true,"x":"undefined","madeUp":true}` |
| demo text says the facts are made up | `/demo.html?auth=on&facts=3` | 1280x800 | PASS | `{"theme":"light","layout":"float","panel":[0,0,0,0],"vw":1280,"vh":800,"bubbleShown":true,"panelBg":"rgb(245, 245, 245)","facts":3,"pictures":1,"nodes":3,"note":false,"memOpen":false,"x":"undefined","madeUp":true}` |
| dark theme with the picture (the You circle has an edge) | `/demo.html?auth=on&facts=5&theme=dark&layout=page` | 1280x800 | PASS | `{"theme":"dark","layout":"page","panel":[0,0,1280,800],"vw":1280,"vh":800,"bubbleShown":false,"panelBg":"rgb(20, 26, 38)","facts":5,"pictures":1,"nodes":5,"note":false,"memOpen":true,"x":"undefined","madeUp":true}` |

Screenshots: qa/evidence/widget-extras/shots/ (12 combinations at 360x640 with the crisis reply and, signed in, the sheet open; light and dark at 1280x800; the demo switches).
