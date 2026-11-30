import { Component, computed, input, output, signal, viewChild } from '@angular/core';
import { GrownUps } from '../grown-ups/grown-ups';
import { Icon } from '../icon/icon';
import { Stars } from '../stars/stars';
import { ConnectDots, DotLabelMode, DotsKind } from '../connect-dots/connect-dots';
import { PictureFill, PictureKind } from '../picture-fill/picture-fill';
import { ShapeKind, TraceLine } from '../trace-line/trace-line';
import { PracticeItem, Workbook } from '../workbook';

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

  protected readonly index = signal(0);

  protected readonly item = computed(() => this.workbook().items[this.index()]);
  protected readonly canGoPrevious = computed(() => this.index() > 0);
  protected readonly canGoNext = computed(() => this.index() < this.workbook().items.length - 1);

  // Narrowed views of `item()` for the trace-area inputs - a single local
  // read of item() lets TypeScript narrow `.value`'s type per branch,
  // which separate `item()` calls in the template can't do (all three
  // variants share a `value` property, so without narrowing its type is
  // `string | ShapeKind | PictureKind`, satisfying none of the inputs).
  protected readonly textValue = computed(() => {
    const current = this.item();
    return current.kind === 'text' ? current.value : '';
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
  // ("words" -> "Word") for the "Word X of Y" progress line.
  protected readonly itemLabel = computed(() => {
    const plural = this.workbook().itemLabel;
    const singular = plural.replace(/s$/, '');
    return singular.charAt(0).toUpperCase() + singular.slice(1);
  });

  // Only one of these is ever actually in the template at a time
  // (@if on item().kind), so all are optional - `activity` is whichever
  // one exists, and feedback/undo/clear just go through it.
  private readonly traceLine = viewChild(TraceLine);
  private readonly pictureFill = viewChild(PictureFill);
  private readonly connectDots = viewChild(ConnectDots);

  // Both recompute their own result after each stroke - no Check button,
  // no reset-on-navigate wiring needed here, just read it reactively.
  private readonly activity = computed(() => this.traceLine() ?? this.pictureFill() ?? this.connectDots());
  protected readonly feedback = computed(() => this.activity()?.result() ?? null);
  protected readonly canUndo = computed(() => this.activity()?.canUndo() ?? false);

  // What to do, shown under the stars before the first stroke.
  protected readonly hint = computed(() => {
    switch (this.item().kind) {
      case 'shape':
        return 'Trace the dashed lines';
      case 'picture':
        return 'Colour in the missing piece';
      case 'dots':
        return 'Join the dots in order';
      default:
        return 'Trace over the dashed lines';
    }
  });

  previous(): void {
    if (this.canGoPrevious()) this.index.update((i) => i - 1);
  }

  next(): void {
    if (this.canGoNext()) this.index.update((i) => i + 1);
  }

  goTo(i: number): void {
    this.index.set(i);
  }

  clear(): void {
    this.activity()?.clear();
  }

  undo(): void {
    this.activity()?.undo();
  }

  // Picker-pill label for an arbitrary item, not just the current one
  // (unlike textValue/shapeValue/pictureValue above, which only need the
  // current item).
  pickerLabel(item: PracticeItem): string {
    if (item.kind === 'text') return item.value;
    if (item.kind === 'shape') return SHAPE_ICONS[item.value];
    if (item.kind === 'dots') return DOTS_ICONS[item.value];
    return PICTURE_ICONS[item.value];
  }
}
