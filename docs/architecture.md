# Architecture

```
glasses or simulator
  composer text / arrows / Enter / system Back
        |  hardware adapter          public/adapters/
        v
  session: idle -> review -> sending -> reply | error      public/core/
        |  POST /api/ask {text, provider, consent: true}
        v
  local server (127.0.0.1)           src/server.mjs
        |  provider adapter          src/providers/
        v
  mock | Claude Messages API | OpenAI Responses API
        |
        v
  paged text on the lens, optional speechSynthesis
```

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

## Adding things

- **Provider:** export `{ id, label, needsKey, model(env), ask({ text, key, model, signal }) }` returning `{ answer, model, truncated }`; register it in `src/providers/index.mjs`. Errors must be `CurlewError` with no upstream text.
- **Hardware:** implement the contract at the top of `public/adapters/adapter.js`.

## Not built (needed before glasses can use it)

The glasses load apps only from public HTTPS. This server is deliberately local, so hosting it needs, at least: user authentication, per-person rate and spend limits, server-side key storage in the host's secret manager, a privacy notice, and storage keys namespaced per app (they already start with `curlew.`). **Do not expose the local server through a tunnel:** anyone with the address could spend your API credit.
