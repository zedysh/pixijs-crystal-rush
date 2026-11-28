# Maths

Everything that decides what Crystal Rush pays. The numbers on this page are derived in [`src/engine/math.ts`](../src/engine/math.ts) from the tables in [`src/engine/rules.ts`](../src/engine/rules.ts), and [`rtp.test.ts`](../src/engine/rtp.test.ts) fails if either drifts.

> The model is illustrative. It has not been reviewed by a maths team or a test lab.

## The game

A European wheel: 37 pockets, 0 to 36, one zero.

Each round, after betting closes:

1. **Strikes.** Between 1 and 10 distinct pockets are struck. Each gets a multiplier from 50× to 500×.
2. **The number.** One pocket is drawn, uniformly, independently of the strikes.

Both draws use the server's RNG (the platform CSPRNG with rejection sampling, `engine/rng.ts`).

## Payouts

| Bet | Covers | Pays (profit : stake) |
| --- | --- | --- |
| Straight-up, number struck | 1 | multiplier : 1 (50 to 500) |
| Straight-up, not struck | 1 | 29 : 1 |
| Dozen, column | 12 | 2 : 1 |
| Red, black, odd, even, 1–18, 19–36 | 18 | 1 : 1 |

The stake is returned with every win. Strikes only ever boost straight-up bets; an outside bet pays the same whether or not the winning number was struck. Zero loses every outside bet.

A straight-up pays 29:1 instead of roulette's usual 35:1. The six units held back on every unstruck win are what pay for the multipliers.

## Strike tables

How many pockets are struck (weights per 100):

| Count | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Weight | 10 | 22 | 26 | 18 | 11 | 6 | 3 | 2 | 1 | 1 |

Average: **3.51** pockets per round, so any one pocket is struck with probability 3.51 / 37 = **9.49%**.

The multiplier on a struck pocket (weights per 1,000):

| Multiplier | 50 | 100 | 150 | 200 | 250 | 300 | 400 | 500 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Weight | 570 | 235 | 100 | 48 | 22 | 12 | 8 | 5 |

Average: **91.4×**.

## Return to player

**Outside bets.** A bet covering *k* pockets at odds *o* returns `k × (o + 1) / 37`:

- even-money: 18 × 2 / 37 = **97.30%**
- dozens and columns: 12 × 3 / 37 = **97.30%**

**Straight-up.** It wins once in 37. When it wins it returns 30× if the pocket was not struck and (multiplier + 1)× if it was:

```
RTP = [ (1 − 0.0949) × 30 + 0.0949 × (91.4 + 1) ] / 37 = 97.08%
```

| Bet | RTP | House edge |
| --- | --- | --- |
| Any outside bet | 97.30% | 2.70% |
| Straight-up | 97.08% | 2.92% |

A player's overall return sits between the two, depending on how they split their stake.

### How it is checked

- **Exactly:** `theoreticalRtp()` evaluates the formulas above from the live tables. The tests assert 36/37 for all twelve outside bets and 97.08% for a straight-up.
- **By simulation:** 250,000 seeded rounds with a chip on every number, settled by the same `settle()` the server uses. Covering every number means every round has exactly one winner, which keeps the variance low: the standard error is about 0.15 percentage points, and the test allows ±0.45 (three standard errors).
- **The wheel:** 370,000 seeded draws against a flat distribution with a chi-square test (36 degrees of freedom, 0.1% significance).

### History

Until version 0.3.0 the multiplier table was weighted towards the high end (average 119.5×), which made a straight-up return **104.3%**: the game paid out more than it took. The weights were retuned so the straight-up return sits just under the outside bets.

## Limits

| | |
| --- | --- |
| Smallest bet and step | 0.50 |
| Most on one number | 100.00 |
| Most on one outside bet | 500.00 |
| Most on the table in a round | 1,000.00 |
| Biggest possible win on one bet | 100.00 on a number struck at 500× returns 50,100.00 |

## Money

All amounts are whole cents (`engine/money.ts`). Every stake is a multiple of 50 and every payout is `stake × (whole number)`, so no calculation in the engine can produce a fraction of a cent.

## What a production version would add

A PAR sheet from a maths team, volatility and hit-frequency figures per bet type, simulation at a scale a lab would accept (billions of rounds), a published RTP per configuration, and certification of the RNG and the game by an accredited lab.
