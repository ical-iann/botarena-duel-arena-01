// BotArena duel engine: deterministic sealed-bid delivery orders, replayable from a seed.
// Rules: 30 orders (size 1-5, ceiling 8-28), 24 capacity each, cost 3/unit, a valid bid is
// an integer above cost and at or below the ceiling from a bot with enough capacity.
// Lowest valid bid wins; equal bids go to Seat A (fixed seat priority, shown in the UI).
// The winner spends the capacity and earns bid - cost. The same 30 orders are then played
// again with the seats swapped (capacity reset to 24); the higher combined score wins.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_SEAT = "A"; // fixed seat priority on equal bids

// Small deterministic PRNG (mulberry32) so a seed always yields the same order sequence.
export function seededRandom(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 delivery orders for a seed: size 1-5 capacity units, price ceiling 8-28 points.
export function ordersForSeed(seed) {
  const rand = seededRandom(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rand() * 5);
    // Ceiling must sometimes leave room above cost and sometimes not (no valid bid exists).
    const ceiling = 8 + Math.floor(rand() * 21); // 8..28
    orders.push({ index: i + 1, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

export function isValidBid(bid, order, capacityLeft) {
  return Number.isInteger(bid) && bid > order.cost && bid <= order.ceiling && capacityLeft >= order.size;
}

// Why a bid did or did not count — used verbatim on the replay screen.
export function bidVerdict(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return "passed";
  if (!Number.isInteger(bid)) return "invalid: not an integer";
  if (capacityLeft < order.size) return `invalid: only ${capacityLeft} capacity left, order needs ${order.size}`;
  if (bid <= order.cost) return `invalid: bid ${bid} is not above cost ${order.cost}`;
  if (bid > order.ceiling) return `invalid: bid ${bid} is above ceiling ${order.ceiling}`;
  return "valid";
}

// Play one leg: seatA bot and seatB bot bid on every order. Bots only see visible state:
// the order, their own capacity/score, orders left, and the public history so far.
export function playLeg(orders, seatABot, seatBBot, leg, seed) {
  const state = {
    A: { bot: seatABot, capacity: START_CAPACITY, score: 0, won: 0 },
    B: { bot: seatBBot, capacity: START_CAPACITY, score: 0, won: 0 },
  };
  const history = [];
  const rows = [];
  for (const order of orders) {
    const view = (seat) => ({
      seed, leg, seat, order: { ...order },
      capacityLeft: state[seat].capacity,
      score: state[seat].score,
      opponentScore: state[seat === "A" ? "B" : "A"].score,
      ordersLeft: ORDERS_PER_DUEL - order.index + 1,
      ordersTotal: ORDERS_PER_DUEL,
      history: history.map((h) => ({ ...h })),
    });
    const bidA = seatABot.bid(view("A"));
    const bidB = seatBBot.bid(view("B"));
    const validA = isValidBid(bidA, order, state.A.capacity);
    const validB = isValidBid(bidB, order, state.B.capacity);
    let winnerSeat = null;
    let reason;
    if (validA && validB) {
      if (bidA < bidB) { winnerSeat = "A"; reason = `lowest valid bid (${bidA} < ${bidB})`; }
      else if (bidB < bidA) { winnerSeat = "B"; reason = `lowest valid bid (${bidB} < ${bidA})`; }
      else { winnerSeat = TIE_SEAT; reason = `equal bids ${bidA} — fixed Seat ${TIE_SEAT} priority decides`; }
    } else if (validA) { winnerSeat = "A"; reason = `only valid bid (${bidVerdict(bidB, order, state.B.capacity)} from Seat B)`; }
    else if (validB) { winnerSeat = "B"; reason = `only valid bid (${bidVerdict(bidA, order, state.A.capacity)} from Seat A)`; }
    else reason = "no valid bid — order goes to nobody";
    let profit = 0;
    if (winnerSeat) {
      const w = state[winnerSeat];
      const winningBid = winnerSeat === "A" ? bidA : bidB;
      profit = winningBid - order.cost;
      w.capacity -= order.size;
      w.score += profit;
      w.won += 1;
    }
    const row = {
      leg, index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      seatABot: seatABot.id, seatBBot: seatBBot.id,
      bidA: bidA ?? null, bidB: bidB ?? null,
      verdictA: bidVerdict(bidA, order, state.A.capacity + (winnerSeat === "A" ? order.size : 0)),
      verdictB: bidVerdict(bidB, order, state.B.capacity + (winnerSeat === "B" ? order.size : 0)),
      winnerSeat, winnerBot: winnerSeat ? state[winnerSeat].bot.id : null,
      profit, reason,
      capacityA: state.A.capacity, capacityB: state.B.capacity,
      scoreA: state.A.score, scoreB: state.B.score,
    };
    rows.push(row);
    history.push({ leg, index: order.index, size: order.size, ceiling: order.ceiling, bidA: row.bidA, bidB: row.bidB, winnerSeat });
  }
  return { rows, scoreA: state.A.score, scoreB: state.B.score, wonA: state.A.won, wonB: state.B.won };
}

// A full duel: leg 1 as seated, leg 2 with the seats swapped on the identical orders.
export function playDuel(seed, botX, botY) {
  const orders = ordersForSeed(seed);
  const leg1 = playLeg(orders, botX, botY, 1, seed);
  const leg2 = playLeg(orders, botY, botX, 2, seed);
  const totalX = leg1.scoreA + leg2.scoreB;
  const totalY = leg1.scoreB + leg2.scoreA;
  const log = {
    app: "BotArena", version: 1, seed: Number(seed),
    botX: botX.id, botY: botY.id, tieSeat: TIE_SEAT,
    orders, leg1: leg1.rows, leg2: leg2.rows,
    totals: { [botX.id]: totalX, [botY.id]: totalY },
    winner: totalX > totalY ? botX.id : totalY > totalX ? botY.id : "draw",
  };
  log.hash = duelLogHash(log);
  return log;
}

// Short stable hash of the duel log (cyrb53 over the canonical JSON, hash field excluded).
export function duelLogHash(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0")).slice(0, 12);
}

// JSON export / import of a full duel log (developer page). Import re-checks the hash.
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}
export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (log.app !== "BotArena" || !Array.isArray(log.leg1) || !Array.isArray(log.leg2)) {
    throw new Error("Not a BotArena duel log (missing app/leg1/leg2).");
  }
  const expected = duelLogHash(log);
  if (log.hash !== expected) throw new Error(`Hash mismatch: log says ${log.hash}, recomputed ${expected}.`);
  return log;
}
