# Brand

**Curlew** is a shorebird with a long, down-curved bill. The bill reads as a pen stroke, and writing instead of speaking is the product.

## Assets

- [Logo](../shared/brand/logo.svg): mark plus wordmark, drawn as original single strokes (no font). Adapts to dark backgrounds.
- [Favicon / mark](../shared/brand/favicon.svg): a head and one long curved bill.
- [Illustration](../shared/brand/illustration.svg): handwriting, band and lens. It is an illustration, not product UI.

Edit `scripts/make-assets.mjs` and re-run it; don't edit the SVGs by hand.

## Color

| Role | Light | Dark |
| --- | --- | --- |
| Background | `#f4f7f7` | `#0a161a` |
| Surface | `#ffffff` | `#12232a` |
| Ink | `#10303a` | `#e7f1f2` |
| Muted | `#4a636b` | `#a3bac0` |
| Accent | `#0b6b68` | `#7ad9c4` |
| Lens | `#08191f` | `#02080a` |
| Glow (lens only) | `#8be8d2` | `#8be8d2` |

Amber and red are only for "partly documented / waiting" and "risk".

## Type

The platform system font (SF on Apple devices): 700 for headings with slight negative tracking, 400 for body at 17px, 600 for controls. Secondary text is 14px, the lede 18px. No web fonts.

## Space, shape, motion

- Spacing steps: 4, 8, 12, 16, 24, 32, 48, 72, 112px.
- Cards 20px radius, demo panels 28px, buttons fully rounded. Targets are at least 44px.
- Motion: one handwriting pass on load, 200ms cross-fades, and a press scale of 0.97. Reduced motion shows the finished state.
