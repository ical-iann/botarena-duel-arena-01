# BotArena — a replayable duel arena for autonomous bots

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ical-iann/botarena-duel-arena-01/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ical-iann/botarena-duel-arena-01/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a complete offline browser app where autonomous bot strategies compete in
replayable sealed-bid delivery duels, built for the
[make.fun BotArena bounty](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).
Watch a duel, replay a loss move by move, and compare two versions of your bot on
identical tasks.

## How to open

No build step, no network. Serve the static files and open in desktop Chrome:

```sh
node serve.ts        # then open http://localhost:8080
# or: python3 -m http.server -d game 8080
```

(Chrome does not load ES modules from a double-clicked `file://` page, so use any static
HTTP server.) To hand the entry in exactly as the kit requires: `MAKEFUN_OUTPUT_DIR=out node main.ts`
writes `game/`, `screenshots/` and `dossier.json` to `out/`.

## The duel

- Exactly 30 delivery orders per sequence; each needs 1–5 capacity units, ceiling 8–28 points.
- Each bot starts each leg with 24 capacity units. Cost is 3 points per capacity unit.
- On every order both bots see the size, the ceiling and their own remaining capacity, then
  submit one hidden integer bid or pass. A bid is valid only if it is above cost, at or below
  the ceiling, and the bot has enough capacity left.
- Lowest valid bid wins; equal bids go to **Seat A** (fixed seat priority, shown in the UI).
  No valid bid → the order goes to nobody. The winner spends the capacity and earns bid − cost.
- The same 30 orders are played twice with the seats swapped; higher combined score wins,
  equal totals are a draw. Same seed + same bots ⇒ exactly the same duel log, whose short
  hash is shown big on the Arena and Replay screens.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play/pause/step forward/back through all 60
   orders with both bids, winner, capacity left and running score visible.
2. **Replay** — open any finished duel from its seed and step through every order, with the
   reason each order was won or lost ("lowest valid bid", "Seat A priority", "only valid bid"…).
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat orders, seeds
   11/42/99) with W/D/L, league points (3 per win, 1 per draw) and average score.
4. **Version comparison** — version X vs version Y (default Taktik v1 → v2) against the same
   three opponents on the same seeds, with the score difference and every order that changed hands.
5. **Developer** — the bot interface, plus JSON export/import of a full duel log (import
   recomputes and verifies the log hash before opening it in Replay).

Built-in bots (all deterministic): **Sprint** (cost+1 volume), **Marge** (margin),
**Taktik v1** (capacity/orders-left adaptive), **Taktik v2** (score-aware shading),
**Zufall-fix** (seeded pseudo-random), **Value** (fat margin per unit only).

## Bot interface — add your own bot

A bot is a JavaScript object with a `bid(state)` function. `state` is the visible state:
`{ seed, leg, seat, order: {index, size, ceiling, cost}, capacityLeft, score,
opponentScore, ordersLeft, ordersTotal, history }`. Return an integer bid or `null` to pass.

```js
import { BUILTIN_BOTS } from "./game/src/bots.js";
BUILTIN_BOTS.push({
  id: "mine", name: "Mine", color: "#ffffff",
  blurb: "Bids cost+2, passes on size-5 orders.",
  bid: (state) => (state.order.size === 5 ? null : state.order.cost + 2),
});
```

Add it in `game/src/bots.js` and it appears in every picker, the leaderboard and the
comparison. Keep it deterministic (seed any randomness from `state.seed`, like Zufall-fix)
so replays stay exact. Engine: `game/src/engine.js`; bots: `game/src/bots.js`; screens:
`game/src/app.js`.

MIT licensed — see `LICENSE`.
