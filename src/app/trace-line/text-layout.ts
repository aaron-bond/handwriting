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

// Greedy word wrap at a given font size: as many words per line as fit.
// Returns null if some single word is wider than the box on its own.
function wrapAt(
  words: string[],
  measure: Measure,
  fontSize: number,
  maxWidth: number,
  wrap: boolean,
  gap: number,
): LaidOutLine[] | null {
  const lines: LaidOutLine[] = [];
  let current: LaidOutWord[] = [];
  let x = 0;
  for (const text of words) {
    const width = measure(text) * fontSize;
    const startX = current.length === 0 ? 0 : x + gap * fontSize;
    if (current.length > 0 && wrap && startX + width > maxWidth) {
      lines.push({ words: current, width: x });
      current = [];
      x = 0;
      current.push({ text, x: 0, width });
      x = width;
    } else {
      current.push({ text, x: startX, width });
      x = startX + width;
    }
  }
  if (current.length > 0) lines.push({ words: current, width: x });
  return lines.every((line) => line.width <= maxWidth) ? lines : null;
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

  const fits = (size: number) => {
    const lines = wrapAt(words, measure, size, box.width, options.wrap, gap);
    return lines !== null && lines.length * options.lineHeight * size <= box.height ? lines : null;
  };

  // Every size below a fitting size also fits (smaller text never needs
  // more lines), so binary search finds the largest one.
  let low = minSize;
  let high = options.maxFontSize;
  if (fits(high)) {
    low = high;
  } else {
    for (let i = 0; i < 30 && high - low > 0.5; i++) {
      const mid = (low + high) / 2;
      if (fits(mid)) low = mid;
      else high = mid;
    }
  }
  // The search stops just short of the true limit - settle on the
  // largest whole pixel size that actually fits.
  let fontSize = Math.floor(high);
  while (fontSize > minSize && !fits(fontSize)) fontSize--;
  const lines = fits(fontSize) ?? wrapAt(words, measure, fontSize, Infinity, false, gap) ?? [];
  return { fontSize, lines };
}
