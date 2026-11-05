<img src="dist/assets/logo.svg" alt="Curlew" width="180">

**Ask without saying a word.** Curlew is a proposed app for Meta Ray-Ban Display and Neural Band: write a question with your fingertip, check the text, and get a short answer on the lens or through the speaker.

> **Status: local prototype.** The website, research and a [simulated end-to-end app](app/README.md) are here. **Nothing has been tested on glasses**, and the AI adapters have only been tested against fake responses.
>
> Independent project. Not affiliated with or endorsed by Meta.

![A fingertip-written question beside a sample answer on a display lens](dist/assets/illustration.svg)

[Live overview](https://trace-thought-assistant.peakedmap64.chatgpt.site) (the address keeps the project's earlier working name)

| Desktop | Mobile |
| --- | --- |
| <img src="docs/screenshots/desktop.png" alt="Desktop view of the overview page" width="600"> | <img src="docs/screenshots/mobile.png" alt="Mobile view of the overview page" width="220"> |

## How it would work

1. You write printed letters with a fingertip while wearing the Neural Band.
2. Meta's system composer turns the writing into text and you confirm it.
3. A Curlew server sends it to an AI provider.
4. A short answer appears on the lens, or is read aloud.

Steps 1 and 2 are documented by Meta. Steps 3 and 4 run locally in the simulator. Curlew cannot train on raw muscle signals: no public access to them is documented. See [capabilities](docs/capabilities.md) and [research](docs/research.md).

## Run the app (simulator)

Node 22+, no install. See [app/README.md](app/README.md).

```sh
cd app && npm start   # http://127.0.0.1:8787
```

## Run the site

No install and no build step. You need Python 3 (or any static server) and, for checks, Node 18+.

```sh
python3 -m http.server 8000 --directory dist
# then open http://localhost:8000

node scripts/check.mjs          # syntax, links, contrast
node scripts/make-assets.mjs    # redraw the logo, favicon, illustration and hero lettering
```

## Layout

| Path | What it is |
| --- | --- |
| `dist/` | The site, served as is (`index.html`, `styles.css`, `app.js`, `assets/`) |
| `app/` | Local server, glasses web app, simulator, hardware probe and tests |
| `scripts/` | Asset generator and site checks |
| [`docs/architecture.md`](docs/architecture.md) | How the app fits together and why |
| [`docs/capabilities.md`](docs/capabilities.md) | What is documented, tested and unknown |
| [`docs/hardware-validation.md`](docs/hardware-validation.md) | Checklist for real glasses |
| [`docs/research.md`](docs/research.md) | Comparable products, platform facts, name choice, architecture |
| [`docs/brand.md`](docs/brand.md) | Logo, color, type and spacing |

## Contributing

The most useful help right now is testing the platform on real hardware. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

**No license has been chosen.** Until one is added, all rights are reserved: you can read the code, but you don't have permission to reuse or redistribute it. The maintainer should pick a license before calling this open source or accepting outside code.
