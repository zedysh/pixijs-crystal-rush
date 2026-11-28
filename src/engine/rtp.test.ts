import { describe, expect, it } from 'vitest';
import { MEAN_MULTIPLIER, MEAN_STRIKES, STRIKE_CHANCE, theoreticalRtp } from './math';
import { seededRng } from './rng';
import { drawNumber, drawStrikes, settle } from './round';
import { OUTSIDE_BETS, POCKETS, type Bets } from './rules';

/**
 * The return to player is the one number a regulator, an operator and a player all rely on.
 * These tests pin it twice: exactly, from the tables, and by playing seeded rounds through the
 * same settle code the server uses. If either the tables or the code change, one of them moves.
 */
describe('return to player', () => {
  it('is 36/37 (97.30%) on every outside bet, as on any single-zero wheel', () => {
    for (const key of OUTSIDE_BETS) expect(theoreticalRtp(key)).toBeCloseTo(36 / 37, 12);
  });

  it('is 97.08% on a straight-up, with the strikes funded by the 29:1 base payout', () => {
    expect(MEAN_STRIKES).toBeCloseTo(3.51, 10);
    expect(MEAN_MULTIPLIER).toBeCloseTo(91.4, 10);
    expect(STRIKE_CHANCE).toBeCloseTo(3.51 / 37, 12);
    expect(theoreticalRtp('n:17')).toBeCloseTo(0.9708, 4);
    expect(theoreticalRtp('n:0')).toBe(theoreticalRtp('n:36'));
  });

  it('never pays more than it takes on any bet', () => {
    for (const key of [...OUTSIDE_BETS, 'n:17'] as const) {
      expect(theoreticalRtp(key)).toBeLessThan(1);
      expect(theoreticalRtp(key)).toBeGreaterThan(0.95);
    }
  });

  it('matches a seeded simulation of 250,000 rounds on straight-ups', () => {
    // One chip on every number, so each round has exactly one winner and the variance stays low:
    // the standard error of the result is about 0.15 points, and the band below is ±3 of those.
    const everyNumber: Bets = {};
    for (let n = 0; n < POCKETS; n++) everyNumber[`n:${n}`] = 100;
    const staked = POCKETS * 100;
    const rng = seededRng(20_261_128);
    const rounds = 250_000;
    let paid = 0;
    for (let i = 0; i < rounds; i++) {
      const strikes = drawStrikes(rng);
      paid += settle(everyNumber, drawNumber(rng), strikes).payout;
    }
    const simulated = paid / (rounds * staked);
    expect(Math.abs(simulated - theoreticalRtp('n:17'))).toBeLessThan(0.0045);
  }, 30_000);

  it('matches a seeded simulation on the outside bets', () => {
    const table: Bets = { red: 100, even: 100, low: 100, d2: 100, c3: 100 };
    const rng = seededRng(5);
    const rounds = 400_000;
    let paid = 0;
    for (let i = 0; i < rounds; i++) paid += settle(table, drawNumber(rng), drawStrikes(rng)).payout;
    expect(paid / (rounds * 500)).toBeCloseTo(36 / 37, 2);
  });
});
