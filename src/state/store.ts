/**
 * The Redux Toolkit store: everything the React chrome and the Pixi scene both need to read.
 *
 * It holds settled facts only (phase, balance, the bets on the table, the result). Anything that
 * changes per frame (the ball, a count-up, a chip in flight) lives in the scene and never passes
 * through here, so React renders a few times a round, not sixty times a second.
 *
 * Money is whole cents throughout (see engine/money.ts).
 */
import { configureStore, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { type BetKey, type Bets, CHIP_VALUES, type ChipValue, LIMITS, spotMax } from '../engine/rules';
import type { Cents } from '../engine/money';
import type { HistoryEntry, SettledBet, Strike } from '../engine/protocol';
import { entriesOf, totalOf } from '../engine/round';

/** Where the round is. Set by the controller as it presents each server message. */
export type Phase = 'connecting' | 'betting' | 'closed' | 'striking' | 'spinning' | 'result' | 'payout';

/** The whole slice. Money is whole cents. */
export interface GameState {
  phase: Phase;
  connection: 'connecting' | 'online' | 'offline';
  transport: 'websocket' | 'worker' | null;
  roundId: number;
  /** When betting closes, on the client's clock (epoch ms). */
  closesAt: number;
  bettingMs: number;
  /** The last balance the server confirmed. */
  balance: Cents;
  bets: Bets;
  /** Every chip placed this round, in order, so undo can take them back one at a time. */
  betStack: Array<{ key: BetKey; amount: Cents }>;
  lastRoundBets: Bets;
  selectedChip: ChipValue;
  strikes: Strike[];
  /** How many strikes the scene has shown so far. */
  revealed: number;
  result: number | null;
  lastWin: { amount: Cents; stake: Cents; wins: SettledBet[] } | null;
  history: HistoryEntry[];
  notice: string | null;
  sound: boolean;
  quality: 'high' | 'low';
}

const readPref = <T>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(`crystal-rush:${key}`);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
};
/** Save a setting to `localStorage`. Failing (private mode) is fine: settings are a convenience. */
export const writePref = (key: string, value: unknown) => {
  try {
    localStorage.setItem(`crystal-rush:${key}`, JSON.stringify(value));
  } catch {
    /* private mode */
  }
};

const lowEndGuess = (): 'high' | 'low' =>
  typeof navigator !== 'undefined' && ((navigator as Partial<Navigator>).hardwareConcurrency ?? 8) <= 4 ? 'low' : 'high';

const initialState: GameState = {
  phase: 'connecting',
  connection: 'connecting',
  transport: null,
  roundId: 0,
  closesAt: 0,
  bettingMs: 12000,
  balance: 0,
  bets: {},
  betStack: [],
  lastRoundBets: {},
  selectedChip: 500,
  strikes: [],
  revealed: 0,
  result: null,
  lastWin: null,
  history: [],
  notice: null,
  sound: readPref('sound', true),
  quality: readPref('quality', lowEndGuess()),
};

export { totalOf };

const game = createSlice({
  name: 'game',
  initialState,
  reducers: {
    connection(s, a: PayloadAction<{ status: GameState['connection']; transport?: GameState['transport'] }>) {
      s.connection = a.payload.status;
      if (a.payload.transport) s.transport = a.payload.transport;
    },
    welcome(s, a: PayloadAction<{ balance: Cents; history: HistoryEntry[] }>) {
      s.balance = a.payload.balance;
      s.history = a.payload.history;
    },
    roundOpened(s, a: PayloadAction<{ roundId: number; closesAt: number; bettingMs: number }>) {
      s.phase = 'betting';
      s.roundId = a.payload.roundId;
      s.closesAt = a.payload.closesAt;
      s.bettingMs = a.payload.bettingMs;
      s.bets = {};
      s.betStack = [];
      s.strikes = [];
      s.revealed = 0;
      s.result = null;
      s.lastWin = null;
    },
    placeChip(s, a: PayloadAction<{ key: BetKey; amount?: Cents }>) {
      if (s.phase !== 'betting') return;
      const { key } = a.payload;
      const amount = a.payload.amount ?? s.selectedChip;
      const current = s.bets[key] ?? 0;
      const onTable = totalOf(s.bets);
      // The chip is trimmed to whatever still fits: the spot's limit, the table limit and the wallet.
      const room = Math.min(spotMax(key) - current, LIMITS.maxTotal - onTable, s.balance - onTable);
      if (room < LIMITS.minBet) {
        s.notice = s.balance - onTable < LIMITS.minBet ? 'Not enough balance for that chip' : 'That spot is at its limit';
        return;
      }
      const add = Math.min(amount, room - (room % LIMITS.minBet));
      s.bets[key] = current + add;
      s.betStack.push({ key, amount: add });
      s.notice = null;
    },
    undo(s) {
      if (s.phase !== 'betting') return;
      const last = s.betStack.pop();
      if (!last) return;
      const { [last.key]: stake = 0, ...others } = s.bets;
      const left = stake - last.amount;
      s.bets = left > 0 ? { ...others, [last.key]: left } : others;
    },
    clear(s) {
      if (s.phase !== 'betting') return;
      s.bets = {};
      s.betStack = [];
    },
    repeat(s) {
      if (s.phase !== 'betting' || totalOf(s.lastRoundBets) === 0) return;
      if (totalOf(s.lastRoundBets) > s.balance) {
        s.notice = 'Not enough balance to repeat';
        return;
      }
      s.bets = { ...s.lastRoundBets };
      s.betStack = entriesOf(s.lastRoundBets).map(([key, amount]) => ({ key, amount }));
    },
    double(s) {
      if (s.phase !== 'betting') return;
      const doubled: Bets = {};
      for (const [key, stake] of entriesOf(s.bets)) doubled[key] = Math.min(stake * 2, spotMax(key));
      if (totalOf(doubled) > Math.min(s.balance, LIMITS.maxTotal)) {
        s.notice = 'Doubling would go over your balance or the table limit';
        return;
      }
      // Each doubled spot goes on the undo stack as one more chip of its old size.
      s.betStack.push(
        ...entriesOf(s.bets)
          .map(([key, amount]) => ({ key, amount: (doubled[key] ?? amount) - amount }))
          .filter((e) => e.amount > 0),
      );
      s.bets = doubled;
    },
    selectChip(s, a: PayloadAction<ChipValue>) {
      if (CHIP_VALUES.includes(a.payload)) s.selectedChip = a.payload;
    },
    betsRejected(s, a: PayloadAction<{ reason: string; balance: Cents }>) {
      s.notice = a.payload.reason;
      s.balance = a.payload.balance;
    },
    betsClosed(s, a: PayloadAction<{ balance: Cents; stake: Cents }>) {
      s.phase = 'closed';
      s.balance = a.payload.balance;
      if (a.payload.stake === 0) s.bets = {};
      if (a.payload.stake > 0) s.lastRoundBets = { ...s.bets };
      s.notice = null;
    },
    strikesShown(s, a: PayloadAction<Strike[]>) {
      s.phase = 'striking';
      s.strikes = a.payload;
      s.revealed = 0;
    },
    strikeRevealed(s, a: PayloadAction<number>) {
      s.revealed = Math.max(s.revealed, a.payload);
    },
    spinning(s) {
      s.phase = 'spinning';
      s.revealed = s.strikes.length;
    },
    resultShown(s, a: PayloadAction<number>) {
      s.phase = 'result';
      s.result = a.payload;
    },
    settled(s, a: PayloadAction<{ balance: Cents; payout: Cents; stake: Cents; wins: SettledBet[]; entry: HistoryEntry }>) {
      s.phase = 'payout';
      s.balance = a.payload.balance;
      s.lastWin = { amount: a.payload.payout, stake: a.payload.stake, wins: a.payload.wins };
      if (!s.history.some((h) => h.roundId === a.payload.entry.roundId)) s.history.unshift(a.payload.entry);
      s.history = s.history.slice(0, 14);
    },
    dismissNotice(s) {
      s.notice = null;
    },
    notify(s, a: PayloadAction<string>) {
      s.notice = a.payload;
    },
    toggleSound(s) {
      s.sound = !s.sound;
      writePref('sound', s.sound);
    },
    setQuality(s, a: PayloadAction<'high' | 'low'>) {
      s.quality = a.payload;
      writePref('quality', s.quality);
    },
  },
});

/** Action creators for the game slice. */
export const actions = game.actions;
/** The slice reducer on its own, for tests. */
export const reducer = game.reducer;
/** The app's single store. */
export const store = configureStore({ reducer: { game: game.reducer } });
export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
/** Select the game slice. */
export const selectGame = (s: RootState) => s.game;
