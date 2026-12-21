# Hardware validation checklist

Nothing below has been done. Record results in a copy of this file with the date, glasses software version and Meta AI app version.

## Before you start

- [ ] Ray-Ban Display on software v125 or later, Meta AI app v272 or later, and a Neural Band
- [ ] Developer account verified (business or identity) and Developer Mode on
- [ ] Host only `app/probe/index.html` on a public HTTPS URL (any static host). It has no keys and makes no requests
- [ ] In the Meta AI app, add it with **Connect Web App**, then open it from the app grid

## Probe: log what really happens

| # | Do | Expected from docs | Result |
| --- | --- | --- | --- |
| 1 | Open the app | viewport near 600 × 600 | |
| 2 | Try each band and captouch gesture, one at a time | arrows and Enter; note which gesture gives which | |
| 3 | Double-pinch and double-tap | unknown; record anything logged | |
| 4 | Select the text field, handwrite, commit | composer opens; `input` and `change`; no character keys | |
| 5 | Note the order and count of `input`/`change` | unknown | |
| 6 | Repeat, then cancel the composer | unknown; field should not commit | |
| 7 | Press Back inside the composer, then on the page | composer closes first; then `popstate` | |
| 8 | **Speak**, then **Stop** mid-sentence | audible; `speech end` after stop | |
| 9 | **Storage**, close the app, reopen, **Storage** again | previous value shown | |
| 10 | Switch away while speaking | unknown; note events and audio | |

## Then, with the app (needs the hosting work in [architecture](architecture.md#not-built-needed-before-glasses-can-use-it))

- [ ] `fetch` to your own HTTPS endpoint over Wi-Fi and over phone tether
- [ ] `change` alone is enough to reach the review screen; adjust `public/adapters/webapp.js` if not
- [ ] Every control is reachable with arrows and Enter only
- [ ] Back from review, sending and reply returns to the start and cancels
- [ ] Text is readable indoors and outdoors; long answers page correctly
- [ ] Read aloud is audible and stoppable
- [ ] 20 handwritten questions: how many need no edit (target 80%), and median time to answer (target under 15 s)
- [ ] Airplane mode shows a clear error and keeps the question
