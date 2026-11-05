# Architecture

```
glasses or simulator                                 phone / Mac / Windows, "Listen"
  composer text / arrows / Enter / system Back         speaks through its own audio output
        |  hardware adapter      public/adapters/             ^
        v                                                     |  GET /api/inbox  (signed, every few seconds)
  session: idle -> review -> sending -> reply | error         |
        |  POST /api/ask {text, provider, consent: true}      |
        v                                                     |
  one of:  local server (127.0.0.1)        src/server.mjs     |
           relay on your computer          src/relay/   ------+  shared rules: src/link/core.mjs
           hosted link on Vercel           src/link/    ------+
        |  provider adapter                src/providers/
        v
  mock | Claude Messages API | OpenAI Responses API | Ollama, ChatGPT plan (local only)
        |
        v
  paged text on a display (public/outputs/), speech on the device (public/adapters/)
```

The static app works with none of the three services: simulated replies run in the page.

## Delivery paths

| Path | Who can reach it | Keys live | Phone audio |
| --- | --- | --- | --- |
| Local app | This computer | macOS Keychain or environment | No (same page) |
| Relay (`CURLEW_RELAY=1`) | Paired devices, through your HTTPS tunnel | Your computer | Yes |
| Hosted link (`curlew-ask`) | Paired devices of one owner | The hosting project's secrets | Yes |

`src/link/core.mjs` is the whole permission model and is shared by the relay and the hosted link:

- **Pairing:** an 8-digit single-use code, five minutes, five wrong guesses lock it. On the hosted link each server instance keeps its own count, so that limit is not global.
- **Devices:** at most 8, 30 days each, revocable. Each has its own secret.
- **Requests:** HMAC over method, path, time, nonce and body hash; two-minute clock window; replays refused.
- **What a device may do:** list providers, ask a confirmed question, listen. Never keys, never other devices.
- **Delivery:** an answer is stored only while another device is listening, is replaced by the next one, expires after ten minutes, and is deleted when listening stops.
- **Limits:** per device per minute and day, plus a monthly total.

The hosted link adds an owner: a password (scrypt hash in `CURLEW_OWNER_HASH`), a signed `HttpOnly` cookie, an origin check on every change, and login and pairing throttles. It answers `404` to everything except `/api/status` until both secrets are set. Device ids carry a signature, so requests from strangers are refused before storage is touched.

State is one JSON document in private Blob storage, written only if unchanged since it was read (`src/link/store.mjs`), and read through a 15-second cache because free storage allows few operations a month.

## Decisions

| Decision | Why |
| --- | --- |
| Web app, not the native Device Access Toolkit | Web apps get handwriting through the system composer with no SDK. The toolkit path was not researched |
| No dependencies | Node has `fetch`, a test runner and an HTTP server. Raw HTTP replaces the vendor SDKs; revisit if streaming or tools are added |
| Keys only on the server | A static glasses app cannot keep a secret |
| Server enforces consent | `consent: true` is required, so a client bug can't send silently |
| Cancel closes the request | The server sees the closed connection and aborts the provider call. A provider may still bill work already done |
| Corrections are word swaps, suggested at review | Meta's recognizer can't be trained by us. A suggestion can be rejected and is never sent unseen |
| One browser history entry while busy | Meta's shell calls `history.back()` for Back, so Back returns to the start |
| No streaming | Answers are three sentences. Add it if measured latency needs it |
| Brand tokens come from `shared/tokens.css` | One source for color, radius and buttons. The lens is always black because the display is additive |

## Extension points

- **Provider:** export `{ id, label, needsKey, model(env), ask({ text, key, model, signal }) }` returning `{ answer, model, truncated }`; register it in `src/providers/index.mjs`. Errors must be `CurlewError` with no upstream text.
- **Input hardware:** implement the contract at the top of `public/adapters/adapter.js`: `onText`, `onKey`, `speech`.
- **Speech:** `speak(text, { onEnd, onError })` and `stop()`. `onError` reports `unavailable`, `blocked` or `failed`, so every surface can offer **Play** or fall back to text.
- **Another display** (LCD glasses, a one-line screen): audio is the primary output, and a display shows a paged copy. Give `createPagedDisplay` in `public/outputs/lens.js` a `pageSize` and a `draw({ text, page, pages })` function; call `show(answer)` and `next()`. Input, asking, pairing and speech are unchanged. No other display has been integrated; each needs its vendor's supported SDK or web runtime, checked against its documentation first.

## Limits

One owner, not a multi-user service. The monthly cap and in-memory throttles are safeguards, not billing protection: set a spending limit at your provider. No independent security review has been done. **Do not tunnel the plain local server** (without `CURLEW_RELAY=1`): anyone with the address could spend your API credit.
