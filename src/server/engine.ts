// Round engine: the "RGS" for Crystal Rush. Runs unchanged inside the Node WebSocket server
// (server/ws-server.ts) and inside a Web Worker (src/server/worker.ts) for the static demo.
// It owns the clock, every wallet, the RNG and payouts; clients only send bet snapshots.
import {
  type BetKey, type Bets, LIMITS, START_BALANCE, STRIKE_COUNT_TABLE, STRIKE_TABLE, TIMING,
  basePayout, coveredNumbers,
} from '../game/constants';
import type { ClientMessage, HistoryEntry, ServerMessage, SettledBet, Strike } from '../game/protocol';

type Send = (msg: ServerMessage) => void;
interface Player { send: Send; balance: number; pending: Bets; locked: Bets }

const randomInt = (maxExclusive: number): number => {
  // Rejection sampling over crypto randomness, so every outcome is equally likely.
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % maxExclusive;
};

const weighted = <T,>(table: ReadonlyArray<[T, number]>): T => {
  const total = table.reduce((s, [, w]) => s + w, 0);
  let roll = randomInt(total);
  for (const [value, w] of table) {
    if (roll < w) return value;
    roll -= w;
  }
  return table[table.length - 1][0];
};

const round2 = (v: number) => Math.round(v * 100) / 100;
const sumBets = (b: Bets) => round2(Object.values(b).reduce<number>((s, v) => s + (v ?? 0), 0));

export function validateBets(bets: Bets): string | null {
  const total = sumBets(bets);
  if (total > LIMITS.maxTotal) return `Total bet is over the ${LIMITS.maxTotal} table limit`;
  for (const [key, stake] of Object.entries(bets) as [BetKey, number][]) {
    if (!(stake > 0)) return 'Bet amounts must be positive';
    if (stake < LIMITS.minBet) return `Minimum bet is ${LIMITS.minBet}`;
    const max = key.startsWith('n:') ? LIMITS.maxStraight : LIMITS.maxOutside;
    if (stake > max) return `Maximum on that spot is ${max}`;
    if (key.startsWith('n:')) {
      const n = Number(key.slice(2));
      if (!Number.isInteger(n) || n < 0 || n > 36) return 'Unknown bet spot';
    } else if (coveredNumbers(key).length === 0) return 'Unknown bet spot';
  }
  return null;
}

export function settle(bets: Bets, number: number, strikes: Strike[]): { payout: number; wins: SettledBet[] } {
  const wins: SettledBet[] = [];
  for (const [key, stake] of Object.entries(bets) as [BetKey, number][]) {
    if (!stake || !coveredNumbers(key).includes(number)) continue;
    const strike = key.startsWith('n:') ? strikes.find((s) => s.number === number) : undefined;
    const profit = strike ? strike.mult : basePayout(key);
    wins.push({ key, stake, payout: round2(stake * (profit + 1)), mult: strike?.mult });
  }
  return { payout: round2(wins.reduce((s, w) => s + w.payout, 0)), wins };
}

export interface EngineOptions { betMs?: number; now?: () => number }

export class RoundEngine {
  private players = new Map<string, Player>();
  private roundId = 1000 + randomInt(9000);
  private phase: 'idle' | 'betting' | 'closed' = 'idle';
  private closesAt = 0;
  private strikes: Strike[] = [];
  private history: HistoryEntry[] = [];
  private timers: ReturnType<typeof setTimeout>[] = [];
  private betMs: number;
  private now: () => number;

  constructor(opts: EngineOptions = {}) {
    this.betMs = opts.betMs ?? TIMING.betting;
    this.now = opts.now ?? (() => Date.now());
  }

  connect(id: string, send: Send, betMs?: number): void {
    if (betMs && betMs >= 3000 && betMs <= 30000 && this.phase === 'idle') this.betMs = betMs;
    this.players.set(id, { send, balance: START_BALANCE, pending: {}, locked: {} });
    send({ type: 'WELCOME', balance: START_BALANCE, history: this.history.slice(0, 14), serverTime: this.now() });
    if (this.phase === 'idle') this.openRound();
    else if (this.phase === 'betting') send({ type: 'ROUND_OPEN', roundId: this.roundId, closesAt: this.closesAt, serverTime: this.now() });
  }

  disconnect(id: string): void {
    this.players.delete(id);
    if (this.players.size === 0) this.stop();
  }

  handle(id: string, msg: ClientMessage): void {
    const p = this.players.get(id);
    if (!p) return;
    if (msg.type === 'HELLO') return; // handled by connect()
    if (msg.type === 'PLACE_BETS') {
      if (msg.roundId !== this.roundId || this.phase !== 'betting' || this.now() > this.closesAt) {
        p.send({ type: 'BETS_REJECTED', roundId: msg.roundId, reason: 'Bets are closed for this round', balance: p.balance });
        return;
      }
      const error = validateBets(msg.bets);
      const total = sumBets(msg.bets);
      if (error || total > p.balance) {
        p.send({ type: 'BETS_REJECTED', roundId: msg.roundId, reason: error ?? 'Not enough balance', balance: p.balance });
        return;
      }
      p.pending = { ...msg.bets };
      p.send({ type: 'BETS_ACCEPTED', roundId: this.roundId, total, balance: p.balance });
    }
  }

  stop(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.phase = 'idle';
  }

  private later(ms: number, fn: () => void) {
    this.timers.push(setTimeout(fn, ms));
  }

  private broadcast(msg: ServerMessage) {
    for (const p of this.players.values()) p.send(msg);
  }

  private openRound() {
    this.roundId += 1;
    this.phase = 'betting';
    this.closesAt = this.now() + this.betMs;
    this.strikes = [];
    for (const p of this.players.values()) { p.pending = {}; p.locked = {}; }
    this.broadcast({ type: 'ROUND_OPEN', roundId: this.roundId, closesAt: this.closesAt, serverTime: this.now() });
    this.later(this.betMs, () => this.closeBets());
  }

  private closeBets() {
    this.phase = 'closed';
    const roundId = this.roundId;
    for (const p of this.players.values()) {
      const stake = sumBets(p.pending);
      if (stake > p.balance) p.pending = {}; // cannot happen after validation, kept as a guard
      p.locked = p.pending;
      p.balance = round2(p.balance - sumBets(p.locked));
      p.send({ type: 'BETS_CLOSED', roundId, stake: sumBets(p.locked), balance: p.balance });
    }

    // Draw the strikes before the result: they are shown first, then the ball decides.
    const count = weighted(STRIKE_COUNT_TABLE);
    const pool = Array.from({ length: 37 }, (_, i) => i);
    for (let i = 0; i < count; i++) {
      const [number] = pool.splice(randomInt(pool.length), 1);
      this.strikes.push({ number, mult: weighted(STRIKE_TABLE) });
    }
    this.strikes.sort((a, b) => a.mult - b.mult);

    const strikeMs = TIMING.strikeLead + this.strikes.length * TIMING.strikeEach + TIMING.strikeTail;
    this.later(TIMING.closedPause, () => this.broadcast({ type: 'STRIKES', roundId, strikes: this.strikes }));

    const number = randomInt(37);
    const spinAt = TIMING.closedPause + strikeMs;
    this.later(spinAt, () => this.broadcast({ type: 'SPIN', roundId, number, spinMs: TIMING.spin }));
    this.later(spinAt + TIMING.spin + TIMING.resultHold, () => this.settleRound(number));
  }

  private settleRound(number: number) {
    const roundId = this.roundId;
    const mult = this.strikes.find((s) => s.number === number)?.mult;
    this.history.unshift({ roundId, number, mult });
    this.history.length = Math.min(this.history.length, 30);
    for (const p of this.players.values()) {
      const stake = sumBets(p.locked);
      const { payout, wins } = settle(p.locked, number, this.strikes);
      p.balance = round2(p.balance + payout);
      p.send({ type: 'SETTLE', roundId, number, payout, stake, balance: p.balance, wins });
    }
    this.phase = 'idle';
    this.later(TIMING.payoutHold, () => {
      if (this.players.size) this.openRound();
    });
  }
}
