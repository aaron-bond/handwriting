import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { TextLayout, fitText } from './text-layout';

// The guide fills whatever box the card gives it (see text-layout.ts) -
// the kids found the old fixed 220px strip wasted most of a tablet
// screen. This is only the fallback height before layout gives it one.
const MIN_HEIGHT = 220;
// Inner margin between the card's edge and the guide.
const PADDING = 24;
// Big enough to fill a tablet card with one short word, small enough
// that "a" alone doesn't become a 600px blob.
const MAX_FONT_SIZE = 360;
// Gap between writing lines, as a fraction of the font size, on top of
// the letters' own ascent + descent.
const LINE_GAP = 0.32;
// Captions ("big A", "little a") sit under each word; this much room is
// kept for them below the letters.
const CAPTION_BAND = 56;
// Extra space between captioned words, so a letter pair reads as two
// separate letters rather than a two-letter word.
const CAPTIONED_WORD_GAP = 0.15;

// "Andika" is a literacy font (designed for beginning readers) - plain,
// single-story "a", no stylistic flourish. Playwrite GB S was tried first
// since it's built for UK handwriting instruction specifically, but its
// entry/exit pen strokes on every letter (each "a" trails into a tail,
// "p"/"y" curl into loops) read as joined/cursive even though the letters
// are technically separate - not the simple print look wanted here.
const PRINT_FONT = '"Andika", sans-serif';
// "Playwrite GB J" (the matching joined/cursive style) turned out to render
// its letters disconnected in both DOM and canvas text at normal tracking -
// tightening letter-spacing brings them closer but never actually joins the
// strokes. Dancing Script isn't curriculum-accurate but reads as genuinely
// connected cursive, which is the point of the toggle.
const CURSIVE_FONT = '"Dancing Script", cursive';

// Shapes and doodles: the guide is a thin outline, so coverage asks "did
// ink pass near each point of the outline" - the mask just marks that
// path, and the search radius (in backing-store pixels) is what forgives
// imprecision.
const SHAPE_PATH_WIDTH = 8;
const SHAPE_TOLERANCE_RADIUS = 8;
// Text: the dashed guide is each letter's OUTLINE, and at today's sizes a
// stem is far wider than a pen line - a child traces down the middle of
// it, nowhere near either edge. So the text mask is the filled letter
// area instead, and ink "covers" a point inside a letter if it passes
// within roughly half a stem's width of it. Stem width scales with the
// font size, so the radius does too.
const TEXT_TOLERANCE_EM = 0.07;
const MIN_TEXT_TOLERANCE = 6; // CSS px, for small text
// Coverage scan reads every Nth backing-store pixel rather than all of
// them - there's no need to walk every pixel to get a representative
// percentage.
const COVERAGE_SAMPLE_STRIDE = 4;
// Each undo step snapshots the whole ink canvas (getImageData), which at
// device pixel ratio can be a few MB - cap the history so a child who
// keeps scribbling on one item without ever lifting to move on can't
// grow this unboundedly.
const MAX_UNDO_STEPS = 25;

// One friendly crayon colour. Ink used to turn red off the letter, which
// read as "wrong" to the kids; the stars after each stroke do the judging.
const INK_COLOR = '#339af0';
const GUIDE_COLOR = '#94a3b8';
const CAPTION_COLOR = '#868e96';

// Font-relative vertical metrics, measured from the real font (in em).
interface FontMetrics {
  ascent: number; // top of tall letters (ascenders, capitals)
  xHeight: number; // top of short lower-case letters
  descent: number; // bottom of g, p, y
}

export type ShapeKind =
  | 'circle'
  | 'square'
  | 'triangle'
  | 'rectangle'
  | 'star'
  | 'face'
  | 'sun'
  | 'tree'
  | 'house'
  | 'waves';

export interface TracingResult {
  coverage: number;
  message: string;
}

@Component({
  selector: 'app-trace-line',
  imports: [],
  templateUrl: './trace-line.html',
  styleUrl: './trace-line.css',
})
export class TraceLine {
  // Exactly one of `text`/`shape` is meaningful per use - `shape` wins
  // when set, since a guide is either a word or a shape, never both.
  readonly text = input<string>('');
  readonly shape = input<ShapeKind | null>(null);
  readonly cursive = input(false);
  // Let long text (a sentence) break onto several writing lines when that
  // makes the letters bigger. Off by default: a sum or a letter pair must
  // stay on one line.
  readonly wrap = input(false);
  // Optional label under each space-separated word, e.g. ["big A",
  // "little a"] for "A a". Only used when the text stays on one line.
  readonly captions = input<readonly string[] | null>(null);

  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('container');
  private readonly guideCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('guide');
  private readonly inkCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('ink');

  private resizeObserver?: ResizeObserver;
  private drawing = false;
  private lastX = 0;
  private lastY = 0;
  // Ink line width, scaled with the guide - a 4px line looks lost inside
  // a 300px letter.
  private inkWidth = 4;
  // Backing-store pixels: how far from a mask point to look for ink.
  private toleranceRadius = SHAPE_TOLERANCE_RADIUS;

  // Off-screen canvas holding the coverage mask - never added to the DOM,
  // only read back as pixel data.
  private readonly coverageCanvas = document.createElement('canvas');
  private coverageMask?: ImageData;

  // Live tracing score - recomputed after each stroke (see onPointerUp)
  // rather than behind a manual button, so there's one less thing on
  // screen for a child to have to press. Public and read-only: callers
  // just read it reactively, there's nothing to trigger it from outside.
  private readonly _result = signal<TracingResult | null>(null);
  readonly result = this._result.asReadonly();

  // One snapshot per completed stroke, taken just before it starts (so
  // the bottom of the stack is always the blank canvas) - undo restores
  // the previous snapshot wholesale rather than replaying strokes, since
  // ink is a raster (no record of individual strokes to replay anyway).
  private readonly undoStack = signal<ImageData[]>([]);
  readonly canUndo = computed(() => this.undoStack().length > 0);

  constructor() {
    // Canvas backing size depends on the container's rendered size, which
    // isn't known until after the first render.
    afterNextRender(() => {
      const container = this.container().nativeElement;
      this.resizeObserver = new ResizeObserver(() => this.drawGuide());
      this.resizeObserver.observe(container);
      this.drawGuide();
    });

    inject(DestroyRef).onDestroy(() => this.resizeObserver?.disconnect());

    effect(() => {
      this.text();
      this.shape();
      this.cursive();
      this.wrap();
      this.captions();
      // A previous score describes the old guide, not this one.
      this._result.set(null);
      this.drawGuide();
    });
  }

  private sizeCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  private fontFamily(): string {
    return this.cursive() ? CURSIVE_FONT : PRINT_FONT;
  }

  private setFont(ctx: CanvasRenderingContext2D, size: number): void {
    ctx.font = `${size}px ${this.fontFamily()}`;
    ctx.textBaseline = 'alphabetic';
    // Scaled with the size, so measuring at one size and drawing at
    // another stays consistent.
    ctx.letterSpacing = this.cursive() ? `${size * 0.03}px` : '0px';
  }

  // Measured from the real font rather than guessed, so the writing lines
  // sit right for either font.
  private measureMetrics(ctx: CanvasRenderingContext2D): FontMetrics {
    const ref = 100;
    this.setFont(ctx, ref);
    const ascent = Math.max(...['H', 'd', 'l', 'k'].map((c) => ctx.measureText(c).actualBoundingBoxAscent));
    const xHeight = ctx.measureText('x').actualBoundingBoxAscent;
    const descent = Math.max(...['g', 'p', 'y'].map((c) => ctx.measureText(c).actualBoundingBoxDescent));
    return { ascent: ascent / ref, xHeight: xHeight / ref, descent: descent / ref };
  }

  // Plots and strokes a shape centred in the card - used identically for
  // the visible guide and the coverage mask. The simple shapes are one subpath each;
  // the doodles (face, sun, tree, house) are a handful of independently
  // stroked pieces - stroking each piece separately (rather than one
  // path with several disconnected subpaths) avoids needing to reason
  // about which canvas calls implicitly draw a connecting line between
  // pieces and which don't.
  private strokeGuideShape(ctx: CanvasRenderingContext2D, shape: ShapeKind, width: number, height: number): void {
    const cx = width / 2;
    const cy = height / 2;
    const size = Math.min(width, height) * 0.7;
    const piece = (draw: () => void) => {
      ctx.beginPath();
      draw();
      ctx.stroke();
    };

    switch (shape) {
      case 'circle':
        piece(() => ctx.arc(cx, cy, size / 2, 0, Math.PI * 2));
        break;
      case 'square':
        piece(() => ctx.rect(cx - size / 2, cy - size / 2, size, size));
        break;
      case 'rectangle':
        piece(() => ctx.rect(cx - size * 0.65, cy - size * 0.4, size * 1.3, size * 0.8));
        break;
      case 'triangle':
        piece(() => {
          ctx.moveTo(cx, cy - size / 2);
          ctx.lineTo(cx + size / 2, cy + size / 2);
          ctx.lineTo(cx - size / 2, cy + size / 2);
          ctx.closePath();
        });
        break;
      case 'star':
        piece(() => {
          const outerR = size / 2;
          const innerR = outerR * 0.4;
          for (let i = 0; i < 10; i++) {
            const angle = (Math.PI / 5) * i - Math.PI / 2;
            const r = i % 2 === 0 ? outerR : innerR;
            const x = cx + r * Math.cos(angle);
            const y = cy + r * Math.sin(angle);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
        });
        break;
      case 'face':
        piece(() => ctx.arc(cx, cy, size / 2, 0, Math.PI * 2)); // head
        piece(() => ctx.arc(cx - size * 0.18, cy - size * 0.12, size * 0.06, 0, Math.PI * 2)); // left eye
        piece(() => ctx.arc(cx + size * 0.18, cy - size * 0.12, size * 0.06, 0, Math.PI * 2)); // right eye
        piece(() => ctx.arc(cx, cy + size * 0.05, size * 0.28, 0.15 * Math.PI, 0.85 * Math.PI)); // smile
        break;
      case 'sun':
        piece(() => ctx.arc(cx, cy, size * 0.28, 0, Math.PI * 2)); // sun
        for (let i = 0; i < 8; i++) {
          const angle = (Math.PI / 4) * i;
          const r1 = size * 0.38;
          const r2 = size * 0.5;
          piece(() => {
            ctx.moveTo(cx + r1 * Math.cos(angle), cy + r1 * Math.sin(angle));
            ctx.lineTo(cx + r2 * Math.cos(angle), cy + r2 * Math.sin(angle));
          }); // ray
        }
        break;
      case 'tree':
        piece(() => ctx.arc(cx, cy - size * 0.15, size * 0.35, 0, Math.PI * 2)); // canopy
        piece(() => {
          ctx.moveTo(cx - size * 0.06, cy + size * 0.2);
          ctx.lineTo(cx - size * 0.06, cy + size * 0.5);
          ctx.lineTo(cx + size * 0.06, cy + size * 0.5);
          ctx.lineTo(cx + size * 0.06, cy + size * 0.2);
          ctx.closePath();
        }); // trunk
        break;
      case 'house':
        piece(() => ctx.rect(cx - size * 0.35, cy, size * 0.7, size * 0.35)); // walls
        piece(() => {
          ctx.moveTo(cx - size * 0.42, cy);
          ctx.lineTo(cx, cy - size * 0.35);
          ctx.lineTo(cx + size * 0.42, cy);
          ctx.closePath();
        }); // roof
        break;
      case 'waves':
        piece(() => {
          const startX = cx - size / 2;
          const amplitude = size * 0.12;
          ctx.moveTo(startX, cy);
          for (let x = 0; x <= size; x += 4) {
            const y = cy + Math.sin((x / size) * Math.PI * 3) * amplitude;
            ctx.lineTo(startX + x, y);
          }
        });
        break;
    }
  }

  private drawGuide(): void {
    const container = this.container().nativeElement;
    const width = container.clientWidth;
    if (width === 0) return;
    // The real height whenever layout has given one - on a phone held
    // sideways it can be well under MIN_HEIGHT, and forcing the minimum
    // would draw past the card's edge.
    const height = container.clientHeight > 0 ? container.clientHeight : MIN_HEIGHT;

    // Keep the ink canvas's backing store in sync with the guide canvas so
    // strokes stay aligned after a resize (this clears in-progress ink,
    // which is an acceptable trade-off for a resize/orientation change).
    this.sizeCanvas(this.inkCanvas().nativeElement, width, height);
    // Old snapshots are the wrong size once the backing store above has
    // been resized, and stale either way once the guide itself changes.
    this.undoStack.set([]);

    const ctx = this.sizeCanvas(this.guideCanvas().nativeElement, width, height);
    ctx.clearRect(0, 0, width, height);
    const dpr = window.devicePixelRatio || 1;

    const shape = this.shape();
    if (shape) {
      ctx.strokeStyle = GUIDE_COLOR;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      this.strokeGuideShape(ctx, shape, width, height);
      this.inkWidth = 5;
      this.toleranceRadius = SHAPE_TOLERANCE_RADIUS;
      this.coverageMask = this.drawMask(width, height, (c) => {
        c.lineWidth = SHAPE_PATH_WIDTH;
        c.lineJoin = 'round';
        c.lineCap = 'round';
        this.strokeGuideShape(c, shape, width, height);
      });
      return;
    }

    const metrics = this.measureMetrics(ctx);
    const layout = this.layoutText(ctx, metrics, width, height);
    const captions = this.activeCaptions(layout);
    const size = layout.fontSize;

    // Each line's baseline: the block of lines (plus caption room) is
    // centred vertically; the lines are left-aligned within a block that
    // is itself centred horizontally, like writing on a page.
    const pitch = (metrics.ascent + metrics.descent + LINE_GAP) * size;
    const blockHeight = layout.lines.length * pitch + (captions ? CAPTION_BAND : 0);
    const blockWidth = Math.max(0, ...layout.lines.map((line) => line.width));
    const top = (height - blockHeight) / 2 + (LINE_GAP / 2) * size;
    const left = (width - blockWidth) / 2;
    const placed = layout.lines.map((line, i) => ({
      line,
      baseline: top + i * pitch + metrics.ascent * size,
      // A single line is centred on its own; wrapped lines share the
      // block's left edge.
      x: layout.lines.length === 1 ? (width - line.width) / 2 : left,
    }));

    for (const { baseline } of placed) this.drawWritingLines(ctx, width, baseline, metrics, size);

    // Dashed outline letters to trace over.
    this.setFont(ctx, size);
    ctx.strokeStyle = GUIDE_COLOR;
    ctx.lineWidth = Math.max(2, size / 90);
    ctx.setLineDash([Math.max(6, size / 22), Math.max(6, size / 24)]);
    for (const { line, baseline, x } of placed) {
      for (const word of line.words) ctx.strokeText(word.text, x + word.x, baseline);
    }

    if (captions) {
      const { line, baseline, x } = placed[0];
      ctx.font = `600 ${Math.round(Math.min(30, Math.max(18, size * 0.1)))}px Fredoka, Nunito, sans-serif`;
      ctx.fillStyle = CAPTION_COLOR;
      ctx.textAlign = 'center';
      ctx.letterSpacing = '0px';
      line.words.forEach((word, i) => {
        ctx.fillText(captions[i], x + word.x + word.width / 2, baseline + metrics.descent * size + CAPTION_BAND * 0.6);
      });
      ctx.textAlign = 'start';
    }

    // Unlike DOM text, drawing to a canvas never triggers the browser to
    // fetch a @font-face - it just silently falls back. Kick the load off
    // explicitly and redraw once the real glyphs are available.
    const fontSpec = `${size}px ${this.fontFamily()}`;
    if (!document.fonts.check(fontSpec)) {
      document.fonts.load(fontSpec).then(() => this.drawGuide());
    }

    this.inkWidth = Math.min(16, Math.max(4, size / 26));
    this.toleranceRadius = Math.round(Math.max(MIN_TEXT_TOLERANCE, size * TEXT_TOLERANCE_EM) * dpr);
    this.coverageMask = this.drawMask(width, height, (c) => {
      this.setFont(c, size);
      for (const { line, baseline, x } of placed) {
        for (const word of line.words) c.fillText(word.text, x + word.x, baseline);
      }
    });
  }

  private layoutText(ctx: CanvasRenderingContext2D, metrics: FontMetrics, width: number, height: number): TextLayout {
    const ref = 100;
    this.setFont(ctx, ref);
    const measure = (s: string) => ctx.measureText(s).width / ref;
    const captioned = (this.captions()?.length ?? 0) > 0;
    return fitText(
      this.text(),
      measure,
      { width: width - 2 * PADDING, height: height - 2 * PADDING - (captioned ? CAPTION_BAND : 0) },
      {
        wrap: this.wrap(),
        lineHeight: metrics.ascent + metrics.descent + LINE_GAP,
        extraWordGap: captioned ? CAPTIONED_WORD_GAP : 0,
        maxFontSize: MAX_FONT_SIZE,
      },
    );
  }

  // Captions only make sense when they line up one-to-one with the words
  // of a single line.
  private activeCaptions(layout: TextLayout): readonly string[] | null {
    const captions = this.captions();
    if (!captions || layout.lines.length !== 1) return null;
    return captions.length === layout.lines[0].words.length ? captions : null;
  }

  // Top line at ascender height, a dashed middle line at x-height and a
  // solid baseline - like school handwriting paper.
  private drawWritingLines(
    ctx: CanvasRenderingContext2D,
    width: number,
    baseline: number,
    metrics: FontMetrics,
    size: number,
  ): void {
    const rule = (y: number, color: string, lineWidth: number, dash: number[]) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(PADDING, y);
      ctx.lineTo(width - PADDING, y);
      ctx.stroke();
    };
    rule(baseline - metrics.ascent * size, '#e9ecef', 2, [6, 8]);
    rule(baseline - metrics.xHeight * size, '#dee2e6', 2, [6, 8]);
    rule(baseline, GUIDE_COLOR, 3, []);
  }

  // Renders the guide's coverage mask off-screen and returns its pixel
  // data for scoring.
  private drawMask(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): ImageData {
    const ctx = this.sizeCanvas(this.coverageCanvas, width, height);
    ctx.clearRect(0, 0, width, height);
    ctx.setLineDash([]);
    ctx.fillStyle = '#000';
    ctx.strokeStyle = '#000';
    draw(ctx);
    return ctx.getImageData(0, 0, this.coverageCanvas.width, this.coverageCanvas.height);
  }

  private inkContext(): CanvasRenderingContext2D {
    return this.inkCanvas().nativeElement.getContext('2d')!;
  }

  private pointerPosition(event: PointerEvent): { x: number; y: number } {
    const rect = this.inkCanvas().nativeElement.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  onPointerDown(event: PointerEvent): void {
    event.preventDefault();
    this.inkCanvas().nativeElement.setPointerCapture(event.pointerId);
    this.pushUndoSnapshot();
    this.drawing = true;
    const { x, y } = this.pointerPosition(event);
    this.lastX = x;
    this.lastY = y;
  }

  private pushUndoSnapshot(): void {
    const canvas = this.inkCanvas().nativeElement;
    const snapshot = this.inkContext().getImageData(0, 0, canvas.width, canvas.height);
    const stack = [...this.undoStack(), snapshot];
    this.undoStack.set(stack.length > MAX_UNDO_STEPS ? stack.slice(-MAX_UNDO_STEPS) : stack);
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.drawing) return;
    event.preventDefault();
    const { x, y } = this.pointerPosition(event);
    const ctx = this.inkContext();

    // A pen's pressure varies the line a little around the base width.
    const isPen = event.pointerType === 'pen';
    const width = isPen ? this.inkWidth * Math.min(1.5, Math.max(0.5, event.pressure * 2)) : this.inkWidth;

    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(this.lastX, this.lastY);
    ctx.lineTo(x, y);
    ctx.stroke();

    this.lastX = x;
    this.lastY = y;
  }

  onPointerUp(event: PointerEvent): void {
    this.drawing = false;
    this.inkCanvas().nativeElement.releasePointerCapture(event.pointerId);
    // Recompute after each completed stroke, not on every pointermove -
    // scanning the ink/mask pixel buffers isn't free, and a stroke lift
    // (finishing a letter, picking the pen back up) is a natural, cheap
    // checkpoint for "how's it looking so far".
    this._result.set(this.computeResult());
  }

  clear(): void {
    const canvas = this.inkCanvas().nativeElement;
    this.inkContext().clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    this._result.set(null);
    this.undoStack.set([]);
  }

  undo(): void {
    const stack = this.undoStack();
    if (stack.length === 0) return;
    const previous = stack[stack.length - 1];
    const remaining = stack.slice(0, -1);
    this.undoStack.set(remaining);
    this.inkContext().putImageData(previous, 0, 0);
    // The bottom-most snapshot is always the blank canvas (taken before
    // the first stroke) - undoing back to it is exactly what clear()
    // does, so match its "no message yet" state rather than computing
    // and showing a "0%" result nobody asked for.
    this._result.set(remaining.length === 0 ? null : this.computeResult());
  }

  // Whether any ink pixel exists within `radius` of (x, y) - a cheap stand-in
  // for "dilate the ink, then compare", so coverage tolerates a child's pen
  // wandering a bit off the true path.
  private hasInkNear(ink: ImageData, x: number, y: number, radius: number): boolean {
    const step = Math.max(2, Math.floor(radius / 6));
    for (let dy = -radius; dy <= radius; dy += step) {
      const ny = y + dy;
      if (ny < 0 || ny >= ink.height) continue;
      for (let dx = -radius; dx <= radius; dx += step) {
        if (dx * dx + dy * dy > radius * radius) continue;
        const nx = x + dx;
        if (nx < 0 || nx >= ink.width) continue;
        if (ink.data[(ny * ink.width + nx) * 4 + 3] > 0) return true;
      }
    }
    return false;
  }

  // Scans the coverage mask against the accumulated ink and reports what
  // fraction of the guide actually got traced over.
  private computeResult(): TracingResult {
    const mask = this.coverageMask;
    if (!mask) return { coverage: 0, message: 'Trace over the dashed lines' };

    const inkCanvas = this.inkCanvas().nativeElement;
    const ink = this.inkContext().getImageData(0, 0, inkCanvas.width, inkCanvas.height);

    let targetPixels = 0;
    let coveredPixels = 0;
    for (let y = 0; y < mask.height; y += COVERAGE_SAMPLE_STRIDE) {
      for (let x = 0; x < mask.width; x += COVERAGE_SAMPLE_STRIDE) {
        const alphaIndex = (y * mask.width + x) * 4 + 3;
        if (mask.data[alphaIndex] > 0) {
          targetPixels++;
          if (this.hasInkNear(ink, x, y, this.toleranceRadius)) coveredPixels++;
        }
      }
    }

    const coverage = targetPixels === 0 ? 0 : Math.round((coveredPixels / targetPixels) * 100);
    return { coverage, message: tracingMessage(coverage) };
  }
}

// Short, encouraging phrases to go with the stars (see starsFor in
// stars.ts for the matching thresholds).
export function tracingMessage(coverage: number): string {
  if (coverage >= 80) return 'Great tracing!';
  if (coverage >= 50) return 'Nearly there!';
  if (coverage >= 20) return 'Keep going!';
  return 'Trace over the dashed lines';
}
