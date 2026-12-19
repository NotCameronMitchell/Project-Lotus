# Drawn subjects: style guide

This is the house style for the drawn subjects of plan 7.2 (D2 "Hand-Limned").
Every card without a drawing keeps its emoji, with the integration pass
(`../integration.ts`) on top. A drawing replaces the emoji and nothing else:
the scene, the light, the cast shadow and the grass over the feet stay the
scene's, so drawn and emoji cards sit side by side in a hand.

## Geometry

- A 100-unit box. The origin is the subject's centre. x runs from -50 to 50.
- The ground line is **y = 44**. Feet, bases and tails rest on it.
- The top is `top` in the definition (default -50). Antlers, flames and crowns
  may go higher (to about -65); say so in `top`, because the head-line cap and the
  sm crop use it.
- Lit from the **upper left**. The scene mirrors the drawing when its light is
  on the right, so never draw text, writing or anything that reads wrong
  mirrored.
- `scale` (default 1) sizes the drawing against the card's subject size, which
  comes from its type, cost and power/toughness (a 1/1 is small, a 6/6 is big).
  A big subject is pressed into the room under the cost pips: its top reaches
  past their line (`HEAD_LINE`, 99) by 8% of its height at most (P8-ART-01).
  Most subjects use 1.05–1.2. A thin or tall subject needs more to read at sm.
- `floats: true` for subjects that hover (no contact shadow on the ground).

## Style rules

1. **Keyline:** a dark outline in the element's ink, never black: `k.inked()`
   (1.7 units) for the silhouette, `k.inked(1)` to `k.inked(1.4)` inside.
2. **3-tone fills:** light, base and shade, lit from the upper left. Use
   `k.mat('gold')` and the other `MATERIALS`, or `k.tones(base)` for a colour
   of your own. Flat single-colour fills read as stickers.
3. **One saturated accent** per subject: eyes, a gem, a flame or a sash. The
   rest stays at the material's saturation, so the accent leads the eye.
4. **Core shadow and rim:** `k.coreShadow(d)` on the side away from the light
   and `k.rim(d)` along the lit contour. These carry the scene's ink and light,
   which ties the drawing into its scene.
5. **Simple at sm:** the sm tile shows the subject at about 70 CSS px. Every
   drawing is reviewed there in `?gallery=art&strip&subjects` before it ships.
   If the silhouette does not read at sm, simplify it; detail goes inside.
6. **Blurs only, and few of them:** `k.blur()` and `k.glowDisc()` cost raster
   time. No noise, turbulence, lighting or edge filters (7.4: WebKit is slow
   with them and they behave differently per vendor). Keep to two or three
   blurs per subject.
7. **Original work only:** no shapes traced from other games, logos or
   emoji sets. No letters or numerals in the drawing.

## The kit (`kit.ts`)

| Part | What it draws |
| --- | --- |
| `P(d, fill, extra)`, `S(d, stroke, w)`, `C`, `E`, `g(transform, body)` | paths, strokes, circles, ellipses, groups |
| `lg(stops)`, `rg(stops)` | gradients (ids are unique per scene) |
| `mat(name)`, `tones(base)` | 3-tone fills |
| `inked(w)` | the keyline attributes |
| `coreShadow(d)`, `rim(d)` | shadow and rim light in the scene's ink and light |
| `eye(x, y, r, opts)` | an eye with iris, pupil, catchlight and optional glow |
| `leaf(x0, y0, x1, y1, w)` | a leaf with midrib and veins |
| `flame(x, y, h)` | a flame with a pale core |
| `spine(ctrl, r0, r1)` | a tapered body along a curve (serpents, tails, vines): `outline()`, `side()`, `band()` |
| `trim(d)`, `beads(...)`, `polyline(pts)` | trims, studs, scale rows |
| `glowDisc(x, y, r)`, `blur(sd)` | glows (sparingly) |
| `k.ink`, `k.light`, `k.glow`, `k.meta` | the scene's colours, the element and how dark the scene is |

## Adding a subject

1. Write `drawn/<card_id>.ts` exporting `subject: SubjectDef` (see the six
   spike subjects for the pattern). The `id` is the card id.
2. Import it in `art-subjects.ts` and add it to `LIST`.
3. Add the id to `SUBJECT_VERSIONS` in `registry.ts` with version 1.
4. Run `npm test` (`subjects.test.ts` checks the registry, the chunk, the frame
   cap and the sm crop), then review it in `?gallery=art&strip&ids=<card_id>`
   at sm, md and lg.
5. **Changing a drawing later:** bump its version in both places. The version
   is part of the raster cache key, so players see the new drawing at once.

## Budgets

- The `art-subjects` chunk: ≤ 250 KB gz for all ~75 subjects (about 1.5 KB gz
  each; the six spike subjects with the kit are 9 KB gz).
- One card's SVG with its drawing: under 48 KB (the test bound); aim for 20–35.
- Raster time (`scripts/art-bench.mjs`): lg ≤ 15 ms and md ≤ 5 ms per card.
