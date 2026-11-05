# Design notes

## Direction

A blue-hour sky behind a small, precise interface. Cool throughout: sky blue, ice, periwinkle, with rose as the accent; dark mode is its own blue-gray and charcoal. No amber, cream or peach. Tokens live in `shared/tokens.css`, shared components in `shared/components.css`.

## Decisions

- **Text on the sky is set near ink.** Past the story a light wash calms the photograph; glass surfaces carry dense content.
- **The story ends in a line.** The four moves leave the floating control and settle into a short timeline, so the page runs on into the screenshots.
- **Motion answers the hand.** Transforms and opacity where possible, short easing on scroll, nothing written on the page root per pointer move. Roadmap rows do not blur their background.
- **The dashboard is one workspace,** not a grid of cards: next action, milestone line, then quiet rows.
- **One easter egg** (`shared/bunny.js`). It has no control or announcement by design, and stays away under reduced motion, paused motion, typing, dialogs and touch.

## Not yet verified

- Safari, Firefox, real phones, screen readers.
- Ray-Ban Display and Neural Band hardware.
- Any real model call; adapters are tested against fake responses.
- Performance was measured in Chrome on an Apple M2, with the CPU also slowed four times.
