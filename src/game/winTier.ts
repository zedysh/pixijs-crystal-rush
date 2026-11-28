/**
 * How big a win is, as a multiple of what the player staked on the round. The tier decides how
 * much ceremony a win gets; the amounts themselves always come from the server.
 */
import type { Cents } from '../engine/money';

/** Thresholds, as a multiple of the total stake. */
export const WIN_TIERS = { big: 15, mega: 40, epic: 100 } as const;

/** How big a win is, from an ordinary win up. */
export type Tier = 'win' | 'big' | 'mega' | 'epic';

/** The tier of a win of `amount` on a round that cost `stake` (both cents). */
export function tierFor(amount: Cents, stake: Cents): Tier {
  const x = stake > 0 ? amount / stake : 0;
  return x >= WIN_TIERS.epic ? 'epic' : x >= WIN_TIERS.mega ? 'mega' : x >= WIN_TIERS.big ? 'big' : 'win';
}

/**
 * Whether a return may be celebrated at all. A return at or below the stake is a loss or a
 * push, and presenting it as a win is a "loss disguised as a win" (banned under UKGC RTS 14F,
 * and bad practice everywhere else).
 */
export const celebrates = (payout: Cents, stake: Cents): boolean => payout > stake;
