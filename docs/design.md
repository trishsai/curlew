# Design notes

## Direction

A blue-hour sky behind a small, precise interface. Cool throughout: sky blue, ice, periwinkle, with rose as the accent; dark mode is its own blue-gray and charcoal. No amber, cream or peach. Tokens live in `shared/tokens.css`, shared components in `shared/components.css`.

## Decisions

- **Text on the sky is set near ink.** Past the story a light wash calms the photograph; glass surfaces carry dense content.
- **The steps are a thread, not a dock.** Write, Check, Send and Hear are four nodes on one line at the foot of the scene, with no panel behind them. Labels and icons never move; one pearl glides between them. The line does what the scene above it is doing: it writes in loops, straightens a misreading, carries a pulse, then speaks (`site/thread.js`).
- **The story ends through a lens.** The camera draws back from the answer to show it in a pair of glasses, holds, then goes in through that lens to the next section. The answer in the lens is the same element you were reading. The glass turns clear, so what shows through it is the real section, not a picture of it.
- **The glasses are a small WebGL model** (`site/glasses.js`, no library), because a lens that fills the screen has to stay sharp at any size. They are our own drawing, seen from the wearer's side, and are labelled as an illustration.
- **Scroll position is the only clock.** Every frame is worked out from where you are, so it runs backwards exactly. The zoom changes by ratio, so equal scrolling gives equal growth. Nothing takes over the scroll.
- **The travelling control waits its turn.** With a mouse, the demo's steps wait above the title and go down with the falling drop once the title has faded. On touch there is no travelling copy.
- **A finger gets no easing.** The story draws exactly where the scroll is on touch; a short ease smooths only wheel steps. Scene blur, grain and the resting cloud animation are off on phones.
- **Fallbacks.** Reduced motion, paused motion and short screens get plain cards and a still picture of the glasses. Without WebGL, or if the graphics context is lost, the night drains away as liquid instead.
- **Pictures are never stretched.** Screenshots are capped with both dimensions automatic, phones start on the phone shot, and any shot opens full size.
- **Motion answers the hand.** Transforms and opacity where possible, short easing on scroll, nothing written on the page root per pointer move. Roadmap rows do not blur their background.
- **The dashboard is one workspace,** not a grid of cards: next action, milestone line, then quiet rows.
- **One easter egg** (`shared/bunny.js`). It has no control or announcement by design, and stays away under reduced motion, paused motion, typing, dialogs and touch.

## Not yet verified

- Safari, Firefox, real phones, screen readers. The mobile fixes were checked in Chrome with touch emulation at 320, 375, 390 and 430 wide.
- The glasses sequence on a phone's own graphics chip. The canvas is capped at twice the CSS resolution and about 3.4 million pixels to keep it light.
- Ray-Ban Display and Neural Band hardware.
- Any real model call; adapters are tested against fake responses.
- Performance was measured in Chrome on an Apple M2, with the CPU also slowed four times.
