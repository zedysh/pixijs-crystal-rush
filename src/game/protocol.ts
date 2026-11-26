// Messages between the game client and the round server (a Web Worker standing in for an RGS).
// The server owns balance, outcomes and payouts. The client only renders what it is told.
import type { Bets } from './constants';

export interface Strike { number: number; mult: number }

export type ServerMessage =
  | { type: 'WELCOME'; balance: number; history: HistoryEntry[]; serverTime: number }
  | { type: 'ROUND_OPEN'; roundId: number; closesAt: number; serverTime: number }
  | { type: 'BETS_ACCEPTED'; roundId: number; total: number; balance: number }
  | { type: 'BETS_REJECTED'; roundId: number; reason: string; balance: number }
  | { type: 'BETS_CLOSED'; roundId: number; stake: number; balance: number }
  | { type: 'STRIKES'; roundId: number; strikes: Strike[] }
  | { type: 'SPIN'; roundId: number; number: number; spinMs: number }
  | { type: 'SETTLE'; roundId: number; number: number; payout: number; stake: number; balance: number; wins: SettledBet[] };

export type ClientMessage =
  | { type: 'HELLO'; betMs?: number }
  | { type: 'PLACE_BETS'; roundId: number; bets: Bets };

export interface SettledBet { key: string; stake: number; payout: number; mult?: number }
export interface HistoryEntry { roundId: number; number: number; mult?: number }
