# Todo

See `CLAUDE.md` for the app's architecture and the reasoning behind it -
this file is just the backlog.

## Tracing layout redesign

From the kids' feedback: the letter and word tracing screens waste most of
the screen in both orientations (a 220px strip, ~60px letters). Designed
on the "Handwriting App UX" canvas (claude.ai/artifact/LEoFdurdoGtmqX8YaXjjLC)
before touching code - pages "Alphabet walkthrough" and "Words and
sentences". Decisions made there, which apply to all items below:

- Calm frame: slim top bar (Home, workbook name, a picker, Grown-ups), no
  repeated app title or background blobs; Undo/Clear docked bottom-left,
  feedback centred, Previous + a big Next bottom-right.
- The guide is as big as fits the card, in either orientation.
- Stars + a short phrase instead of the % score; one friendly ink colour
  rather than red-for-wrong.
- Rounds of 3 items, with a celebration screen after each round (the 3
  items as written, a star each, then "Again" or on to the next round).
- No stroke-order/direction guidance or checking: no arrows, no start
  dots. Scoring stays coverage-based, as today.
- Nothing is remembered between visits - it's built for repetition, so
  picking where to start must be easy instead. "This round" ticks off the
  3 items for the current visit only.
- Cursive moves behind the Grown-ups button.

- [x] Alphabet walkthrough: one page per pair - the capital and
      lower-case letter side by side on the same writing lines, captioned
      "big A" / "little a" (TextItem `captions`, drawn by TraceLine under
      each word). Rounds of Aa, Bb, Cc then a celebration; 9 round chips
      (ABC ... YZ) in the top bar; the last round is just Yy Zz. Rounds
      also apply to Everyday Words and Maths (numbered chips there). The
      "This round" row sits above the card rather than inside its corner
      as on the canvas, so it can never overlap a big guide. Tuned: the
      gap between the two letters ended up small (a normal space plus
      0.15em) - each letter has its own caption anyway, and a wider gap
      made the pair much smaller in portrait, where width is the limit.
- [x] Everyday Words levels: a segmented switch in the top bar, each
      button an example ("red" / "Red" / "Red bus.") with the level's name
      as its accessible label. Switching starts that level's first round.
      In portrait the workbook title is hidden to make room. No picture
      clues this phase.
- [x] Sentences: 12, built from the everyday words and mixing tenses
      ("The red bus is big.", "I sat on a chair.", "Dad will read me a
      book."). `fitText` (trace-line/text-layout.ts) wraps them onto
      however many lines gives the biggest letters, choosing balanced
      lines rather than greedy ones - greedy left "big." alone on line 2,
      and since the widest line limits the size, balanced lines are also
      bigger. Their celebration says "You wrote 3 sentences!" and lists
      them smaller, one per row; "This round" tiles are numbered rather
      than holding whole sentences.
- [x] Writing lines under every guide: ascender line, dashed x-height
      line, solid baseline, measured from the real font (so they also fit
      Cursive).
- [x] Custom Word in the new frame: Home, title and Grown-ups (Cursive)
      on top; a slim text pill with a clear button above the card; Undo,
      Clear and stars below. It traces exactly what's typed and wraps
      like sentences. The pill sits above the card rather than inside it.

Also done as part of the frame, for every workbook: the big title and
background blobs are on Home only; stars + a phrase replace the %; ink is
one friendly blue (no red); line icons instead of emoji on the frame's
buttons. Scoring had to change for the much bigger letters: the mask is
now the filled letter area with a tolerance radius that scales with the
font size (see CLAUDE.md). Complete the Picture and Connect the Dots keep
their own fixed-size cards, centred in the frame - making them fill the
screen too is a possible follow-up.

## Core tracing experience

- [x] Capture and score the child's strokes against the guide letters, to
      tell whether a letter was traced accurately. Live ink colour
      (green/red) shows on/off-target as they write; a Check button scores
      overall coverage against the guide, pixel-mask based (no font-path
      library).
- [x] Simpler, more child-friendly fonts — print uses Andika (a literacy
      font: plain, single-story "a", no flourish). Playwrite GB S was
      tried first but its entry/exit pen strokes read as joined/cursive
      even with separate letters, which wasn't the plain-print look
      wanted. Cursive is still Dancing Script (decorative) — the matching
      Playwrite GB J style doesn't actually render its letters joined.
- [x] Made the % score live instead of needing a Check button. TraceLine
      now recomputes its own score on `pointerup` (each completed stroke,
      not every pointermove) and exposes it as a public read-only signal
      (`result`); Practice/App just read it reactively instead of holding
      their own feedback state and calling a method. Check button removed
      everywhere - Clear stays.
- [x] Added a tappable item picker to Practice - a row of pills (one per
      workbook item, showing its text or a representative emoji for
      shapes/doodles) below the nav bar, so you can jump straight to any
      item instead of only stepping sequentially. Previous/Next are now
      bare arrow icons (◀▶, no text) since the picker is the primary
      "where am I" UI now. Not added to the Custom Word screen - it's a
      single free-typed word, not a list to pick from. Alphabet's 26
      one-pair items were also regrouped into 9 items of 3 pairs each
      ("Aa Bb Cc", ..., "Yy Zz") - the picker helps, but 26 pages of
      near-identical content was the bigger underlying problem.
- [x] Undo button (↩️, next to Clear - Practice and Custom Word both),
      from feedback that Clear's "wipe everything" was too blunt for
      fixing one bad stroke. Ink is a raster with no record of individual
      strokes, so undo works by snapshotting the whole ink canvas
      (`getImageData`) just before each stroke starts, and restoring the
      most recent snapshot (`putImageData`) rather than replaying
      strokes. Capped at 25 steps (`MAX_UNDO_STEPS` in both
      `trace-line.ts`/`picture-fill.ts`) since each snapshot is a few MB
      at device pixel ratio - resets to empty on Clear, on switching
      items, and on resize (old snapshots would be the wrong size once
      the ink canvas itself is resized). `PictureFill` needed one more
      wrinkle TraceLine didn't: a stroke can *complete* the picture, so
      undoing that stroke has to reverse the completion too (un-set
      `completed`, redraw the dashed hole) before restoring its ink,
      not just after - `draw()` resizes (and so clears) the ink canvas
      as a side effect, which would silently wipe the restored ink if
      done in the other order. Verified with Playwright: undo reproduces
      the exact prior canvas bitmap and score after each of several
      strokes (byte-for-byte via `toDataURL()`), the button's disabled
      state tracks the stack correctly, and undoing a stroke that
      completed a picture leaves it dashed/incomplete again with exactly
      the ink pixel count from just before that stroke.

## Content / workbooks

- [x] Home screen listing workbooks to open, instead of a single hard-coded
      word. Also kept the old free-text entry as a "Custom Word" tile.
- [x] Workbook: everyday words (colours, household objects, etc.) — 10
      words, with Next/Previous navigation and progress ("Word X of Y").
- [x] Workbook: maths — 10 basic sums (addition and subtraction, e.g.
      "1 + 1 = 2", "5 - 2 = 3"), spaced out so each symbol traces cleanly
      on its own. Also generalized workbook metadata: `icon`/`itemLabel`
      now live on each `Workbook` entry instead of Home/Practice
      special-casing `workbook.id` per new workbook.
- [x] Workbook: shapes — circle, square, triangle, rectangle, star.
      TraceLine gained a `shape` input alongside `text` (drawn via Canvas
      path primitives instead of strokeText), reusing the same pixel-mask
      tracing/scoring pipeline unchanged.
- [x] Workbook: alphabet — upper/lowercase pairs (Aa, Bb, Cc, ... Zz)
      rather than one bare letter at a time, so each item shows how the
      two forms relate. Fit entirely into the existing text-item
      architecture (each pair is just a two-character string) - no
      TraceLine changes needed. (Later regrouped 3-per-item - see the
      item picker entry above.)
- [x] Workbook: "Doodles" — face, sun, tree, house, waves. Turned out not
      to need any new architecture: each is still just a `ShapeKind`
      (extended `strokeGuideShape()` to stroke a handful of independent
      pieces - circle + eyes + smile for `face`, etc. - instead of one),
      so it reuses Shapes' rendering/scoring pipeline completely unchanged.

## Other activity ideas

- [x] "Complete the Picture" activity — balloon, apple, heart, star,
      icecream. A different interaction model from every other workbook
      (reward any reasonable colouring attempt, not precision), so it's
      its own `PictureFill` component rather than another TraceLine mode:
      one filled-region pixel mask (not TraceLine's wide-corridor/narrow-
      path pair - a hole and a scribble are both *areas*, so plain
      pixel-for-pixel overlap works, no tolerance radius needed), ink
      always drawn in the picture's own target colour, and no in-progress
      percentage shown - it's silent until >=50% coverage, then reveals a
      solid fill and a fixed celebration result. Found and fixed a real
      bug along the way: the "reset on picture change" effect called
      draw(), which reads the `completed` signal to decide dashed-vs-
      filled rendering - since the effect also *writes* `completed`, it
      ended up depending on its own write (via that nested read) and
      immediately undid every completion right after `onPointerUp` set
      it, wiping the ink and message with no visible error. Fixed with
      `untracked()` around the writes/redraw.
- [x] "Complete the Picture" has gone down well with actual kids testing
      it - invested further in both planned directions. (1) More detail:
      balloon gained a sun + cloud backdrop, apple gained grass tufts,
      icecream gained a doodle-style face on the cone, and heart/star
      gained small sparkle accents - all via `context()`, no architecture
      change. (2) More pictures: fish, butterfly, rainbow, flower,
      cupcake, car, boat (12 total now). Resolved the open question from
      this item's first draft: `PictureDef.hole` did *not* need to become
      a list for multi-piece holes (butterfly's two wings, cupcake's
      frosting+cherry, flower's five petals) - a hole's path can already
      contain several disjoint sub-paths (same trick `star`'s 10-vertex
      path already used), and `fill()`/`stroke()`/the mask readback all
      operate on the whole path regardless of how many sub-paths it has.
      The one gotcha: every sub-path after the first needs its own
      explicit `moveTo` to its own start point, or the canvas silently
      draws a connecting line from the previous sub-path's end point
      (harmless for fill, but a visible stray diagonal in the dashed
      incomplete state). Verified all 12 pictures via the Playwright
      scribble-to-completion check - every one reaches the >=50%
      threshold and shows the celebration message.
- [x] "Connect the Dots" art pages (requested) - new `ConnectDots`
      component (`PracticeItem` kind `'dots'`, its own workbook: star,
      house, fish, boat, heart, rocket, tree, 8-16 dots each). A third
      interaction model (follow a sequence), so its own component rather
      than a TraceLine/PictureFill mode. As built:
      - **Hit-testing by geometry** - distance from the pen's *segment*
        (not just its latest point, so a fast stroke can't skip over a
        dot) to the next dot's centre, 24px radius. Only the next dot
        counts; one sweeping stroke can join several in a row. A
        pulsing DOM ring (CSS animation, no canvas redraw loop) marks
        the next dot.
      - **Snap to a strong line, keep their ink faded** - the stroke in
        progress draws on one canvas, and is copied onto a second canvas
        with CSS `opacity: 0.3` the moment it reaches a dot or the pen
        lifts; the bold straight segment is drawn on the art layer.
      - **Numbers / Letters toggle** ("1 2 3 | A B C" segmented control
        in Practice's controls, only for dots items). Lives on `App`
        like `cursive`, so it sticks across pictures. Pure label
        switch; pictures stay at <=26 dots so letters never run out.
      - **Label placement** - each label sits on the outward bisector
        of the angle its two outline neighbours make, so it never lands
        on its own dot's lines. The first try (push away from the
        picture's centre) put labels on lines at every concave corner,
        e.g. inside the house's chimney. Heart points are hand-placed:
        sampling the parametric heart curve evenly bunched dots at the
        top dip and bottom tip.
      - **Completion leaves blank line art, not a colour reveal** -
        changed from the plan once seen: pre-colouring the picture left
        the child nothing to do. Details (windows, eye, ornaments...)
        appear as thin outlines, plus a few dividing lines (deck, nose
        cone, trunk) to make separate areas to colour. Same fixed
        celebration result as PictureFill (coverage 100).
      - **Undo** stays per-stroke and raster-based (dots-reached count
        plus faded-ink and paint snapshots), since the freehand ink is
        kept. Undoing a colouring stroke keeps the picture finished.
      - **Fixed after launch: tapping could finish a picture.** Every
        tap counted as a tiny stroke that "reached" the next dot, so
        tapping 1, 2, 3... in order completed it with no line drawn
        (reported by a user). Now a stroke must start on (or pass
        through) the last joined dot, and the pen must travel at least
        half the gap to the next one (close dots, like the chimney
        corners, could otherwise both sit within one tap's reach).
        Pure `advanceStroke()` with unit tests for each rule. Trade-off:
        resuming a line from mid-air after lifting the pen doesn't count
        - restart from the last dot, like paper dot-to-dots. Revisit
        (e.g. also anchor on the end of their previous stroke) if kids
        find that frustrating.
      - Multi-stroke pictures (e.g. a cat's whiskers) and skip-counting
        labels (2, 4, 6...) are still unbuilt - wait for kid feedback.
- [x] Colour in a finished Connect the Dots picture - once the last dot
      is joined, a 🎨 handle (with a periodic wiggle so it's noticed)
      appears on the card's right edge; tapping it slides out a drawer
      of 10 big colour swatches. The pen switches from joining to
      painting: thick crayon-like strokes (pressure-sensitive for a pen)
      on their own canvas *under* the line art, so outlines stay crisp
      on top. Decided against both ideas in this item's first draft:
      colouring is **not clipped** to the outline (going over the lines
      is half the fun), and it's **never replaced by a solid fill** at
      any point - the child's own strokes are the finished picture. No
      coverage threshold or extra scoring; the celebration already
      happened when the dots were joined. Known gap, shared with the
      other activities: a resize/rotation wipes the drawing - only
      worth fixing if it draws complaints.
- [x] Eraser for the colouring page (from trying it live) - a 🧽 button
      as a full-width row under the drawer's colours, picked the same
      way as a colour. Draws with `destination-out` on the paint layer
      only, 1.5x crayon width, so it can rub out colouring but never the
      outlines or the faded joining ink (separate canvases). Erasing is
      an ordinary stroke for Undo.
- [x] "📷 Save picture" button on a finished Connect the Dots page
      (bottom-left of the card, clear of the drawer). Flattens the layers
      exactly as shown - colouring, outlines, faded joining ink at the
      same 0.3 opacity (`FADED_INK_OPACITY`, kept in sync with the CSS) -
      onto white, crops to the bounding box of everything drawn
      (colouring over the lines included) plus a 24px margin, and
      downloads it as `connect-the-dots-<picture>-<date>.png` at device
      resolution. Plain `<a download>`; on iPad Safari that lands in
      Files rather than Photos - Web Share (`navigator.share` with a
      file) would offer "Save Image" there, worth adding if parents ask.

- [x] "Jotter" free-writing page (requested): a lined page, no guide
  letters and no scoring. Each row is a top line, a lighter dashed
  middle line (where lower-case letters reach) and a darker baseline,
  with a gap under it for the tails of g/p/y - the top line is lighter
  than the baseline so the rows read as units, not a stack of identical
  lines. Big/medium/small line sizes (buttons show "Aa" at each size,
  so the kids can pick); changing size clears the page, since the old
  writing wouldn't line up with the new lines. Undo/Clear as elsewhere.
  `Jotter` owns its own screen (like `Practice`); `ruledRows` is the
  pure, tested layout.

## Visual design

- [x] Give the app a soft, child-friendly aesthetic — it's currently
      plain/functional (system-ui font, basic borders, flat buttons).
      Think rounded shapes, a warm/playful colour palette, friendlier
      typography for the UI chrome (not the tracing guide fonts
      themselves), bigger touch-friendly tap targets for tablet use.
      First pass done: pastel-blue palette + Fredoka/Nunito fonts as
      shared tokens in `styles.css`, applied to the home screen (rounded
      shadowed cards, icons, hover lift) and shared controls (pill
      buttons) used everywhere else.
      Second pass done: per-workbook accent colours (each `Workbook` has
      a `color` - accent/accentDark/accentSoft - bound as CSS custom
      properties on its tile and practice screen, so the shared button/
      input/feedback styles pick it up automatically via
      `var(--accent, var(--color-primary))` fallbacks); colour-matched
      icon badges on home tiles; button icons (🏠◀▶🧹) on the nav
      buttons; a celebratory pop-in pill (🎉 + bounce animation) when the
      live score reaches ≥80%; and soft blurred background blobs behind
      every screen. TraceLine's tracing result is `{ coverage, message }`
      rather than a bare string so callers can style by score tier
      without parsing the message text (see live-scoring item above).
      Third pass done: the tracing canvas itself is now wrapped in a
      white rounded card (`trace-card` in `trace-line.html`/`.css`),
      matching the home tiles - same radius, same accent-tinted soft
      shadow via `color-mix()`, using the workbook's `--accent` variable
      already threaded through from the earlier colour pass.

## Platform

- [x] Installable as a PWA, so it gets a home-screen icon and opens in
      its own standalone window instead of a browser tab - the more
      natural way for a kid to open "their" app on a shared tablet.
      `ng add @angular/pwa` for the manifest/service-worker plumbing,
      then hand-edited the generated manifest (real name/description,
      this app's blue/pastel theme and background colour rather than
      Angular's defaults) and replaced the schematic's placeholder
      Angular-logo icons with a small pencil-on-blue design of our own.
      Added the `apple-touch-icon`/`apple-mobile-web-app-*` tags iOS
      needs on top of the manifest, since Safari ignores the manifest for
      "Add to Home Screen" branding. Verified end-to-end with a real
      build served from a local static server at the `/handwriting/`
      base path (matching the GitHub Pages layout): manifest fetches
      correctly with valid icons, and the service worker reaches
      `active` with no console errors. Chrome's `beforeinstallprompt`
      event didn't fire in this headless check - a known Chromium
      headless-automation quirk, not a sign anything's wrong - so the
      actual install prompt is still worth eyeballing once on a real
      device/browser after this ships. Confirmed working on a real
      device after deploying.
- [x] In-app "Install App" button (next to the `<h1>`, all screens), so
      sharing the plain URL is enough - no separate "install link" is
      possible (browsers deliberately don't let any link silently
      install something), but a visible one-tap button beats hoping
      people notice the browser's own install icon. Only ever rendered
      when `window`'s `beforeinstallprompt` has actually fired - that
      event firing *is* Chrome/Edge's own confirmation that every install
      criterion is currently met, so it doubles as the "would this
      actually work" check with no separate probing needed. Firefox and
      Safari never fire it, so the button simply never appears there
      (unchanged from before - manual "Add to Home Screen" is still the
      only path on iOS). Verified with Playwright by dispatching a
      synthetic `beforeinstallprompt` event: button absent beforehand,
      appears on the event, calls the captured event's `prompt()` when
      clicked, disappears after (a used prompt event can't be re-shown).
- [x] Fullscreen once installed - no status bar, so a child tapping
      around a shared tablet can't accidentally pull down a notification
      shade or land on the clock/battery. Manifest now sets
      `display_override: ["fullscreen", "standalone"]`, which
      Android/Chrome honours for real; iOS has no true fullscreen for
      home-screen web apps, so it gets the closest available substitute
      instead (`apple-mobile-web-app-status-bar-style:
      black-translucent`, an overlaid see-through bar rather than a
      hidden one). Both needed the page to draw under that area instead
      of leaving a dead gap there - added `viewport-fit=cover` and swapped
      `.page`'s fixed padding for `max(32px, env(safe-area-inset-top))`
      (per side). Verified the no-notch case regresses nothing (computed
      padding still exactly 32px/24px, screenshot pixel-identical to
      before, since `env(safe-area-inset-*)` is 0 there) - actually
      seeing the status bar hidden needs a real notched/Android device,
      which is out of reach from here.
