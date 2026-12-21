# Curlew app (local prototype)

Write a question, check it, send it, read or hear the answer. Glasses and band are **simulated**.

> Not tested on Ray-Ban Display or Neural Band. Not affiliated with Meta.

## Run

Needs Node 22 or later. No packages to install.

```sh
cd app
npm start            # http://127.0.0.1:8787
```

The default provider is an offline simulated reply: free, no key, no network.

1. Choose **Write it with a mistake**.
2. Fix the word, then **Send**.
3. **Read aloud** uses your browser's speech synthesis.
4. Turn on **Remember my corrections**, repeat, and the fix is suggested.

Add `?glasses` to the address to see only the 600 × 600 app.

## Real AI replies (optional, billed by the provider)

You need an **API key**. A ChatGPT or Claude subscription is not an API key.

- Claude: a key from the [Claude Console](https://platform.claude.com/).
- OpenAI: a key from the [OpenAI platform](https://platform.openai.com/api-keys).

macOS Keychain (recommended). Each command asks for the key, so it stays out of shell history:

```sh
security add-generic-password -a "$USER" -s curlew-anthropic -w
security add-generic-password -a "$USER" -s curlew-openai -w
# remove: security delete-generic-password -s curlew-anthropic
```

Or set `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`, for example from a file outside the repository:

```sh
node --env-file="$HOME/.config/curlew/env" server.mjs
```

[.env.example](.env.example) lists every setting. Defaults: `claude-opus-5-5` and `gpt-6-luna`. For a much cheaper Claude model set `CURLEW_ANTHROPIC_MODEL=claude-haiku-5-5`. Set a spending limit with your provider.

## Test

```sh
npm test       # unit and server tests; no network, no keys, no cost
npm run e2e    # full flow in headless Chrome
```

## Privacy

- A question is sent only after you press **Send** on the review screen.
- History and corrections are off by default, stored in this browser, and erasable.
- The server listens on this computer only, rejects other origins, and logs no questions or keys.
- Keys stay in the server process. The page never receives them.
- With a real provider, that provider's data policy applies. OpenAI requests set `store: false`; this does not turn off its abuse-monitoring retention.

## Layout

| Path | Contents |
| --- | --- |
| `public/core/` | Question lifecycle, history and corrections, paging (no DOM) |
| `public/adapters/` | Hardware contract, Meta web app adapter, simulator |
| `src/` | Local server, key lookup, providers |
| `probe/` | Static page for measuring real glasses |
| `test/` | Tests |
