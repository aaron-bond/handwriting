# Handwriting Practice App

A web app that helps young kids practice handwriting on a tablet with a
stylus/pen (or a mouse, for development): faded/dashed guide letters,
shapes, or pictures that the child traces or colours over, with live
feedback. Deployed as a static site via GitHub Pages, following the same
pattern as a sibling project, `../farkle`.

This file is meant to be the fast way back into this project's context -
read this instead of re-deriving the app's shape from scratch. `TODO.md`
is the live backlog (what's done, what's next, and why); this file is the
architecture and the reasoning behind it.

## Stack & deployment

- Angular 22, standalone components only (no NgModules), signals for all
  state, Vitest for unit tests (via `@angular/build:unit-test`).
- No router. Navigation is a plain signal on `App` (`'home' | 'custom' |
  'jotter' | 'workbook'`) switched with `@switch`. Deliberate: at this app's size (a
  handful of screens), pulling in `@angular/router` would mean dealing
  with GitHub Pages' static-hosting deep-link problem (a refresh on a
  sub-route 404s without hash routing or a 404.html trick) for no real
  benefit yet.
- `npm test` / `npm start` / `npx ng build --base-href /handwriting/` -
  the base-href matters, it's how the app finds its assets once served
  from `github.io/handwriting/` rather than the domain root.
- `.github/workflows/deploy-gh-pages.yml` builds and pushes `dist/` to
  the `gh-pages` branch on every push to `main`; GitHub Pages serves from
  that branch. A failed deploy with `fatal error in commit_refs` is a
  known transient GitHub-side git backend hiccup, not a code problem -
  just re-run the job.
- Installable as a PWA (`ng add @angular/pwa`, so a child's tablet gets a
  home-screen icon and a standalone window instead of a browser tab).
  `public/manifest.webmanifest` (name/theme/background colour, icon set)
  and `ngsw-config.json` (service-worker asset caching) are both stock
  `@angular/pwa` output, hand-edited only for this app's actual name/
  colours rather than the schematic's Angular-blue defaults;
  `provideServiceWorker(...)` in `app.config.ts` registers it, disabled
  in dev mode. iOS ignores the manifest for "Add to Home Screen" branding
  - `index.html` also carries an `apple-touch-icon` link and
  `apple-mobile-web-app-*` meta tags pointing at the same icon set for
  that. The icons themselves (`public/icons/`, replacing the schematic's
  placeholder Angular logo) are a small pencil-on-blue design rendered
  from one SVG at each required size via a Playwright screenshot script
  (ad hoc, not part of the repo) rather than a raster image editor - kept
  vector until the final rasterization step so every size stays crisp.
  `App` also shows its own "Install App" button (next to the `<h1>`) so
  people don't have to notice the browser's own install affordance -
  there's no such thing as a link that installs a PWA on click, browsers
  deliberately require a user gesture on the actual page, so this button
  plus sharing the plain URL is as close as it gets. Gated on `window`
  actually firing `beforeinstallprompt` (Chrome/Edge only - Firefox/
  Safari never fire it, so the button never renders there, no separate
  feature-detection needed since the event firing at all already *is*
  the browser's own "every install criterion is met right now" check).
- Runs edge-to-edge with no status bar once installed: the manifest's
  `display_override: ["fullscreen", "standalone"]` asks Android/Chrome
  for true fullscreen, falling back to `standalone` (the plain
  `display` value, for UAs that don't understand `display_override` at
  all) wherever fullscreen isn't available - this fallback chain is
  automatic per spec, no feature-detection code needed on our side
  either. iOS has no true fullscreen for home-screen web apps; the
  closest is `apple-mobile-web-app-status-bar-style: black-translucent`
  in `index.html`, which overlays a see-through status bar on top of
  the page instead of hiding it. Both of those need content to actually
  extend under that area rather than leaving a dead gap there - the
  viewport meta's `viewport-fit=cover` plus `.page`'s padding using
  `max(32px, env(safe-area-inset-top))` (etc. per side) handle that:
  `env(safe-area-inset-*)` is 0 on any device without a notch/overlay,
  so this is a no-op everywhere except the devices it's actually for.

## Screens and data model

- `src/app/app.ts` - the root: the screen switch, plus (on Home only)
  the background blobs and the `<h1>`. Owns the `cursive` preference
  signal (shared across screens, not reset on navigation) and the
  free-text "Custom Word" screen (a text pill above a wrapping
  TraceLine).
- **Screen frame** (from the kids' feedback that tracing wasted most of
  the screen; designed first on the "Handwriting App UX" design canvas,
  claude.ai/artifact/LEoFdurdoGtmqX8YaXjjLC): every activity screen is
  `.screen` in `styles.css` - exactly one viewport tall, a slim
  `.top-bar` (round Home button, title, picker, Grown-ups), a `.stage`
  that the activity fills, and a `.bottom-bar` with big Undo/Clear
  `.tool-button`s, `<app-stars>` in the middle and Previous/Next on the
  right. Shared pieces: `stars/` (3 stars + phrase from a
  `TracingResult`, replacing the "% traced" line; `starsFor` holds the
  thresholds), `grown-ups/` (a quiet button opening a panel of projected
  settings - Cursive lives there, out of the child's controls), `icon/`
  (line-icon SVGs for the frame instead of emoji). `body` has no margin
  so a full-height screen doesn't scroll. The frame is sized for a
  tablet; a compact variant (`max-width: 600px` or `max-height: 600px`,
  in each component's CSS) shrinks everything for phones - icon-only
  Undo/Clear, no title, smaller stars and tiles - and below 440px wide
  Next/Again become icon-only and the stars lose their phrase (labels
  stay for screen readers). The stage scrolls (`justify-content: safe
  center`) when a fixed-size activity is taller than it.
- `src/app/home/` - lists a tile per `Workbook` (from
  `src/app/workbook.ts`) plus a "Custom Word" tile. Purely presentational;
  emits which workbook/custom was picked.
- `src/app/practice/` - a workbook on the screen frame. Renders
  `<app-trace-line>`, `<app-picture-fill>` or `<app-connect-dots>`
  depending on the current item's `kind` (plus a "1 2 3 | A B C" label
  toggle for dots items). Two modes:
  - **Rounds** (`workbook.rounds`: Alphabet, Everyday Words, Maths): items
    come `ROUND_SIZE` (3) at a time. The top bar has a chip per round
    (`roundLabel`, e.g. "ABC", else numbered); a "This round" row above
    the card ticks items off once they've earned a star; Next on a
    round's last item shows a celebration (the items with the best stars
    each earned, then Again / on to the next round). Best scores live in
    `bestCoverage` for this visit only - deliberately nothing is
    remembered between visits, since it's built for repetition.
  - Otherwise (shapes, pictures, dots): a plain item picker of pills.
  - **Levels** (`workbook.levels`: Everyday Words): alternative item
    lists switched from a top-bar segmented control whose buttons show an
    example ("red" / "Red" / "Red bus.") rather than a name - the kids
    pick it themselves, any level any time.
- `src/app/jotter/` - free writing on lined paper (no guide, no
  scoring): rows of top line / lighter dashed midline / baseline from
  `ruledRows` (pure, tested), sized by a Big/Medium/Small switch in the
  top bar, with the same snapshot Undo and Clear as TraceLine. A screen
  of its own on `App` (`'jotter'`), with a Home tile in `JOTTER_COLOR`.
- `src/app/workbook.ts` - `Workbook { id, title, icon, itemLabel, color,
  items, rounds?, roundLabel?, levels? }`. Text items (`TextItem`) can
  also carry a short `label` (the pair "A a" is "Aa"), `captions` (one
  per word, drawn under it: "big A" / "little a") and `wrap` (sentences).
  Alphabet is 26 one-pair items, capital and lower-case on one page so
  they're always seen together. `PracticeItem` is a union: `{kind:'text', value: string, ...} |
  {kind:'shape', value: ShapeKind} | {kind:'picture', value:
  PictureKind} | {kind:'dots', value: DotsKind}`. `color` (`accent`/
  `accentDark`/`accentSoft`) is bound as CSS custom properties on that workbook's tile and practice screen, so
  one set of shared CSS rules (buttons, feedback text, the tracing card's
  shadow) renders every workbook in its own colour via `var(--accent,
  var(--color-primary))` fallbacks - Home/Custom Word have no `--accent`
  set and fall back to the base blue.

## The tracing/activity components

**`src/app/trace-line/trace-line.ts`** - precision tracing (words,
letters, sums, sentences, shapes, doodles).

**Sizing.** The guide fills whatever box its parent gives it (`:host` is
`flex: 1`; `MIN_HEIGHT` is only a fallback). Text goes through
`fitText` (`text-layout.ts`, pure and unit-tested - it takes a
`measure` function, since jsdom has no canvas): the largest font size
(capped at `MAX_FONT_SIZE`) at which the text fits. With `wrap` it tries
every line count and, for each, the *balanced* split whose widest line is
narrowest - greedy filling left a lone "big." on line 2, and the widest
line is what limits the size. Font metrics (ascender, x-height, descender)
are measured from the real font, and each line gets school-style writing
lines: ascender line, dashed x-height line, solid baseline. Single lines
are centred; wrapped lines share a left edge, like writing on a page.
`captions` are drawn under each word of a single line.

**Scoring.** Render the guide onto an off-screen canvas as a coverage
mask, read it back as `ImageData`, and check each (sampled) mask pixel
for ink within a tolerance radius (`hasInkNear`):

- Text: the mask is the *filled* letter area, and the radius scales with
  the font size (`TEXT_TOLERANCE_EM`, about half a stem). The dashed
  guide is each letter's outline, and at today's sizes a stem is far
  wider than a pen line - a child traces down its middle, nowhere near
  either edge, so an outline mask would score a good trace near zero.
- Shapes/doodles: the guide is a thin outline, so the mask is that path
  (`SHAPE_PATH_WIDTH`) with a small fixed radius. A wide mask here would
  compare pixel *areas*, and a thin ink line could only ever fill a
  sliver of it.

Ink is one friendly blue (`INK_COLOR`) at a width that scales with the
letters. It used to turn red off the letter, which read as "wrong" to the
kids - the stars do the judging now.

Score (`result`, a public read-only signal, `{coverage, message}`)
recomputes itself on `pointerup` (not every `pointermove` - it walks
pixel buffers, not free) and resets whenever the guide changes. No Check
button anywhere - fewer buttons is better for kids, so scoring is always
live.

Shapes and doodles are the same mechanism as text: `ShapeKind` covers
both simple ones (circle, square, triangle, rectangle, star) and
composed "doodles" (face, sun, tree, house, waves) that are just a
handful of independently-stroked pieces instead of one - no separate
architecture was needed for doodles, just more `ShapeKind` cases.

Undo (both this and `PictureFill` below) works by snapshotting the whole
ink canvas (`getImageData`) just before each stroke starts, pushing it
onto a stack, and restoring the top snapshot (`putImageData`) rather
than recording/replaying individual strokes - ink is a raster with no
notion of "strokes" to replay in the first place. Capped at
`MAX_UNDO_STEPS` (25) since each snapshot is a few MB at device pixel
ratio; reset to empty on Clear, on a guide/item change, and on resize
(old snapshots are the wrong size once the canvas itself is resized).

**`src/app/picture-fill/picture-fill.ts`** - "Complete the Picture": a
deliberately different interaction model. The child colours in a missing
piece (a hole) of a small picture (balloon, apple, heart, star,
icecream), and once they've made a reasonable attempt (>=50% of the hole
covered by ink, checked pixel-for-pixel with no tolerance radius - a hole
and a scribble are both *areas*, so there's no thin-path-vs-wide-corridor
mismatch to compensate for) it reveals a solid-colour fill and a fixed
celebration result. Deliberately shows nothing before that threshold - no
in-progress percentage, no "keep going" nagging. Each picture is a hole
path plus optional permanent "already coloured" context pieces (a
balloon's string, an apple's stem+leaf) positioned adjacent to the hole,
never on top of it, to dodge any z-order/redraw-order fuss.

Undo here has one wrinkle TraceLine doesn't: a stroke can complete the
picture, so undoing it has to reverse the completion too, not just the
ink. `undo()` un-sets `completed` and calls `draw()` (which redraws the
dashed hole) *before* restoring the snapshot, since `draw()` resizes -
and so clears - the ink canvas as a side effect, which would otherwise
wipe out the just-restored ink if done in the other order.

**`src/app/connect-dots/connect-dots.ts`** - "Connect the Dots": a third
interaction model, follow-a-sequence. Each picture (`DOTS`) is an ordered
list of outline points in a 0-100 box plus optional line-art `details`,
mapped onto a 460px-tall page. Reaching dots is a geometry check (distance
from each pointer *segment* to the next dot), not a pixel mask. Four
stacked canvases, bottom to top: `paint` (colouring), `art` (dots, labels,
snapped bold lines, details), `fadedInk` (the child's joining strokes,
CSS opacity 0.3, copied over the moment a dot is reached or the pen
lifts) and `ink` (the stroke in progress, and the pointer target). Once
complete, the same pen colours instead: a slide-out palette drawer picks
the colour, and strokes go straight onto `paint`. Colouring is
deliberately neither clipped to the outline nor ever replaced by a fill -
the child's own strokes *are* the finished picture. "Save picture" flattens the
layers (recreating `fadedInk`'s CSS opacity in code - keep the two in
sync) onto white, crops to what's drawn, and downloads a PNG. Dot labels (numbers/
letters) come from a `labels` input backed by `App`'s shared `dotLabels`
signal, like `cursive`. jsdom has no canvas or `Path2D`, so nothing
canvas-related may run before the first real layout (`width === 0`
guards) - unit tests would crash otherwise.

**Gotcha hit once, worth remembering:** an `effect()` that both *writes*
a signal and, through a function it calls (like `draw()`), also *reads*
that same signal will end up depending on its own write - the effect
re-fires immediately after the write and can undo it. This bit
`PictureFill`'s completion state (`draw()` read `_completed()` to decide
dashed-vs-filled rendering; the picture-change effect wrote `_completed`
and called `draw()`, so setting `_completed` from `onPointerUp`
re-triggered the effect, which reset it right back). Fixed with
`untracked()` around the effect's writes/redraw. Diagnosed by
instrumenting the actual call sites (console logs on `draw()` and the
effect) rather than guessing from symptoms - the symptom (ink and message
both silently vanishing right after release, no error) didn't point at
the cause on its own.

## Fonts

Guide rendering uses real webfonts, loaded in `index.html` and kicked off
explicitly via `document.fonts.load()` inside `drawGuide()` - canvas text
never triggers a browser font fetch the way DOM text does, so without
this the guide silently falls back to a system font on first paint.

- Print: **Andika** (a literacy font - plain, single-story "a", no
  flourish). Playwrite GB S was tried first since it's purpose-built for
  UK handwriting instruction, but its entry/exit pen strokes on every
  letter read as joined/cursive even though technically separate - not
  the plain-print look wanted.
- Cursive: **Dancing Script** - not curriculum-accurate, but the matching
  Playwrite GB J style turned out to render disconnected letters (both in
  DOM and canvas text, at any letter-spacing tried), so it didn't
  actually achieve "joined" either.

## Visual design

Soft pastel-blue base palette, Fredoka (headings) + Nunito (body) fonts,
all as CSS custom properties in `src/styles.css`. Per-workbook accent
colours (see above) cascade through the shared screen-frame rules
(`.home-button`, `.tool-button`, `.next-button`, ...) and the trace-card
shadow via `color-mix` on `--accent`. Home tiles and the tracing/picture
card share the same rounded-card-with-soft-shadow treatment. Feedback is
`<app-stars>`: 0-3 stars (20/50/80% coverage) and a short phrase; three
stars bounce in. `PictureFill` and `ConnectDots` fix their completion
coverage at exactly 100, so finishing either earns three stars. The
frame's buttons use line icons (`<app-icon>`); emoji remain on Home tiles
and the shape/picture pickers.

## Working conventions from this project

- **Verification**: real-browser checks via a local Playwright script
  (not part of the repo - written ad hoc in the scratchpad dir, ink drawn
  via simulated pointer events, screenshotted) for every visual or
  interaction change, in addition to `npm test` and a production build.
  Several real bugs were only caught this way (e.g. the effect/untracked
  issue above) - type-checking and unit tests alone weren't enough for
  canvas-heavy, signal-reactive UI like this.
- **TODO.md**: the live backlog. Check items off with a short note on
  what was actually built and any notable trade-off/deviation from the
  original idea - future sessions (and future us) rely on that, not just
  the checkbox.
- **Git**: commit locally freely with descriptive messages (explaining
  *why*, especially for bugs found/fixed), but always show a short
  summary of what's about to go to `main` and wait for approval before
  `git push` - this holds even though `gh` CLI + git credentials are set
  up for direct push access.
