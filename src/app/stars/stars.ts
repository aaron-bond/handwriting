import { Component, computed, input } from '@angular/core';
import { TracingResult } from '../trace-line/trace-line';

// How many of 3 stars a coverage percentage earns. Matches the phrases
// in tracingMessage (trace-line.ts).
export function starsFor(coverage: number): number {
  if (coverage >= 80) return 3;
  if (coverage >= 50) return 2;
  if (coverage >= 20) return 1;
  return 0;
}

// Three stars and a short phrase, in place of the old "% traced" line -
// readable without reading, and nothing to compute in your head.
@Component({
  selector: 'app-stars',
  template: `
    <div class="stars" role="img" [attr.aria-label]="count() + ' of 3 stars'">
      @for (i of slots; track i) {
        <svg [class.earned]="i < count()" viewBox="0 0 24 24" aria-hidden="true">
          <polygon points="12,2 15,9 22,9.5 16.5,14 18.5,21 12,17 5.5,21 7.5,14 2,9.5 9,9" />
        </svg>
      }
    </div>
    <span class="phrase" aria-live="polite">{{ result()?.message ?? hint() }}</span>
  `,
  styleUrl: './stars.css',
  host: { '[class.celebrate]': 'count() === 3' },
})
export class Stars {
  readonly result = input<TracingResult | null>(null);
  // Shown before there's a result, e.g. "Trace the letters".
  readonly hint = input('');

  protected readonly slots = [0, 1, 2];
  protected readonly count = computed(() => {
    const result = this.result();
    return result ? starsFor(result.coverage) : 0;
  });
}
