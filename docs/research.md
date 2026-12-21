# Research, name and architecture

Checked December 2026 from public web pages. Nothing was tested on hardware. Product facts come from the linked source and can change.

## Meta platform

| Finding | Status | Source |
| --- | --- | --- |
| Web apps run on Meta Ray-Ban Display only; the Neural Band is recommended for handwriting. Glasses software v125+ and Meta AI app v272+ | Documented | [Web apps](https://developers.meta.com/wearables/web-apps/), [overview](https://wearables.developer.meta.com/docs/develop/webapps/build/overview/) |
| Text fields open a system composer (handwriting, dictation, keyboard). Apps get committed text, not per-character events | Documented | [Input](https://wearables.developer.meta.com/docs/develop/webapps/build/input-and-navigation) |
| `fetch` and WebSocket over Wi-Fi or phone tether | Documented | [Web apps](https://developers.meta.com/wearables/web-apps/) |
| CORS or third-party domain rules | **Unverified** | not found |
| `speechSynthesis` subset, one en-US voice, no word-boundary events | Documented | [Text to speech](https://wearables.developer.meta.com/docs/develop/webapps/build/text-to-speech/) |
| 600 × 600 additive display | Documented | [Web apps](https://developers.meta.com/wearables/web-apps/) |
| Raw EMG or decoder access | **Not documented** | not found in the pages read |
| Submissions open; approval alone does not publish an app. Developer account verification required from December 9, 2026 | Documented | [FAQ](https://developers.meta.com/wearables/faq/), [submit and publish](https://wearables.developer.meta.com/docs/develop/webapps/submit-and-publish/) |
| Which regions can use web apps | **Unverified** | not found |

## Comparable products

Not a full census, and none were tested.

| Product | Overlap | Source |
| --- | --- | --- |
| Meta Neural Handwriting + Meta AI | Direct: the same basic loop, built in | [Release notes](https://www.meta.com/help/ai-glasses/1809764829519902/) |
| Even Realities G2 + R1 | Display glasses with an assistant; ring, touch and voice control | [Engadget](https://www.engadget.com/wearables/even-realities-g2-smart-glasses-can-be-controlled-with-a-smart-ring-151500125.html) |
| Mudra Link | Neural wristband for gesture control | [UploadVR](https://uploadvr.com/mudra-link-is-a-200-meta-neural-wristband-alternative-for-any-device) |
| Tacit | Silent-speech headphones for AI prompts; announced, reported to ship 2027 | [Digital Trends](https://www.digitaltrends.com/cool-tech/san-francisco-startup-tacit-turns-silent-speech-into-text-via-radio-signals) |
| XNote | Smart-pen capture with AI chat | [XNote](https://xnote.ai/) |
| MyScript Notes | Stylus handwriting recognition | [MyScript](https://www.myscript.com/notes/) |

## Name

Chosen: **Curlew** (two syllables, "KUR-lew"). **Correction, 21 December 2026:** an earlier search here found no product, but [curlew.dev](https://curlew.dev/) is a pre-release API testing client with this name. [Name research](name-research.md) lists more uses and alternatives. Treat the name as unsettled before a public launch.

**This is not trademark clearance.** The USPTO, EUIPO and UKIPO registers, app stores and domains have not been searched directly. Do that, ideally with a lawyer, before investing in the name.

| Alternative | Why not |
| --- | --- |
| Tacit | A silent-speech wearable company uses it ([source](https://www.digitaltrends.com/cool-tech/san-francisco-startup-tacit-turns-silent-speech-into-text-via-radio-signals)) |
| Sotto | A Mac dictation app uses it ([sotto.to](https://sotto.to)), and a "SOTTO LIVE" application was reported ([listing](https://trademarkdir.com/trademark/sotto-99733731)) |
| Scrawl | An Android handwriting-notes app uses it ([listing](https://play.google.com/store/apps/details?id=dev.wonjin.scrawl)) |
| Trace (previous working name) | A common word that doesn't say much about the product |

## Architecture (proposed)

```
Neural Band -> Meta system composer -> Curlew web app -> Curlew server -> AI provider API
                                             ^                                  |
                                             +---------- short answer ----------+
                                             -> 600x600 lens and/or speechSynthesis
```

- Provider keys live on the server only. A static app cannot keep a secret.
- Nothing is sent until the user confirms the text.
- History is opt-in, deletable, and says which provider received each prompt.

## Risks

1. **Differentiation.** Meta already does write-and-ask. Model choice, history and follow-through must be worth installing.
2. **Platform access.** Review, verification, regions and third-party network rules could block release.
3. **Subscriptions.** Claude plans can't be used by third-party apps. ChatGPT plans can, only through a preview flow. See [capabilities](capabilities.md). Budget for API costs.
4. **Recognition quality.** We can't tune Meta's decoder; measure correction rates early.
5. **Privacy.** Questions may be sensitive; minimize what is kept.
