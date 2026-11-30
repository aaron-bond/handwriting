// Fits guide text into a box at the largest font size that will go -
// the kids' feedback was that tracing used a thin 220px strip of a whole
// tablet screen, so the guide should grow to fill whatever room it has.
//
// Pure (no canvas): the caller passes a `measure` function giving a
// string's width at a font size of 1, so this can be unit-tested without
// a canvas (jsdom has none) and reused for any font.

export interface FitOptions {
  // Allow breaking onto several lines at spaces. Off for things that must
  // stay on one line (a sum like "1 + 1 = 2", a letter pair "A a").
  wrap: boolean;
  // Line pitch (baseline to baseline) in em.
  lineHeight: number;
  // Extra space between words in em, on top of a normal space. Used to
  // pull a letter pair apart so each letter reads as its own thing.
  extraWordGap?: number;
  // Never go bigger than this - a single short word in a huge box would
  // otherwise become absurdly large.
  maxFontSize: number;
  minFontSize?: number;
}

export interface LaidOutWord {
  text: string;
  // Offset from the start of its line, in px at the chosen font size.
  x: number;
  width: number;
}

export interface LaidOutLine {
  words: LaidOutWord[];
  width: number;
}

export interface TextLayout {
  fontSize: number;
  lines: LaidOutLine[];
}

type Measure = (text: string) => number;

// Splits `widths` (word widths, em) into `lineCount` consecutive lines so
// the widest line is as narrow as possible - balanced lines ("The red
// bus" / "is big.") rather than greedy ones ("The red bus is" / "big."),
// which also lets the text grow bigger. Returns where each line starts.
// Brute force over split points is fine: guide text is a handful of words.
function balancedBreaks(widths: number[], gap: number, lineCount: number): number[] {
  const lineWidth = (from: number, to: number) => {
    let total = 0;
    for (let i = from; i < to; i++) total += widths[i] + (i > from ? gap : 0);
    return total;
  };
  let best: number[] = [];
  let bestWidest = Infinity;
  const search = (from: number, linesLeft: number, starts: number[], widest: number) => {
    if (widest >= bestWidest) return;
    if (linesLeft === 1) {
      const w = Math.max(widest, lineWidth(from, widths.length));
      if (w < bestWidest) {
        bestWidest = w;
        best = [...starts, from];
      }
      return;
    }
    // Leave at least one word for each remaining line.
    for (let to = from + 1; to <= widths.length - (linesLeft - 1); to++) {
      search(to, linesLeft - 1, [...starts, from], Math.max(widest, lineWidth(from, to)));
    }
  };
  search(0, lineCount, [], 0);
  return best;
}

export function fitText(
  text: string,
  measure: Measure,
  box: { width: number; height: number },
  options: FitOptions,
): TextLayout {
  const words = text.split(' ').filter((word) => word.length > 0);
  const gap = measure(' ') + (options.extraWordGap ?? 0);
  const minSize = options.minFontSize ?? 12;
  if (words.length === 0) return { fontSize: options.maxFontSize, lines: [] };

  const widths = words.map(measure);
  const maxLines = options.wrap ? words.length : 1;

  // Try every possible number of lines and keep whichever lets the
  // letters be biggest: more lines are narrower but each must be shorter.
  let bestSize = 0;
  let bestStarts: number[] = [0];
  for (let lineCount = 1; lineCount <= maxLines; lineCount++) {
    const starts = balancedBreaks(widths, gap, lineCount);
    const widest = Math.max(
      ...starts.map((from, i) => {
        const to = starts[i + 1] ?? words.length;
        return widths.slice(from, to).reduce((sum, w, j) => sum + w + (j > 0 ? gap : 0), 0);
      }),
    );
    const size = Math.min(
      options.maxFontSize,
      box.width / widest,
      box.height / (lineCount * options.lineHeight),
    );
    // Strictly bigger only: on a tie, fewer lines read more naturally.
    if (size > bestSize + 0.5) {
      bestSize = size;
      bestStarts = starts;
    }
  }

  const fontSize = Math.max(minSize, Math.floor(bestSize));
  const lines = bestStarts.map((from, i): LaidOutLine => {
    const to = bestStarts[i + 1] ?? words.length;
    let x = 0;
    const laidOut = words.slice(from, to).map((word, j): LaidOutWord => {
      if (j > 0) x += gap * fontSize;
      const placed = { text: word, x, width: widths[from + j] * fontSize };
      x += placed.width;
      return placed;
    });
    return { words: laidOut, width: x };
  });
  return { fontSize, lines };
}
