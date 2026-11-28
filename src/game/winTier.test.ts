import { describe, expect, it } from 'vitest';
import { WIN_TIERS, celebrates, tierFor } from './winTier';

describe('win tiers', () => {
  it('step up at 15×, 40× and 100× the stake', () => {
    expect(tierFor(1400, 100)).toBe('win');
    expect(tierFor(1500, 100)).toBe('big');
    expect(tierFor(3999, 100)).toBe('big');
    expect(tierFor(4000, 100)).toBe('mega');
    expect(tierFor(10_000, 100)).toBe('epic');
    expect(WIN_TIERS).toEqual({ big: 15, mega: 40, epic: 100 });
  });

  it('measure against the whole stake of the round, not the winning bet', () => {
    // 30× on one chip is only 3× when ten chips were on the table.
    expect(tierFor(3000, 100)).toBe('big');
    expect(tierFor(3000, 1000)).toBe('win');
  });

  it('treat a round with no stake as an ordinary win', () => {
    expect(tierFor(5000, 0)).toBe('win');
  });
});

describe('celebrates', () => {
  it('is false for a loss, a partial return and a push (no losses disguised as wins)', () => {
    expect(celebrates(0, 1000)).toBe(false);
    expect(celebrates(200, 1000)).toBe(false);
    expect(celebrates(1000, 1000)).toBe(false);
  });

  it('is true only when the player ends the round ahead', () => {
    expect(celebrates(1050, 1000)).toBe(true);
  });
});
