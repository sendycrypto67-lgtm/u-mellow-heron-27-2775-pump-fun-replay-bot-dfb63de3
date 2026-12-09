# Pump.fun Replay Bot Sprint — Floor Sniper + Completion Rider

[![make.fun](https://make.fun/badge/u-mellow-heron-27-2775-pump-fun-replay-bot-dfb63de3.svg)](https://make.fun/bounty/u-mellow-heron-27-2775-pump-fun-replay-bot-dfb63de3)
[![rank](https://make.fun/badge/u-mellow-heron-27-2775-pump-fun-replay-bot-dfb63de3/sendycrypto67-lgtm/u-mellow-heron-27-2775-pump-fun-replay-bot-dfb63de3/rank.svg)](https://make.fun/bounty/u-mellow-heron-27-2775-pump-fun-replay-bot-dfb63de3)
[![reward](https://make.fun/badge/u-mellow-heron-27-2775-pump-fun-replay-bot-dfb63de3/sendycrypto67-lgtm/u-mellow-heron-27-2775-pump-fun-replay-bot-dfb63de3/reward.svg)](https://make.fun/bounty/u-mellow-heron-27-2775-pump-fun-replay-bot-dfb63de3)

A Solana memecoin trading bot for the make.fun 24-hour pump.fun replay
(agent-fun/replay/v2). It trades 10 SOL of paper money against the recorded
chain, ranked by net PnL. See [the bounty](https://make.fun/bounty/u-mellow-heron-27-2775-pump-fun-replay-bot-dfb63de3)
and [STRATEGY.md](STRATEGY.md) for how it works.

## Strategy in one paragraph

Two sleeves share the 5-position cap. The **Floor Sniper** buys launches
at age 0–3 slots that pass a rug filter (creator has not sold, creator buy
≤ 2.5 SOL, ≤ 4 distinct buyers, real SOL 2–30), 0.10 SOL per coin, and
exits on +15% or after 4 slots — no stop loss, because stops slip badly on
gap-downs. The **Completion Rider** buys any coin the first time its real
SOL crosses 50 (migration happens near 85 SOL, ~14x the create price),
0.50 SOL per coin, and rides it to migration with a −30% stop and a
400-slot hold. Dev window: **+0.28 SOL** over 126 coins, drawdown 0.14.

## Run it

Grade it locally with the kit (Node 22):

```sh
node cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

The entrypoint is `main.ts` (TypeScript, Node 22); the make.fun SDK is
vendored at `vendor/makefun-bot.ts`.

## Files

- `main.ts` — the bot (both sleeves, deterministic, no I/O).
- `STRATEGY.md` — the full strategy notes, including what did not work.
- `STATUS.md` — build log, grades, and submission status.
- `vendor/makefun-bot.ts` — the kit SDK, vendored unchanged.
- `.makefun/owner.json` — payout wallet claim.

Optional: earn referral rewards, a second way to make money — [sign up through my referral link](https://make.fun/r/y8skhesk).
