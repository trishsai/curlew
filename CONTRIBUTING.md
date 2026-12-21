# Contributing to Curlew

Curlew is an early prototype. Please open an issue before a large change.

## Helpful contributions

- Results from a test web app on Ray-Ban Display: handwriting input, `fetch` to a third-party API, speech output. Say which glasses and Meta AI app versions you used.
- Corrections to [research](docs/research.md), with a link to the source and the date you read it.
- Accessibility and layout fixes to the site.

## Pull requests

1. Keep the change focused. The site has no dependencies; keep it that way unless there's a strong reason.
2. Run `node scripts/check.mjs`, and for app changes `cd app && npm test && npm run e2e` (the latter needs Chrome).
3. Check a phone-width and a desktop-width window, keyboard only, and with reduced motion on.
4. Mark anything you haven't verified as unverified. Don't imply Meta affiliation or show mockups as screenshots.

Never commit API keys, tokens or other people's data.

## Licensing

Contributions are accepted under the [MIT License](LICENSE).
