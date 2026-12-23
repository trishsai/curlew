# Phone, glasses and desktop plan

## What exists

The app simulates handwriting and replies. It has a glasses-sized web interface, a hardware adapter, a local API server, provider adapters, device pairing (a relay on your computer or a hosted link for one owner) and a browser **Listen** view for phones and computers. It has not connected to real glasses, and has not been tried on a real phone. No native mobile or desktop apps are built.

## Recommended first path

1. Use a standalone HTTPS Web App on **Meta Ray-Ban Display**. Pair the glasses with the Meta AI phone app, enable developer mode and add the web app through the documented flow. The system handwriting composer supplies committed text to a field. The wearer reviews it and explicitly sends it. The app displays a short answer and can request text-to-speech on the glasses.
2. Deploy a separately hardened service for AI calls. Require authenticated users, per-user quotas and request limits, secure secret storage, HTTPS, deletion controls and a privacy notice. The current localhost server is for development only. Never expose it through a public tunnel.
3. Test the actual band gestures, activation, text commit, network and audio behavior using [hardware validation](hardware-validation.md). A double-tap wake gesture, raw EMG access and background activation are not established capabilities. Start from the documented app launcher and system composer.
4. Test audio with glasses speakers and supported paired headphones. Phone and desktop audio follow OS routing. Direct routing from glasses to AirPods is unverified and depends on device and platform support.

## Platform roles

| Surface | Proposed role | Connection |
| --- | --- | --- |
| Ray-Ban Display | Capture committed text, review, show answer, request speech | HTTPS web app over glasses Wi-Fi or phone tether. The band is paired through Meta's system. |
| iPhone / Android | Optional companion for settings, history, pairing status and onboarding | Begin with a responsive web dashboard. Consider native Swift/Kotlin apps using Meta Device Access Toolkit for supported capabilities. Check device-specific support; the toolkit FAQ currently excludes display glasses. |
| Mac | Optional desktop dashboard for history, provider settings and development | Browser first. A native wrapper or menu-bar client can later call the same authenticated service. No documented direct band SDK for macOS was identified. |
| Windows | Optional desktop dashboard and settings | Browser first. A native wrapper can later use the same HTTPS API. No documented direct band SDK for Windows was identified. |

The phone may provide network tethering without running our companion. The Meta AI app remains necessary for glasses pairing. Desktop clients do not need to pair with the band directly. If desktop input or cross-device synchronization is desired, treat that as an independent feature with explicit user consent.

## Data and authentication

- Define a versioned request/response API shared by clients. Associate history and settings with the authenticated user, encrypt sensitive data, support deletion, and keep retention opt-in. Use short-lived sessions and protect against replay and cross-user access.
- Start with a local mock provider. For a self-hosted API-key setup, store keys in the OS credential store or server secrets and explain provider billing. Never put provider secrets in browser code or Git.
- OpenAI documents ChatGPT plan access for eligible open-source or locally hosted apps via Sign in with ChatGPT, with preview limits. Research eligibility, OAuth registration, refresh and streaming before implementation. Paid or remotely hosted offerings require separate approval. API billing is otherwise separate from ChatGPT subscriptions.
- Claude API authentication and Claude consumer subscriptions are distinct. Verify official commercial OAuth options and their permitted use before any account-linking feature. Never collect passwords or reuse another application's tokens.
- Choose a deployment model before implementing account linking. A local self-hosted process on the user's computer and a shared hosted service have different trust boundaries. Do not promise subscription access until verified.

## Milestones

- [ ] Validate the current probe on actual glasses and band, including network and audio routing.
- [x] Build authenticated hosted or self-hosted API, rate limits and privacy controls for one owner. Tested locally.
- [ ] Independent security review, and isolation between users if it is ever shared.
- [ ] Validate one provider and approved sign-in path with the user's own account.
- [ ] Add responsive phone and desktop dashboard, then test on iOS, Android, macOS and Windows.
- [ ] Decide whether native companions add value. Prototype only after checking SDK device support.
- [ ] Publish setup, architecture, hardware test results, security policy and chosen license to GitHub after repository visibility and ownership are settled.

## Sources

- [Meta Web Apps](https://developers.meta.com/wearables/web-apps/)
- [Meta platform FAQ](https://developers.meta.com/wearables/faq/)
- [OpenAI ChatGPT plan usage](https://developers.openai.com/siwc/token-sharing-open-source)
- [OpenAI preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)
- [OpenAI billing](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform)
- [Claude authentication](https://platform.claude.com/docs/en/manage-claude/authentication)
- [Claude Platform OAuth](https://platform.claude.com/docs/en/manage-claude/oauth-apps/overview)

Reviewed 21 December 2026. Recheck platform support and terms before shipping.
