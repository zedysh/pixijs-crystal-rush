/**
 * The return to player, worked out exactly from the tables in rules.ts. The tables are small
 * enough that no simulation is needed for the headline numbers; rtp.test.ts checks these against
 * a seeded simulation as well, so a change to either the tables or the settle code is caught.
 */
import { POCKETS, STRAIGHT_PAYOUT, STRIKE_COUNT_TABLE, STRIKE_TABLE, type BetKey, basePayout, coveredNumbers, isStraight } from './rules';

const mean = (table: ReadonlyArray<readonly [value: number, weight: number]>): number => {
  let sum = 0;
  let weights = 0;
  for (const [value, weight] of table) {
    sum += value * weight;
    weights += weight;
  }
  return sum / weights;
};

/** Average number of struck pockets per round. */
export const MEAN_STRIKES = mean(STRIKE_COUNT_TABLE);
/** Average multiplier on a struck pocket. */
export const MEAN_MULTIPLIER = mean(STRIKE_TABLE);
/** Chance that any given pocket is struck in a round. Strikes are distinct pockets, so it is the mean count over 37. */
export const STRIKE_CHANCE = MEAN_STRIKES / POCKETS;

/**
 * Long-run return of one bet as a fraction of the stake.
 *
 * Outside bets: covered pockets × (odds + 1) / 37.
 * Straight-up: it wins 1 time in 37 and then returns 30× when unstruck or (multiplier + 1)× when struck.
 */
export function theoreticalRtp(key: BetKey): number {
  if (!isStraight(key)) return (coveredNumbers(key).length * (basePayout(key) + 1)) / POCKETS;
  const unstruck = STRAIGHT_PAYOUT + 1;
  const struck = MEAN_MULTIPLIER + 1;
  return ((1 - STRIKE_CHANCE) * unstruck + STRIKE_CHANCE * struck) / POCKETS;
}
