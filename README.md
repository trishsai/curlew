<p align="center">
  <img src="docs/visuals/hero.svg" alt="Curlew — Ask without saying a word. A handwritten question becomes a short answer." width="100%">
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-0b6b68" alt="MIT License"></a>
  <a href="https://github.com/trishsai/curlew/actions/workflows/checks.yml"><img src="https://github.com/trishsai/curlew/actions/workflows/checks.yml/badge.svg" alt="Checks"></a>
  <img src="https://img.shields.io/badge/Status-Prototype-d4a34c" alt="Prototype">
</p>

<p align="center">
  <a href="https://curlew-gray.vercel.app/">Website</a> ·
  <a href="https://curlew-ask.vercel.app/">Try the app</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="docs/platform-plan.md">Platform plan</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

## What is Curlew?

Curlew explores a quieter way to ask AI a question. The intended experience is to write with a fingertip using Meta Neural Band, review the recognized text on Ray-Ban Display glasses, and read or hear a short answer.

The repository holds the app (with a simulator and provider adapters), a public website, a private dashboard for the project owner, and research and validation plans. **Real glasses and band integration has not been tested.** The default reply is simulated. Real replies come from a free local model (Ollama), a ChatGPT plan (preview, not yet tested with a real account) or a billed OpenAI or Claude API key.

Curlew is independent and is not affiliated with Meta or Ray-Ban.

## Quick start

Requires Node.js 22 or newer. No package installation is needed.

```sh
git clone https://github.com/trishsai/curlew.git
cd curlew/app
npm start
```

Open http://127.0.0.1:8787. Select **Write a question**, review it, then **Send**. The default reply is simulated. See [app setup](app/README.md) for optional API keys, privacy settings and tests.

To run the project website locally from the repository root:

```sh
node scripts/build.mjs site && python3 -m http.server 8000 --directory dist/site
```

## How it works

Audio first: the answer is meant to be heard.

1. **Open** Curlew from the glasses app grid and wait for **Ready**.
2. **Write** using the system handwriting composer with the Neural Band.
3. **Review** the recognized text and explicitly confirm sending.
4. **Ask** your configured provider, through your hosted link or your own computer.
5. **Hear** a short answer: on the glasses, or on a paired phone or computer through whatever audio output it is using. The lens shows a paged copy.

Other displays can plug into the same flow ([extension points](docs/architecture.md#extension-points)); none is integrated yet. [Setup](docs/setup.md) walks from zero to a first answer.

| State | What |
| --- | --- |
| Implemented and simulated in a browser | Write, review, send, answer, read aloud, pairing, phone listening |
| Documented by Meta | Composer text, arrows and Enter, Back, 600 × 600 display, one speech voice |
| Not documented, not built | Double tap, band vibration, gesture or background launch, direct band pairing |
| Verified on glasses or band | **Nothing yet** |

The simulator supplies sample text and keyboard gestures. The app can suggest corrections from opt-in local history. It cannot retrain Meta’s handwriting recognizer.

## Screenshots

| Local app simulator | Glasses-sized preview |
| --- | --- |
| <img src="docs/visuals/reply.png" alt="Local simulator showing a sample answer and controls"> | <img src="docs/visuals/glasses.png" alt="Simulated 600 by 600 display with a sample reply" width="300"> |

<details>
<summary>Website preview</summary>

<img src="docs/visuals/website.png" alt="Curlew project website on desktop" width="900">

</details>

Screenshots show the local simulator and website. They were not captured on physical glasses.

## Experience

| 01 · Write | 02 · Review | 03 · Listen |
| --- | --- | --- |
| Enter a question using the system composer or simulator. | Check the recognized text before sending. | Read the answer or use speech synthesis. |

<details>
<summary>More interface previews</summary>

<img src="docs/visuals/review.png" alt="Question review in the local simulator" width="640">
<img src="docs/visuals/mobile.png" alt="Responsive mobile simulator layout" width="320">

</details>

## Project map

| Path | Purpose |
| --- | --- |
| [site/](site/) | Public project website |
| [studio/](studio/) | Private owner dashboard |
| [shared/](shared/) | Design tokens, components and artwork used by all three |
| [Design notes](docs/design.md) | Decisions and known limits |
| [Deployment](docs/deployment.md) | Publishing, the owner password and rollback |
| [app/](app/README.md) | App, simulator, local server, relay, hosted link and provider adapters |
| [Setup](docs/setup.md) | Meta access, glasses, providers, pairing, audio, first question |
| [Architecture](docs/architecture.md) | Components and security boundaries |
| [Audio first plan](docs/audio-first.md) | Target workflow, audio routing and future displays |
| [Platform plan](docs/platform-plan.md) | Glasses, phone, Mac and Windows roadmap |
| [Capabilities](docs/capabilities.md) | Documented, tested and unknown behavior |
| [Hardware validation](docs/hardware-validation.md) | Checklist for testing real devices |
| [Research](docs/research.md) | Landscape and product assumptions |
| [Brand guide](docs/brand.md) | Logo, typography and colors |

## Verify

```sh
node scripts/check.mjs
(cd app && npm test && npm run e2e)
(cd studio && npm ci && npm test && npm run e2e)
node site/test/e2e.mjs
```

The browser test requires Chrome. Set `CHROME` to its executable path if needed. Provider tests use fake responses and incur no API charges.

## Contributing

Bug reports, accessibility improvements, documentation and reproducible hardware results are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) before opening an issue or pull request. See [funding setup](docs/funding.md) for sponsorship configuration.

## Support

<img src="docs/visuals/support.svg" alt="Support Curlew" width="190">

Funding link coming soon. In the meantime, [contributions](CONTRIBUTING.md) and hardware test reports help the project grow.

## License

[MIT](LICENSE) © 2026 Trishanth Ghattamaneni. Third-party names and trademarks belong to their respective owners.
