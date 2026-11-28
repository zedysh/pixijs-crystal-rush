import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION, type ServerMessage } from './protocol';
import { seededRng } from './rng';
import { RoundServer } from './server';
import { settle } from './round';
import { type Bets, START_BALANCE, TIMING } from './rules';

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

/** A table on a fake clock. Time only moves when a test says so. */
function table(seed = 1, betMs = BET_MS) {
  const server = new RoundServer({ rng: seededRng(seed), betMs, now: () => Date.now() });
  const seat = (id: string) => {
    const inbox: ServerMessage[] = [];
    server.connect(id, (msg) => inbox.push(msg));
    const all = <T extends ServerMessage['type']>(type: T) => inbox.filter((m): m is Of<T> => m.type === type);
    const last = <T extends ServerMessage['type']>(type: T): Of<T> => {
      const msg = all(type).at(-1);
      if (!msg) throw new Error(`no ${type} received yet`);
      return msg;
    };
    const bet = (bets: Bets, roundId = last('ROUND_OPEN').roundId) => {
      server.handle(id, { type: 'PLACE_BETS', roundId, bets });
      const answer = inbox.at(-1);
      if (!answer) throw new Error('the server did not answer');
      return answer;
    };
    return { id, inbox, all, last, bet };
  };
  return { server, seat };
}

const BET_MS = 5000;

/**
 * Run the clock from an open betting window to the SETTLE message, and return it with the strikes.
 * `elapsed` is how much of the window has already gone by.
 */
function finishRound(player: ReturnType<ReturnType<typeof table>['seat']>, elapsed = 0) {
  vi.advanceTimersByTime(BET_MS - elapsed + TIMING.closedPause);
  const strikes = player.last('STRIKES').strikes;
  vi.advanceTimersByTime(TIMING.strikeLead + strikes.length * TIMING.strikeEach + TIMING.strikeTail + TIMING.spin + TIMING.resultHold);
  return { strikes, result: player.last('SETTLE') };
}

describe('RoundServer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_800_000_000_000);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('welcomes a player with the demo wallet and opens a round', () => {
    const { seat } = table();
    const p = seat('a');
    expect(p.inbox[0]).toEqual({ type: 'WELCOME', version: PROTOCOL_VERSION, balance: START_BALANCE, history: [], serverTime: Date.now() });
    expect(p.inbox[1]).toMatchObject({ type: 'ROUND_OPEN', closesAt: Date.now() + 5000 });
  });

  it('plays a round in order: open, closed, strikes, spin, settle, open again', () => {
    const { seat } = table();
    const p = seat('a');
    p.bet({ red: 500 });
    finishRound(p);
    vi.advanceTimersByTime(TIMING.payoutHold);
    expect(p.inbox.map((m) => m.type)).toEqual([
      'WELCOME',
      'ROUND_OPEN',
      'BETS_ACCEPTED',
      'BETS_CLOSED',
      'STRIKES',
      'SPIN',
      'SETTLE',
      'ROUND_OPEN',
    ]);
    const roundIds = p.all('ROUND_OPEN').map((m) => m.roundId);
    expect(roundIds[1]).toBe(roundIds[0] + 1);
  });

  it('takes the stake only when betting closes, and pays exactly what settle() says', () => {
    const { seat } = table(3);
    const p = seat('a');
    const bets: Bets = { red: 500, 'n:17': 100, d2: 250 };
    expect(p.bet(bets)).toMatchObject({ type: 'BETS_ACCEPTED', total: 850, balance: START_BALANCE }); // nothing debited yet
    const { strikes, result } = finishRound(p);
    expect(p.last('BETS_CLOSED')).toMatchObject({ stake: 850, balance: START_BALANCE - 850 });
    const expected = settle(bets, result.number, strikes);
    expect(result).toMatchObject({
      stake: 850,
      payout: expected.payout,
      wins: expected.wins,
      balance: START_BALANCE - 850 + expected.payout,
    });
    expect(result.number).toBe(p.last('SPIN').number);
  });

  it('lets a later snapshot replace an earlier one', () => {
    const { seat } = table();
    const p = seat('a');
    p.bet({ red: 500 });
    p.bet({ black: 100 });
    vi.advanceTimersByTime(5000);
    expect(p.last('BETS_CLOSED').stake).toBe(100);
  });

  it('keeps the last accepted snapshot when a later one is refused', () => {
    const { seat } = table();
    const p = seat('a');
    p.bet({ red: 500 });
    expect(p.bet({ red: 25 })).toMatchObject({ type: 'BETS_REJECTED', balance: START_BALANCE });
    vi.advanceTimersByTime(5000);
    expect(p.last('BETS_CLOSED').stake).toBe(500);
  });

  it('refuses bets for another round, bets after closing and bets the wallet cannot cover', () => {
    const { seat } = table();
    const p = seat('a');
    expect(p.bet({ red: 500 }, 1)).toMatchObject({ type: 'BETS_REJECTED', reason: 'Bets are closed for this round' });
    expect(p.bet({ red: 50_000, black: 50_000, odd: 50 })).toMatchObject({ type: 'BETS_REJECTED' });
    vi.advanceTimersByTime(5000);
    expect(p.bet({ red: 500 })).toMatchObject({ type: 'BETS_REJECTED', reason: 'Bets are closed for this round' });
    expect(p.last('BETS_CLOSED').stake).toBe(0);
  });

  it('never lets a balance go below zero', () => {
    const { seat } = table(11);
    const p = seat('a');
    // Bet the table limit every round until the wallet cannot cover it.
    for (let round = 0; round < 200; round++) {
      const answer = p.bet({ red: 50_000, black: 50_000 });
      expect(finishRound(p).result.balance).toBeGreaterThanOrEqual(0);
      vi.advanceTimersByTime(TIMING.payoutHold);
      if (answer.type === 'BETS_REJECTED') {
        expect(answer.reason).toBe('Not enough balance');
        return;
      }
    }
    throw new Error('the wallet never ran out: red and black together lose only on zero, raise the round count');
  });

  it('gives every player at the table the same strikes and the same number, and their own wallet', () => {
    const { seat } = table(5);
    const a = seat('a');
    const b = seat('b');
    a.bet({ red: 500 });
    b.bet({ black: 500 });
    const ra = finishRound(a).result;
    const rb = b.last('SETTLE');
    expect(a.last('STRIKES')).toEqual(b.last('STRIKES'));
    expect(ra.number).toBe(rb.number);
    // Red and black cannot both win, and both lose on zero.
    expect(ra.payout > 0 && rb.payout > 0).toBe(false);
    expect(ra.balance).toBe(START_BALANCE - 500 + ra.payout);
    expect(rb.balance).toBe(START_BALANCE - 500 + rb.payout);
  });

  it('tells a player who joins mid-window when betting closes, and keeps history for late joiners', () => {
    const { seat } = table(2);
    const a = seat('a');
    vi.advanceTimersByTime(2000);
    const b = seat('b');
    expect(b.last('ROUND_OPEN').closesAt).toBe(a.last('ROUND_OPEN').closesAt);
    const done = finishRound(a, 2000).result;
    vi.advanceTimersByTime(TIMING.payoutHold);
    const c = seat('c');
    expect(c.last('WELCOME').history[0]).toMatchObject({ roundId: done.roundId, number: done.number });
  });

  it('stops the clock when the last player leaves and starts a fresh round for the next one', () => {
    const { server, seat } = table();
    const a = seat('a');
    server.disconnect('a');
    vi.advanceTimersByTime(60_000);
    expect(a.inbox.map((m) => m.type)).toEqual(['WELCOME', 'ROUND_OPEN']); // nothing after leaving
    expect(vi.getTimerCount()).toBe(0);
    const b = seat('b');
    expect(b.last('ROUND_OPEN').closesAt).toBe(Date.now() + 5000);
  });

  it('only shortens the betting window for an empty table', () => {
    const server = new RoundServer({ rng: seededRng(1), now: () => Date.now() });
    const first: ServerMessage[] = [];
    server.connect('a', (m) => first.push(m), 4000);
    expect(first[1]).toMatchObject({ type: 'ROUND_OPEN', closesAt: Date.now() + 4000 });
    const second: ServerMessage[] = [];
    server.connect('b', (m) => second.push(m), 30_000); // ignored: a round is already running
    expect(second[1]).toMatchObject({ closesAt: Date.now() + 4000 });
  });

  it('ignores messages from someone who never sat down', () => {
    const { server } = table();
    expect(() => server.handle('ghost', { type: 'PLACE_BETS', roundId: 1, bets: { red: 500 } })).not.toThrow();
  });

  it('is reproducible from a seed', () => {
    const play = () => {
      const { seat } = table(77);
      const p = seat('a');
      const { strikes, result } = finishRound(p);
      return { strikes, number: result.number };
    };
    expect(play()).toEqual(play());
  });
});
