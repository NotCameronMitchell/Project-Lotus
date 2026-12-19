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
- `head` marks what must stay readable, as boxes in these units: a spirit's heads
  (P9-ART-02), a rite's main read (R2-ART-01: the horn's bell, the cairn, the
  drum's head). Every drawn rite marks one. The scene keeps a rite's main read
  clear of the cost pips on the smallest faces (a compact md face at 360x640,
  where three pips start at x 124): it steps the rite left, turns the light, or
  shrinks it. Plan for it: keep a rite's main read **left of centre or low**,
  and narrow (the upper half of a 3-pip rite has about 15 units right of its
  centre). Keep the marked boxes inside the sm crop's width too.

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
8. **Dark subjects on night scenes (WP-20):** a dark cloak or body must not
   melt into a night scene. Either lift its values (the darkest stop of a
   cloth gradient at L* 20 or more, the base near L* 40) or keep it dark and
   put `k.halo()` behind it, so it reads as a silhouette against the light;
   not both, or it ends mid on mid. Add `k.backRim(d)` along the shade-side
   contour. `node scripts/art-bench.mjs` (part 5) fails when more than 15% of
   a subject, above its feet, is dark and within 12 L* of the scene behind it.

## The kit (`kit.ts`)

| Part | What it draws |
| --- | --- |
| `P(d, fill, extra)`, `S(d, stroke, w)`, `C`, `E`, `g(transform, body)` | paths, strokes, circles, ellipses, groups |
| `lg(stops)`, `rg(stops)` | gradients (ids are unique per scene) |
| `mat(name)`, `tones(base)` | 3-tone fills |
| `inked(w)` | the keyline attributes |
| `coreShadow(d)`, `rim(d)` | shadow and rim light in the scene's ink and light |
| `backRim(d)`, `halo(x, y, rx, ry)` | a rim on the shade side (40% at most) and a soft light behind a dark mass (a gradient, no blur) |
| `eye(x, y, r, opts)` | an eye with iris, pupil, catchlight and optional glow |
| `leaf(x0, y0, x1, y1, w)` | a leaf with midrib and veins |
| `flame(x, y, h)` | a flame with a pale core |
| `spine(ctrl, r0, r1)` | a tapered body along a curve (serpents, tails, vines): `outline()`, `side()`, `band()` |
| `trim(d)`, `beads(...)`, `polyline(pts)` | trims, studs, scale rows |
| `glowDisc(x, y, r)`, `blur(sd)` | glows (sparingly) |
| `k.ink`, `k.light`, `k.glow`, `k.meta` | the scene's colours, the element and how dark the scene is |
| `head(x, y, r, skin, face)`, `face(x, y, r, face)` | a head in `SKIN` tones with a face: eyes `closed`, `smile`, `open`, `glow` or `none`; mouth `smile`, `open`, `flat`, `grin` or `none` |
| `robe(top, sw, hw, fill, opts)`, `waveHem(...)` | a robe or body from the shoulders to the hem, with its own keyline, core shadow and rim; `wave` for a ragged hem |
| `limb(pts, w0, w1, fill, hand?)` | a sleeve, arm or leg along points, tapering, with a hand of `hand` tones |
| `dotEye(x, y, r)` | a small almond eye for animals and masks |

### Figures

The WP-13 people share one build so a hand of them reads as one cast:

- the head sits **left of centre** (x about -2 to -4) and at or below `HEAD_LINE`,
  so the md cost pips never sit on a face (carry from P8);
- the far arm and anything held on the shade side are drawn **before** the head,
  the near arm and held things on the light side **after** it;
- one held object tells the card (a ladle, an abacus, a lantern, a contract), and
  it reaches out to the light side where it can, so it reads at sm.

## Adding a subject

1. Write `drawn/<card_id>.ts` exporting `subject: SubjectDef` (see the six
   spike subjects for the pattern). The `id` is the card id. `art-subjects.ts`
   collects every file in `drawn/` (`import.meta.glob`), so there is no list to edit.
2. Add the id to `SUBJECT_VERSIONS` in `registry.ts` with version 1. The main
   chunk reads only this map, so it knows which cards wait for the chunk.
3. Run `npm test` (`subjects.test.ts` checks the registry, the chunk, the frame
   cap, the sm crop, the heads and a rite's main read against the pips, no emoji left, and that `targets.ts` has no target without a
   drawing outside `DEFERRED`), then review it in
   `?gallery=art&strip&ids=<card_id>` at sm, md and lg.
4. **Changing a drawing later:** bump its version in the file and in
   `SUBJECT_VERSIONS`. The version is part of the raster cache key, so players
   see the new drawing at once. A change to the scene code that changes the look
   bumps `ART_VERSION` in `raster.ts` instead.

Keyword effects that copy the subject (a phantom's after-images) reuse the
drawing with `<use>`, so they cost no extra markup.

## Type grammar (AU-05)

The card types no longer share one pedestal:

- **Spirits** stand in their scene (the subjects above).
- **Rites are an action moment.** Each rite gets one of 15 motifs, by its first
  effect (`motifs/kind.ts`; Nip included), drawn on the sigil circle around the
  rite's subject (`motifs/motifs.ts`, lazy chunk, `MOTIF_VERSION`). No filters in
  motifs. `heal` has a drawing but no rite uses it yet: heal only ever comes
  second on a rite.
- **Talismans are a still life**: the object on a low lacquered table with an
  element runner, a slanted light shaft and two small companions by element
  (`stillLife` in `scene.ts`, main chunk).
- **Shrines are a vista**: a flagstone approach between two stone lanterns up to
  the shrine, and the shrine's **sigil** (`../sigils.ts`, main chunk) in place of
  the orb emoji: a metal medallion carrying the element's icon from the icon set;
  dual shrines show two, colourless shrines the energy mark.

## Budgets

- The `art-subjects` chunk: ≤ 250 KB gz. With all 86 targets and the 15 motifs
  it is about 50 KB gz (about 0.5 KB gz a subject).
- One card's SVG with its drawing: under 48 KB (the test bound); aim for 20–35.
- Raster time (`scripts/art-bench.mjs`): lg ≤ 15 ms and md ≤ 5 ms per card.
