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

## Then, with the app

Follow [setup](setup.md) with **Simulated** replies first, so failures cost nothing. Note pass, fail or what happened.

### Open and write
- [ ] Curlew installs with **Connect Web App** and opens from the app grid
- [ ] The readiness line appears and is legible indoors and outdoors
- [ ] Every control is reachable with arrows and Enter only
- [ ] The system composer opens from the text field; `change` alone reaches the review screen (if not, adjust `public/adapters/webapp.js`)
- [ ] Back from review, sending and reply returns to the start and cancels
- [ ] Long answers page correctly

### Connect
- [ ] `fetch` to the hosted link works over Wi-Fi
- [ ] And over phone tether
- [ ] **Connect AI**: the pairing code can be entered with handwriting
- [ ] The pairing survives closing and reopening the app
- [ ] Revoking the glasses from the phone returns them to the pairing screen
- [ ] Airplane mode shows a clear error and keeps the question; **Try again** recovers

### Hear it on the glasses
- [ ] The answer plays by itself after **Send** (if it says blocked, does **Play** work?)
- [ ] **Stop** and **Replay** work; **Voice off** stays off after reopening
- [ ] Speech continues, or not, when the display sleeps
- [ ] With headphones paired to the glasses, where does the sound go?

### Hear it on the phone
Record phone model, OS and browser.
- [ ] **Start listening** says “Listening.”
- [ ] A question sent from the glasses arrives and is spoken, with seconds from Send to speech
- [ ] With AirPods selected on the phone, it plays in the AirPods
- [ ] Removing an AirPod or disconnecting mid-answer: what happens, and does **Play** recover?
- [ ] An incoming call or music playing: what happens?
- [ ] Phone locked, then unlocked: does listening resume?
- [ ] Glasses and phone speaking together: is one voice enough (**Voice off**)?

### Quality
- [ ] 20 handwritten questions: how many need no edit (target 80%), and median time to answer (target under 15 s)
- [ ] One real provider question, after setting a spending limit
