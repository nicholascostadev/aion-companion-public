# Design system

One token system, one set of primitives and one stylesheet for every window of AION Companion:
the workspace and every in-game overlay. Tailwind CSS v4 is the styling engine. This page is the
contract every screen follows; `npm run check` enforces the parts a script can see (see
Guardrail).

## Direction: a living field guide

The app is a naturalist's field guide to Atreia, read at dusk: precise and dense like a good
reference, but warm and alive like the world it describes. The world is huge and full of life,
so the interface is light falling through leaves, not a wall of boxes.

- **One scheme: warm dark gold glass.** Every window, the workspace and the in-game overlays,
  wears the same colours: a deep warm umber ground (not slate), warm parchment ink (not
  blue-white), warm hairlines and one **gold** accent (sunlight, honey, firefly glow), which reads
  well over the game and on the desktop alike. The only difference between windows is
  translucency: in-game windows are glass over the game, the workspace is solid (see One scheme,
  glass or solid).
- **Light from above.** Surfaces carry a faint highlight on their top edge and a long, soft shade
  below (`shadow-*`, `inset-shadow-light`), as if lit through a canopy. The workspace ground
  itself is flat.
- **Flat surfaces, no glows.** Decorative gradients are not used: no ambient pools or glows, no
  sheen washes on cards, no gradient rules or bars. Surfaces, tints, lines and fills are solid
  tokens (opacity modifiers are fine). A gradient is used only where it encodes information
  (hatching over an unobserved span, a ruled grid, a cooldown sweep, a paper texture, an alpha
  mask that fades line art out, a DPS meter bar deepening towards the value at its leading edge).
- **Terrain, not wallpaper.** Faint topographic contour lines (`assets/contours.svg`, generated,
  not game art) drift behind the top of the workspace, faintly gold, and fade out before the data starts. A
  whisper of grain keeps large surfaces from reading as plastic. Decoration never sits behind
  dense data.
- **Pebbles and leaves.** Things you press are pebbles: fully rounded buttons, chips, segments and
  switches. Things that hold content are leaves and stones: soft-cornered panels (`rounded-xl`,
  `rounded-lg`). The original Wayseed brand mark sits in a leaf shape (`rounded-leaf`): two
  windborne vanes shelter a compass seed. Master artwork and optical tray-size drawings live in
  `branding/`; the inline `BrandMark` inherits the accent colour.
- **One face, mono figures.** Geist is the typeface in every window: headings and hero
  figures in semibold with slightly tight tracking. The numbers of every figure (DPS, damage,
  timers, counts, tables) are Geist Mono, tabular, while the words beside them stay Geist.
  Weight and size carry the hierarchy, not a display face.
- **Things grow, settle and breathe.** Selected tabs grow a small stem from their centre, switches
  settle with a slight spring, panels fade in, live indicators breathe slowly. Motion is short and
  disabled under `prefers-reduced-motion`, except the loading spinner (see Motion).

What it is not: no invented artwork that could pass for game art, no decorative motifs behind
tables, maps or meters, and no colour used as the only signal.

## Files

| File                                | Role                                                                                                                  |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/styles/index.css`     | The only stylesheet entry (imported once, by `main.tsx`). Declares the cascade layers and imports.                    |
| `frontend/src/styles/theme.css`     | Every token (`@theme`), the raw light and shade values, and the glass and deep-glass blocks.                          |
| `frontend/src/styles/base.css`      | Element defaults on top of Preflight; the workspace ground; transparent overlay windows.                              |
| `frontend/src/styles/utilities.css` | The few custom utilities (`text-halo`, `text-halo-strong`, `bg-hatch`, `bg-ruled`, `bg-parchment`, `bg-mark-fade-*`). |
| `frontend/src/components/ui/*`      | The primitives.                                                                                                       |
| `frontend/src/lib/cn.ts`            | `cn()`: clsx + tailwind-merge, taught the custom scales.                                                              |
| `scripts/check-design-system.mjs`   | The guardrail run by `npm run check` (see Guardrail).                                                                 |
| `components.json`                   | The shadcn CLI's configuration: Base UI style, `@/` aliases (see Base UI and owned primitives).                       |

There are no other stylesheets: every screen and every in-game window is styled with utilities
and primitives only.

### Cascade layers

`@layer theme, base, components, utilities;`

Tailwind Preflight and the element defaults sit in `base`; utilities always win over them,
because layer order (not selector specificity) decides. Never import CSS from a component file:
an unlayered or out-of-order stylesheet breaks this ordering. Never use `!important` to win a
fight; fix the rule that loses.

Preflight resets some browser defaults (lists lose bullets and padding, headings inherit size,
images and SVGs become `display: block`, buttons lose their chrome). The base layer restores
headings, paragraphs, tables, `<kbd>` and the like; everything with a look of its own is a
primitive.

## Tokens

All tokens live in `theme.css`. Tailwind's stock colours, type sizes, radii, shadows and easings
are cleared, so only these names exist as utilities. Never write a hex, `rgb()`, `oklch()` or
pixel font size in a component; if a value is missing, add a token here first. The guardrail
rejects colour literals anywhere else.

Besides the colour roles, `theme.css` holds a few raw values of light and shade that generate no
utilities and are read only by `base.css` and `utilities.css`: `--light-hatch`, `--halo`,
`--halo-strong` and the solid surface steps (`--solid-surface` … `--solid-veil`) that the
surface roles point at.

### Colour roles

| Role       | Utilities (examples)                                    | Use                                                                                    |
| ---------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Ground     | `bg-canvas`                                             | Page background (workspace only; transparent in overlays).                             |
| Surfaces   | `bg-surface`, `bg-surface-2`, `bg-surface-3`            | Raised panel, nested block, control fill.                                              |
|            | `bg-surface-hover`, `bg-sunken`, `bg-veil`, `bg-scrim`  | Hover fill, wells and inputs, sticky bars, modal scrim.                                |
| Lines      | `border-line-soft`, `border-line`, `border-line-strong` | Hairlines inside panels, panel edges, control edges.                                   |
| Ink        | `text-ink`, `text-ink-2`, `text-ink-3`, `text-ink-4`    | Primary, secondary, muted, faint/disabled text.                                        |
|            | `text-ink-inverse`                                      | Text on a solid light fill.                                                            |
| Accent     | `accent`, `accent-strong`, `accent-soft`, `accent-line` | Selection, primary action, focus, live state.                                          |
|            | `accent-ink`                                            | Text and icons on a solid accent fill.                                                 |
| Status     | `success`, `warn`, `danger`, `info`                     | Reserved for state. Each has `-strong`, `-soft`, `-line`.                              |
| Table rows | `bg-row-hover`, `bg-row-selected`, `-selected-solid`    | Row wash; the solid variant is for sticky cells.                                       |
| Shade      | `bg-shade/80`, `bg-shade/95`, `bg-shade/(--pet-alpha)`  | Opaque ground, always with an alpha: deep glass, floating menus, user-set see-through. |
| Focus      | `outline-focus`                                         | The focus ring colour (see `focusRing` in `Button.tsx`).                               |
| Paper      | `bg-paper`, `text-paper-ink`, `stroke-paper-line`       | The parchment of maps: the original art's margin tone, its umber pen, graticule.       |

Soft variants are tints for backgrounds, line variants are borders, the base value is for text
and icons, strong is for hover and emphasis.

### One scheme, glass or solid

There is one colour scheme, the in-game look, for every window. Every role (`accent`, ink, lines,
status, markers) has one value, declared once in `@theme`, so components say `bg-accent` or
`text-ink-3` and look the same everywhere. There is no scheme switch and no per-window colour
branching; never re-declare a colour role for a subtree.

What differs is translucency, because of where a window lives:

- **Solid** (the workspace, an ordinary opaque desktop window): `bg-canvas` is the warm umber
  ground and the surface roles point at the solid steps (`--solid-surface` …).
- **Glass** (every in-game window: overlay, menu, trackers, details, alert-popup,
  pet-radar). `main.tsx` sets `data-surface="glass"` on `<html>` for them, and that one block
  turns only `canvas` (transparent), the surfaces, `sunken` and `veil` translucent. Colours,
  ink and type do not change.
- **Deep glass** (`data-glass="deep"`, the damage details report and the DPS meter): a glass
  subtree whose surfaces point back at the solid steps, so figures, sticky table cells and
  stacked layers never let the game or scrolled content show through.

Contrast on the solid surface: `ink` 15:1, `ink-2` 11:1, `ink-3` 7.3:1 (AAA, so the muted
columns of dense tables stay readable), `ink-4` 4.6:1 (AA, faint and disabled text); the
accent is 10.6:1 and `accent-ink` on a solid accent fill 9.7:1. `warn` is amber turned towards
orange so it never reads as the gold accent (OKLab ΔE 7, where a honey warn would be 2).

Overlay glass must keep the game visible: surfaces are around 55–65% opaque, text keeps full
opacity and gets `text-halo` for legibility. Windows that are read rather than glanced at use
**deep glass** (`bg-shade/80` and up, see Overlay patterns). Overlay windows have no page
background at all; the body and root are transparent and never scroll (`base.css`).

### Data colours

One nature palette, fixed order, for marks only (bars, dots, lines, swatches). The mark steps are
exactly `seriesColors` in `lib/format.ts`, validated for this dark ground (adjacent CVD ΔE ≥ 8.4,
≥ 3.6:1 against the surface); `styles/theme.test.ts` keeps the two in sync.

**Pollen is the gold of the data palette.** As a mark it sits well apart from the gold accent
(simulated ΔE ≥ 15.9 for every vision type, mostly by lightness), but its label step
`pollen-ink` is the accent's twin. So pollen only ever names data (a family, a category, a buff,
a faction) with its word or symbol beside it, and never a UI state: selection, progress, pins
and focus are the accent or their own roles.

| Slot | Name   | Mark        | Label step        |
| ---- | ------ | ----------- | ----------------- |
| 1    | sky    | `bg-sky`    | `text-sky-ink`    |
| 2    | ember  | `bg-ember`  | `text-ember-ink`  |
| 3    | jade   | `bg-jade`   | `text-jade-ink`   |
| 4    | pollen | `bg-pollen` | `text-pollen-ink` |
| 5    | berry  | `bg-berry`  | `text-berry-ink`  |
| 6    | fern   | `bg-fern`   | `text-fern-ink`   |
| 7    | iris   | `bg-iris`   | `text-iris-ink`   |
| 8    | rose   | `bg-rose`   | `text-rose-ink`   |

Domain aliases point into it, so every feature shares one palette:

- Pet families: `family-cognia` (berry), `family-fera` (ember), `family-natura` (fern),
  `family-varia` (sky), `family-specia` (pollen), `family-unknown`. Iris is deliberately left
  to no family.
- Player classes: `class-gladiator`, `class-templar`, `class-ranger`, `class-assassin`,
  `class-spiritmaster`, `class-sorcerer`, `class-cleric`, `class-chanter`, `class-brawler`, and
  `class-unknown` (ink-4) for a class that is unknown or hidden. These are their own mark values
  rather than aliases of the data palette (see Class colours).
- Alert categories (label steps): `alert-event` (jade), `alert-world` (rose), `alert-field`
  (pollen), `alert-custom` (sky).
- Map markers, the same in every window: `marker-goal` is the gold accent (`@theme inline`),
  `marker-pinned` the sky label step (cool water-blue, away from the gold) and `marker-live`
  the iris mark (the hue no family uses, so a live mark never reads as a spawn).
  `marker-selected` is ink. The three are ≥ 14 apart in simulated ΔE for protan, deutan and
  tritan vision, and each also has its own shape.
  Cubes are drawn with the original Hidden Cube artwork (`CubeIcon` / `cubeArtSrc` in
  `GameArt.tsx`), never recoloured; the casing under it tells the state. A received cube sits
  on a `marker-live` diamond (`warn` while opening, a smaller dashed paper diamond and faded
  art once seen earlier) and ripples when new. `marker-possible` uses the iris label step for
  static possible locations: the cube on a dark round plate with a dashed ring and no ripple.
  Count tags (the cube and a number) group these places as the map zooms out; received cube
  diamonds remain above them and have separate selection and lifecycle details.
  Gathering locations use the same dashed possible-location plate with each resource's
  verified original item icon, or its written short name when no original is available.
  One combined layer clusters resources together; count tags show at most two overlapped
  resource glyphs and merge with neighbouring tags when they overlap. Neither gathering
  places nor their tags use a live-state colour, ripple or timer.
  The Explore workspace clusters all visible static layers together. Mixed tags keep the
  cube and resource glyphs, a total count and each layer's represented count; switching
  layers preserves the shared camera. Live observations remain above static tags.
  The player uses the Pets facing arrow and shared bounded motion model. Estimated
  positions have a dashed displacement ring and an estimate chip; a last-known position
  is hollow and dashed. These display cues never supply measured distances. The in-game
  Explore map follows the player and offers zoom controls; the workspace keeps browsing.

**Class colours.** A player's class decides their mark colour, through the pure `classColor`
(`lib/classColors.ts`): every player of a class gets the same `class-…` token, for every user, in
every window and every fight, whatever their rank or whether they are the local player. Native
spellings are normalised and the game's own internal names map to their class (Elementalist is
the Spiritmaster, Fighter the Brawler); anything else is `class-unknown`. The meter's damage bars
and a player's skill bars, the live table's swatches and share meters, Compare and every report
view use the same mapping. A hidden local player's class is not used, so the colour never gives
it away. Each colour is the one the in-game party frame draws that class's emblem in, sampled
from screenshots (Brawler, not yet sampled, keeps an earlier design choice); its provenance is
in `docs/CLASS_COLORS_RESEARCH.md`. Class colours are `var(--color-…)` strings for DOM marks
(bars, swatches, meters), not canvas values. Players of one class share a colour and several
classes sit close for colour-blind vision, so the name and class emblem always sit beside the
mark.

Rules: players take colours by class, never by rank or person. Values and names are
written in ink, with the colour beside them as a swatch or mark. Family and alert colours never
stand alone: a family always shows its original type symbol and name, an alert its category word.
Families are compared pairwise on maps, so they were checked against all pairs, not only
neighbours. Cognia is berry rather than iris because iris against Varia's sky is
nearly identical for protan and deutan vision (simulated ΔE 1.9 / 5.9; berry against sky is
15.9 / 18.6). One weak pair remains, Fera (ember) against Natura (fern) for protan vision (2.7):
the palette has no better slot for either, which is one more reason the symbol and name are
mandatory and the map legend always shows them. Canvas drawing reads the same values from
`lib/format.ts` (or `getComputedStyle` for roles), never from new literals.

### Type

| Token / utility | Size | Use                                                                |
| --------------- | ---- | ------------------------------------------------------------------ |
| `text-4xs`      | 9px  | Caps over dense overlay columns only (the meter head, rank seeds). |
| `text-3xs`      | 10px | Overlay micro labels only.                                         |
| `text-2xs`      | 11px | Caps labels, hints, table headers, tags.                           |
| `text-xs`       | 12px | Secondary UI text, chips, small buttons.                           |
| `text-sm`       | 13px | Default control and table text.                                    |
| `text-base`     | 14px | Body (the `<body>` default).                                       |
| `text-md`       | 15px | Emphasised body.                                                   |
| `text-lg`       | 18px | `h2`, card titles.                                                 |
| `text-xl`       | 22px | Section titles, report stats.                                      |
| `text-2xl`      | 28px | Hero figures (live stat strip).                                    |
| `text-3xl`      | 36px | Reserved for a single headline figure.                             |

Families: `font-sans` (Geist Variable, the typeface), `font-mono` (Geist Mono Variable, for
paths and codes) and `--font-figures`, which the `figures` utility and the `table` and `output`
defaults use: a `Geist Figures` face (Geist Mono limited by `unicode-range` to digits and
`+ , . : % −`) ahead of Geist, so only the numbers turn mono. Use `figures`, never bare
`tabular-nums`, for a figure. Both families are bundled locally from
`@fontsource-variable/geist` and `@fontsource-variable/geist-mono` (OFL, see
`THIRD_PARTY_NOTICES.txt`); the app never fetches fonts. Instrument Sans remains only in the
outlined brand wordmark (`branding/`).

- Headings are the sans: `h1`/`h2` semibold with `tracking-tight` by default, `h3` and below
  semibold. Titles styled by hand (card titles, empty states, hero names) use
  `font-semibold tracking-tight`; there is no display face.
- **One heading ladder per view.** The first heading inside a workspace tab is an `h2`: a page
  `Section` title (`text-xl`: Alerts, Pets, Replay) or, in tabs without one, the card and
  chapter titles themselves (`text-lg`). Cards under a page `Section` drop to `h3` with the same
  look (`Card level={3}`). Caps sub-labels inside a card are the next level down. Never skip a
  level to get a smaller size; restyle the right level instead.
- Figures that can change or align (tables, meters, timers, hero stats) use `tabular-nums`.
- Caps labels: `text-2xs font-semibold tracking-caps uppercase text-ink-3`.
- Tracking: `tracking-tight` for headings and hero figures, `tracking-wide`, `tracking-caps`.

### Space, size and shape

- Spacing is Tailwind's 4px scale (`p-1` = 4px … `p-5` = 20px). Panels pad `p-4` or `p-5`,
  controls sit `gap-2`, sections are `mt-8` apart.
- Layout: `max-w-workspace` (1320px) for the workspace column, `max-w-report` (1600px) for a
  saved fight opened in Logs, `h-header`/`top-header` for the sticky bar.
- Radii: `rounded-xs` 3px (tags, checkboxes, swatches, `kbd`), `rounded-sm` 6px (rows, strips
  and notices inside an in-game window), `rounded-md` 9px (inputs), `rounded-lg` 12px (nested
  blocks, tables, popovers, rows, in-game window roots and their floating cards), `rounded-xl`
  16px (workspace cards), `rounded-2xl` 22px, `rounded-full` (everything
  pressable), `rounded-leaf` (brand mark, rare accents). Only these: arbitrary radii
  (`rounded-[5px]`) fail the guardrail; `rounded-[inherit]` is the one exception.
- **Corners nest concentrically.** A shape inside another follows its curve: the inner radius is
  the outer radius minus the border and the gap between them, rounded to the nearest token
  (outer = inner + gap). A pet card (`rounded-lg`, 1px border, `p-1.5`) holds a `rounded-sm`
  portrait (12 − 1 − 6 ≈ 6); the 32px menu pill holds 28px pill buttons. Where the gap is as
  large as the outer radius (a card's `p-4`/`p-5`), any smaller token reads as nested. A shape
  flush against its parent's edge takes the parent's radius (`rounded-[inherit]`).
- **Nested blocks step down.** A block inside a card is never as round as the card: hand-rolled
  surfaces inside a `raised` panel use `rounded-lg`, like `Panel variant="flat"`; only cards
  and free-floating cards on the ground are `rounded-xl`. In-game windows are crisper: their
  roots are `rounded-lg` and the blocks inside them `rounded-sm`. Art inside a card stays at
  or below the card's radius.

### Elevation

`shadow-1` (controls), `shadow-2` (cards), `shadow-3` (popovers, floating panels, the save bar), `shadow-glow`
(an accent halo, resolved where used), `drop-shadow-glow` (the same light around a mark's
own outline, such as an emblem), `bg-glow` (a pool of accent light that fades to nothing
inside its box, for a mark too close to its neighbours for a hover box), `inset-shadow-light`. Overlays use
glass and a text halo instead of heavy shadows.
`inset-shadow-well` presses a shallow well into the ground: inputs (`controlClasses`), the
fight-overview track and the cast lane.

### Focus

Every interactive element shows a 2px `outline-focus` ring offset by 2px on `:focus-visible`
(the base layer applies it globally; primitives export `focusRing`). Never remove an outline
without replacing it.

### Motion

Easings `ease-grow` (default, decelerating), `ease-spring` (slight overshoot, switches and
checks), `ease-sway` (breathing). Durations: 150ms for colour, 200–300ms for movement. Animations:
`animate-breathe` (live dots), `animate-grow` (a bar or mark growing out from its root once, when
it first appears; pair it with `origin-left`), `animate-sprout` (panel fade-in; opacity only, so it never traps
`position: fixed` children), `animate-ripple` (a ring spreading out from something live on a
map, like a ripple on water; on SVG pair it with `origin-center [transform-box:fill-box]`),
`animate-alight` (something arriving from above and settling, like a leaf: alert cards, pickup
toasts, the tracker arrange card), `animate-spin` (loading). All motion collapses under
`prefers-reduced-motion` except `animate-spin`: a frozen loader reads as stalled work, and
Windows reports reduced motion whenever its animation effects are off.

Lists that re-rank live (the DPS meter's players and skills, any `BarList` or `Meter` in a
sorted table) move by script animations from `components/ui/motion.ts` instead: React moves
a reordered row's DOM node, and WebView2 restarts a moved element's CSS animations and drops
its transitions, so a bar would regrow from nothing. `useFill` eases a bar from the value it shows (growing from its root only
when it first appears) and `useFlipReorder` slides reordered rows to their new places in 200ms
with `ease-grow`; both skip motion under `prefers-reduced-motion`. Keep `animate-grow` and
`transition-[width]` off anything in a list that reorders.

`text-halo-strong` (utility) is a heavier halo for figures printed over game art (tracker
timers on skill icons).

`bg-parchment` (utility) is the paper of a map without art: `paper` with a faint shade toward
the edges and a whisper of umber fibre. Paper texture only, never terrain.

## Primitives

Import from `frontend/src/components/ui/<File>`. The interactive primitives are built on Base UI
(`@base-ui/react`) and owned here, the shadcn way (see Base UI and owned primitives). Every
primitive accepts `className`, merged with
`cn()` so a later utility overrides a default (`<Button className="px-0">`). Every element a
primitive renders carries `data-ui`, a stable hook for tests. A native `<button>` only exists
inside `components/ui`.

| Primitive                                                                           | File                   | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`, `buttonClasses()`, `focusRing`                                            | `Button.tsx`           | Base UI `Button` (a native `<button>`). `variant` primary · secondary · ghost · danger · link; `size` 2xs (dense overlay toolbars only) · xs · sm · md; `iconOnly` (needs `aria-label`); `icon`; `loading` (spinner, `aria-busy`, blocks clicks). `aria-pressed` turns secondary/ghost into a lit toggle. The button sizes its Lucide glyphs itself (2xs 11 · xs 12 · sm 14 · md 15 px), whatever size the caller passes. Defaults to `type="button"`; it is also the `render` of Base UI triggers (`MenuTrigger`, `CollapsibleTrigger`).                                                                                                                                                                                                                                                             |
| `Pressable`, `selectableRow()`                                                      | `Pressable.tsx`        | Base UI `Button`. A whole row, card or mark that is itself the click target (a log in the library, a pet card, a meter row, a cast on the vine). Only pointer, left alignment, focus ring and disabled dimming: the caller draws the surface and gives it a hover and a selected state. `selectableRow(selected)` is the quiet row that lights with `bg-row-selected` and grows an accent stem. Defaults to `type="button"`.                                                                                                                                                                                                                                                                                                                                                                          |
| `WindowSwitch`                                                                      | `WindowSwitch.tsx`     | Show/hide switch for an in-game window: its icon and name, a switch track and the state word the native side reports (Shown, Hidden, Auto-hidden, Checking…). Base UI `Switch` rendered as a native `<button>` (`role="switch"`, `aria-checked` from `on`); the caller's `onClick` asks native for the change. `busy` sets `aria-busy`. Used for the DPS meter (`DpsToggle`), the tracker bars and the pet radar.                                                                                                                                                                                                                                                                                                                                                                                     |
| `Chip`                                                                              | `Chip.tsx`             | Filter/quick toggle pill. With `pressed` + `onPressedChange` it is Base UI `Toggle` (`aria-pressed`); without, a plain Base UI `Button`. `icon`, `count`, `size` xs · sm.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `SegmentedControl`                                                                  | `SegmentedControl.tsx` | One of a few: Base UI `ToggleGroup` of `Toggle`s, a group named by `label` with `aria-pressed` segments. One tab stop; the arrow keys, Home and End move between segments and Enter or Space chooses; pressing the chosen one keeps it. `size` xs (overlay toolbars) · sm · md; `segmentAttributes` puts data attributes (`data-hit`) on every segment. `overflow="scroll"` keeps a groove of many or long segments one pill high: they slide sideways inside it (wheel, arrow keys), the chosen one stays in view and the groove clips their hit regions (`data-hit-clip`).                                                                                                                                                                                                                          |
| `Tabs`, `TabList`, `TabPanel`                                                       | `Tabs.tsx`             | Base UI `Tabs`. `Tabs` (`value`, `onValueChange`) holds the choice and links list and panels (ids, `aria-controls`, `aria-labelledby`) while laying out nothing (`display: contents`), so the list can sit in a sticky nav above `main`. `TabList` (`items`, `label`, `badge`, `variant` primary · sub): one tab stop, the arrow keys, Home and End choose as they move; a disabled tab can be focused and read but never chosen. `TabPanel value` unmounts while hidden unless `keepMounted` (then `hidden`), and stays out of the tab order.                                                                                                                                                                                                                                                        |
| `Field`                                                                             | `Field.tsx`            | Base UI `Field`: label + `children(id)` + hint or announced error (`role="alert"`); `wide` spans a form grid. The label points at `id`; a Base UI control inside (`Input`, `Checkbox`, `Switch`) is also described by the hint or error and gets `aria-invalid` from `error`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `Input`, `Textarea`, `Select`                                                       | `Field.tsx`            | Sunken wells; `size` sm · md; `aria-invalid` turns the edge red. `Input` is Base UI `Input` (native `<input>`, native `onChange`); one named by its own `aria-label` keeps that name inside a `Field`. `Textarea` and `Select` stay native, like shadcn's `Textarea` and `NativeSelect`: the OS list keeps type-ahead and opens past the edge of a small in-game window. `Select` has a chevron and takes `<option>` children.                                                                                                                                                                                                                                                                                                                                                                        |
| `SearchInput`                                                                       | `Field.tsx`            | An `Input type="search"` led by a magnifier; name it with `aria-label`; `wrapperClassName` takes width and layout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `Checkbox`                                                                          | `Field.tsx`            | Base UI `Checkbox`: a `role="checkbox"` box with a hidden native input for forms; optional `label` and `hint`. Read changes from `onCheckedChange(checked)`; `indeterminate` reports `aria-checked="mixed"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `Switch`, `SwitchTrack`                                                             | `Field.tsx`            | Immediate on/off: Base UI `Switch` (`role="switch"`) drawn as the track and thumb, `checked` + `onCheckedChange`. `label` is optional: without it only the track shows, for a switch leading a list row (give it an `aria-label`). `SwitchTrack` is the decorative track for a control that already is the switch (`WindowSwitch`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `Badge`, `StatusDot`                                                                | `Badge.tsx`            | `tone` neutral · accent · success · warn · danger · info; `variant` soft · outline · solid; `shape` pill · tag; `dot` (or `'live'` to breathe). Hotkeys are a plain `<kbd>`, styled in `base.css`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `Panel`, `PanelHeader`, `Card`, `Section`                                           | `Panel.tsx`            | `Panel variant` raised · flat · inset · glass (see-through, haloed text), `padding`, `as`. `Card` = raised panel + header (`level` 2 · 3, same look). `Section` = titled page group (`h2`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `Stat`, `StatStrip`, `Meter`, `Swatch`                                              | `Data.tsx`             | Hero figures; a stat strip (`variant` boxed · open, `columns` 2–6 · auto: as many columns as the strip's own width allows, always in balanced rows, so five figures wrap 3 + 2 and never leave one alone); a fill bar (`size` xs · sm · md, grows in once; `fraction` null = hatched unknown); a colour key.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `BarList`, `KeyValueList`                                                           | `Data.tsx`             | Ranked names with aligned growing bars and values (rows share one subgrid); a two-column list of labelled facts that skips falsy entries.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `Disclosure`                                                                        | `Disclosure.tsx`       | Base UI `Collapsible` with a turning chevron: the summary is a button (`aria-expanded`, `aria-controls`), the closed body stays in the page as `hidden="until-found"` so find-in-page opens it. `variant` rule (hairline above) · plain; `open` sets the state like `<details open>` (a new value re-applies it, the reader can fold it in between); `summaryClassName` and `summaryAttributes` (e.g. `data-hit`) for the summary row.                                                                                                                                                                                                                                                                                                                                                                |
| `Collapsible`, `CollapsibleTrigger`, `CollapsiblePanel`                             | `Collapsible.tsx`      | Base UI `Collapsible` parts without a look, for a trigger and panel that already have one in their screen (a map's boss list, an alert row's options): `render` keeps the element the screen uses (`render={<li />}`, `render={<Button … />}`), `open` + `onOpenChange` keep the screen's own state. The panel unmounts while closed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `Menu`, `MenuTrigger`, `MenuPopup`, `MenuRadioGroup`, `MenuRadioItem`, `MenuItem`   | `Menu.tsx`             | Base UI `Menu`: a trigger (`aria-haspopup`, `aria-expanded`; `render={<Button … />}`) and a floating list of deep glass with an accent edge. Arrow keys and type-ahead move, Escape and an outside press close and give focus back to the trigger. `MenuPopup` takes `container` (an in-game window mounts it inside its root, so it keeps the window's zoom and its `data-hit` items stay clickable), `anchor`, `side`, `align` and offsets. `MenuRadioItem` is a `menuitemradio` lit with the accent when checked; `MenuItem` a plain `menuitem` action. Used by the meter's History and the character profile's Saved characters and Share menus.                                                                                                                                                  |
| `HoverCard`, `useHoverCard()`, `placeHoverCard()`                                   | `HoverCard.tsx`        | A small floating card of facts about the mark under the pointer or focus (map marks; reusable for chart points). Informational only: `role="tooltip"`, never takes the pointer, holds nothing to click. Portalled over everything, kept in the window (preferred `side`, flips, then goes beside, then shifts), follows its `anchor` on every render (zoom, pan, scroll); `boundary` hides it while the anchor's centre is outside an element (a map frame). `useHoverCard({ delay, closeDelay, warm })` gives one card to many triggers: `trigger(key)` returns pointer, focus and `aria-describedby` props; opens after 120 ms, at once on focus or while warm, swaps between neighbours without a flicker, lingers 90 ms, Escape dismisses, touch never opens it; `hide({ immediate })` for drags. |
| `HoverPopover`, `useHoverPopover()`, `placeHoverPopover()`                          | `HoverPopover.tsx`     | Full, interactive details of the row under the pointer or focus (a profile item, pet or appearance). A non-modal `dialog` (`aria-label`; the trigger gets `aria-expanded`, `aria-controls`), portalled and kept in the window: beside the trigger when it fits, else above or below as tall as the room, else over a small window; it scrolls the rest. `useHoverPopover()` opens after 250 ms of rest or at once on focus, swaps after 150 ms (a sweep opens nothing), stays open across its gap and while focus is inside, and closes on leaving, Escape (first), an outside scroll or a removed trigger; `hide({ dismiss })` for the trigger's click. Touch never opens it.                                                                                                                        |
| `Dialog`, `DialogPopup`, `DialogTitle`, `DialogDescription`, `DialogClose`          | `Dialog.tsx`           | Base UI `Dialog`: a modal raised sheet (`rounded-xl`, `shadow-3`) over a `bg-scrim` backdrop, fading in (`animate-sprout`). Base UI traps focus, closes on Escape or an outside press and returns focus to the opener; `DialogTitle` and `DialogDescription` name and describe it. `initialFocus` takes a ref. The sheet is deep glass (`data-glass="deep"`), so it stays opaque when an in-game window opens it. Used by the getting-started guide and a report's buff analysis.                                                                                                                                                                                                                                                                                                                     |
| `Notice`, `EmptyState`                                                              | `Feedback.tsx`         | `Notice tone` info · warn · error · good (errors are `role="alert"`), optional `onDismiss`. Honest empty states: an emblem (`icon`), `live` to breathe while waiting, `compact` inside tables and small panels.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `SortTable`, `DataTable`, `Column`                                                  | `Table.tsx`            | Sortable, selectable, sticky header and first column, dense mode; plain table. `tableCell`, `tableHead`, `tableSticky`, `tableRow`, `tableScroll` give hand-built tables (matrices, row headers) the same look; mark them `data-ui="table"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `DpsToggle`                                                                         | `DpsToggle.tsx`        | The DPS meter's `WindowSwitch` (compact label, hotkey in the title).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `Ticking`, `useTick()`                                                              | `Ticking.tsx`          | Live clocks and countdowns inside a still page: `<Ticking>{(now) => …}</Ticking>` re-renders only its own children every `every` ms (default 1 s); `offset` moves the time onto another clock (`useAlerts().offsetMs`). Every `Ticking` with the same period shares one timer, which stops when the last one unmounts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `Icon`, `BrandMark`                                                                 | `Icon.tsx`             | Lucide icons by name (accepts `className`); the original Wayseed brand mark (optical drawing at small sizes).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `overlayWindow()`, `OverlayCaption`, `CaptionTitle`, `CaptionState`, `WindowButton` | `Overlay.tsx`          | The chrome of every in-game window (see Overlay patterns). `overlayWindow({ glass: 'clear' \| 'deep', editing })` is the class string of a window's root sheet; `OverlayCaption` its title row (spread drag-region attributes onto it); `CaptionTitle` the accent glyph and caps name; `CaptionState` a light and a word (`tone` live · warn · muted; live breathes); `WindowButton` a ghost icon-only control whose `close` variant warms to danger on hover.                                                                                                                                                                                                                                                                                                                                        |
| `ClassIcon`, `SkillIcon`, `PetPortrait` …                                           | `GameArt.tsx`          | Verified original game art only (see `docs/GAME_ARTWORK.md`). The base look (inline, never shrinks, never draggable) is in the component; skill and class art is rounded and cropped, `SkillIcon` and `ClassIcon` take `className` for their slot. `ClassIcon solid` fills the original emblem's alpha silhouette with its class colour (a CSS mask, same size, no plate); only the DPS meter uses it. `PetPortrait` is a square frame on a flat ink tint (`bg-ink/5`, works on solid and glass alike) that fits the art whole and has no width of its own: the caller sizes and may reshape it (`w-10 rounded-full`). `PetTypeIcon` takes `className`.                                                                                                                                               |

Usage rules:

- **Window controls reserve room for the native state.** `WindowSwitch stacked` puts the name
  over the state in narrow grids, with the switch at the end. Toolbar controls truncate only
  the name, with its full text in the title. The state stays readable and is described to
  screen readers. Requested windows remain on while `Auto-hidden` because AION is unfocused;
  this applies to Trackers as well as the meter and pet radar. Long pet and monster
  names take their own lines in the narrow radar. Preview real catalogue extremes and focus
  suppression with `?mock=long` at 1280, 1000 and 760 px, and `?mock=long&view=pet-radar` at 260 px.
- **One primary per view region.** Primary is the single most likely next action; everything else
  is secondary or ghost. Destructive actions are `danger`, and irreversible ones confirm first.
- **Buttons are for actions, chips for filters, segments for modes, tabs for places, switches for
  settings that apply at once, checkboxes for choices that are submitted or listed.**
- **Icon-only buttons** always have `aria-label` and usually a `title`.
- **Status is words first.** A badge or notice always says what it means; colour and dots support.
- **Panels do not nest more than twice.** Raised → flat (or inset). Inside a flat block, use
  hairlines (`border-line-soft`), not another box.
- **Overlay windows** use `overlayWindow()` for their root and the overlay chrome primitives,
  with the same primitives as the workspace at `size="2xs"`/`"xs"`/`"sm"`. A glass card inside
  the workspace is still `Panel variant="glass"`.
- `Card` is a region named by its own title; `Section` likewise.
- **Buttons are for actions, `Pressable` for things you open.** If the whole row or card is the
  target, it is a `Pressable` with its own hover and selected state, never a `Button` stretched
  to fit.
- **Sizes by place.** Workspace actions are `sm`; dense rows, table tools and filters `xs`;
  overlay toolbars `2xs`/`xs`; `md` is kept for a lone transport control (Replay's Play) and
  floating map tools.
- **Tooltips.** Plain hints on controls stay the native `title` attribute, which also works in
  the overlays' click-through windows. Rich facts about a mark (a spawn group, a live sighting)
  are a `HoverCard`; never give one element both, so two tooltips never appear together.
  Full details the reader may scroll or act on (a profile item with its Try again) are a
  `HoverPopover`, never a `HoverCard`.

### Base UI and owned primitives

Behaviour and accessibility come from [Base UI](https://base-ui.com) (`@base-ui/react`, the
unstyled, accessible primitives by the MUI team, not Uber's `baseui` design system); the look is
ours. Each primitive in `components/ui` is a small owned file that composes Base UI parts with the
tokens above, the way shadcn/ui components are owned rather than imported:

- **What Base UI owns:** roles and ARIA state, roving focus and keyboard (tabs, segments, menus),
  dismissal (Escape, outside press) and focus return, label and description wiring in a `Field`,
  and `data-*` state attributes (`data-checked`, `data-disabled`, `data-open`,
  `data-highlighted`, `data-panel-open`). Style states with those attributes or the ARIA they set
  (`aria-pressed:`, `aria-selected:`, `aria-checked:`); a span-based control (`Checkbox`,
  `Switch`, a disabled tab) has no `:disabled`, so use `data-disabled:` there.
- **What stays ours:** tokens, shapes, sizes, `data-ui` hooks (our `data-slot`), glass, overlay
  `data-hit` and drag regions, and each primitive's public props. Base UI's `render` prop keeps
  an existing element or primitive (`render={<li />}`, `render={<Button … />}`); props on the
  rendered element win over Base UI's.
- **Kept native on purpose:** `Select` and `Textarea` (shadcn's `NativeSelect` and
  `Textarea` are native too; the OS list opens past the edge of a small in-game window), range
  sliders and file pickers (their look is the browser's own control) and the inline restore
  confirmation (a fieldset in the page, not a dialog). `HoverCard` keeps its own placement: it
  follows SVG map marks that move on zoom and pan, which a Base UI positioner does not track.
- **Portals:** a Base UI popup from an in-game window mounts inside that window's root
  (`MenuPopup container`), so it keeps the window's zoom and opacity and its `data-hit` items
  are measured as clickable regions.

**Adding a component with the shadcn CLI.** `components.json` points the CLI at the Base UI
styles (`base-vega`), the `ui` alias `@/components/ui` and the `@/` alias (`frontend/src`,
declared in `tsconfig.json` and `vite.config.ts`). Preview before writing anything:

```sh
bash dev.sh exec -- npx shadcn@latest add toggle --dry-run --view
```

Then adopt it as an owned primitive: rename the file to PascalCase and give the export our
props; import `cn` from `@/lib/cn` (the CLI writes `import { cn } from "cn"`, a package that
does not know our scales, so never add it or run `shadcn migrate cn`); replace every stock class
(`bg-primary`, `ring-ring`, `rounded-md` …) with our tokens and shapes; use `data-ui` for
`data-slot`; drop `class-variance-authority` for a plain variant map like `Button.tsx`. Never
let the CLI write theme variables or a reset into `styles/`, and never overwrite an existing
primitive (Windows paths are case-insensitive, so `button.tsx` is `Button.tsx`); `npm run check`
rejects stock colours and stray stylesheets. Add behaviour tests next to it
(`components/ui/interaction.test.tsx`).

## Workspace patterns

Reuse these rather than inventing a new frame.

- **Fewer boxes, more light.** A screen has at most one raised surface per region. Inside it,
  blocks are separated by hairlines (`border-line-soft`) and rhythm (`gap-5`), not by nested
  cards. Hierarchy comes from type (semibold titles, caps labels) and light (`shadow-glow` on
  the active thing, a tone border on a card that needs attention), not from nested frames.
- **Settings chapters** (`features/offline/SettingsLayout.tsx`): on its own, `SettingsGroup`
  is one raised surface; each `SettingsSection` puts its title and purpose on the left and
  controls on the right (stacking below 900px), with hairlines between chapters (Trackers).
  Inside a `SettingsPage` (the Settings tab) nothing is boxed: the category name heads the
  page (`h2`), and each section stacks its `h3`, purpose and controls under a hairline, at a
  readable width. `SettingsGrid`, `FieldGroup` (a labelled group that is not one input) and
  `RangeField` (native slider plus printed value; `disabled` dims it) complete it.
- **Settings rail** (`TabList variant="rail"`): the categories as quiet rows in muted ink,
  square-cornered (`rounded-sm`). The chosen one sits flat on a faint gold wash
  (`bg-accent-soft`, no shadow or highlight) with its name and glyph in `text-accent`; hover on
  any other only brightens its ink over `bg-row-hover`, so it never reads as chosen. No stem.
  State marks (danger, warn, accent dot) stay legible on the wash. Below 960px the same tabs
  run across as a strip.
- **Selectable rows** (log list, preset list, pet picker): `selectableRow()` from
  `Pressable.tsx`, a quiet row that lights with `bg-row-selected` and grows a small accent stem
  on its leading edge (`before:` scaled in with `ease-grow`), instead of a bordered box.
- **Honest empty states.** Every list, table and card that can be empty says so with
  `EmptyState` (`compact` inside a card) and what will fill it, instead of a blank box.
- **Data visuals grow.** Bars, buff spans and highlight stems use `animate-grow` once. Line
  charts are monotone cubic curves (they bend but never overshoot a sample) over a flat,
  low-opacity fill of the series colour, with HTML axis labels so text never stretches with the plot
  and HTML point marks so dots stay round. Time is a rounded track (the fight overview) and
  events hang on a thread: casts as beads on a vine, buff applications as pods on a stem,
  deaths as nodes on a single line.
- **Report building blocks** (`features/offline/report/parts.tsx`): `ViewTools`,
  `ViewStack`, `SubHeading`, `Note`, `InlineSelect`, `ShareCell`.
  `SkillArt` is a skill's original icon in a square slot (the initials of its written name in
  a dashed frame when there is no verified art, never a substitute picture) and `Figure` one
  labelled figure of a wrapping row of figures.
- **A saved fight takes the page.** Logs is a list or a report, never both: the library is
  one full-width surface (filters in a wrapping row, each fight one line of aligned facts
  from 48rem, stacked below), and an opened fight replaces it with a focused report on a
  wider page (`max-w-report`, 1600px; every other tab keeps `max-w-workspace`). **Back to
  logs** leads the report's title row and keeps the fight open: the list lights its row and
  a gold band offers **Return to the report**. The report opens on Combat details, then on
  the place it was last read on. Its head is `dense`: the fight's figures and its boss on single lines
  (`BossSummary line`) instead of the hero strip, because the selected player's own figures
  are the headline there; the in-game damage details use the same head.
- **A report is three places.** `Combat details` (the default), `Rotation` and `Timeline`
  are its only tabs (`TabList variant="sub"`), each with one purpose: the selected player's
  summary, skills, buff uptime, healing and damage taken; the cast sequence, its timing and
  the effects at each cast; the fight over time, its deaths and its searchable events.
  Nothing else is a tab. What used to be one (damage, healing, taken, deaths, highlights,
  skills, buffs) lives inside those places, and its old name is still a destination:
  `resolveRoute` in `report/context.tsx` sends it to the place and opens the content
  (`goTo('buffs')` opens the buff analysis, `goTo('deaths')` the death recaps), so a link
  or an opening view written against an earlier name still arrives. Owners are told only
  the three places (`onTabChange`). The player, the time window and the breakdown kind
  are shared by all three and survive moving between them.
- **One breakdown, three kinds.** A segmented control (`Damage`, `Healing`, `Damage
  taken`) leads the toolbar of Combat details and decides what the rows are: the player's
  skills by damage or by healing, or the damage they took by source and skill
  (`TakenRows`, always from the recorded events and labelled so). The same control decides
  what **Compare players** unfolds under the toolbar: the party's table for that kind
  (`PartyComparison`: damage, healing or damage taken by player, whole-fight totals, a row
  chooses the player). It is one mode with two readings, never a second set of tabs. Tools
  that only mean something for skills (target, cast-only, metrics) step aside for damage
  taken.
- **Key moments are one line.** Under the player's summary, `FightMoments` names each
  player death and the leader of each highlight that happened at an instant (biggest hit,
  first hit) as pebbles; a press opens the Timeline on that exact moment (a 20 s window
  around it, the marker on the charts, the event chosen in the log on the page that holds
  it). **Death recaps** leads to the recaps on the Timeline; **All highlights** unfolds
  every highlight with its runners-up in place. The compact clock under it carries the
  deaths as marks. A fight with neither shows no line.
- **Skills are rows, never a wide table.** Combat details (`SkillsView`) read top to bottom:
  the players as pebbles ranked by damage with their share of the party (`PlayerTabs`; a
  hidden local player has no emblem and a neutral swatch) or, for a saved fight read in
  Logs, the DPS meter's ranking in their place (`DpsRanking`: the meter's own rows from
  `features/live/MeterRow.tsx`, bars scaled to damage against the leader's, DPS in the
  report's mode over the share, and a labelled `DPS uptime`, the share of the fight's
  one-second bins with outgoing damage in the report's target scope; the rows are subgrids
  of one grid, so the uptime and DPS columns take the widest row's figures and line up
  whatever each row reads; a row press chooses
  the player, lit with `bg-row-selected` and an accent stem; past a raid's twelve the rest
  fold behind a button; **Copy screenshot**, a ghost button at the right under the rows with
  its result in an `output` beside it, puts a PNG of the rows exactly as they show (privacy
  and fold included) on the clipboard: the capture is a margin-free, square box on the
  panel's opaque `bg-surface` with a little room around the rows, never its buttons; at
  one image pixel per CSS pixel and at most 720 wide, a wider panel's rows laid out again at
  that width in an inert offscreen copy beside them), the selected player's output
  over the whole fight (`PlayerSummary`, tagged `Whole fight`: a target or time window
  below never changes it, and what native did not observe is a dash), the key moments,
  the window's clock (`TimeRange compact`, one line) with boss hit activity under it, one
  toolbar, then the rows beside the buffs and, under the buffs, the player's damage by
  target or healing by recipient (`TargetSplit`, whole fight). A row is the original art, the full name (it wraps, it is
  never truncated), the value and the share with a bar in the class colour, and under them
  the chosen metric groups as `Figure`s on a shared track grid
  (`repeat(auto-fill,minmax(7rem,1fr))`), so the same figure lines up down the list and
  nothing scrolls sideways. The metric chips unfold from a `Metrics 4/7` button (remembered
  locally); the order is a compact select of the figures that show, with a direction
  button; cast-only skills list only on request. Specialties never sit on a row.
- **A skill opens in place.** Pressing a row (its name is the keyboard path) unfolds its hit
  detail under it, behind an accent stem, never in a box: native's fight totals and the hits
  the report holds in detail sit side by side under their own caps headings and are never
  merged, with the specialties native reported beside them (slot, the name when the
  catalogue has one, otherwise the game's own variant choice number) and the hit list in the
  other half from 56rem. An opened skill keeps its row through a search, and a target or
  window that leaves it nothing says so on the row.
- **Buffs sit beside the skills.** From 56rem the buffs the selected player carried in the
  window are a column (`BuffSidebar`, a flat block, sticky) beside the rows, and a grid
  below them when narrower: original art, name, timed uptime and applications, and the
  timed share as the figure with a thin bar. Timed uptime is duration-backed: each
  application counts for the duration the game applied, or up to an earlier recorded
  removal, and is never worded as an end that was observed. Time from an open-ended
  application (no duration, no recorded removal) is a separate upper bound: muted, starred
  and prefixed (`+`, `≤`), here and in the analysis's summary, never added to the timed
  figure. **Buff analysis** in the panel's head opens the rest
  as a sheet over Combat details (`BuffAnalysis`, a `Dialog` named for the player): the
  buff timeline, the other scopes, the uptime summary and the per-skill overlap. It shares
  the player and the window beneath, and Escape or Close returns to the skills as they
  were; in the in-game details window Escape closes the sheet before the window.
- **Deaths hang on the Timeline.** Between the charts and the event log, a `Disclosure`
  holds the recap of every player death (`DeathsView`: the thread, the hits of the 10 s
  before, the revive). Up to three recaps start unfolded; more start folded so the log
  stays within reach, and asking for them (`goTo('deaths')`) unfolds and scrolls to them.
  A fight without deaths says so on one line, and says when deaths were not observed. The
  event log is searched by who, on whom and with which skill, beside its kind chips.
- **Boss hit activity is one band.** Its figures share a line with its caps title, over a
  thin rounded band on the window's clock (active stretches in the class colour, gaps as
  bare track, time the report does not hold hatched and always said in words). The method
  and the band's key unfold from an info button and the party's figures from their own
  button, so neither pushes the skills down while closed.
- **Canvas drawing** reads colours and fonts from the element's computed tokens
  (`getComputedStyle(canvas).getPropertyValue('--color-…')`), never from literals.
- **Event kinds** in the timeline take nature-palette tints (`bg-sky/16 text-sky-ink` …) and
  always carry their word.
- **Things that happen in time hang on a thread.** The alerts "Next up" list is one line with
  each event a seed on it (its category glyph in a round tint), the ones close at hand lit
  with a soft ring. Field bosses hang from their map’s branch (a hairline on the left of the
  group). Alert building blocks live in `features/alerts/parts.tsx`: `AlertCard`,
  `CategoryIcon`, `Countdown`, `StateTag` (open/up breathe; unknown is dashed), `RowText`.
- **A side column is one surface in chapters.** Settings that sit beside a list (alerts
  server and clock, delivery; sightings and history) share one raised panel with titled
  chapters divided by hairlines, not a stack of small cards.
- **Living things get breathing room.** Pet portraits sit on a flat ink tint (`PetPortrait`)
  with breathing room; cards lift a pixel on hover and the art leans in very slightly (never
  altered or cropped). A complete pet wears a thin golden (`pollen`) band under its portrait;
  an unowned one is shown in grey; an unknown collection stays in full colour. Level pips are
  seeds that fill with parchment (`ink-2`) and turn golden (`pollen`) when complete; the accent
  never marks completion.
- **Pets: counts above places.** Level 3 by type (`features/pets/TypeOverview.tsx`) is one row
  of `Pressable` tiles, all pets then each type: the original type symbol, the written name,
  the count as the headline ("4 at Level 3", the figure in `text-lg`) and "of 41 pets" below.
  A chosen tile is `accent-soft` with an accent edge and filters both tabs; an unknown count
  says so in words, never zero. Six across, three below 560 px; below 980 px the symbol moves
  beside the name. The sub tabs (Map, Collection) follow, with the farming goal at their end.
  Map is the atlas: picker, map and detail side by side, never stacked over the map, so fits,
  tools and hover cards stay true; either side folds away from the map's own toolbar.
- **Maps are parchment.** Every map is light paper. A map with original art (see
  `docs/GAME_ARTWORK.md`) draws its whole canvas, its edges feathered into `bg-paper` (the
  art's own margin tone) by a ramp anchored to the canvas, so painted sea and paper run to the
  frame without a seam or a dark block. The overview draws the map until it would be scaled
  up on screen; closer in, only the native tiles meeting the view load over it, within a decode
  budget (`artLayers`). Art is never drawn closer than three screen pixels per native texture
  pixel (a fit stops at two), with no other zoom limit; Zoom in then disables. Zoom steps
  double, and the wheel zooms in proportion to its distance. Spawn points closer than a few
  screen pixels share one dot, and split apart as the view zooms in. An approximate calibration wears an "Approximate alignment" chip. A
  map without art is a chart on `bg-parchment`: a faint `paper-line` graticule (fiftieths
  once zoomed in) inside a double neatline, and a cartouche with the map's name in caps and
  "No official map art for this area". Map art is downloaded on first use: until it is
  ready the same chart is drawn on the art's own canvas (so nothing moves when it arrives),
  with a small veil pill just below the frame's centre (`MapArtNotice`: preparing,
  downloading with a meter and percentage, or failed with Retry), never a broken image. The tools float on veil glass in a rounded frame.
  Spawn points are family-coloured dots with a dark rim (`stroke-ink-inverse`), so they read
  on pale paper and painted land alike. The selection, the goal and pins are a dot inside a
  ring (ink, accent, `marker-pinned`), each ring cased in dark. Others dim only while the
  focused pet has marks on the map. Anything live sends out a slow `animate-ripple`; live
  sightings are iris diamonds and you are a dark dot in a pale rim, so shape and motion carry
  the meaning as well as colour. Map
  legends always pair a family’s swatch with its original symbol and name. Hovering or
  focusing a mark shows its `HoverCard` (`features/pets/MarkCards.tsx`: the pet with its
  portrait, family symbol, level and souls, the sources and points there, goal, pin and
  selection; a sighting with its age, distance and pets; your position), never a native
  title. The marks are one tab stop: arrow keys move to the nearest mark in view in that
  direction, Enter selects (the selected pet's own mark clears the selection), Escape
  dismisses the card, and the focused mark wears a `stroke-focus` ring on a dark rim. The in-game radar's local map has no hover cards: a
  locked radar is click-through, so the pointer never reaches it, and over the game a
  glance must not need a hover.
- **A character's profile is one quiet mark.** Where a character with a profile is named
  (the Live meter table, its latest-death line, a report's death recaps), a `2xs` ghost pebble with
  a 14 px Lucide person-search glyph (`UserRoundSearch`, `ProfileLink`) follows the name; its label says
  `View <name>'s character profile`. It opens the in-game profile window, never the
  browser. Never a text link, never inside another button.

## Home

The workspace opens on **Home** (`features/home`), the first tab: what is going on and what
to do next, one click from every tool. It is a front page, not a grid of equal cards: a few
rich focal points with clear rhythm, each section shown only when it has real data and honest
when it has none.

- **The greeting sits on the ground,** under the contour lines, with no surface: a caps
  eyebrow (part of the day with its Lucide glyph, the date and the time), an `h2` in
  `text-3xl` naming the character in the accent when capture knows it (never guessed), and
  one line of capture state (a light and a word, then where or why). A fight under way grows
  a lit strip below it (`shadow-glow`, a breathing light, the boss's health as a `Meter`,
  time, damage, top player and the primary **Open Live**); otherwise quiet shortcuts.
- **Windows over the game** is the one raised panel of the hero: a `WindowSwitch` for every
  in-game window (DPS meter, Trackers, Pet radar), the meter's lock as a pressed toggle
  and its hotkeys in `<kbd>`.
- **Ringing now** is a warm band (`border-warn-line`, a breathing bell in a `warn-soft` seed)
  that alights above everything else only while a reminder rings, answered in place with
  Snooze and Dismiss.
- **Next up** leads with the single headline figure of the page: the next opening's
  countdown in `text-3xl`, warming within five minutes and lit while open. Below it the
  **day thread**: the next three hours as one line leaving a breathing now light, hours
  marked on the server clock, every timed opening a category seed at its place (seeds that
  would overlap gather with a count). It is a picture of the list beneath it, so it is
  `aria-hidden`; the list hangs the next few on the alerts thread.
- **Last fights** are `Pressable` rows that open their report in Logs: name, result word as a
  tag (Kill, Boss reset …), age, length, players, party DPS, and the change against the
  previous fight on the same boss (a small arrow and percentage, words in the title); the
  best of the recent fights on a boss wears a `Best` tag. A line above counts
  today's fights, kills and time in combat.
- **Pet farming** is the living focal point: the goal's original portrait, its
  family symbol and name, level pips, souls to the next level and its map, then the radar one
  click away (primary **Show radar** when it is hidden), this session's pickups as figures,
  the latest pickups with their portraits and the pinned pets. With nothing chosen yet the
  first-run steps point there instead, so the empty card is left out.
- **The guide band** (`features/onboarding/GuideOffer.tsx`) sits above the columns until the
  getting-started guide is finished or put away: start the setup, or resume at the step left,
  with how many steps are decided and whether capture was set up later. The header's Guide
  button opens the guide at any time (see [Onboarding](ONBOARDING.md)).
- **Getting started** lists the first steps (launch the game, show the meter, finish a fight,
  turn on a reminder, choose a pet). Each ticks off from observed state only, never from a
  click on the list; the next one wears the accent ring and a primary action. While fewer
  than three steps are done it leads the side column and comes first in reading order, so
  it also leads a single column. It can be hidden (remembered locally) and disappears once
  every step is done.
- **An update waiting** in Settings is one info `Notice` at the top. On every tab the header also carries
  an accent pill (Update available, Downloading or Update ready, with the version) that opens
  Settings scrolled to App updates and focused there; it never downloads or restarts by itself.
- **Polling.** Home is mounted only while it is shown, so its own reads stop with it: pets
  status every 5 s, the radar window every 2 s, recent logs only when the library count
  changes, the pet catalogue only when there is a pet to name. While Home shows, alerts are
  read every 2 s (Alerts itself 1 s, other tabs 5 s). Update status is read every 30 s on
  every tab (5 s on Settings) for the header's update pill; only native ever checks GitHub. Countdowns and
  the clock tick through `Ticking`, so only the figures re-render.
- Columns: the main column (Next up, Last fights) and a side column (steps, Pet farming)
  from 1020 px; one column below. The hero's windows panel drops under the greeting.

## Overlay patterns

The in-game windows (the DPS meter, the top menu, trackers, damage details, character
profile, alert popup and pet radar) float over a live, busy, bright-or-dark 3D game, so every choice favours a
glance from a distance over decoration.

- **One sheet of glass per window.** The window root is `overlayWindow()`: `rounded-lg`, a warm
  hairline edge, a faint light from above (`inset-shadow-light`) and a text halo.
  Inside it, blocks are separated by hairlines (`border-line-soft`), not by more boxes. The
  page itself stays transparent (`base.css`); never give `html`, `body` or `#root` a colour.
- **Clear glass for figures, deep glass for reading.** Windows you glance at keep the game
  visible (`glass: 'clear'`, the surface role, about 56%). Windows you read sit on deep glass
  (`glass: 'deep'`, `bg-shade/80`: pet radar; `bg-shade/95` plus `data-glass="deep"`
  for the damage details report). The DPS meter is solid: its root sets `data-glass="deep"`,
  so its clear-glass surface resolves to the opaque `--solid-surface` and its compact strip
  is plain `bg-shade`; the game shows through only when the idle fade lowers the window. Floating layers (the History menu,
  alert cards, toasts, the arrange card) are `bg-shade/90`–`/95`. The top menu bar is a
  single pebble of deep glass (`rounded-full`, `bg-shade/75`).
- **User-set see-through.** Where only the glass should thin out, mix the shade with the
  user's amount: the pet radar uses `bg-shade/(--pet-alpha)` (set inline as a percentage) so
  its text stays solid. The meter's opacity settings fade the whole window over its solid
  sheet, and a faded meter returns to full on hover.
- **Unlocked windows wear the accent edge.** `editing` (unlocked, movable) gives the root
  `border-accent-line` and a move cursor; a locked, click-through window rests on a quiet
  `border-line-strong`. The edge and cursor are the only move cue: captions carry no grip icon
  (the corner grips are resize controls). The tracker surface rings the whole screen in the accent while
  arranging.
- **Captions are short and caps.** `OverlayCaption` + `CaptionTitle` (accent glyph, caps
  name, extras such as a count or the position age) + `CaptionState` (a light and a word:
  live breathes, warn for stale or missing data) + `WindowButton`s (close warms to danger).
  Keep native drag regions exactly where they were (`data-tauri-drag-region` on the caption
  and its title, or the pointer-travel drag from `useWindowDrag`).
- **Click-through windows mark their controls.** Everything clickable on a locked window carries
  `data-hit` (rows `data-hit="row"`), scroll viewports `data-hit-clip`; primitives take it
  through props or `segmentAttributes` / `summaryAttributes`. Never drop one when
  restyling.
- **Native geometry is a contract.** The alert popup's 6 px padding and gaps and 56 px cards
  are mirrored in `alert_window.rs`; it has no footer. The menu bar is a 32 px pill in a 36 px tall
  window (`MENU_HEIGHT` in `overlay.rs`) exactly as wide as the toolbar: `MenuBar` measures
  itself and `menu_fit` resizes the window about its centre, so collapsing to the logo or
  adding a button needs no native change. The fold animates inside the window: it fits the
  resting width only, widening once before an unfold and narrowing once after a fold settles,
  never per frame. `MENU_WIDTH` is only the expanded width used before
  the first fit and for default placement; keep it near the real toolbar. The DPS meter is
  as tall as its page asks (`useMeterFit` in `meterFit.ts`, `overlay_fit` in `overlay.rs`):
  the caption, strips and footer as drawn plus a scroll viewport (`data-meter-viewport`) as
  tall as its content (`data-meter-content`) up to its `data-meter-lines` lines of
  `data-meter-row` (five unless it says otherwise; rows side by side, a raid's columns, are
  one line), measured from rectangles so the scale counts and
  the window's own height never feeds back. The width stays the user's. Native keeps the
  meter inside its monitor's work area, moving it up from where it belongs only as far as it
  must; a fit asked for during the user's move or resize waits for the drop, so dragging the
  bottom edge never sticks. The compact strip fits itself.
- **In-game windows keep no click focus.** They never become the foreground window, so a
  clicked button lets go of focus after its click (`installOverlayKeyboard`); rings stay
  `:focus-visible` only, and pressed state is `aria-pressed`, never focus.
- **Figures align like a ledger.** Names (players, skills) are left-aligned and every figure
  is right-aligned and tabular, set per cell with explicit classes (never by `nth-child`
  position). The meter's bars grow in once from their root, their class colour deepening from
  a faint root to the leading edge (`bg-mark-fade-*`). A row has no edge: its faded bar in
  the class colour (a skill row in its player's) is the only fill, and the leader is told by
  its stronger bar. Only a focused row's `:focus-visible` ring outlines it.
- **The DPS meter is a caption, strips, rows and a footer.** One 28 px caption holds the
  capture light, the encounter name (truncated; `Damage dealt` when the boss bar below
  already names the target) with the elapsed time right beside it on the same baseline, and the
  small icon controls
  at the right; unlocked, they end with minimise (to the compact strip) and hide. Under it, compact
  strips appear only when there is something to say: a saved fight with the way back to live,
  every open or near alert (they wrap, never hide behind a count), and for ten minutes after
  you die, a `border-danger-line` strip with a skull, `Last hit`, the class emblem and name of
  the character who landed it with their profile pebble right after the name, the time and a
  dismiss button (never "killed by": the game names no killer). Rows are at least 28 px
  (2 px vertical padding) and two lines: the original class emblem filled solid in its class colour (or skill art), the name with its boxed tags (`ME`, `EU` in Portuguese, and a
  skull with the deaths the game reported, only when there were any) over the combat power
  (`123.4K CP`, a dash when never observed), and the DPS large at the right over the share
  (a skill row shows its damage there instead). A character with a profile (see
  [Character profiles](CHARACTER_PROFILES.md)) gets a 20 px ghost person-search pebble right
  after the name (after `ME` on your own row), before the death tag, pulled into the name
  line's height so the row never grows. It is never inside the row's button: a ranking row's
  button is a layer beneath the drawn row, used by keyboard and screen readers, and a press
  anywhere else on the row opens the same skills. The pebble carries no `data-hit` of its own: the row's region beneath already takes its clicks on the locked meter, so a long roster never spends native's 32 regions on links. Hidden names show no links and no death strip. The window
  grows with the rows, never leaving empty space under them: the player ranking up to a
  raid's twelve (`RANKING_ROWS`), so a ten-player boss such as Ludra's ranks everyone
  without scrolling, and a player's skills up to five. More rows (and a screen too short for
  them) scroll in the list's `data-hit-clip` viewport between the caption and the footer,
  and Copy takes the rows that show. The thin footer names
  you, then Odyle energy, a problem or the capture state, and a lock light. Its corners nest
  like any window's: the root (and the compact strip mode) is `rounded-lg`; rows, strips and the
  target bar sit 6 px in, so they are `rounded-sm` (12 − 1 − 6 ≈ 6). A row clips its bar
  (`overflow-hidden`) and the bar has no corners of its own, so a full bar follows the row's
  rounded corners exactly; the target bar clips its fill the same way. Tags are
  `rounded-xs`; every button, in the caption, the strips or the footer, is a pebble.
- **The party room takes the meter's sheet before a run.** In a dungeon group whose run has
  not started (native's `group_status.preparing`), the meter window opens on the room, never
  in a window of its own. The caption leads with a Group and DPS switch (an `xs`
  `SegmentedControl`, every segment `data-hit`) right after the capture light, in the same
  place on both views so it never moves under the pointer; DPS shows the full live meter
  (History, Copy, New fight and skills included) under it. Group is chosen whenever the
  group appears, changes (another party or dungeon) or prepares for its next run; polls of
  the same group never undo a DPS choice. The room's caption is the switch, the size
  (`3/5`), a quiet caps `Preparing`,
  then readiness (or roster freshness); then the room title, notes, the roster in its own
  scroll viewport (`data-hit-clip`), the meter growing to five lines of members and open
  places before it scrolls (all ten lines in a group of ten, whatever the window's width), and a thin footer with the average Combat Power. Members are
  drawn like meter rows with a full bar and no edge: `rounded-sm`, filled with their class
  colour (`bg-mark-fade-25` over `bg-row-hover`), the solid 22 px class emblem, the name with the leader crown over class, GS and level, Combat Power
  where the DPS sits, then the ready mark. Meter rows and room members draw `rowChrome` from
  `lib/playerRow`; change their height or padding there. The meter's row cells, bar and tags
  live in `features/live/MeterRow.tsx`, shared with the Logs ranking. Open slots are dashed outlines of the same height. A
  raid takes two columns of six once the meter is 34rem wide and scrolls otherwise. A group of
  ten splits into two party sections of five (a quiet caps `Party 1` over a hairline with its
  `4/5`, the leader first, then slot order) only when native reports a member's party
  (`group_index` 0 or 1); members without one stay visible under `Party unknown` with the open
  places, and with none reported the ten stay one list. The sections sit side by side at 34rem
  and stack otherwise. The room
  and the DPS view show in full even when the compact strip is chosen (its button waits for
  the run), and the idle fade holds while the room shows. When the run starts the switch
  goes and the fight keeps the sheet; its caption has no group button.
- **The character profile is an inspected character sheet.** Opaque (`data-glass="deep"`
  with `bg-surface`, so the root resolves to `--solid-surface` and none of the game shows
  through), resizable, with a 36 px caption (accent person-search glyph, caps name, the
  read time as its state, then Refresh, Saved characters, Open in Shugo.gg, a hairline
  separator and close). The header is its one bold place, a field sheet: the 72 px
  official portrait in a `rounded-leaf` frame with the solid class emblem at its corner;
  the equipped title in its grade ink over the name in `text-xl`, a level, class, race and
  server line and two labelled `xs` buttons, **Save** (a star toggle, `aria-pressed`, its
  name never changes) and **Share** (a `Menu`: copy profile link, copy summary); and on
  the right Combat Power as the one headline figure (`text-2xl`, accent) over item level
  (`text-lg`), both moving under the name below 30 rem. Equipped titles follow as
  grade-edged pills whose effects are a `HoverCard`. There is no gear summary. Primary
  tabs (Equipment, Arcana, Skills, Daevanion, Stats, Cosmetics; glyphs hide under 32 rem)
  sit above one body. Equipment is grouped (Weapons, Armor, Accessories, Runes, Other
  slots, Pet and wings) with each group's count beside its caps heading, in two columns of
  ledger rows once the list is 26 rem wide: original art in a 2 px frame edged by grade
  (common ink, rare sky, legendary jade, unique pollen, epic ember, special iris, mythic
  rose), the name, a `Slot · Grade` line whose grade word takes the grade ink (colour never
  carries the grade alone), and on the right the enchant as a figure (`+15`, `+0` too; `Lv 3`
  for a pet) over ember breakthrough diamonds. Skins keep `selectableRow` tiles with `+15`
  in the art's corner and the diamonds beneath. Arcana are portrait cards instead, in the game's
  arrangement (three on top, two between them below, slightly tilted, straightening on hover
  or focus): the square original art whole in a grade-edged frame with a `shadow-2` lift
  (`shadow-glow` when hovered or pinned), the enchant as a round coin on the art's lower
  edge (`+0` too), then the name in grade ink and the slot; beside them (below under 38 rem)
  a `bg-surface-2` panel of equipped effects with figures, skill options as `Lv. +7` in
  the accent and set effects whose piece counts are small diamonds, filled when active.
  Hovering or focusing shows the full detail in a
  `HoverPopover`; choosing (optional) pins the
  detail in a 19 rem column beside the list from 44 rem, or as a sheet over the tab body
  below that, closable by its button or Escape (before Escape closes the window). Skills are
  40 px icons with `Lv 16` under them, slotted stigmas marked `E`, unlearned ones dimmed
  with a lock and their unlock level. Daevanion boards are pressable tiles with a
  progress `Meter`; the board is a grid at the service's own rows and columns on
  `bg-sunken`, each node the original art NCSOFT's character page draws for its grade (closed
  nodes at half opacity, the start node in the character's class art), the chosen node lit
  by an inset accent ring inside its own cell, with a key of the board's grades, zoom, fit
  and full size. Stats open as the game's wheel:
  the divine stats' original emblems on an outer `bg-surface-2` ring, the base stats
  (emblem, gold name, value) around a gold compass star on `bg-sunken`, every figure
  printed and every stat a focusable `HoverPopover` trigger with its secondary effects. The
  outer emblems take a round hover wash; the base stats sit close to the inner ring, so
  instead of a box they light with `bg-glow` (accent light fading out well inside the
  button), a `drop-shadow-glow` on the emblem and the name brightening to `accent-strong`,
  on hover, focus and while their detail shows; keyboard focus also underlines the name,
  which together replace the focus ring there; a
  stat the service left out is dimmed with `–`. Text lists the same. Every missing upstream fact is an `Unavailable` line
  saying why, never a zero.
- **The pet radar is rows over a map.** A 28 px caption (map, Live / Last known / No position,
  position age), then dense two-line rows in their own scroll viewport (the goal, nearby
  monsters, then far pins), and the map below keeping at least 45% of the body, so it never
  scrolls away. A row is a 24 px portrait, the monster or pet with the nearest distance and
  arrow, then one line per pet: its type (original symbol and written name, never truncated),
  level pips, souls left in short words (the full words are the tooltip) and a 20 px pin.
  There are no totals, counts, pickup notices or help paragraphs; status is one truncated line
  with a tooltip.
- **Colour says what, shape says which kind.** On the pet radar's map (the original art on
  `bg-paper`, or a labelled `Chart` on `bg-parchment` without one; the radius a dashed
  `paper-ink` ring around a fresh position only), recorded spawn points of every pet still
  worth farming are family dots, the goal's and pins' inside an accent or `marker-pinned` ring,
  and live sightings diamonds in the colour of what they are (goal, pinned, other); the goal's
  live sighting sends out a slow ripple. You are a dark dot in a pale rim; a last known
  position is a hollow dashed rim with a `Last known` chip, and a farming map without a
  position has no player mark at all. The same marker roles colour the radar scope (shown
  only when no map is known), rows and pin buttons, and the map carries a small key.
- **A pin is always shown.** A pin is the user's own choice, so no distance, map, goal or
  max-level filter hides it: on the radar a near pin is in its monster's row (with its
  distance and direction), the goal in the goal row, and every other pin in a row of its own
  that says it is not nearby and where it spawns; the farm picker's Pinned list ignores
  Farmable here. Rows of a pinned pet wear a `marker-pinned` stem (the goal's is the accent)
  and a pin glyph before the name; a pressed pin button is a lit `marker-pinned` pebble around
  a filled pin.
- **States are data attributes.** New state hooks are `data-state`, `data-variant`,
  `data-tone`, `data-phase`, `data-category` and `data-stage`. A few unstyled class names
  remain only because tests or code query them (`meter-row`, `farm-pick-main`,
  `pet-card-main`, `is-<stage>`, `is-selected`, `is-pinned`); do not add new ones.
- **Rows that open something are `Pressable`s** (meter rows, History items) and light up the way
  the top row is lit.

## Working on a screen

1. **Run it with data.** `npm run dev`, then open `http://127.0.0.1:1420/?mock` (workspace) or
   `?view=<overlay|menu|group|trackers|details|profile|alert-popup|pet-radar>&mock`; `?mock=fresh` shows
   a first run (nothing captured, saved, shown or chosen yet) for empty and first-run states;
   `?mock=still` keeps only a last observed position (the radar's last-known map). The dev-only mock in
   `frontend/src/dev` fakes the native runtime with realistic data; it is stripped from builds.
2. **Compose primitives.** Actions are `Button`, filters `Chip`, modes `SegmentedControl`,
   places `Tabs`, in-game windows `WindowSwitch`, whole rows and cards `Pressable`; inputs are
   `Input`/`Select`/`Checkbox`/`Switch` inside `Field`; boxes `Panel`/`Card`; states
   `Badge`/`Notice`/`EmptyState`; tables `SortTable`/`DataTable`.
3. **Style the rest with utilities and tokens only.** Layout is flex/grid utilities. Colours are
   roles (`text-ink-3`, `bg-surface-2`, `border-line`), never literals. If a needed value has no
   token, add one to `theme.css` (and to this page) rather than writing an arbitrary value. Data
   colours come from the nature palette or its aliases. Accent is always `accent`.
4. **Keep behaviour and accessibility.** Same roles, names, `aria-*` and keyboard behaviour.
   Prefer `data-*` attributes for state hooks.
5. **Verify.** Look at every state (hover, focus, selected, disabled, empty, error) at 1280 px
   and at the 760 px minimum, and overlays at their native window size over a busy background.
   Then `npm run check` and `npx vite build`.

## Guardrail

`scripts/check-design-system.mjs` runs in `npm run check` (as `npm run check:design`, right
after its own tests in `scripts/check-design-system.test.mjs`). It scans every `.ts`, `.tsx` and
`.css` file under `frontend/` except tests, and fails with `file:line:column`, the rule and a fix
hint for each problem:

| Rule               | Fails on                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `colour-literal`   | A hex, `rgb()`/`rgba()`, `hsl()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()` or `color()` outside `frontend/src/styles/theme.css`.                |
| `arbitrary-colour` | A colour literal inside a Tailwind arbitrary value (`bg-[#123456]`, `text-[rgb(…)]`, `shadow-[0_0_8px_#fff]`), or a bare named colour (`bg-[white]`).  |
| `inline-colour`    | A colour literal or named colour in a `style={{…}}` object, or a named colour in a JSX colour attribute (`fill="red"`).                                |
| `arbitrary-radius` | A Tailwind arbitrary corner radius (`rounded-[5px]`, `rounded-tl-[2px]`, `[border-radius:4px]`) instead of a radius token; `rounded-[inherit]` passes. |
| `native-button`    | `<button>` (or `createElement('button')`, `as="button"`) outside `frontend/src/components/ui` without an opt-out marker.                               |
| `stray-stylesheet` | A stylesheet outside `frontend/src/styles`, a CSS import anywhere but `main.tsx`, or a `<style>` element.                                              |

Data-driven colours are fine as `var(--color-…)` (`style={{ background: 'var(--color-rose)' }}`,
`bg-(--color-…)`) or as values read from `lib/format.ts`; `currentColor` and `none` are not
colours.

**Allowlist.** `ALLOW` in the script lists the only files besides `theme.css` that may hold a
colour literal, each with its reason. It has one entry:

- `frontend/src/lib/format.ts`: `seriesColors`, because canvas and inline SVG marks need concrete
  values; `styles/theme.test.ts` keeps them equal to the nature palette tokens in `theme.css`.

An entry without a reason, or for a file that no longer exists, fails the check. Prefer a token
over a new entry.

**Opt-out for a native button.** If no primitive can express it, put
`design-system-allow native-button: <reason>` in a comment on the tag's line or one of the three
lines above it; a marker without a reason does not count. No file uses one.
