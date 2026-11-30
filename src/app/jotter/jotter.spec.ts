import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Jotter, ruledRows } from './jotter';

describe('ruledRows', () => {
  it('fits as many rows as the height allows, centred', () => {
    // Row 100 + gap 50: 500 - 48 padding fits 3 rows (3*150 - 50 = 400).
    const rows = ruledRows(500, 100);
    expect(rows.length).toBe(3);
    expect(rows[0].top).toBe(50);
    expect(rows[2].baseline).toBe(450);
  });

  it('puts the middle line halfway between top and baseline', () => {
    for (const row of ruledRows(800, 64)) {
      expect(row.middle - row.top).toBe(32);
      expect(row.baseline - row.middle).toBe(32);
    }
  });

  it('always draws at least one row', () => {
    expect(ruledRows(80, 140).length).toBe(1);
  });
});

describe('Jotter', () => {
  let fixture: ComponentFixture<Jotter>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Jotter] }).compileComponents();
    fixture = TestBed.createComponent(Jotter);
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });
});
