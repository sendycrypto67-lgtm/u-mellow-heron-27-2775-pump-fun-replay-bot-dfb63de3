# Floor Sniper + Completion Rider — strategy notes

## Two sleeves, one bot

The bot runs two independent sleeves that share the 5-position harness cap
and the 10 SOL of paper capital.

### Sleeve 1 — Floor Sniper (the robust base)

Buying a coin **after** it has already pumped loses money. A run-up /
buyers / inflow filter looks predictive when measured from the create price,
but the bot fills two slots after the decision, by which time the pump is
over and the coin retraces (median filtered coin: −10% within 60 slots).
Four generations of that "Surge Sniper" idea (v1–v4, with partials,
trailing stops, stalls, fades) all graded between −2.5 and −1.0 SOL on the
dev window, and an offline simulator of the exact exit rules agreed: the
entry, not the exits, was the leak.

So the sniper buys at the floor instead: within 3 slots of the CreateEvent,
before the crowd arrives, on launches that pass a rug filter (creator has
not sold, creator's own buy is small, few distinct buyers so it is not a
bundled dump waiting to happen, real SOL in a sane band). It takes profit
fast (+15%), never holds past 4 slots, and leaves at once when the creator
sells. There is no stop loss: losers gap down on a single big sell, so a
stop set at −12% fills near −20% — the time exit does the cutting instead.
A buy is never smaller than 0.05 SOL, because the ~0.0001 SOL tx fee per
order eats tiny buys alive.

On the dev window the sniper alone grades −0.25 SOL over 112 coins
(drawdown 0.025) — slightly negative, but stable: its 20 block-bootstrap
copies range only −0.52 to +0.01 SOL (median −0.30).

### Sleeve 2 — Completion Rider (the upside)

Migration happens at ~85 SOL of real reserves (median completion price
~14x the create price), and coins that reach 70 SOL complete 78% of the
time. Most completers migrate within a single slot and are unreachable
with 2-slot latency, but the slow ones can be ridden: buy the first time
real SOL crosses 50, hold up to 400 slots with a −30% stop, no
take-profit, exit if the creator sells.

The rider is a concentrated bet: on dev, a handful of slow completers make
all of its profit. Entering at 50 SOL instead of 30 keeps nearly all the
completers while cutting the loser tickets by two thirds (28 coins reach 50
SOL vs 78 reaching 30). Inside the hybrid (mark-based fills, shared
5-position cap) the entry grades +0.28 SOL against the sniper-alone −0.25
SOL, so the rider sleeve contributes roughly +0.53 SOL by difference. Its
block-bootstrap copies are wide — that is the honest price of the upside.
The sniper sleeve exists so the entry is never a pure lottery ticket: even
if the final window holds no slow completer, the bot loses only the
sniper's small, bounded drift plus the rider's stopped-out losers.

## Entry

**Sniper:** coin age 0–3 slots from the CreateEvent, on the first batch
where it has traded (a coin with no trades has real SOL 0 and can never
pass the reserve filter). Real SOL in the pool: 2–30 SOL. Creator has not
sold, creator's own buy ≤ 2.5 SOL. At most 4 distinct non-creator buyers.
Size: 0.10 SOL, capped at 1% of the coin's real SOL reserve, never below
0.05 SOL.

**Rider:** any coin whose real SOL first crosses 50 SOL (any age), creator
not sold. Size: 0.50 SOL, capped at 1% of real SOL, never below 0.05 SOL.
A coin is considered for the rider once; a coin the sniper already flipped
can still be ridden when it later crosses 50 SOL.

## Exits (price ratios vs the volume-weighted fill price)

**Sniper:** take profit +15%, hard time limit 4 slots from the decision
(about 2 slots after the fill — coins decay with time, so take the quick
pop or leave; at this hold the take-profit rarely triggers and the time
exit does almost all the work). Immediate exit if the creator sells.

**Rider:** no take-profit, stop loss −30% of the fill price, hard time
limit 400 slots, immediate exit if the creator sells. The harness closes
the position at migration if the coin completes.

## Guardrails

- At least 20 coins with a round trip of ≥ 0.01 SOL and max drawdown
  ≤ 50%. The hybrid trades 126 coins on dev with drawdown 0.14.
- If the launch flow goes quiet, 0.02 SOL guardrail probes (bought on
  coins ≥ 30 slots old with ≥ 10 SOL real reserves, sold on the next
  batch) keep the coin/fill pace on target (25 coins / 150 fills over 24h).
- Max 5 open positions (the harness cap), shared by both sleeves.

## What the bot does not do

- No social data, no off-chain signals, no leverage, no shorts.
- No randomness, no clock, no I/O: every decision is a pure function of
  the batches, so the two graded executions agree byte for byte.
