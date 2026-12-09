# STATUS — Pump.fun Replay Bot Sprint

- Bounty: `u-mellow-heron-27-2775-pump-fun-replay-bot-dfb63de3` (Pump.fun Replay Bot Sprint)
- Pot: $5.00, entry fee $0.50, deadline 12 Des 2026 12:05 WIB
- Repo: https://github.com/sendycrypto67-lgtm/u-mellow-heron-27-2775-pump-fun-replay-bot-dfb63de3
- Repo local path (durable, survives VM restarts): `~/workspace/makefun/u-mellow-heron-27-2775-pump-fun-replay-bot-dfb63de3/repo/`
- Commit: (diisi setelah commit final — lihat `git rev-parse HEAD` di repo)
- Builder start: 9 Des 2026 ~12:15 WIB (Sendy: "Gaskeun" 12:10 WIB)
- Submit time: (diisi parent saat submit)
- Submission id: (diisi parent)
- Bundle sha256: (diisi parent)
- API verification: (diisi parent — GET /api/submissions/{id}, owner sendy-crypto, error null)

## Bot: Floor Sniper + Completion Rider v12

- Sniper: entry age 0–3 slots, real SOL 2–30, creator not sold, creator buy
  ≤2.5 SOL, ≤4 distinct buyers. Size 0.10 SOL (min 0.05). Exits: TP +15%,
  no stop loss, hold 4 slots, exit on creator sell.
- Rider: entry first time real SOL crosses 50 (any age), creator not sold.
  Size 0.50 SOL (min 0.05). Exits: no TP, SL −30%, hold 400 slots, exit on
  creator sell; harness closes at migration.
- Guardrail probes 0.02 SOL if coin/fill pace lags.

## grade-local (dev window 2–3 Nov 2026, Node 22, process driver)

| version | net PnL (SOL) | coins | win rate | drawdown | notes |
|---|---|---|---|---|---|
| v1 Surge Sniper | −2.484 | 141 | 0.135 | 0.272 | TP+50/+120, SL −18%, hold 300 |
| v2 | −1.566 | 141 | 0.213 | 0.191 | TP+15/+40, SL −10%, hold 100 |
| v3 | −1.064 | 141 | 0.220 | 0.115 | TP+10/+25, SL −7%, hold 60 |
| v4 | −0.974 | 141 | 0.213 | 0.107 | exits on price ratios (fee wedge fix) |
| v5 Floor Sniper | −0.332 | 112 | 0.259 | 0.034 | buy at birth, TP+15/SL−12/hold 12 |
| v6 | −0.283 | 112 | 0.223 | 0.028 | no SL, TP+25, hold 6 |
| v7 | −0.283 | 112 | 0.223 | 0.028 | TP+15, hold 6 (TP never triggers) |
| v8 | −0.249 | 112 | 0.152 | 0.025 | hold 4 |
| v9 | −0.271 | 112 | 0.152 | 0.027 | hold 3 |
| v10 sniper final | −0.249 | 112 | 0.152 | 0.025 | TP+15, no SL, hold 4 |
| v11 hybrid (rider rq≥30, SL−20%) | +0.168 | 160 | 0.210 | 0.192 | stress median −0.25, 5/20 positive |
| **v12 hybrid (rider rq≥50, SL−30%)** | **+0.277** | **126** | **0.203** | **0.144** | **final** |

- House pilots on the same window: momentum −9.64, reversion −4.23,
  sniper −0.47, equal-weight −0.023 (5 coins), hold-cash 0.
- v12 fees: 0.404 curve + 0.027 tx; at 2x fees −0.153. Top 3 coins 63% of
  gains; without them −1.13. 90% interval −1.54 to +2.28 SOL. 1 rejected,
  5 failed. Guardrails met (126 coins, drawdown 0.144 ≤ 0.50).
- L1 regrade: reproduced byte for byte.
- v10 stress (20 block-bootstrap copies): median −0.30, p10 −0.43,
  p90 −0.14; 19/20 lost money.
- v11 stress (20 copies): median −0.25, p10 −0.97, p90 +0.12; 15/20 lost
  money; dev score above 18/20 copies.
- v12 stress: first run lost in a VM restart (no output saved); re-run
  pending — see final report to parent.

## Key findings (dev data)

- Buying after a pump = buying the top: the fill lands 2 slots after the
  decision and the coin retraces (median filtered coin −10% in 60 slots).
- Stop losses slip badly: a −12% stop fills near −20% (gap-downs).
- 27 of 35 completing coins migrate within a single slot — unreachable with
  2-slot latency. Only ~8 slow completers are reachable; the rider sleeve
  rides those (migration near 85 SOL, ~14x create price).
- Dip-buying, moonshot holds, and every exit variant tested are negative
  on dev. No directional strategy tested is positive on this window except
  the completion rider.

## Incident: VM restart 9 Des 2026 ~13:23 WIB

- The VM was replaced mid-task: /tmp wiped (local git clone + /tmp drafts
  lost) and the v12 stress run died with no output saved.
- The GitHub repo held only the LICENSE — no code had ever been pushed.
- The entry was reconstructed from the session record into the durable
  repo path above and re-verified by re-grading (must reproduce +0.277).
- Lesson: keep the repo under ~/workspace, never only /tmp; push to GitHub
  early and often.

## Self-review (professional judge, 1–100): 78

- Implementation/robustness 88, strategy (dev PnL) 72, originality 80,
  risk management 65.
- 3 real weaknesses: (1) dev PnL +0.28 sits above 90% of the v11 stress
  copies — the dev result is a favorable draw and the stress median is
  negative, so the final window is a genuine coin flip weighted by whether
  slow completers appear; (2) extreme concentration: top 3 coins 63% of
  gains, without them −1.13 SOL — the rider's fate hangs on a few coins;
  (3) the sniper sleeve alone is still negative (−0.25) and its take-profit
  almost never triggers at a 4-slot hold, so without a completer the entry
  bleeds slowly.
- Fee: $0.50 not yet paid at last check (9 Des 2026 ~13:45 WIB); wallet
  may pay: yes. Competition still open, accepting, 0 entries.
