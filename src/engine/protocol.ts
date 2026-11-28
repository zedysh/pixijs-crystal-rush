/**
 * The messages between the game client and the round server, as JSON over a WebSocket (or over
 * `postMessage` when the same server runs in a Web Worker). docs/protocol.md has the sequence.
 *
 * The server owns the clock, the wallet, the outcome and the payout. The client sends its bets
 * and renders what it is told. Money is whole cents; times are epoch milliseconds on the
 * server's clock unless a field says otherwise.
 */
import type { Cents } from './money';
import type { SettledBet, Strike } from './round';
import type { Bets } from './rules';

export type { SettledBet, Strike };

/** Bumped when a message changes shape in a way an older client cannot read. */
export const PROTOCOL_VERSION = 1;

/** One finished round, as shown in the history strip. */
export interface HistoryEntry {
  roundId: number;
  number: number;
  /** Present when the winning number was struck. */
  mult?: number;
}

/** Everything the server can send. `type` is the discriminant. */
export type ServerMessage =
  /** First message after HELLO: the wallet and recent results. */
  | { type: 'WELCOME'; version: number; balance: Cents; history: HistoryEntry[]; serverTime: number }
  /** Betting is open until `closesAt`. Also sent to a client that joins mid-window. */
  | { type: 'ROUND_OPEN'; roundId: number; closesAt: number; serverTime: number }
  | { type: 'BETS_ACCEPTED'; roundId: number; total: Cents; balance: Cents }
  /** The snapshot was refused; the last accepted one still stands. `reason` is safe to show. */
  | { type: 'BETS_REJECTED'; roundId: number; reason: string; balance: Cents }
  /** Betting is over. `stake` has been taken from the wallet; `balance` is what is left. */
  | { type: 'BETS_CLOSED'; roundId: number; stake: Cents; balance: Cents }
  /** The struck numbers, smallest multiplier first. */
  | { type: 'STRIKES'; roundId: number; strikes: Strike[] }
  /** The result. Sent when the wheel should start; `spinMs` is how long the spin should take. */
  | { type: 'SPIN'; roundId: number; number: number; spinMs: number }
  /** Payouts are in the wallet. `payout` includes returned stakes. */
  | { type: 'SETTLE'; roundId: number; number: number; payout: Cents; stake: Cents; balance: Cents; wins: SettledBet[] };

/** Everything a client can send. `type` is the discriminant. */
export type ClientMessage =
  /** Join the table. `betMs` asks for a shorter betting window (demo and tests only). */
  | { type: 'HELLO'; betMs?: number }
  /** The player's whole table for this round. Replaces any earlier snapshot, so it is safe to resend. */
  | { type: 'PLACE_BETS'; roundId: number; bets: Bets };

const SERVER_TYPES: ReadonlySet<string> = new Set<ServerMessage['type']>([
  'WELCOME',
  'ROUND_OPEN',
  'BETS_ACCEPTED',
  'BETS_REJECTED',
  'BETS_CLOSED',
  'STRIKES',
  'SPIN',
  'SETTLE',
]);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const parseJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

/**
 * Read a message from a client. Anything that is not well-formed JSON of a known shape is
 * dropped (null) rather than trusted. The amounts inside `bets` are checked later, by
 * `validateBets`, which also knows the limits.
 */
export function parseClientMessage(raw: string): ClientMessage | null {
  const msg = parseJson(raw);
  if (!isRecord(msg)) return null;
  if (msg.type === 'HELLO') {
    return typeof msg.betMs === 'number' && Number.isFinite(msg.betMs) ? { type: 'HELLO', betMs: msg.betMs } : { type: 'HELLO' };
  }
  if (msg.type === 'PLACE_BETS' && Number.isInteger(msg.roundId) && isRecord(msg.bets)) {
    return { type: 'PLACE_BETS', roundId: msg.roundId as number, bets: msg.bets as Bets };
  }
  return null;
}

/**
 * Read a message from the server. The client trusts the server's numbers, so this only guards
 * against garbage and against a newer server sending a message this build does not know.
 */
export function parseServerMessage(raw: string): ServerMessage | null {
  const msg = parseJson(raw);
  return isRecord(msg) && typeof msg.type === 'string' && SERVER_TYPES.has(msg.type) ? (msg as ServerMessage) : null;
}
