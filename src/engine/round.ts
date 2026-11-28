/**
 * One round as pure functions: check the bets, draw the strikes and the number, work out what
 * every bet returns. Nothing here keeps state or reads a clock, so each function can be tested
 * with a seeded RNG and replayed exactly.
 */
import type { Cents } from './money';
import { isCents } from './money';
import type { Rng } from './rng';
import { weighted } from './rng';
import {
  type BetKey,
  type Bets,
  LIMITS,
  POCKETS,
  STRIKE_COUNT_TABLE,
  STRIKE_TABLE,
  basePayout,
  coveredNumbers,
  covers,
  isStraight,
  spotMax,
} from './rules';

/** A struck number and the profit multiple a straight-up on it pays. */
export interface Strike {
  number: number;
  mult: number;
}

/** A winning bet and what it returns, stake included. */
export interface SettledBet {
  key: BetKey;
  stake: Cents;
  /** Returned to the player: stake plus profit. */
  payout: Cents;
  /** Set when the win was a struck straight-up. */
  mult?: number;
}

/** The spots that have money on them, as typed pairs. */
export const entriesOf = (bets: Bets): [BetKey, Cents][] =>
  (Object.entries(bets) as [BetKey, Cents | undefined][]).filter((e): e is [BetKey, Cents] => !!e[1]);

/** Sum of every stake on the table. */
export function totalOf(bets: Bets): Cents {
  let total = 0;
  for (const stake of Object.values(bets)) total += stake ?? 0;
  return total;
}

/** Why a bet snapshot cannot be accepted, in words a player can read, or null when it is fine. */
export function validateBets(bets: Bets): string | null {
  for (const [key, stake] of Object.entries(bets) as [BetKey, unknown][]) {
    if (coveredNumbers(key).length === 0) return 'Unknown bet spot';
    if (!isCents(stake) || stake === 0) return 'Bet amounts must be positive';
    if (stake % LIMITS.minBet !== 0) return `Bets go up in steps of ${LIMITS.minBet / 100}`;
    if (stake > spotMax(key)) return `Maximum on that spot is ${spotMax(key) / 100}`;
  }
  if (totalOf(bets) > LIMITS.maxTotal) return `Total bet is over the ${LIMITS.maxTotal / 100} table limit`;
  return null;
}

const STRIKE_COUNT_WEIGHTS = STRIKE_COUNT_TABLE.map(([, weight]) => weight);
const STRIKE_WEIGHTS = STRIKE_TABLE.map(([, weight]) => weight);

/**
 * Pick the struck numbers for a round: a weighted count of distinct pockets, each with a weighted
 * multiplier, sorted so the biggest lands last on screen.
 */
export function drawStrikes(rng: Rng): Strike[] {
  const count = STRIKE_COUNT_TABLE[weighted(rng, STRIKE_COUNT_WEIGHTS)][0];
  const pool = Array.from({ length: POCKETS }, (_, i) => i);
  const strikes: Strike[] = [];
  for (let i = 0; i < count; i++) {
    const [number] = pool.splice(rng.int(pool.length), 1);
    strikes.push({ number, mult: STRIKE_TABLE[weighted(rng, STRIKE_WEIGHTS)][0] });
  }
  return strikes.sort((a, b) => a.mult - b.mult);
}

/** The winning pocket. Drawn after the strikes and independently of them. */
export const drawNumber = (rng: Rng): number => rng.int(POCKETS);

/**
 * What a set of bets returns for a result. A struck number only boosts straight-up bets on it;
 * outside bets always pay their normal odds.
 */
export function settle(bets: Bets, number: number, strikes: readonly Strike[]): { payout: Cents; wins: SettledBet[] } {
  const strike = strikes.find((s) => s.number === number);
  const wins: SettledBet[] = [];
  let payout = 0;
  for (const [key, stake] of entriesOf(bets)) {
    if (!covers(key, number)) continue;
    const struck = isStraight(key) ? strike : undefined;
    const profit = struck ? struck.mult : basePayout(key);
    const win: SettledBet = { key, stake, payout: stake * (profit + 1) };
    if (struck) win.mult = struck.mult;
    wins.push(win);
    payout += win.payout;
  }
  return { payout, wins };
}
