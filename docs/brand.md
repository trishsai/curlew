# Brand

**Curlew** is a shorebird with a long, down-curved bill. The bill reads as a pen stroke, and writing instead of speaking is the product.

## Assets

- [Logo](../shared/brand/logo.svg): mark plus wordmark, drawn as original strokes.
- [Favicon / mark](../shared/brand/favicon.svg): a head and one long curved bill.
- [Illustration](../shared/brand/illustration.svg): handwriting, band and lens. It is an illustration, not product UI.

## Color

Cool throughout: sky blue, ice and periwinkle, with rose as the warm note. No amber or cream. Light and dark values live in [shared/tokens.css](../shared/tokens.css), which is the source of truth.

| Role | Light | Dark |
| --- | --- | --- |
| Background | `#cbd8f4` | `#0b1019` |
| Solid surface | `#f8faff` | `#151c2b` |
| Ink | `#131a36` | `#edf2fb` |
| Muted | `#434b70` | `#a9b5cb` |
| Accent | `#2f46b4` | `#a5c3ff` |
| Lens | `#101634` | `#101634` |

`node scripts/check.mjs` fails if a text and background pair drops below WCAG AA contrast.

## Type, shape, motion

- The platform system font. No web fonts.
- Radii: 8, 12, 16, 22px and fully round.
- Motion durations and easing curves are tokens. Reduced motion shows the finished state.

See [design notes](design.md) for the decisions behind the public site.
