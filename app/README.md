# Curlew app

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

## Free replies on your own computer

Install [Ollama](https://ollama.com/), pull a small model, then choose it under **Providers**. The question stays on your machine. Set `CURLEW_OLLAMA_URL` if Ollama listens somewhere else.

## Your ChatGPT plan (preview)

In the locally run app, **Providers › Continue with ChatGPT** signs in through OpenAI's flow for local apps and uses your plan's limits. It is built and tested against fake responses, **not yet with a real account**. The sign-in is never available on the hosted copy.

## Glasses or a second device

`CURLEW_RELAY=1 npm start` starts a pairing relay. Put it behind your own HTTPS tunnel, set `CURLEW_PUBLIC_URL` to that address, and pair under **Device**. The hosted copy can do the same for one owner without a tunnel ([deployment](../docs/deployment.md#the-hosted-link)). A paired phone or computer can open **Listen** to hear answers asked on the glasses. Neither has been tried with real glasses; see [setup](../docs/setup.md).

## API keys (optional, billed by the provider)

For these you need an **API key**. A Claude subscription is not an API key.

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
| `public/outputs/` | Display interface |
| `src/link/`, `hosted/` | Pairing and delivery rules; the hosted link |
| `src/` | Local server, key lookup, providers |
| `probe/` | Static page for measuring real glasses |
| `test/` | Tests |
