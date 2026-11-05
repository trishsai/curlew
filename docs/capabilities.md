# Capabilities: documented, tested, unknown

Read from official pages on 21 and 22 December 2026. "Documented" means the vendor says so. It does **not** mean it was tried on hardware; nothing was.

## Meta Ray-Ban Display web apps

| Capability | Status | Source |
| --- | --- | --- |
| Handwriting, dictation or keyboard into text fields through the system composer; app gets committed `input`/`change`, no per-character keys | Documented | [Input](https://wearables.developer.meta.com/docs/develop/webapps/build/input-and-navigation) |
| `keydown` for four arrows and `Enter` | Documented | same |
| Back handled by the system (`history.back()`); middle tap opens the system menu | Documented | same |
| Which band gesture produces which key | **Not documented** | |
| Double-tap or double-pinch for apps | **Not documented** | |
| Launching an app by gesture or in the background | **Not documented**; the app grid is the documented way | [Setup](https://wearables.developer.meta.com/docs/develop/webapps) |
| Raw EMG, decoder access, custom handwriting training | **Not documented** | |
| 600 × 600 additive display | Documented | [Display](https://wearables.developer.meta.com/docs/develop/webapps/build/display-and-layout/) |
| `speechSynthesis` subset: one en-US voice; `volume` ignored; `cancel()` fires `end` | Documented | [Text to speech](https://wearables.developer.meta.com/docs/develop/webapps/build/text-to-speech/) |
| Speech: `rate` clamped to 0.1–10; `boundary`/`mark` don't fire; pause and resume restart; errors include `not-allowed`; start optional speech from a clear user action | Documented | same |
| HTML audio, Web Audio or headphones paired to the glasses | **Not documented** | |
| Haptics or band vibration from a web app | **Not documented** | |
| Microphone with `getUserMedia` (v131+), not used by Curlew | Documented | [Camera and mic](https://wearables.developer.meta.com/docs/develop/webapps/build/camera-and-mic/) |
| `localStorage` for small strings; can be cleared by the system | Documented | [Storage](https://wearables.developer.meta.com/docs/develop/webapps/build/storage-and-offline-support/) |
| Public HTTPS URL required | Documented | [Setup](https://wearables.developer.meta.com/docs/develop/webapps) |
| CORS, WebSocket and networking rules on the glasses | **Not documented** | |
| Developer account verification required from 9 December 2026 | Documented | [Setup](https://wearables.developer.meta.com/docs/develop/webapps) |

Meta also publishes a [Chrome simulator extension](https://wearables.developer.meta.com/docs/develop/webapps/test/); Curlew has not been run in it. The native iOS/Android Device Access Toolkit was not researched.

## AI providers

| Topic | Status | Source |
| --- | --- | --- |
| OpenAI API: bearer API key; keep it out of client code | Documented | [Reference](https://developers.openai.com/api/reference/overview#authentication) |
| "Sign in with ChatGPT" plan usage for open-source and locally hosted apps: preview, loopback OAuth, streaming required, limits apply | Documented, **implemented, not tried with a real account** | [Overview](https://developers.openai.com/siwc/token-sharing-open-source), [limits](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) |
| Same for paid or remotely hosted apps | Needs OpenAI approval | [Request](https://developers.openai.com/siwc/request-client-id) |
| Claude API: Console API key | Documented | [Authentication](https://platform.claude.com/docs/en/manage-claude/authentication) |
| Claude.ai login or Free/Pro/Max credentials in third-party apps | **Not permitted** | [Policy](https://code.claude.com/docs/en/legal-and-compliance) |

Curlew never asks for a password and never reads another app's tokens.

**ChatGPT sign-in** runs only in the locally run app; plan credentials are never sent to a hosted server. Ollama (local models) is also supported and was tested against fake responses only.

The [official web app toolkit](https://github.com/meta/meta-wearables-webapp) (read at commit `eba92eb`) agrees: a pinch arrives as `Enter`, there is no in-app Back button to design, and the composer opens only after the wearer focuses a field and activates it. It does not add gestures, haptics or background launch.

## Curlew's status

| Feature | Implemented | Documented by Meta | Simulated and tested | Verified on hardware |
| --- | --- | --- | --- | --- |
| Open from the app grid, readiness line | Yes | Yes | Yes | No |
| Handwrite, review, send | Yes | Yes | Yes | No |
| Short answer on the lens | Yes | Yes | Yes | No |
| Read aloud on the glasses | Yes | Yes | Speech stubbed | No |
| Answer spoken on a paired phone or computer | Yes | Not Meta's concern | Speech stubbed | No |
| AirPods playback from the phone | Uses the phone's output | Not Meta's concern | No | No |
| Double tap, band vibration, gesture launch, background | No | No | No | No |
| Phone pairing directly to the band | No | No | No | No |
| Other display glasses | Interface only | Depends on vendor | Paging only | No |

## What has been tested

| Item | How | Not covered |
| --- | --- | --- |
| Session, consent, cancel, corrections, history, paging | `npm test` | |
| Server checks, origin and path protection, timeout | `npm test` over real local HTTP | Not a security audit |
| Hosted link and relay: pairing, signatures, replay, revocation, limits, delivery, owner sign-in | `npm test` with an in-memory store; `npm run e2e` over local HTTP | The real Blob store under load |
| Claude, OpenAI, Ollama and ChatGPT adapters | Fake responses only | **No real model call was made** |
| Simulated flow, keys, Back, layouts, glasses mode | `npm run e2e` in headless Chrome | Other browsers, screen readers, real phones |
| Speech | Verified that `speak()` is called (stubbed); blocked, unavailable and moved-output states | Audio was not listened to |
| Meta web app adapter and probe | Desktop Chrome only | **Real glasses and band** |
| Keychain lookup | Not exercised with a stored key | |
