import { Component, computed, effect, input, output, signal, untracked, viewChild } from '@angular/core';
import { GrownUps } from '../grown-ups/grown-ups';
import { Icon } from '../icon/icon';
import { Stars, starsFor } from '../stars/stars';
import { ConnectDots, DotLabelMode, DotsKind } from '../connect-dots/connect-dots';
import { PictureFill, PictureKind } from '../picture-fill/picture-fill';
import { ShapeKind, TraceLine } from '../trace-line/trace-line';
import { PracticeItem, ROUND_SIZE, TextItem, Workbook, itemName } from '../workbook';

// Representative emoji per shape, used only as picker-pill labels - a
// shape item has no short text of its own the way a word/sum does.
// Plain geometric symbols (⚪⬜▬) render as flat monochrome glyphs in
// most fonts rather than colour emoji, unlike these pictographic ones -
// picked for reliably colourful rendering over exact shape fidelity
// (there's no true colour "rectangle" emoji, hence the square stand-in).
const SHAPE_ICONS: Record<ShapeKind, string> = {
  circle: '🔵',
  square: '🟦',
  triangle: '🔺',
  rectangle: '🟧',
  star: '⭐',
  face: '🙂',
  sun: '☀️',
  tree: '🌳',
  house: '🏠',
  waves: '🌊',
};

const PICTURE_ICONS: Record<PictureKind, string> = {
  balloon: '🎈',
  apple: '🍎',
  heart: '❤️',
  star: '⭐',
  icecream: '🍦',
  fish: '🐟',
  butterfly: '🦋',
  rainbow: '🌈',
  flower: '🌸',
  cupcake: '🧁',
  car: '🚗',
  boat: '⛵',
};

const DOTS_ICONS: Record<DotsKind, string> = {
  star: '⭐',
  house: '🏠',
  fish: '🐟',
  boat: '⛵',
  heart: '❤️',
  rocket: '🚀',
  tree: '🎄',
};

@Component({
  selector: 'app-practice',
  imports: [TraceLine, PictureFill, ConnectDots, Stars, GrownUps, Icon],
  templateUrl: './practice.html',
  styleUrl: './practice.css',
})
export class Practice {
  readonly workbook = input.required<Workbook>();
  readonly cursive = input.required<boolean>();

  readonly dotLabels = input<DotLabelMode>('numbers');

  readonly cursiveChange = output<boolean>();
  readonly dotLabelsChange = output<DotLabelMode>();
  readonly back = output<void>();

  // ---- Levels ----
  // Everyday Words can be practised as "red", "Red" or "Red bus." - the
  // child switches between them from the top bar.
  protected readonly levels = computed(() => this.workbook().levels ?? []);
  protected readonly level = signal(0);
  private readonly currentLevel = computed(() => this.levels()[this.level()] ?? null);

  protected readonly items = computed(() => this.currentLevel()?.items ?? this.workbook().items);
  // Plural name for the current items ("words", "sentences").
  protected readonly itemsName = computed(() => this.currentLevel()?.itemLabel ?? this.workbook().itemLabel);
  protected readonly index = signal(0);

  protected readonly item = computed(() => this.items()[this.index()]);

  // ---- Rounds ----
  // Text workbooks are practised ROUND_SIZE items at a time, with a
  // celebration screen after each round. Nothing is remembered between
  // visits - it's built for repetition, so picking a round is one tap.
  protected readonly hasRounds = computed(() => this.workbook().rounds === true);
  protected readonly roundCount = computed(() => Math.ceil(this.items().length / ROUND_SIZE));
  protected readonly round = computed(() => Math.floor(this.index() / ROUND_SIZE));
  protected readonly roundStart = computed(() => this.round() * ROUND_SIZE);
  protected readonly roundItems = computed(() =>
    this.items().slice(this.roundStart(), this.roundStart() + ROUND_SIZE),
  );
  protected readonly isLastInRound = computed(
    () => this.index() === Math.min(this.roundStart() + ROUND_SIZE, this.items().length) - 1,
  );
  // Showing the end-of-round celebration instead of an item.
  protected readonly celebrating = signal(false);

  // Best coverage reached on each item (by index) during this visit, for
  // the round's ticks and the celebration's stars.
  private readonly bestCoverage = signal<ReadonlyMap<number, number>>(new Map());
  protected readonly roundStars = computed(() =>
    this.roundItems().map((_, i) => starsFor(this.bestCoverage().get(this.roundStart() + i) ?? 0)),
  );

  protected readonly roundChips = computed(() => {
    const items = this.items();
    const label = this.workbook().roundLabel;
    return Array.from({ length: this.roundCount() }, (_, r) => {
      const slice = items.slice(r * ROUND_SIZE, (r + 1) * ROUND_SIZE);
      return label ? label(slice) : String(r + 1);
    });
  });

  // "You wrote Aa, Bb and Cc!" - or, for sentences, "You wrote 3
  // sentences!" rather than reading them all out again.
  protected readonly celebrationTitle = computed(() => {
    if (this.longRoundItems()) return `You wrote ${this.roundItems().length} ${this.itemsName()}!`;
    const names = this.roundItems().map(itemName);
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
    return `You wrote ${list}!`;
  });
  protected readonly longRoundItems = computed(() => this.roundItems().some((item) => itemName(item).length > 10));

  // The celebration's Next button names what comes next when that's
  // short ("Dd Ee Ff"), and starts over after the last round.
  protected readonly nextRoundLabel = computed(() => {
    const nextStart = this.roundStart() + ROUND_SIZE;
    if (nextStart >= this.items().length) return 'Start again';
    const names = this.items().slice(nextStart, nextStart + ROUND_SIZE).map(itemName);
    const joined = names.join(' ');
    return joined.length <= 12 ? joined : `Next ${this.itemsName()}`;
  });

  protected readonly canGoPrevious = computed(() => this.celebrating() || this.index() > 0);
  protected readonly canGoNext = computed(
    () => this.hasRounds() || this.index() < this.items().length - 1,
  );

  // Narrowed views of `item()` for the trace-area inputs - a single local
  // read of item() lets TypeScript narrow `.value`'s type per branch,
  // which separate `item()` calls in the template can't do.
  protected readonly textItem = computed<TextItem | null>(() => {
    const current = this.item();
    return current.kind === 'text' ? current : null;
  });
  protected readonly shapeValue = computed<ShapeKind | null>(() => {
    const current = this.item();
    return current.kind === 'shape' ? current.value : null;
  });
  protected readonly pictureValue = computed<PictureKind | null>(() => {
    const current = this.item();
    return current.kind === 'picture' ? current.value : null;
  });
  protected readonly dotsValue = computed<DotsKind | null>(() => {
    const current = this.item();
    return current.kind === 'dots' ? current.value : null;
  });

  // Singularized, capitalized form of the workbook's plural itemLabel
  // ("words" -> "Word").
  protected readonly itemLabel = computed(() => {
    const plural = this.itemsName();
    const singular = plural.replace(/s$/, '');
    return singular.charAt(0).toUpperCase() + singular.slice(1);
  });

  // Only one of these is ever actually in the template at a time
  // (@if on item().kind), so all are optional - `activity` is whichever
  // one exists, and feedback/undo/clear just go through it.
  private readonly traceLine = viewChild(TraceLine);
  private readonly pictureFill = viewChild(PictureFill);
  private readonly connectDots = viewChild(ConnectDots);

  // Each recomputes its own result after each stroke - no Check button,
  // no reset-on-navigate wiring needed here, just read it reactively.
  private readonly activity = computed(() => this.traceLine() ?? this.pictureFill() ?? this.connectDots());
  protected readonly feedback = computed(() => this.activity()?.result() ?? null);
  protected readonly canUndo = computed(() => this.activity()?.canUndo() ?? false);

  // What to do, shown under the stars before the first stroke.
  protected readonly hint = computed(() => {
    switch (this.item().kind) {
      case 'picture':
        return 'Colour in the missing piece';
      case 'dots':
        return 'Join the dots in order';
      default:
        return 'Trace over the dashed lines';
    }
  });

  constructor() {
    // Remember the best score on each item. Only re-runs when the result
    // itself changes (index is read untracked): a result always belongs
    // to the item on screen, since changing item resets it to null first.
    effect(() => {
      const result = this.feedback();
      if (!result) return;
      untracked(() => {
        const i = this.index();
        const best = this.bestCoverage();
        if ((best.get(i) ?? 0) >= result.coverage) return;
        this.bestCoverage.set(new Map(best).set(i, result.coverage));
      });
    });
  }

  previous(): void {
    if (this.celebrating()) {
      this.celebrating.set(false);
    } else if (this.index() > 0) {
      this.index.update((i) => i - 1);
    }
  }

  next(): void {
    if (this.celebrating()) {
      const nextStart = this.roundStart() + ROUND_SIZE;
      this.goToRound(nextStart >= this.items().length ? 0 : nextStart / ROUND_SIZE);
    } else if (this.hasRounds() && this.isLastInRound()) {
      this.celebrating.set(true);
    } else if (this.index() < this.items().length - 1) {
      this.index.update((i) => i + 1);
    }
  }

  // Back to the start of this round, for another go.
  again(): void {
    this.goToRound(this.round());
  }

  setLevel(level: number): void {
    if (level === this.level()) return;
    this.level.set(level);
    this.bestCoverage.set(new Map());
    this.celebrating.set(false);
    this.index.set(0);
  }

  goToRound(round: number): void {
    const start = round * ROUND_SIZE;
    const cleared = new Map(this.bestCoverage());
    for (let i = start; i < start + ROUND_SIZE; i++) cleared.delete(i);
    this.bestCoverage.set(cleared);
    this.celebrating.set(false);
    this.index.set(start);
  }

  goTo(i: number): void {
    this.celebrating.set(false);
    this.index.set(i);
  }

  clear(): void {
    this.activity()?.clear();
  }

  undo(): void {
    this.activity()?.undo();
  }

  protected readonly itemName = itemName;

  // Picker-pill label for an arbitrary item, not just the current one.
  pickerLabel(item: PracticeItem): string {
    if (item.kind === 'text') return itemName(item);
    if (item.kind === 'shape') return SHAPE_ICONS[item.value];
    if (item.kind === 'dots') return DOTS_ICONS[item.value];
    return PICTURE_ICONS[item.value];
  }
}
