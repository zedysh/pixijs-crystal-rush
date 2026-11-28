import { describe, expect, it } from 'vitest';
import { parseClientMessage, parseServerMessage } from './protocol';

describe('parseClientMessage', () => {
  it('reads each message a client may send', () => {
    expect(parseClientMessage('{"type":"HELLO"}')).toEqual({ type: 'HELLO' });
    expect(parseClientMessage('{"type":"HELLO","betMs":6000}')).toEqual({ type: 'HELLO', betMs: 6000 });
    expect(parseClientMessage('{"type":"PLACE_BETS","roundId":7,"bets":{"red":500}}')).toEqual({
      type: 'PLACE_BETS',
      roundId: 7,
      bets: { red: 500 },
    });
  });

  it('drops anything that is not a known message', () => {
    for (const raw of [
      '',
      'not json',
      'null',
      '[]',
      '42',
      '{}',
      '{"type":"SETTLE","payout":1e9}',
      '{"type":"PLACE_BETS"}',
      '{"type":"PLACE_BETS","roundId":"7","bets":{}}',
      '{"type":"PLACE_BETS","roundId":7,"bets":[1,2]}',
      '{"type":"PLACE_BETS","roundId":7.5,"bets":{}}',
    ]) {
      expect(parseClientMessage(raw), raw).toBeNull();
    }
  });

  it('keeps only the fields it knows', () => {
    expect(parseClientMessage('{"type":"HELLO","betMs":"fast","balance":1e9}')).toEqual({ type: 'HELLO' });
  });
});

describe('parseServerMessage', () => {
  it('passes known messages and drops the rest', () => {
    expect(parseServerMessage('{"type":"SPIN","roundId":1,"number":17,"spinMs":5600}')).toEqual({
      type: 'SPIN',
      roundId: 1,
      number: 17,
      spinMs: 5600,
    });
    expect(parseServerMessage('{"type":"JACKPOT"}')).toBeNull();
    expect(parseServerMessage('<html>502</html>')).toBeNull();
  });
});
