// Bot interface: a bot is { id, name, blurb, bid(state) } where state is the visible state
// { seed, leg, seat, order:{index,size,ceiling,cost}, capacityLeft, score, opponentScore,
//   ordersLeft, ordersTotal, history } and bid() returns an integer bid or null to pass.
// A bid only counts if cost < bid <= ceiling and capacityLeft >= order.size (see engine.js).
// Every built-in bot is deterministic: same visible state in, same bid out.

import { seededRandom } from "./engine.js";

const clampBid = (want, s) => {
  const bid = Math.min(s.order.ceiling, Math.max(s.order.cost + 1, Math.round(want)));
  return bid > s.order.cost && bid <= s.order.ceiling && s.capacityLeft >= s.order.size ? bid : null;
};
const marginRoom = (s) => s.order.ceiling - s.order.cost; // points available above cost

export const sprintBot = {
  id: "sprint", name: "Sprint", color: "#ffb020",
  blurb: "Bids cost+1 to win volume; capacity is the only brake.",
  bid: (s) => clampBid(s.order.cost + 1, s),
};

export const margeBot = {
  id: "marge", name: "Marge", color: "#ff5d8f",
  blurb: "Bids for margin: keeps ~65% of the room above cost, passes on thin orders.",
  bid: (s) => (marginRoom(s) < 4 ? null : clampBid(s.order.cost + Math.max(2, marginRoom(s) * 0.65), s)),
};

export const taktikBot = {
  id: "taktik", name: "Taktik v1", color: "#2dd4bf",
  blurb: "Adapts to remaining capacity and orders left: scarce capacity bids higher.",
  bid: (s) => {
    const scarcity = s.capacityLeft / Math.max(1, s.ordersLeft); // capacity per remaining order
    const share = scarcity > 1.6 ? 0.25 : scarcity > 1.0 ? 0.45 : scarcity > 0.6 ? 0.65 : 0.85;
    if (marginRoom(s) < 2 && scarcity < 1) return null;
    return clampBid(s.order.cost + Math.max(1, marginRoom(s) * share), s);
  },
};

// The "next version" of Taktik, for the version-comparison screen: same idea, but it also
// shades its bid down when behind on score and refuses big low-margin orders early.
export const taktikV2Bot = {
  id: "taktik-v2", name: "Taktik v2", color: "#38bdf8",
  blurb: "Taktik v1 + score-aware shading and early refusal of big thin orders.",
  bid: (s) => {
    if (s.ordersLeft > 18 && s.order.size >= 4 && marginRoom(s) < 6) return null;
    const scarcity = s.capacityLeft / Math.max(1, s.ordersLeft);
    let share = scarcity > 1.6 ? 0.2 : scarcity > 1.0 ? 0.4 : scarcity > 0.6 ? 0.6 : 0.8;
    if (s.score < s.opponentScore) share -= 0.15; // behind: bid keener to catch up
    if (s.score > s.opponentScore + 15) share += 0.1; // ahead: protect margin
    return clampBid(s.order.cost + Math.max(1, marginRoom(s) * share), s);
  },
};

export const zufallFixBot = {
  id: "zufall-fix", name: "Zufall-fix", color: "#a78bfa",
  blurb: "Seeded pseudo-random bids — wild, but exactly repeatable from the duel seed.",
  bid: (s) => {
    const rand = seededRandom(s.seed * 1000 + s.leg * 100 + s.order.index * 7 + (s.seat === "A" ? 1 : 2));
    if (rand() < 0.15) return null;
    return clampBid(s.order.cost + 1 + rand() * Math.max(1, marginRoom(s)), s);
  },
};

export const valueBot = {
  id: "value", name: "Value", color: "#4ade80",
  blurb: "Only chases orders with fat margin per capacity unit; otherwise passes.",
  bid: (s) => {
    const perUnit = marginRoom(s) / s.order.size;
    if (perUnit < 1.6) return null;
    return clampBid(s.order.cost + Math.max(2, marginRoom(s) * 0.5), s);
  },
};

export const BUILTIN_BOTS = [sprintBot, margeBot, taktikBot, taktikV2Bot, zufallFixBot, valueBot];
export const botById = (id) => BUILTIN_BOTS.find((b) => b.id === id) || BUILTIN_BOTS[0];

// How to add your own bot (also shown on the developer page):
//   import { BUILTIN_BOTS } from "./bots.js";
//   BUILTIN_BOTS.push({ id: "mine", name: "Mine", color: "#fff", blurb: "…",
//     bid: (state) => state.order.cost + 2 });  // or return null to pass
