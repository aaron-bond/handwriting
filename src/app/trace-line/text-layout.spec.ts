import { fitText } from './text-layout';

// Every character (including a space) is 0.5em wide - easy to reason about.
const measure = (text: string) => text.length * 0.5;

describe('fitText', () => {
  it('makes a short word as big as the height allows, up to the cap', () => {
    // "red" at size s is 1.5s wide and 1.4s tall (one line).
    const layout = fitText('red', measure, { width: 2000, height: 280 }, { wrap: false, lineHeight: 1.4, maxFontSize: 1000 });
    expect(layout.fontSize).toBe(200);
    expect(layout.lines.map((l) => l.words.map((w) => w.text))).toEqual([['red']]);

    const capped = fitText('red', measure, { width: 2000, height: 2000 }, { wrap: false, lineHeight: 1.4, maxFontSize: 300 });
    expect(capped.fontSize).toBe(300);
  });

  it('shrinks a long single word to the width', () => {
    // "purple" is 3em wide; 600px wide box -> 200px.
    const layout = fitText('purple', measure, { width: 600, height: 1000 }, { wrap: false, lineHeight: 1.4, maxFontSize: 1000 });
    expect(layout.fontSize).toBe(200);
  });

  it('keeps unwrappable text on one line', () => {
    const layout = fitText('1 + 1 = 2', measure, { width: 450, height: 1000 }, { wrap: false, lineHeight: 1.4, maxFontSize: 1000 });
    expect(layout.lines.length).toBe(1);
    // 9 chars = 4.5em -> 100px.
    expect(layout.fontSize).toBe(100);
  });

  it('wraps a sentence onto more lines when that gives bigger letters', () => {
    const sentence = 'The red bus is big.';
    // A wide, short box: one line wins.
    const wide = fitText(sentence, measure, { width: 1900, height: 200 }, { wrap: true, lineHeight: 1.4, maxFontSize: 1000 });
    expect(wide.lines.length).toBe(1);
    // A tall, narrow box: several lines win, and each line fits the width.
    const tall = fitText(sentence, measure, { width: 700, height: 1000 }, { wrap: true, lineHeight: 1.4, maxFontSize: 1000 });
    expect(tall.lines.length).toBeGreaterThan(1);
    expect(tall.fontSize).toBeGreaterThan(wide.fontSize);
    for (const line of tall.lines) expect(line.width).toBeLessThanOrEqual(700);
    expect(tall.lines.length * 1.4 * tall.fontSize).toBeLessThanOrEqual(1000);
    expect(tall.lines.flatMap((l) => l.words.map((w) => w.text)).join(' ')).toBe(sentence);
  });

  it('balances wrapped lines rather than filling greedily', () => {
    // Greedy would give "aaaa bb cc" / "dd"; balanced gives two even lines.
    const layout = fitText('aaaa bb cc dd', measure, { width: 300, height: 200 }, { wrap: true, lineHeight: 1, maxFontSize: 1000 });
    expect(layout.lines.map((l) => l.words.map((w) => w.text).join(' '))).toEqual(['aaaa bb', 'cc dd']);
  });

  it('positions words along the line, with any extra gap', () => {
    const layout = fitText('A a', measure, { width: 1000, height: 140 }, { wrap: false, lineHeight: 1.4, maxFontSize: 100, extraWordGap: 1 });
    const [first, second] = layout.lines[0].words;
    expect(first.x).toBe(0);
    // One letter (50) + a space (50) + the extra gap (100).
    expect(second.x).toBe(200);
    expect(layout.lines[0].width).toBe(250);
  });
});
