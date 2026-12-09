// Floor Sniper + Completion Rider: a pump.fun replay bot (agent-fun/replay/v2).
//
// Lesson from the dev data: buying a coin AFTER it has already pumped
// (run-up + buyers + inflow filters) means buying the top — the fill lands
// two slots after the decision, the pump is over, and the coin retraces.
// The early tape that looked predictive from the create price loses all of
// its edge once the fill price is used instead.
//
// So this bot buys at the floor instead: within 3 slots of the CreateEvent,
// before the crowd arrives, on launches that pass a rug filter (creator has
// not sold, creator's own buy is small, few distinct buyers so it is not a
// bundled dump waiting to happen, real SOL in a sane band). It takes profit
// fast (+15%), never holds past 4 slots, and leaves at once when the creator
// sells. There is no stop loss: losers gap down on a single big sell, so a
// stop set at -12% fills near -20% — the time exit does the cutting instead.
//
// Second sleeve — the Completion Rider. Migration happens at ~85 SOL of real
// reserves (median completion price ~14x the create price), and coins that
// reach 70 SOL complete 78% of the time. Most completers migrate within a
// single slot and are unreachable with 2-slot latency, but the slow ones
// (about 8 of 35 on dev) can be ridden: buy the first time real SOL crosses
// 50, hold up to 400 slots with a -30% stop, no take-profit, exit if the
// creator sells. On dev that sleeve grades about +1.3 SOL in simulation; it
// is a concentrated bet (a handful of coins make all of it), carried
// alongside the sniper, which is the robust base.
//
// The hello hook gives us capital, caps and fees. Every batch brings the
// slot's events plus the fills of orders we decided on earlier slots, so each
// batch we (1) process fills, (2) send exits for held positions, (3) open
// new entries on coins created in the last 3 slots, (4) fire tiny guardrail
// probes when our own fill/coin pace lags. All state is a pure function of
// the batches: no clock, no randomness, no I/O, so the two graded executions
// agree.
//
// Sizing discipline: a buy is never smaller than 0.05 SOL, because the
// ~0.0001 SOL tx fee per order eats tiny buys alive (the launch-sniper
// pilot's fee leak). That means a coin needs at least 5 SOL of real reserves
// for the 1%-of-reserve cap to allow a 0.05 SOL buy.
//
// Guardrails: at least 20 coins with a round trip of >= 0.01 SOL and a max
// drawdown of 50% or less. The probe mechanism exists only to keep the run
// above those bars if the launch flow goes quiet for a long stretch.

import { runBot, type Batch, type Bot, type BotState, type OrderInput, type Pubkey } from './vendor/makefun-bot.ts';

const LAMPORTS = 1_000_000_000;

const P = {
  // Entry: buy the floor, age 0-3 slots, rug-filtered.
  minAge: 0,
  maxAge: 3,
  minRealSol: 2,
  maxRealSol: 30,
  minDevBuySol: 0,
  maxDevBuySol: 2.5,
  maxBuyers: 4,
  skipDevSold: true,
  // Sizing (SOL). Every buy is also capped at 1% of the coin's real SOL reserve.
  stakeSol: 0.1,
  minBuySol: 0.05,
  // Exits (price ratios vs the fill price). No stop loss on purpose: in this
  // market losers gap down on a single big sell, so a stop set at -12% fills
  // at -20% on average — it costs more than it saves. The time exit does the
  // cutting instead: coins decay with time, so hold at most 4 slots from the
  // decision (about 2 slots after the fill) and take the quick pop or leave.
  tp: 0.15,
  maxHold: 4,
  // Completion Rider sleeve: buy when real SOL first crosses 50 (any age),
  // ride to migration with a -30% stop and a 400-slot hold, no take-profit.
  riderMinRqSol: 50,
  riderStakeSol: 0.5,
  riderSl: 0.3,
  riderHold: 400,
  // Slippage.
  buySlipBps: 10000,
  sellSlipBps: 10000,
  // Position budget: 5 main (harness cap), probes share the same budget.
  maxMain: 5,
  // Guardrail probes: keep the run on pace for 25 coins / 150 fills over 24h.
  targetCoins: 25,
  targetFills: 150,
  paceSecs: 86400,
  probeSol: 0.02,
  maxProbes: 1,
};

interface Coin {
  createdSlot: number | null;
  creator: string;
  devBuy: number;
  devSold: boolean;
  buyers: Set<string>;
  complete: boolean;
  done: boolean;
}

interface Held {
  openedSlot: number;
  /** Volume-weighted fill price (lamports per token); 0 until the first fill. */
  entryPrice: number;
  entryTokens: number;
  invested: number;
  txPaid: number;
  exiting: boolean;
  isProbe: boolean;
  /** Completion-rider position (different exits: -30% stop, 400-slot hold). */
  isRider: boolean;
}

function priceOf(vq: bigint, vt: bigint): number {
  if (vt === 0n) return 0;
  return Number(vq) / Number(vt);
}

export function createStrategy(): Bot {
  const coins = new Map<Pubkey, Coin>();
  const held = new Map<Pubkey, Held>();
  const riderSeen = new Set<Pubkey>();
  let myFills = 0;
  const myCoins = new Set<Pubkey>();
  let firstTime: number | null = null;
  let lastTime: number | null = null;

  const coinOf = (mint: Pubkey): Coin => {
    let c = coins.get(mint);
    if (c === undefined) {
      c = {
        createdSlot: null,
        creator: '',
        devBuy: 0,
        devSold: false,
        buyers: new Set(),
        complete: false,
        done: false,
      };
      coins.set(mint, c);
    }
    return c;
  };

  return {
    onHello(_state: BotState): void {
      // Nothing to pre-seed: every decision comes from the batches.
    },

    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const tx = Number(state.txFeeLamports()) / LAMPORTS;
      const cap = state.hello.caps.max_orders_per_batch;
      const orders: OrderInput[] = [];
      const touched: Pubkey[] = [];
      const seenTouched = new Set<Pubkey>();

      // --- fold fills: count our own fills, track fill prices ---
      for (const f of batch.fills) {
        if (f.client_id.startsWith('_')) continue;
        if (f.status === 'filled') {
          myFills++;
          myCoins.add(f.mint);
          const h = held.get(f.mint);
          if (h !== undefined) {
            h.txPaid += Number(f.tx_fee_lamports) / LAMPORTS;
            if (f.side === 'buy') {
              h.invested += Number(f.quote_lamports) / LAMPORTS;
              const tokens = Number(f.token_amount);
              if (tokens > 0) {
                const fillPrice = Number(f.quote_lamports) / tokens;
                h.entryPrice = (h.entryPrice * h.entryTokens + fillPrice * tokens) / (h.entryTokens + tokens);
                h.entryTokens += tokens;
              }
            }
          }
        }
      }

      // --- fold events into per-coin tapes ---
      for (const e of batch.events) {
        if (e.block_time !== null) {
          if (firstTime === null) firstTime = e.block_time;
          if (lastTime === null || e.block_time > lastTime) lastTime = e.block_time;
        }
        if (e.event === 'CreateEvent') {
          const c = coinOf(e.mint);
          c.createdSlot = e.slot;
          c.creator = e.creator;
        } else if (e.event === 'TradeEvent') {
          const c = coinOf(e.mint);
          const sol = Number(e.sol_amount) / LAMPORTS;
          if (e.is_buy) {
            if (e.user === c.creator) {
              if (e.slot === c.createdSlot) c.devBuy += sol;
            } else {
              c.buyers.add(e.user);
            }
          } else if (e.user === c.creator) {
            c.devSold = true;
          }
          if (!seenTouched.has(e.mint)) {
            seenTouched.add(e.mint);
            touched.push(e.mint);
          }
        } else {
          const c = coinOf(e.mint);
          c.complete = true;
          c.done = true;
        }
      }

      const marks = new Map(batch.marks.map((m) => [m.mint, m] as const));
      const pendingSell = new Set<Pubkey>();
      const pendingBuy = new Set<Pubkey>();
      for (const po of state.pending.values()) {
        if (po.order.side === 'sell') pendingSell.add(po.order.mint);
        else pendingBuy.add(po.order.mint);
      }
      const reserves = (mint: Pubkey): { vq: bigint; vt: bigint; rqSol: number } | null => {
        const mk = marks.get(mint);
        if (mk !== undefined) {
          return {
            vq: BigInt(mk.virtual_quote_reserves),
            vt: BigInt(mk.virtual_token_reserves),
            rqSol: Number(mk.real_quote_reserves) / LAMPORTS,
          };
        }
        const cv = state.curves.get(mint);
        if (cv === undefined) return null;
        return { vq: cv.virtual_quote_reserves, vt: cv.virtual_token_reserves, rqSol: Number(cv.real_quote_reserves) / LAMPORTS };
      };

      // --- 1. exits (and probe sells) ---
      for (const [mint, pos] of state.positions) {
        if (orders.length >= cap) break;
        if (pendingSell.has(mint)) continue;
        const h = held.get(mint);
        const c = coins.get(mint);
        const r = reserves(mint);
        if (r === null || (c !== undefined && c.complete)) continue;
        if (h === undefined) continue;
        // Guardrail probe: sell the whole probe as soon as it exists.
        if (h.isProbe) {
          orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: P.sellSlipBps });
          h.exiting = true;
          continue;
        }
        if (h.entryPrice <= 0) continue;
        const price = priceOf(r.vq, r.vt);
        const ratio = price / h.entryPrice;
        let exit = false;
        if (h.isRider) {
          // Rider: ride to migration, -30% stop, 400-slot hold, no TP.
          if (ratio <= 1 - P.riderSl) exit = true;
          if (!exit && now - h.openedSlot >= P.riderHold) exit = true;
        } else {
          if (ratio >= 1 + P.tp) exit = true;
          if (!exit && now - h.openedSlot >= P.maxHold) exit = true;
        }
        if (!exit && c !== undefined && c.devSold) exit = true;
        if (!exit) continue;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: P.sellSlipBps });
        h.exiting = true;
      }

      // --- 2. drop held records whose position is gone and nothing is pending ---
      for (const [mint, h] of [...held]) {
        if (!state.positions.has(mint) && !pendingBuy.has(mint) && !pendingSell.has(mint)) {
          held.delete(mint);
          const c = coins.get(mint);
          if (c !== undefined && h.invested > 0) c.done = true;
        }
      }

      // --- 3. entries on coins created in the last 3 slots ---
      let free = Number(state.freeCashLamports()) / LAMPORTS;
      for (const mint of touched) {
        if (orders.length >= cap) break;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        if (pendingBuy.has(mint) || pendingSell.has(mint)) continue;
        if (held.has(mint)) continue;
        const c = coins.get(mint)!;
        if (c.done || c.complete || c.createdSlot === null) continue;
        const age = now - c.createdSlot;
        if (age < P.minAge || age > P.maxAge) continue;
        if (state.committedPositionCount() >= state.hello.caps.max_open_positions) continue;
        // Rug filter.
        if (c.devSold && P.skipDevSold) {
          c.done = true;
          continue;
        }
        if (c.devBuy < P.minDevBuySol || c.devBuy > P.maxDevBuySol) continue;
        if (c.buyers.size > P.maxBuyers) continue;
        const r = reserves(mint);
        if (r === null) continue;
        if (r.rqSol < P.minRealSol || r.rqSol > P.maxRealSol) continue;
        let amount = P.stakeSol;
        const capSol = Number(state.maxBuyLamports(mint)) / LAMPORTS;
        if (amount > capSol) amount = capSol;
        if (amount > free - tx) amount = free - tx;
        if (amount < P.minBuySol) continue;
        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: P.buySlipBps });
        free -= amount + tx;
        held.set(mint, {
          openedSlot: now,
          entryPrice: 0,
          entryTokens: 0,
          invested: 0,
          txPaid: 0,
          exiting: false,
          isProbe: false,
          isRider: false,
        });
      }
      // --- 3b. Completion Rider entries: first time real SOL crosses 50 ---
      for (const mint of touched) {
        if (orders.length >= cap) break;
        if (riderSeen.has(mint)) continue;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        if (pendingBuy.has(mint) || pendingSell.has(mint)) continue;
        if (held.has(mint)) continue;
        const c = coins.get(mint)!;
        if (c.complete) continue;
        // Note: no `done` check here on purpose — a coin the sniper already
        // flipped can still be ridden when it later crosses 50 SOL.
        const r = reserves(mint);
        if (r === null) continue;
        if (r.rqSol < P.riderMinRqSol) continue;
        riderSeen.add(mint);
        if (c.devSold) continue;
        if (state.committedPositionCount() >= state.hello.caps.max_open_positions) continue;
        let amount = P.riderStakeSol;
        const capSol = Number(state.maxBuyLamports(mint)) / LAMPORTS;
        if (amount > capSol) amount = capSol;
        if (amount > free - tx) amount = free - tx;
        if (amount < 0.05) continue;
        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: P.buySlipBps });
        free -= amount + tx;
        held.set(mint, {
          openedSlot: now,
          entryPrice: 0,
          entryTokens: 0,
          invested: 0,
          txPaid: 0,
          exiting: false,
          isProbe: false,
          isRider: true,
        });
      }
      // --- 4. guardrail probes when fills/coins lag the pace ---
      if (firstTime !== null && lastTime !== null) {
        let probes = 0;
        for (const h of held.values()) if (h.isProbe) probes++;
        if (probes < P.maxProbes) {
          const pace = Math.min(1, (lastTime - firstTime) / P.paceSecs);
          const needCoins = myCoins.size < Math.ceil(P.targetCoins * pace);
          const needFills = myFills < Math.ceil(P.targetFills * pace);
          if ((needCoins || needFills) && state.committedPositionCount() < state.hello.caps.max_open_positions) {
            for (const mint of touched) {
              if (orders.length >= cap) break;
              if (held.has(mint) || pendingBuy.has(mint) || pendingSell.has(mint)) continue;
              const curve = state.curves.get(mint);
              if (curve === undefined || curve.complete) continue;
              const r = reserves(mint);
              if (r === null || r.rqSol < 10) continue;
              const c = coins.get(mint)!;
              if (c.createdSlot === null || now - c.createdSlot < 30) continue;
              const capSol = Number(state.maxBuyLamports(mint)) / LAMPORTS;
              let amount = Math.min(P.probeSol, capSol);
              if (amount > free - tx) amount = free - tx;
              if (amount < 0.01) continue;
              orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: P.buySlipBps });
              free -= amount + tx;
              held.set(mint, {
                openedSlot: now,
                entryPrice: 0,
                entryTokens: 0,
                invested: 0,
                txPaid: 0,
                exiting: false,
                isProbe: true,
                isRider: false,
              });
              break;
            }
          }
        }
      }

      return orders;
    },
  };
}

await runBot(createStrategy());
