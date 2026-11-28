# Protocol

The messages between the game client and the round server. Types and parsers are in [`src/engine/protocol.ts`](../src/engine/protocol.ts); this page is the readable version.

- **Carrier:** JSON text frames over a WebSocket. In the static demo the same server runs in a Web Worker and the same JSON goes through `postMessage`.
- **Version:** `PROTOCOL_VERSION = 1`, sent in `WELCOME`.
- **Money:** whole cents, always. `500` is 5.00.
- **Time:** epoch milliseconds on the server's clock. The client measures its offset from `serverTime` and converts.
- **Authority:** the server's `balance` is the balance. The client never computes one.

## A round

```
client                                  server
  | -- HELLO --------------------------->|
  |<----------------------- WELCOME -----|   wallet, recent results
  |<-------------------- ROUND_OPEN -----|   betting open until closesAt
  | -- PLACE_BETS (whole table) -------->|
  |<----------------- BETS_ACCEPTED -----|   or BETS_REJECTED
  | -- PLACE_BETS (replaces the last) -->|
  |<----------------- BETS_ACCEPTED -----|
  |<------------------- BETS_CLOSED -----|   stake taken from the wallet
  |<----------------------- STRIKES -----|   struck numbers and multipliers
  |<-------------------------- SPIN -----|   the winning number
  |<------------------------ SETTLE -----|   payout in the wallet
  |<-------------------- ROUND_OPEN -----|   next round
```

The round runs on the server's clock for everyone at the table. A client that says nothing still sees every round.

## Client → server

### `HELLO`
```json
{ "type": "HELLO", "betMs": 6000 }
```
Join the table. `betMs` (optional) asks for a betting window between 3,000 and 30,000 ms; the server only honours it when the table is empty. It exists for demos and tests.

### `PLACE_BETS`
```json
{ "type": "PLACE_BETS", "roundId": 4812, "bets": { "n:17": 500, "red": 2500, "d2": 100 } }
```
The player's **whole table** for this round, not a single chip. Each one replaces the last, so sending the same snapshot twice is harmless, and an undo is just a smaller snapshot. Nothing is debited until betting closes.

Bet keys: `n:0` … `n:36` for a straight-up; `red`, `black`, `odd`, `even`, `low`, `high`, `d1`–`d3` (dozens), `c1`–`c3` (columns).

The server refuses a snapshot when: the round id is not the open round, betting has closed, a key is not a bet spot, an amount is not a whole positive multiple of 50, a spot is over its limit (100.00 on a number, 500.00 outside), the table is over 1,000.00, or the wallet cannot cover it. A refused snapshot changes nothing: the last accepted one still stands.

## Server → client

### `WELCOME`
```json
{ "type": "WELCOME", "version": 1, "balance": 100000, "history": [{ "roundId": 4811, "number": 17, "mult": 100 }], "serverTime": 1795880000000 }
```
`history` is the last 14 results, newest first. `mult` is present when the winning number had been struck.

### `ROUND_OPEN`
```json
{ "type": "ROUND_OPEN", "roundId": 4812, "closesAt": 1795880012000, "serverTime": 1795880000000 }
```
Also sent straight after `WELCOME` to a player who joins while betting is open.

### `BETS_ACCEPTED` / `BETS_REJECTED`
```json
{ "type": "BETS_ACCEPTED", "roundId": 4812, "total": 3100, "balance": 100000 }
{ "type": "BETS_REJECTED", "roundId": 4812, "reason": "Maximum on that spot is 100", "balance": 100000 }
```
`reason` is written for the player and is shown as it is. (A production protocol would send a code and let the client translate; see Known gaps.)

### `BETS_CLOSED`
```json
{ "type": "BETS_CLOSED", "roundId": 4812, "stake": 3100, "balance": 96900 }
```
The stake has left the wallet. `stake` is 0 for a player with no accepted bets.

### `STRIKES`
```json
{ "type": "STRIKES", "roundId": 4812, "strikes": [{ "number": 8, "mult": 50 }, { "number": 17, "mult": 100 }] }
```
One to ten distinct numbers, smallest multiplier first (the order they are revealed in).

### `SPIN`
```json
{ "type": "SPIN", "roundId": 4812, "number": 17, "spinMs": 5600 }
```
The result. The number was drawn when betting closed; this message is sent when the wheel should start, and the client makes the ball land on it `spinMs` later.

### `SETTLE`
```json
{
  "type": "SETTLE", "roundId": 4812, "number": 17, "stake": 3100, "payout": 50500, "balance": 147400,
  "wins": [{ "key": "n:17", "stake": 500, "payout": 50500, "mult": 100 }]
}
```
`payout` and each `wins[].payout` include the returned stake. `payout` is 0 when nothing won.

## Validation

Both ends parse before they trust:

- `parseClientMessage` (server side) returns `null` for anything that is not well-formed JSON of a known shape, and copies only the fields it knows. Amounts are then checked by `validateBets`.
- `parseServerMessage` (client side) drops messages of an unknown type, so a newer server cannot crash an older client.

`protocol.test.ts` feeds both a list of malformed inputs.

## Connection loss

The WebSocket transport reconnects with exponential backoff (0.5 s doubling to 8 s) and re-sends `HELLO`. Messages the player produced while offline are queued and sent on reconnect; a `PLACE_BETS` for a round that has closed in the meantime is refused by its round id, which is the safe outcome.

## Known gaps

This is a demo protocol. A production one would add:

- **A session.** Here every connection gets a new demo wallet, so a reconnect loses the balance and any bets in the round. A real server keys the wallet to an authenticated session and, on reconnect, re-sends the round in progress with the player's locked bets.
- **Error codes** instead of English sentences, so the client can translate.
- **Currency** in `WELCOME` (code and minor-unit exponent).
- **A request id** on `PLACE_BETS`, echoed in the answer, so the client can match answers to requests when several are in flight.
