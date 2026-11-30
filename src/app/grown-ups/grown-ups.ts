import { Component, ElementRef, inject, signal } from '@angular/core';

// A small, quiet button for settings a grown-up chooses (like Cursive),
// so they stay out of the child's controls. The settings themselves are
// projected in as content and shown in a panel that drops down under it.
@Component({
  selector: 'app-grown-ups',
  template: `
    <button
      type="button"
      class="grown-ups-button"
      aria-label="Grown-ups"
      [attr.aria-expanded]="open()"
      (click)="open.set(!open())"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
        <circle cx="15" cy="7" r="2" />
        <circle cx="9" cy="17" r="2" />
      </svg>
      <span class="label">Grown-ups</span>
    </button>
    @if (open()) {
      <div class="panel" role="dialog" aria-label="Grown-ups settings">
        <ng-content />
      </div>
    }
  `,
  styleUrl: './grown-ups.css',
  host: { '(document:pointerdown)': 'closeIfOutside($event)' },
})
export class GrownUps {
  protected readonly open = signal(false);
  private readonly host = inject(ElementRef<HTMLElement>);

  closeIfOutside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }
}
