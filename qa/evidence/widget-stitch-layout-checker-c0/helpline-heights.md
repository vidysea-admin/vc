# Checker cycle 0: is the 14416 / 112 line inside the panel? (widget-stitch-layout, v1.2.0 at eb88fec6)

Instrument: Playwright (Chromium), own tab, fixture stub server (NOT the real API) at 127.0.0.1:5290, width 360.
Test = `.help` span bounding box inside `.panel` bounding box, after clicking the launcher bubble. Base = v1.1.0 (da97efbb) served in place of the script.

## Anonymous, new v1.2.0 (viewport height -> helpline inside panel)
300 no (help 221-254, panel bottom 220) | 320 no (221-254 vs 240) | 340 yes | 346 yes | 360 yes | 400 yes | 520 yes
Boundary: first fails at height 339 or below.

## Anonymous, base v1.1.0 (footer box inside panel; helpline text present)
300 no (foot bottom 221, panel 220) | 320 yes | 330 yes | 340 yes | 360 yes

## Signed-in, new v1.2.0 (fixture fetch), width 360
| height | sheets closed | Past chats open | What I remember open |
| 360 | in | OUT (sessions 52 px, memory 0 px, log 24 px) | in |
| 400 | in | in | in |
| 520 | in | in | in |
| 640 | in | in | in |

Reading: at 360x640, 360x520, 380x640 and 1280x800 the helpline is always inside the panel. It is cut off by the panel's overflow:hidden when the viewport is 339 px high or less (a phone held sideways), and in the signed-in Past chats sheet at 360 high. The base fit down to 320 px high, so there is a window of about 320 to 339 px where v1.1.0 showed the helpline and v1.2.0 does not.
