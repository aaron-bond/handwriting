import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { Icon } from '../icon/icon';
import { WorkbookColor } from '../workbook';

export const JOTTER_COLOR: WorkbookColor = {
  accent: '#fab005',
  accentDark: '#e67700',
  accentSoft: '#fff3bf',
};

export type LineSize = 'big' | 'medium' | 'small';

// Height of one writing row, top line to baseline, in CSS px. The
// lighter middle line sits halfway, where lower-case letters reach.
const ROW_HEIGHT: Record<LineSize, number> = { big: 140, medium: 96, small: 64 };
// Space under each baseline before the next row's top line - room for
// the tails of g, p and y - as a fraction of the row height.
const ROW_GAP = 0.5;
const PADDING = 24;
// Matches TraceLine's ink, so writing looks the same everywhere.
const INK_COLOR = '#339af0';
// The baseline is the strongest line - it's what letters sit on - so
// each row reads as one unit rather than a stack of identical lines.
const BASELINE_COLOR = '#94a3b8';
const TOP_LINE_COLOR = '#bcc6d1';
const MID_LINE_COLOR = '#d0d7de';
// See TraceLine: each undo step is a whole-canvas snapshot.
const MAX_UNDO_STEPS = 25;

export interface RuledRow {
  top: number;
  middle: number;
  baseline: number;
}

// As many rows as fit the height, centred vertically as a block. Pure,
// so it can be tested without a canvas (jsdom has none).
export function ruledRows(height: number, rowHeight: number): RuledRow[] {
  const pitch = rowHeight * (1 + ROW_GAP);
  const usable = height - 2 * PADDING;
  // The last row needs no gap below it.
  const count = Math.max(1, Math.floor((usable + rowHeight * ROW_GAP) / pitch));
  const block = count * pitch - rowHeight * ROW_GAP;
  const first = (height - block) / 2;
  return Array.from({ length: count }, (_, i) => {
    const top = first + i * pitch;
    return { top, middle: top + rowHeight / 2, baseline: top + rowHeight };
  });
}

// Free writing on lined paper, like a jotter: no guide letters and no
// scoring, just lines to write on. Each row has a solid top line and
// baseline with a lighter dashed line halfway between, showing how tall
// lower-case letters should be.
@Component({
  selector: 'app-jotter',
  imports: [Icon],
  templateUrl: './jotter.html',
  styleUrl: './jotter.css',
})
export class Jotter {
  readonly back = output<void>();

  protected readonly color = JOTTER_COLOR;
  protected readonly sizes: { size: LineSize; name: string }[] = [
    { size: 'big', name: 'Big lines' },
    { size: 'medium', name: 'Medium lines' },
    { size: 'small', name: 'Small lines' },
  ];
  protected readonly lineSize = signal<LineSize>('big');

  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('container');
  private readonly linesCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('lines');
  private readonly inkCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('ink');

  private resizeObserver?: ResizeObserver;
  private drawing = false;
  private lastX = 0;
  private lastY = 0;
  private inkWidth = 6;

  private readonly undoStack = signal<ImageData[]>([]);
  protected readonly canUndo = computed(() => this.undoStack().length > 0);

  constructor() {
    afterNextRender(() => {
      this.resizeObserver = new ResizeObserver(() => this.draw());
      this.resizeObserver.observe(this.container().nativeElement);
      this.draw();
    });
    inject(DestroyRef).onDestroy(() => this.resizeObserver?.disconnect());

    // New line size: redraw the paper. Writing on the old lines wouldn't
    // line up with the new ones, so it goes too (draw() resizes, and so
    // clears, the ink canvas).
    effect(() => {
      this.lineSize();
      untracked(() => this.draw());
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

  private draw(): void {
    const container = this.container().nativeElement;
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === 0 || height === 0) return;

    this.sizeCanvas(this.inkCanvas().nativeElement, width, height);
    this.undoStack.set([]);

    const rowHeight = ROW_HEIGHT[this.lineSize()];
    this.inkWidth = Math.min(8, Math.max(3, rowHeight / 20));

    const ctx = this.sizeCanvas(this.linesCanvas().nativeElement, width, height);
    ctx.clearRect(0, 0, width, height);
    const rule = (y: number, color: string, lineWidth: number, dash: number[]) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(PADDING, y);
      ctx.lineTo(width - PADDING, y);
      ctx.stroke();
    };
    for (const row of ruledRows(height, rowHeight)) {
      rule(row.top, TOP_LINE_COLOR, 2, []);
      rule(row.middle, MID_LINE_COLOR, 2, [8, 8]);
      rule(row.baseline, BASELINE_COLOR, 3, []);
    }
  }

  protected setLineSize(size: LineSize): void {
    this.lineSize.set(size);
  }

  private inkContext(): CanvasRenderingContext2D {
    return this.inkCanvas().nativeElement.getContext('2d')!;
  }

  private pointerPosition(event: PointerEvent): { x: number; y: number } {
    const rect = this.inkCanvas().nativeElement.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  protected onPointerDown(event: PointerEvent): void {
    event.preventDefault();
    const canvas = this.inkCanvas().nativeElement;
    canvas.setPointerCapture(event.pointerId);
    const snapshot = this.inkContext().getImageData(0, 0, canvas.width, canvas.height);
    const stack = [...this.undoStack(), snapshot];
    this.undoStack.set(stack.length > MAX_UNDO_STEPS ? stack.slice(-MAX_UNDO_STEPS) : stack);
    this.drawing = true;
    const { x, y } = this.pointerPosition(event);
    this.lastX = x;
    this.lastY = y;
    // A tap leaves a dot (for i and j), not nothing.
    this.stroke(x, y, event);
  }

  protected onPointerMove(event: PointerEvent): void {
    if (!this.drawing) return;
    event.preventDefault();
    const { x, y } = this.pointerPosition(event);
    this.stroke(x, y, event);
    this.lastX = x;
    this.lastY = y;
  }

  private stroke(x: number, y: number, event: PointerEvent): void {
    const ctx = this.inkContext();
    const isPen = event.pointerType === 'pen';
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = isPen ? this.inkWidth * Math.min(1.5, Math.max(0.5, event.pressure * 2)) : this.inkWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(this.lastX, this.lastY);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  protected onPointerUp(event: PointerEvent): void {
    this.drawing = false;
    this.inkCanvas().nativeElement.releasePointerCapture(event.pointerId);
  }

  protected undo(): void {
    const stack = this.undoStack();
    if (stack.length === 0) return;
    this.inkContext().putImageData(stack[stack.length - 1], 0, 0);
    this.undoStack.set(stack.slice(0, -1));
  }

  protected clear(): void {
    const canvas = this.inkCanvas().nativeElement;
    this.inkContext().clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    this.undoStack.set([]);
  }
}
