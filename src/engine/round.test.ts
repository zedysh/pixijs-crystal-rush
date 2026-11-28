import { describe, expect, it } from 'vitest';
import { seededRng } from './rng';
import { drawNumber, drawStrikes, entriesOf, settle, totalOf, validateBets } from './round';
import { LIMITS, POCKETS, STRIKE_TABLE, type Bets } from './rules';

describe('validateBets', () => {
  it('accepts an ordinary table', () => {
    expect(validateBets({ 'n:17': 500, red: 2500, d2: 50 })).toBeNull();
    expect(validateBets({})).toBeNull();
  });

  it('accepts a spot exactly at its limit and refuses one step over', () => {
    expect(validateBets({ 'n:17': LIMITS.maxStraight })).toBeNull();
    expect(validateBets({ 'n:17': LIMITS.maxStraight + LIMITS.minBet })).toMatch(/Maximum/);
    expect(validateBets({ red: LIMITS.maxOutside })).toBeNull();
    expect(validateBets({ red: LIMITS.maxOutside + LIMITS.minBet })).toMatch(/Maximum/);
  });

  it('refuses a table over the round limit', () => {
    expect(validateBets({ red: 50_000, black: 50_000 })).toBeNull();
    expect(validateBets({ red: 50_000, black: 50_000, odd: 50 })).toMatch(/table limit/);
  });

  it('refuses amounts that are not whole, positive steps of the smallest bet', () => {
    for (const bad of [0, -50, 25, 75, 50.5, Number.NaN, Infinity, 2 ** 53]) {
      expect(validateBets({ red: bad }), String(bad)).not.toBeNull();
    }
    expect(validateBets({ red: '500' } as unknown as Bets)).not.toBeNull();
    expect(validateBets({ red: null } as unknown as Bets)).not.toBeNull();
  });

  it('refuses spots that do not exist', () => {
    for (const key of ['n:37', 'n:-1', 'purple', 'constructor', '__proto__']) {
      expect(validateBets({ [key]: 500 }), key).toBe('Unknown bet spot');
    }
  });
});

describe('settle', () => {
  it('pays an unstruck straight-up 29:1 and returns the stake', () => {
    expect(settle({ 'n:17': 100 }, 17, [])).toEqual({ payout: 3000, wins: [{ key: 'n:17', stake: 100, payout: 3000 }] });
  });

  it('pays a struck straight-up its multiplier and returns the stake', () => {
    const result = settle({ 'n:17': 100 }, 17, [{ number: 17, mult: 500 }]);
    expect(result).toEqual({ payout: 50_100, wins: [{ key: 'n:17', stake: 100, payout: 50_100, mult: 500 }] });
  });

  it('ignores a strike on a different number', () => {
    expect(settle({ 'n:17': 100 }, 17, [{ number: 18, mult: 500 }]).payout).toBe(3000);
    expect(settle({ 'n:18': 100 }, 17, [{ number: 18, mult: 500 }]).payout).toBe(0);
  });

  it('never boosts an outside bet, even when the winning number was struck', () => {
    const { payout, wins } = settle({ red: 100, d1: 100, c1: 100 }, 1, [{ number: 1, mult: 500 }]);
    expect(wins.map((w) => w.payout)).toEqual([200, 300, 300]);
    expect(wins.every((w) => w.mult === undefined)).toBe(true);
    expect(payout).toBe(800);
  });

  it('loses every outside bet on zero', () => {
    const outside: Bets = {
      red: 100,
      black: 100,
      odd: 100,
      even: 100,
      low: 100,
      high: 100,
      d1: 100,
      d2: 100,
      d3: 100,
      c1: 100,
      c2: 100,
      c3: 100,
    };
    expect(settle(outside, 0, [])).toEqual({ payout: 0, wins: [] });
    expect(settle({ ...outside, 'n:0': 100 }, 0, []).payout).toBe(3000);
  });

  it('adds up several winning bets and leaves the losers out', () => {
    const { payout, wins } = settle({ 'n:32': 100, red: 500, even: 500, 'n:1': 100, black: 500 }, 32, []);
    expect(wins.map((w) => w.key).sort()).toEqual(['even', 'n:32', 'red']);
    expect(payout).toBe(3000 + 1000 + 1000);
  });

  it('always pays whole cents', () => {
    const rng = seededRng(7);
    for (let i = 0; i < 2000; i++) {
      const bets: Bets = { [`n:${rng.int(37)}`]: 50 * (1 + rng.int(200)), red: 50 * (1 + rng.int(1000)), c2: 50 * (1 + rng.int(1000)) };
      const { payout } = settle(bets, drawNumber(rng), drawStrikes(rng));
      expect(Number.isSafeInteger(payout)).toBe(true);
    }
  });
});

describe('totalOf and entriesOf', () => {
  it('add up the table and skip empty spots', () => {
    const bets: Bets = { red: 500, 'n:3': 50, black: 0 };
    expect(totalOf(bets)).toBe(550);
    expect(entriesOf(bets)).toEqual([
      ['red', 500],
      ['n:3', 50],
    ]);
    expect(totalOf({})).toBe(0);
  });
});

describe('draws', () => {
  it('strike 1 to 10 distinct pockets, each with a multiplier from the table, smallest first', () => {
    const allowed = new Set(STRIKE_TABLE.map(([mult]) => mult));
    const rng = seededRng(42);
    const counts = new Set<number>();
    for (let i = 0; i < 20_000; i++) {
      const strikes = drawStrikes(rng);
      counts.add(strikes.length);
      expect(strikes.length).toBeGreaterThanOrEqual(1);
      expect(strikes.length).toBeLessThanOrEqual(10);
      expect(new Set(strikes.map((s) => s.number)).size).toBe(strikes.length);
      for (const s of strikes) expect(allowed.has(s.mult) && s.number >= 0 && s.number < POCKETS).toBe(true);
      for (let k = 1; k < strikes.length; k++) expect(strikes[k].mult).toBeGreaterThanOrEqual(strikes[k - 1].mult);
    }
    expect(counts.size).toBe(10); // every count in the table turns up
  });

  it('are reproducible from a seed', () => {
    const a = seededRng(9);
    const b = seededRng(9);
    for (let i = 0; i < 50; i++) {
      expect(drawStrikes(a)).toEqual(drawStrikes(b));
      expect(drawNumber(a)).toBe(drawNumber(b));
    }
  });

  it('land on every pocket about equally often', () => {
    const rng = seededRng(2026);
    const rounds = 370_000;
    const hits = new Array<number>(POCKETS).fill(0);
    for (let i = 0; i < rounds; i++) hits[drawNumber(rng)]++;
    // Pearson's chi-square against a flat wheel, 36 degrees of freedom: 67.99 is the 0.1% point.
    const expected = rounds / POCKETS;
    const chi2 = hits.reduce((sum, n) => sum + (n - expected) ** 2 / expected, 0);
    expect(chi2).toBeLessThan(67.99);
  });
});
