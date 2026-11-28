/**
 * The round server: the stand-in for a remote gaming server (RGS). It owns the clock, every
 * wallet, the RNG and the payouts, and runs unchanged in two places: behind a real WebSocket
 * (server/ws-server.ts) and inside a Web Worker (worker.ts) for the static demo.
 *
 * One round, for everyone at the table:
 *   ROUND_OPEN → (PLACE_BETS …) → BETS_CLOSED → STRIKES → SPIN → SETTLE → next round
 */
import type { Cents } from './money';
import { PROTOCOL_VERSION, type ClientMessage, type HistoryEntry, type ServerMessage } from './protocol';
import { cryptoRng, type Rng } from './rng';
import { type Strike, drawNumber, drawStrikes, settle, totalOf, validateBets } from './round';
import { BETTING_WINDOW, type Bets, START_BALANCE, TIMING } from './rules';

type Send = (msg: ServerMessage) => void;

interface Player {
  send: Send;
  balance: Cents;
  /** The last accepted snapshot of this round. Becomes `locked` when betting closes. */
  pending: Bets;
  /** Bets the wallet has paid for; these are the ones that get settled. */
  locked: Bets;
}

/** Everything that makes a server deterministic in tests is injectable here. */
export interface ServerOptions {
  /** Length of the betting window in ms. */
  betMs?: number;
  /** Source of randomness. Defaults to the platform CSPRNG; tests pass a seeded one. */
  rng?: Rng;
  /** Clock, in epoch ms. Injectable so tests control time. */
  now?: () => number;
}

/** Results kept for late joiners. */
const HISTORY_KEPT = 30;
/** Results sent in WELCOME. */
const HISTORY_SENT = 14;

/** See the file header. One instance is one table. */
export class RoundServer {
  private readonly players = new Map<string, Player>();
  private readonly rng: Rng;
  private readonly now: () => number;
  private betMs: number;
  private roundId: number;
  private phase: 'idle' | 'betting' | 'closed' = 'idle';
  private closesAt = 0;
  private strikes: Strike[] = [];
  private history: HistoryEntry[] = [];
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(options: ServerOptions = {}) {
    this.rng = options.rng ?? cryptoRng;
    this.now = options.now ?? (() => Date.now());
    this.betMs = options.betMs ?? TIMING.betting;
    this.roundId = 1000 + this.rng.int(9000);
  }

  /** Seat a player with a fresh demo wallet and tell them where the round is. */
  connect(id: string, send: Send, betMs?: number): void {
    // A shorter window can only be asked for while the table is empty, so nobody's round changes under them.
    if (betMs !== undefined && betMs >= BETTING_WINDOW.min && betMs <= BETTING_WINDOW.max && this.phase === 'idle') this.betMs = betMs;
    this.players.set(id, { send, balance: START_BALANCE, pending: {}, locked: {} });
    send({
      type: 'WELCOME',
      version: PROTOCOL_VERSION,
      balance: START_BALANCE,
      history: this.history.slice(0, HISTORY_SENT),
      serverTime: this.now(),
    });
    if (this.phase === 'idle') this.openRound();
    else if (this.phase === 'betting') send({ type: 'ROUND_OPEN', roundId: this.roundId, closesAt: this.closesAt, serverTime: this.now() });
  }

  /** Remove a player. The round clock stops when the last one leaves. */
  disconnect(id: string): void {
    this.players.delete(id);
    if (this.players.size === 0) this.stop();
  }

  /** Process one message from a seated player. Unknown players are ignored. */
  handle(id: string, msg: ClientMessage): void {
    const player = this.players.get(id);
    if (!player || msg.type !== 'PLACE_BETS') return; // HELLO is handled by connect()

    const reject = (reason: string) => player.send({ type: 'BETS_REJECTED', roundId: msg.roundId, reason, balance: player.balance });
    if (msg.roundId !== this.roundId || this.phase !== 'betting' || this.now() > this.closesAt) {
      reject('Bets are closed for this round');
      return;
    }
    const error = validateBets(msg.bets);
    if (error) {
      reject(error);
      return;
    }
    const total = totalOf(msg.bets);
    if (total > player.balance) {
      reject('Not enough balance');
      return;
    }
    // The snapshot replaces the previous one. Nothing is debited until betting closes.
    player.pending = { ...msg.bets };
    player.send({ type: 'BETS_ACCEPTED', roundId: this.roundId, total, balance: player.balance });
  }

  /** Cancel every pending step. Called when the last player leaves. */
  stop(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.phase = 'idle';
  }

  private later(ms: number, step: () => void): void {
    this.timers.push(setTimeout(step, ms));
  }

  private broadcast(msg: ServerMessage): void {
    for (const player of this.players.values()) player.send(msg);
  }

  private openRound(): void {
    this.timers = [];
    this.roundId += 1;
    this.phase = 'betting';
    this.closesAt = this.now() + this.betMs;
    this.strikes = [];
    for (const player of this.players.values()) {
      player.pending = {};
      player.locked = {};
    }
    this.broadcast({ type: 'ROUND_OPEN', roundId: this.roundId, closesAt: this.closesAt, serverTime: this.now() });
    this.later(this.betMs, () => this.closeBets());
  }

  private closeBets(): void {
    this.phase = 'closed';
    const roundId = this.roundId;
    for (const player of this.players.values()) {
      player.locked = player.pending;
      const stake = totalOf(player.locked);
      player.balance -= stake;
      player.send({ type: 'BETS_CLOSED', roundId, stake, balance: player.balance });
    }

    // Both draws happen here, after the last bet is locked and before anything is shown.
    // The strikes are revealed first, then the ball; neither can be influenced by the other.
    this.strikes = drawStrikes(this.rng);
    const number = drawNumber(this.rng);

    const strikeMs = TIMING.strikeLead + this.strikes.length * TIMING.strikeEach + TIMING.strikeTail;
    const spinAt = TIMING.closedPause + strikeMs;
    this.later(TIMING.closedPause, () => this.broadcast({ type: 'STRIKES', roundId, strikes: this.strikes }));
    this.later(spinAt, () => this.broadcast({ type: 'SPIN', roundId, number, spinMs: TIMING.spin }));
    this.later(spinAt + TIMING.spin + TIMING.resultHold, () => this.settleRound(number));
  }

  private settleRound(number: number): void {
    const roundId = this.roundId;
    const entry: HistoryEntry = { roundId, number };
    const mult = this.strikes.find((s) => s.number === number)?.mult;
    if (mult !== undefined) entry.mult = mult;
    this.history.unshift(entry);
    this.history.length = Math.min(this.history.length, HISTORY_KEPT);

    for (const player of this.players.values()) {
      const stake = totalOf(player.locked);
      const { payout, wins } = settle(player.locked, number, this.strikes);
      player.balance += payout;
      player.send({ type: 'SETTLE', roundId, number, payout, stake, balance: player.balance, wins });
    }
    this.phase = 'idle';
    this.later(TIMING.payoutHold, () => {
      if (this.players.size) this.openRound();
    });
  }
}
