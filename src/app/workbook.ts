import { DotsKind } from './connect-dots/connect-dots';
import { PictureKind } from './picture-fill/picture-fill';
import { ShapeKind } from './trace-line/trace-line';

export interface TextItem {
  kind: 'text';
  value: string;
  // Short name for pickers, round tiles and the celebration screen, when
  // `value` itself isn't a good one (the pair "A a" is shown as "Aa").
  label?: string;
  // One label under each word of `value`, e.g. "big A" / "little a".
  captions?: readonly string[];
  // Let the guide break onto several lines (sentences).
  wrap?: boolean;
}

export type PracticeItem =
  | TextItem
  | { kind: 'shape'; value: ShapeKind }
  | { kind: 'picture'; value: PictureKind }
  | { kind: 'dots'; value: DotsKind };

// A workbook's colour theme, bound as CSS custom properties (--accent/
// --accent-dark/--accent-soft) on that workbook's tile/screen so one set
// of CSS rules can render every workbook in its own colour.
export interface WorkbookColor {
  accent: string;
  accentDark: string;
  accentSoft: string;
}

export interface Workbook {
  id: string;
  title: string;
  icon: string;
  itemLabel: string; // plural, e.g. "words" - shown on the home tile and (singularized) in the progress line
  color: WorkbookColor;
  items: PracticeItem[];
  // Practise in rounds of ROUND_SIZE items, with a celebration screen
  // after each round (text workbooks). Without it, items are just a list.
  rounds?: boolean;
  // Name for a round's chip in the top bar, e.g. "ABC". Without it the
  // chips are numbered.
  roundLabel?: (items: PracticeItem[]) => string;
}

export const ROUND_SIZE = 3;

// What to call an item in short UI (pickers, round tiles, celebration).
export function itemName(item: PracticeItem): string {
  return item.kind === 'text' ? (item.label ?? item.value) : item.value;
}

// The "Custom Word" screen isn't a real Workbook (free text, not a fixed
// item list), but shares the same tile/colour treatment on Home.
export const CUSTOM_COLOR: WorkbookColor = {
  accent: '#f783ac',
  accentDark: '#d6336c',
  accentSoft: '#ffdeeb',
};

function words(values: string[]): PracticeItem[] {
  return values.map((value) => ({ kind: 'text', value }));
}

function shapes(values: ShapeKind[]): PracticeItem[] {
  return values.map((value) => ({ kind: 'shape', value }));
}

function pictures(values: PictureKind[]): PracticeItem[] {
  return values.map((value) => ({ kind: 'picture', value }));
}

function dots(values: DotsKind[]): PracticeItem[] {
  return values.map((value) => ({ kind: 'dots', value }));
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

export const WORKBOOKS: Workbook[] = [
  {
    id: 'everyday-words',
    title: 'Everyday Words',
    icon: '📝',
    itemLabel: 'words',
    color: { accent: '#4dabf7', accentDark: '#1c7ed6', accentSoft: '#d0ebff' },
    items: words(['red', 'blue', 'green', 'yellow', 'purple', 'chair', 'table', 'spoon', 'book', 'lamp']),
    rounds: true,
  },
  {
    id: 'shapes',
    title: 'Shapes',
    icon: '🔷',
    itemLabel: 'shapes',
    color: { accent: '#9775fa', accentDark: '#7048e8', accentSoft: '#e5dbff' },
    items: shapes(['circle', 'square', 'triangle', 'rectangle', 'star']),
  },
  {
    id: 'alphabet',
    title: 'Alphabet',
    icon: '🔤',
    itemLabel: 'letters',
    color: { accent: '#51cf66', accentDark: '#2f9e44', accentSoft: '#d3f9d8' },
    // One page per pair: the capital and lower-case letter side by side
    // on the same writing lines, captioned "big A" / "little a", so the
    // two are always seen together. Practised in rounds of three pairs
    // (Aa, Bb, Cc, then a celebration), with a chip per round to jump
    // straight to any part of the alphabet.
    items: [...ALPHABET].map((letter): PracticeItem => {
      const upper = letter.toUpperCase();
      return { kind: 'text', value: `${upper} ${letter}`, label: upper + letter, captions: [`big ${upper}`, `little ${letter}`] };
    }),
    rounds: true,
    roundLabel: (items) => items.map((item) => itemName(item).charAt(0)).join(''),
  },
  {
    id: 'maths',
    title: 'Maths',
    icon: '🔢',
    itemLabel: 'sums',
    color: { accent: '#ff922b', accentDark: '#e8590c', accentSoft: '#ffe8cc' },
    // Spaced out ("1 + 1 = 2" rather than "1+1=2") so each symbol has
    // room to be traced on its own without crowding its neighbours.
    items: words([
      '1 + 1 = 2',
      '2 + 1 = 3',
      '1 + 2 = 3',
      '2 + 2 = 4',
      '3 + 1 = 4',
      '5 - 2 = 3',
      '4 - 1 = 3',
      '3 - 1 = 2',
      '2 - 1 = 1',
      '1 - 1 = 0',
    ]),
    rounds: true,
  },
  {
    id: 'doodles',
    title: 'Doodles',
    icon: '🎨',
    itemLabel: 'doodles',
    color: { accent: '#22b8cf', accentDark: '#0c8599', accentSoft: '#c5f6fa' },
    // Simple pictures rather than single geometric shapes - each one is
    // still just a ShapeKind under the hood (a few independently stroked
    // pieces instead of one), so it reuses Shapes' whole rendering/
    // scoring pipeline unchanged.
    items: shapes(['face', 'sun', 'tree', 'house', 'waves']),
  },
  {
    id: 'complete-the-picture',
    title: 'Complete the Picture',
    icon: '🖼️',
    itemLabel: 'pictures',
    color: { accent: '#ff6b6b', accentDark: '#e03131', accentSoft: '#ffe3e3' },
    // A different interaction model from every other workbook - colour
    // in the missing piece (any reasonable attempt, not a precise trace)
    // and it reveals a solid-colour fill. See picture-fill.ts.
    items: pictures([
      'balloon',
      'apple',
      'heart',
      'star',
      'icecream',
      'fish',
      'butterfly',
      'rainbow',
      'flower',
      'cupcake',
      'car',
      'boat',
    ]),
  },
  {
    id: 'connect-the-dots',
    title: 'Connect the Dots',
    icon: '✏️',
    itemLabel: 'pictures',
    color: { accent: '#748ffc', accentDark: '#4263eb', accentSoft: '#dbe4ff' },
    // Join numbered (or lettered) dots in order to reveal a picture - a
    // third interaction model, follow-a-sequence. See connect-dots.ts.
    items: dots(['star', 'house', 'fish', 'boat', 'heart', 'rocket', 'tree']),
  },
];
