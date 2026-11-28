import { describe, expect, it } from 'vitest';
import {
  BETTING_WINDOW,
  CHIP_VALUES,
  LIMITS,
  OUTSIDE_BETS,
  POCKETS,
  RED_NUMBERS,
  STRIKE_COUNT_TABLE,
  STRIKE_TABLE,
  WHEEL_ORDER,
  type BetKey,
  basePayout,
  colorOf,
  coveredNumbers,
  covers,
  minRoundMs,
  spotMax,
  straightNumber,
} from './rules';

describe('the wheel', () => {
  it('holds every number from 0 to 36 exactly once', () => {
    expect(POCKETS).toBe(37);
    expect([...WHEEL_ORDER].sort((a, b) => a - b)).toEqual(Array.from({ length: 37 }, (_, i) => i));
  });

  it('has 18 red, 18 black and a green zero', () => {
    const colors = Array.from({ length: 37 }, (_, n) => colorOf(n));
    expect(colors.filter((c) => c === 'red')).toHaveLength(18);
    expect(colors.filter((c) => c === 'black')).toHaveLength(18);
    expect(colorOf(0)).toBe('green');
    expect(RED_NUMBERS.has(0)).toBe(false);
  });

  it('alternates red and black around the wheel, as a real one does', () => {
    const ring = WHEEL_ORDER.filter((n) => n !== 0).map(colorOf);
    for (let i = 1; i < ring.length; i++) expect(ring[i]).not.toBe(ring[i - 1]);
  });
});

describe('coveredNumbers', () => {
  it('covers one pocket for a straight-up', () => {
    expect(coveredNumbers('n:0')).toEqual([0]);
    expect(coveredNumbers('n:36')).toEqual([36]);
  });

  it.each([
    ['red', 18],
    ['black', 18],
    ['odd', 18],
    ['even', 18],
    ['low', 18],
    ['high', 18],
    ['d1', 12],
    ['d2', 12],
    ['d3', 12],
    ['c1', 12],
    ['c2', 12],
    ['c3', 12],
  ] as const)('%s covers %i numbers and never the zero', (key, count) => {
    const numbers = coveredNumbers(key);
    expect(numbers).toHaveLength(count);
    expect(numbers).not.toContain(0);
  });

  it('splits 1 to 36 cleanly into each family of bets', () => {
    const all = Array.from({ length: 36 }, (_, i) => i + 1);
    const union = (keys: BetKey[]) => keys.flatMap((k) => [...coveredNumbers(k)]).sort((a, b) => a - b);
    for (const family of [
      ['red', 'black'],
      ['odd', 'even'],
      ['low', 'high'],
      ['d1', 'd2', 'd3'],
      ['c1', 'c2', 'c3'],
    ] as BetKey[][]) {
      expect(union(family)).toEqual(all);
    }
  });

  it('puts 1, 4, 7 in the first column and 3, 6, 9 in the third', () => {
    expect(coveredNumbers('c1').slice(0, 3)).toEqual([1, 4, 7]);
    expect(coveredNumbers('c3').slice(0, 3)).toEqual([3, 6, 9]);
  });

  it('agrees with covers() for every bet and every pocket', () => {
    const keys: BetKey[] = [...OUTSIDE_BETS, ...Array.from({ length: 37 }, (_, n) => `n:${n}` as BetKey)];
    for (const key of keys) for (let n = 0; n < POCKETS; n++) expect(covers(key, n)).toBe(coveredNumbers(key).includes(n));
  });

  it('covers nothing for a key that is not a bet, including inherited object properties', () => {
    for (const bad of ['n:37', 'n:-1', 'n:1.5', 'n:abc', 'purple', '', 'constructor', 'toString', '__proto__']) {
      expect(coveredNumbers(bad as BetKey)).toEqual([]);
    }
    expect(straightNumber('n:37')).toBeNull();
    expect(straightNumber('red')).toBeNull();
  });
});

describe('payouts and limits', () => {
  it('pays 29:1 on a number, 2:1 on dozens and columns, 1:1 on the even-money bets', () => {
    expect(basePayout('n:17')).toBe(29);
    for (const key of ['d1', 'd2', 'd3', 'c1', 'c2', 'c3'] as const) expect(basePayout(key)).toBe(2);
    for (const key of ['red', 'black', 'odd', 'even', 'low', 'high'] as const) expect(basePayout(key)).toBe(1);
    expect(OUTSIDE_BETS).toHaveLength(12);
  });

  it('keeps every chip and limit a whole multiple of the smallest bet', () => {
    for (const chip of CHIP_VALUES) expect(chip % LIMITS.minBet).toBe(0);
    for (const limit of [LIMITS.maxStraight, LIMITS.maxOutside, LIMITS.maxTotal]) expect(limit % LIMITS.minBet).toBe(0);
    expect(spotMax('n:5')).toBe(LIMITS.maxStraight);
    expect(spotMax('red')).toBe(LIMITS.maxOutside);
  });
});

describe('strike tables', () => {
  it('use positive whole weights and rising values', () => {
    for (const table of [STRIKE_TABLE, STRIKE_COUNT_TABLE]) {
      for (const [, weight] of table) expect(Number.isInteger(weight) && weight > 0).toBe(true);
      const values = table.map(([value]) => value);
      expect(values).toEqual([...values].sort((a, b) => a - b));
    }
    expect(STRIKE_TABLE.reduce((sum, [, weight]) => sum + weight, 0)).toBe(1000);
    expect(STRIKE_COUNT_TABLE.reduce((sum, [, weight]) => sum + weight, 0)).toBe(100);
  });

  it('never strikes more pockets than the wheel has', () => {
    expect(Math.max(...STRIKE_COUNT_TABLE.map(([count]) => count))).toBeLessThanOrEqual(POCKETS);
  });
});

describe('pace', () => {
  it('cannot run a round in under 5 seconds, even with the shortest betting window (UKGC RTS 14, table games)', () => {
    expect(minRoundMs(BETTING_WINDOW.min)).toBeGreaterThanOrEqual(5000);
    expect(minRoundMs()).toBe(minRoundMs(BETTING_WINDOW.min));
  });
});
