# Design notes

## Direction

A blue-hour sky behind a small, precise interface. Cool throughout: sky blue, ice, periwinkle, with rose as the accent; dark mode is its own blue-gray and charcoal. No amber, cream or peach. Tokens live in `shared/tokens.css`, shared components in `shared/components.css`.

## Decisions

- **Text on the sky is set near ink.** Past the story a light wash calms the photograph; glass surfaces carry dense content.
- **The story ends in a line.** The dock fades as the pool drains and the four moves appear as a short timeline, so the page runs on into the screenshots. The next section starts below the screen until the pool has gone.
- **The dock never moves its labels.** Four equal places, one pearl that slides, icon over label on phones. On touch there is no travelling copy of the control: it duplicated labels mid-flight.
- **A finger gets no easing.** The story draws exactly where the scroll is on touch; a short ease smooths only wheel steps. Scene blur, grain and the resting cloud animation are off on phones.
- **Pictures are never stretched.** Screenshots are capped with both dimensions automatic, phones start on the phone shot, and any shot opens full size.
- **Motion answers the hand.** Transforms and opacity where possible, short easing on scroll, nothing written on the page root per pointer move. Roadmap rows do not blur their background.
- **The dashboard is one workspace,** not a grid of cards: next action, milestone line, then quiet rows.
- **One easter egg** (`shared/bunny.js`). It has no control or announcement by design, and stays away under reduced motion, paused motion, typing, dialogs and touch.

## Not yet verified

- Safari, Firefox, real phones, screen readers. The mobile fixes were checked in Chrome with touch emulation at 320, 375, 390 and 430 wide.
- Ray-Ban Display and Neural Band hardware.
- Any real model call; adapters are tested against fake responses.
- Performance was measured in Chrome on an Apple M2, with the CPU also slowed four times.
