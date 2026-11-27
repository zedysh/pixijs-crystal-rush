// Redux Toolkit store: everything the React chrome and the Pixi scene both need to read.
// Per-frame animation state never goes through Redux; the scene owns that.
import { configureStore, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { type BetKey, type Bets, type ChipValue, LIMITS, CHIP_VALUES } from './constants';
import type { HistoryEntry, SettledBet, Strike } from './protocol';

export type Phase = 'connecting' | 'betting' | 'closed' | 'striking' | 'spinning' | 'result' | 'payout';

export interface GameState {
  phase: Phase;
  connection: 'connecting' | 'online' | 'offline';
  transport: 'websocket' | 'worker' | null;
  roundId: number;
  closesAt: number; // client clock
  bettingMs: number;
  balance: number; // server-confirmed balance
  bets: Bets;
  betStack: Array<{ key: BetKey; amount: number }>; // for undo
  lastRoundBets: Bets;
  selectedChip: ChipValue;
  strikes: Strike[];
  revealed: number; // how many strikes the scene has shown so far
  result: number | null;
  lastWin: { amount: number; stake: number; wins: SettledBet[] } | null;
  history: HistoryEntry[];
  notice: string | null;
  sound: boolean;
  quality: 'high' | 'low';
}

const readPref = <T,>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(`crystal-rush:${key}`);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
};
export const writePref = (key: string, value: unknown) => {
  try { localStorage.setItem(`crystal-rush:${key}`, JSON.stringify(value)); } catch { /* private mode */ }
};

const lowEndGuess = (): 'high' | 'low' =>
  typeof navigator !== 'undefined' && (navigator.hardwareConcurrency ?? 8) <= 4 ? 'low' : 'high';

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
  selectedChip: 5,
  strikes: [],
  revealed: 0,
  result: null,
  lastWin: null,
  history: [],
  notice: null,
  sound: readPref('sound', true),
  quality: readPref('quality', lowEndGuess()),
};

export const totalOf = (b: Bets) =>
  Math.round(Object.values(b).reduce<number>((s, v) => s + (v ?? 0), 0) * 100) / 100;

const spotMax = (key: BetKey) => (key.startsWith('n:') ? LIMITS.maxStraight : LIMITS.maxOutside);

const game = createSlice({
  name: 'game',
  initialState,
  reducers: {
    connection(s, a: PayloadAction<{ status: GameState['connection']; transport?: GameState['transport'] }>) {
      s.connection = a.payload.status;
      if (a.payload.transport) s.transport = a.payload.transport;
    },
    welcome(s, a: PayloadAction<{ balance: number; history: HistoryEntry[] }>) {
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
    placeChip(s, a: PayloadAction<{ key: BetKey; amount?: number }>) {
      if (s.phase !== 'betting') return;
      const { key } = a.payload;
      const amount = a.payload.amount ?? s.selectedChip;
      const current = s.bets[key] ?? 0;
      const room = Math.min(spotMax(key) - current, LIMITS.maxTotal - totalOf(s.bets), s.balance - totalOf(s.bets));
      if (room < LIMITS.minBet) {
        s.notice = s.balance - totalOf(s.bets) < LIMITS.minBet ? 'Not enough balance for that chip' : 'That spot is at its limit';
        return;
      }
      const add = Math.round(Math.min(amount, room) * 100) / 100;
      s.bets[key] = Math.round((current + add) * 100) / 100;
      s.betStack.push({ key, amount: add });
      s.notice = null;
    },
    undo(s) {
      if (s.phase !== 'betting') return;
      const last = s.betStack.pop();
      if (!last) return;
      const left = Math.round(((s.bets[last.key] ?? 0) - last.amount) * 100) / 100;
      if (left > 0) s.bets[last.key] = left;
      else delete s.bets[last.key];
    },
    clear(s) {
      if (s.phase !== 'betting') return;
      s.bets = {};
      s.betStack = [];
    },
    repeat(s) {
      if (s.phase !== 'betting' || totalOf(s.lastRoundBets) === 0) return;
      if (totalOf(s.lastRoundBets) > s.balance) { s.notice = 'Not enough balance to repeat'; return; }
      s.bets = { ...s.lastRoundBets };
      s.betStack = Object.entries(s.lastRoundBets).map(([key, amount]) => ({ key: key as BetKey, amount: amount! }));
    },
    double(s) {
      if (s.phase !== 'betting') return;
      const doubled: Bets = {};
      for (const [k, v] of Object.entries(s.bets) as [BetKey, number][]) doubled[k] = Math.min(v * 2, spotMax(k));
      if (totalOf(doubled) > Math.min(s.balance, LIMITS.maxTotal)) { s.notice = 'Doubling would go over your balance or the table limit'; return; }
      s.betStack.push(...Object.entries(s.bets).map(([key, amount]) => ({ key: key as BetKey, amount: amount! })));
      s.bets = doubled;
    },
    selectChip(s, a: PayloadAction<ChipValue>) {
      if (CHIP_VALUES.includes(a.payload)) s.selectedChip = a.payload;
    },
    betsRejected(s, a: PayloadAction<{ reason: string; balance: number }>) {
      s.notice = a.payload.reason;
      s.balance = a.payload.balance;
    },
    betsClosed(s, a: PayloadAction<{ balance: number; stake: number }>) {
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
    strikeRevealed(s, a: PayloadAction<number>) { s.revealed = Math.max(s.revealed, a.payload); },
    spinning(s) { s.phase = 'spinning'; s.revealed = s.strikes.length; },
    resultShown(s, a: PayloadAction<number>) {
      s.phase = 'result';
      s.result = a.payload;
    },
    settled(s, a: PayloadAction<{ balance: number; payout: number; stake: number; wins: SettledBet[]; entry: HistoryEntry }>) {
      s.phase = 'payout';
      s.balance = a.payload.balance;
      s.lastWin = { amount: a.payload.payout, stake: a.payload.stake, wins: a.payload.wins };
      if (!s.history.some((h) => h.roundId === a.payload.entry.roundId)) s.history.unshift(a.payload.entry);
      s.history = s.history.slice(0, 14);
    },
    dismissNotice(s) { s.notice = null; },
    notify(s, a: PayloadAction<string>) { s.notice = a.payload; },
    toggleSound(s) { s.sound = !s.sound; writePref('sound', s.sound); },
    setQuality(s, a: PayloadAction<'high' | 'low'>) { s.quality = a.payload; writePref('quality', s.quality); },
  },
});

export const actions = game.actions;
export const store = configureStore({ reducer: { game: game.reducer } });
export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
export const selectGame = (s: RootState) => s.game;
