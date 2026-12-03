# K18OS icon set

## Origin

The set was drawn for K18OS itself rather than imported from an icon library. Every symbol is a
single-tone outline meant to sit beside a 12–14 px label in a flat, dark interface with one accent.
The drawings below are the shipped ones in `source-snapshot/index.html`; this file exists so a later
session can add an icon without drifting. Values were read from the files, not eyeballed.

## Rules

- **Canvas:** `viewBox="0 0 24 24"`. Icons are shown at 17–21 px (see Sizes), so at the common 18 px
  one unit is 0.75 display px.
- **Live area:** 2 – 22 on both axes. Keyshapes that should read as "full" (a circle, a square)
  touch 2 / 22. Nothing is drawn past the canvas.
- **Construction:** stroked paths only, no fill anywhere. Every symbol is one closed outline plus at
  most three detail strokes. The only "dot" marks are zero-length round-capped strokes (`h.01`).
- **Weight:** 1.9 stroke, inherited from CSS (`svg{stroke-width:1.9}`). No symbol overrides it.
  At 18 px that paints about 1.43 px, the same weight as the 13 px label stems beside it. The
  earlier 1.7 (1.28 px) read as a hairline next to Persian text; the whole set moved together.
- **Ends and corners:** round caps and round joins (CSS). Rounded rectangles use `rx="1.5"`–`2.5`.
- **Optical centre:** geometric centre at 12/12. Circles are drawn half a unit larger than the
  square keyshape they sit next to, so they read as the same size.
- **Gaps:** no two parallel strokes closer than 2.1 units (1.58 px at 18 px). Where a detail sits
  inside a shape it keeps 2.2 units from the outline.
- **Tones:** `currentColor` only, one tone. No second colour, opacity layer, shadow or texture.
- **Metaphor:** the object, never the action. A badge or modifier, when one is added, sits at the
  bottom-right of the live area, 6 units across, with its gap cut from the base outline.
- **Signature:** straight strokes run on the 0.5 grid; curves are circular arcs, never freehand
  wobble; detail lines are horizontal unless the object is angled.

## Sizes

- 18 px: CSS default - buttons, panel headers, list rows, empty states.
- 20 px: mobile tab bar glyph inside the glass tile.
- 22 px: hub category glyph inside the 44 px glass tile.
- No separate drawing per size: the grid is 24 so one drawing serves 18-22 px. The set is not used
  above 22 px, and the app mark is a raster asset.

**Canvas exception.** 24 units at an 18-22 px display means 0.75-0.92 px per unit, not the 1:1 the
skill recommends. That is deliberate: 17 of the 23 icons are keyshapes (7x7 squares, a 12-unit CPU
body, a 18x16 calendar) whose proportions need the room, and redrawing on an 18 grid would force
the calendar and the four-cell grid out of their shared geometry. The sub-pixel coordinates are
why the stroke was raised to 1.9: at 24 units the weight, not the coordinates, carries legibility.

## Shared parts

- Four-cell grid: four `7×7 rx=1.5` squares at `(3,3)`, `(14,3)`, `(3,14)`, `(14,14)` — a 4-unit
  gutter.
- Calendar body: `x=3 y=5 w=18 h=16 rx=2`; ticks at `x=8` and `x=16` from `y=3` to `y=7`; header
  rule at `y=10`.
- Briefcase body: `x=3 y=7 w=18 h=14 rx=2`; handle `x=8..16 y=4..7`; divider `y=12`; clasp
  `x=10..14 y=12..14`.
- CPU body: `x=6 y=6 w=12 h=12 rx=2`; die `9..15` both axes; pins run 2→6 and 18→22 at `y=9,15`
  and `x=9,15`.
- Award: medal circle `r=6` at `(12,9)`; tails `(8.5,14)`→`(7.5,22)`→`(12,19.5)`→`(16.5,22)`→
  `(15.5,14)`; inner check at 5 units.
- Base line: landmark uses `M2 19 H22` and `M2 21 H22`.
- Flask: neck from `y=2.5` to `y=8.1` at `x=9..15`, lip `x=7.5..16.5` on `y=2.5`, body flares to
  `x=4.3..19.7` and lands at `y=21.5`, liquid rule at `y=14.2`.

## Decisions

- **Settings is a gear, not sliders.** The gear is the convention people know. It is drawn with
  eight flat-tipped teeth between a 7.5 and 9.4 radius so it stays legible at 17 px.
- **Research is a flask, not a microscope.** The microscope's separate tube, arm, stage and base
  collapsed into a squiggle below 21 px; rendered at 18 px it read as a lamp. The flask keeps the
  experiment metaphor and holds its silhouette at 17 px. The symbol id is `i-flask`.
- **Wallet uses one closed body plus the card slot**, rather than three overlapping outlines that
  read as a smudge at 18 px.
- **No solid twins.** The interface never fills an icon for a selected state; selection is shown by
  colour and a background wash, so a mirrored solid set would be dead weight.
- **No coloured or two-tone icons**, including for hub cards: the accent comes from CSS, not the SVG.

## Neighbours

Render a new icon beside `i-grid`, `i-calendar` and `i-briefcase` — one from each keyshape family
(free, rounded rect, wide rounded rect) — at 17 px and 21 px, on the dark surface, before adding it.
