import { describe, expect, it } from 'vitest';
import { LIMITS } from '../engine/rules';
import { type GameState, actions, reducer, totalOf } from './store';

const fresh = () => reducer(undefined, { type: '@@init' });
/** A table with betting open and a given wallet. */
const betting = (balance = 100_000): GameState =>
  reducer(reducer(fresh(), actions.welcome({ balance, history: [] })), actions.roundOpened({ roundId: 1, closesAt: 0, bettingMs: 12_000 }));
const play = (state: GameState, ...steps: Parameters<typeof reducer>[1][]) => steps.reduce(reducer, state);

describe('game store', () => {
  it('starts connecting and opens for bets when a round opens', () => {
    expect(fresh().phase).toBe('connecting');
    expect(betting()).toMatchObject({ phase: 'betting', balance: 100_000, bets: {}, roundId: 1 });
  });

  it('places the selected chip and stacks further chips on the same spot', () => {
    const s = play(
      betting(),
      actions.placeChip({ key: 'red' }),
      actions.placeChip({ key: 'red' }),
      actions.placeChip({ key: 'n:17', amount: 100 }),
    );
    expect(s.bets).toEqual({ red: 1000, 'n:17': 100 });
    expect(totalOf(s.bets)).toBe(1100);
    expect(s.betStack).toHaveLength(3);
  });

  it('only takes bets while betting is open', () => {
    const closed = reducer(betting(), actions.betsClosed({ balance: 100_000, stake: 0 }));
    expect(reducer(closed, actions.placeChip({ key: 'red' })).bets).toEqual({});
    expect(reducer(fresh(), actions.placeChip({ key: 'red' })).bets).toEqual({});
  });

  it('trims a chip to what the spot can still take, then refuses with a notice', () => {
    let s = betting();
    s = play(s, actions.selectChip(10_000), actions.placeChip({ key: 'n:17' }));
    expect(s.bets['n:17']).toBe(LIMITS.maxStraight);
    s = reducer(s, actions.placeChip({ key: 'n:17' }));
    expect(s.bets['n:17']).toBe(LIMITS.maxStraight);
    expect(s.notice).toBe('That spot is at its limit');
  });

  it('never lets the table exceed the wallet', () => {
    let s = betting(250);
    s = reducer(s, actions.placeChip({ key: 'red', amount: 500 }));
    expect(s.bets.red).toBe(250); // trimmed to the balance
    s = reducer(s, actions.placeChip({ key: 'black', amount: 50 }));
    expect(s.bets.black).toBeUndefined();
    expect(s.notice).toBe('Not enough balance for that chip');
  });

  it('trims in whole steps of the smallest bet', () => {
    const s = reducer(betting(275), actions.placeChip({ key: 'red', amount: 500 }));
    expect(s.bets.red).toBe(250);
  });

  it('undoes one chip at a time and removes an emptied spot', () => {
    let s = play(betting(), actions.placeChip({ key: 'red', amount: 500 }), actions.placeChip({ key: 'red', amount: 100 }));
    s = reducer(s, actions.undo());
    expect(s.bets).toEqual({ red: 500 });
    s = reducer(s, actions.undo());
    expect(s.bets).toEqual({});
    expect(reducer(s, actions.undo()).bets).toEqual({}); // nothing left to undo
  });

  it('clears the table', () => {
    const s = play(betting(), actions.placeChip({ key: 'red' }), actions.placeChip({ key: 'd1' }), actions.clear());
    expect(s).toMatchObject({ bets: {}, betStack: [] });
  });

  it('doubles every spot, up to its limit, and undo takes the doubling back', () => {
    let s = play(
      betting(),
      actions.placeChip({ key: 'red', amount: 500 }),
      actions.placeChip({ key: 'n:17', amount: 10_000 }),
      actions.double(),
    );
    expect(s.bets).toEqual({ red: 1000, 'n:17': LIMITS.maxStraight }); // the number was already at its limit
    s = reducer(s, actions.undo());
    expect(s.bets).toEqual({ red: 500, 'n:17': LIMITS.maxStraight });
  });

  it('refuses to double past the wallet', () => {
    const s = play(betting(800), actions.placeChip({ key: 'red', amount: 500 }), actions.double());
    expect(s.bets).toEqual({ red: 500 });
    expect(s.notice).toMatch(/Doubling/);
  });

  it('repeats the last round that had a stake', () => {
    let s = play(betting(), actions.placeChip({ key: 'red', amount: 500 }), actions.betsClosed({ balance: 99_500, stake: 500 }));
    expect(s.lastRoundBets).toEqual({ red: 500 });
    s = play(s, actions.roundOpened({ roundId: 2, closesAt: 0, bettingMs: 12_000 }), actions.repeat());
    expect(s.bets).toEqual({ red: 500 });
    s = play(s, actions.undo());
    expect(s.bets).toEqual({});
  });

  it('drops bets the server did not take when betting closes', () => {
    const s = play(betting(), actions.placeChip({ key: 'red' }), actions.betsClosed({ balance: 100_000, stake: 0 }));
    expect(s).toMatchObject({ phase: 'closed', bets: {}, lastRoundBets: {} });
  });

  it('walks the phases of a round and adopts the server balance at each step', () => {
    let s = play(betting(), actions.placeChip({ key: 'n:17', amount: 100 }), actions.betsClosed({ balance: 99_900, stake: 100 }));
    expect(s.balance).toBe(99_900);
    s = reducer(s, actions.strikesShown([{ number: 17, mult: 100 }]));
    expect(s).toMatchObject({ phase: 'striking', revealed: 0 });
    s = play(s, actions.strikeRevealed(1), actions.spinning(), actions.resultShown(17));
    expect(s).toMatchObject({ phase: 'result', result: 17, revealed: 1 });
    s = reducer(
      s,
      actions.settled({
        balance: 110_000,
        payout: 10_100,
        stake: 100,
        wins: [{ key: 'n:17', stake: 100, payout: 10_100, mult: 100 }],
        entry: { roundId: 1, number: 17, mult: 100 },
      }),
    );
    expect(s).toMatchObject({ phase: 'payout', balance: 110_000, lastWin: { amount: 10_100, stake: 100 } });
    expect(s.history[0]).toEqual({ roundId: 1, number: 17, mult: 100 });
  });

  it('keeps one history entry per round and at most fourteen', () => {
    let s = betting();
    const settleRound = (roundId: number) =>
      actions.settled({ balance: 100_000, payout: 0, stake: 0, wins: [], entry: { roundId, number: roundId % 37 } });
    for (let roundId = 1; roundId <= 20; roundId++) s = reducer(s, settleRound(roundId));
    s = reducer(s, settleRound(20)); // the same round again, e.g. after a reconnect
    expect(s.history).toHaveLength(14);
    expect(s.history[0].roundId).toBe(20);
    expect(s.history.filter((h) => h.roundId === 20)).toHaveLength(1);
  });

  it('shows a refusal from the server and takes its balance', () => {
    const s = reducer(betting(), actions.betsRejected({ reason: 'Not enough balance', balance: 42 }));
    expect(s).toMatchObject({ notice: 'Not enough balance', balance: 42 });
  });
});
