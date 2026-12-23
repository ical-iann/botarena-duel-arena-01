// BotArena screens: Arena (live duel), Replay (step a finished duel from its seed),
// Leaderboard (round-robin), Version comparison, Developer page (bot interface + JSON I/O).
import { playDuel, exportDuelLogJson, importDuelLogJson } from "./engine.js";
import { BUILTIN_BOTS, botById } from "./bots.js";

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get("shot") || "arena",
  botA: params.get("a") || "taktik-v2",
  botB: params.get("b") || "marge", // seed 42 vs Taktik v2 ends 156-154: a duel worth watching
  seed: Number(params.get("seed") || 42),
  step: Number(params.get("step") || (params.get("shot") === "replay" ? 23 : 17)),
  playing: false, timer: null,
  cmpX: "taktik", cmpY: "taktik-v2",
  imported: null, importMsg: "",
};
if (!["arena", "replay", "leaderboard", "compare", "developer"].includes(state.screen)) state.screen = "arena";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const duel = () => state.imported || playDuel(state.seed, botById(state.botA), botById(state.botB));
const flatRows = (log) => [...log.leg1, ...log.leg2]; // 60 rows: leg 1, then seats swapped

function botOptions(sel) {
  return BUILTIN_BOTS.map((b) => `<option value="${b.id}" ${b.id === sel ? "selected" : ""}>${esc(b.name)}</option>`).join("");
}
function banner(log) {
  $("#banner").innerHTML =
    `<div><div class="lab">Seed</div><div class="big seed">${log.seed}</div></div>` +
    `<div><div class="lab">Duel-log hash</div><div class="big hash">${log.hash}</div></div>` +
    `<div><div class="lab">Duel</div><div style="font-size:24px;font-weight:900">${esc(botById(log.botX).name)} vs ${esc(botById(log.botY).name)}</div>` +
    `<div class="meta">same seed + same bots ⇒ identical log, every time</div></div>`;
}
function controls() {
  return `<div class="controls">
    <label>Bot A<select id="botA">${botOptions(state.botA)}</select></label>
    <label>Bot B<select id="botB">${botOptions(state.botB)}</select></label>
    <label>Seed<input id="seed" type="number" value="${state.seed}" style="width:110px"></label>
    <button class="act" id="newDuel">▶ New duel</button>
    <span class="meta">Leg 1 as seated, leg 2 seats swapped · equal bids → Seat A</span></div>`;
}
function bindControls() {
  const go = () => { state.botA = $("#botA").value; state.botB = $("#botB").value; state.seed = Number($("#seed").value || 42); state.imported = null; state.step = 0; render(); };
  $("#newDuel").onclick = go;
  $("#botA").onchange = go; $("#botB").onchange = go;
}

// Running totals for botX/botY after `step` of the 60 rows (leg-2 seats are swapped).
function totalsAt(log, step) {
  let x = 0, y = 0;
  flatRows(log).slice(0, step).forEach((r) => {
    if (r.winnerBot === log.botX) x += r.profit;
    if (r.winnerBot === log.botY) y += r.profit;
  });
  return { x, y };
}

function duelScreen(log, replay) {
  const rows = flatRows(log);
  state.step = Math.max(0, Math.min(60, state.step));
  const row = rows[Math.max(0, state.step - 1)] || rows[0];
  const shown = state.step === 0 ? null : row;
  const t = totalsAt(log, state.step);
  const seatBot = (seat) => botById(row.leg === 1 ? (seat === "A" ? log.botX : log.botY) : (seat === "A" ? log.botY : log.botX));
  const card = (seat) => {
    const bot = seatBot(seat);
    const bid = seat === "A" ? row.bidA : row.bidB;
    const cap = seat === "A" ? row.capacityA : row.capacityB;
    const verdict = seat === "A" ? row.verdictA : row.verdictB;
    const isWin = shown && row.winnerSeat === seat;
    const total = bot.id === log.botX ? t.x : t.y;
    return `<section class="card ${isWin ? "win" : shown ? "lose" : ""}">
      <div class="seat">SEAT ${seat}${seat === "A" ? " · tie priority" : ""} · LEG ${row.leg}${row.leg === 2 ? " (seats swapped)" : ""}</div>
      <h2><span class="dot" style="background:${bot.color}"></span>${esc(bot.name)}</h2>
      <div class="blurb">${esc(bot.blurb)}</div>
      <div class="bid">${shown ? (bid === null ? "PASS" : bid) : "—"} <small>${shown ? esc(verdict) : "sealed bid"}</small></div>
      <div class="meta">capacity left <b>${shown ? cap : 24} / 24</b></div>
      <div class="bar"><i style="width:${((shown ? cap : 24) / 24) * 100}%"></i></div>
      <div class="meta">running score (both legs)</div><div class="score" style="color:${bot.color}">${total}</div>
      ${isWin ? `<div class="pos">★ won this order · +${row.profit} profit</div>` : ""}
    </section>`;
  };
  const queue = rows.map((r, i) =>
    `<span class="q ${r.leg === 2 ? "leg2" : ""} ${i < state.step ? "done" : ""} ${i === state.step - 1 ? "cur" : ""}" data-step="${i + 1}" title="Leg ${r.leg} order ${r.index}">${r.index}</span>`).join("");
  const final = state.step === 60
    ? `<div class="why"><b>Final:</b> ${esc(botById(log.botX).name)} ${log.totals[log.botX]} — ${log.totals[log.botY]} ${esc(botById(log.botY).name)} · ${log.winner === "draw" ? "draw" : esc(botById(log.winner).name) + " wins the duel"}</div>` : "";
  return `${controls()}
  <div class="grid">${card("A")}
    <section class="card order">
      <div class="num">${replay ? "REPLAY" : "LIVE DUEL"} · LEG ${row.leg} / 2 · ORDER ${row.index} / 30 · step ${state.step} / 60</div>
      <div class="size">📦 × ${row.size}</div>
      <div class="pills"><span class="pill">size ${row.size} units</span><span class="pill">ceiling ${row.ceiling} pts</span><span class="pill">cost ${row.cost} pts</span></div>
      <div class="meta">valid bid: integer, above ${row.cost}, at most ${row.ceiling}, capacity ≥ ${row.size}</div>
      ${shown ? `<div class="why"><b>Why:</b> ${esc(row.reason)}${row.winnerSeat ? ` — ${esc(botById(row.winnerBot).name)} earns ${row.profit} (bid − cost) and spends ${row.size} capacity.` : ""}</div>` : `<div class="why">Press play or step forward — both sealed bids are revealed together.</div>`}
      ${final}
      <div style="display:flex;gap:8px;justify-content:center;margin-top:14px;flex-wrap:wrap">
        <button class="ghost" id="back">⏮ Back</button>
        <button class="act" id="play">${state.playing ? "⏸ Pause" : "▶ Play"}</button>
        <button class="ghost" id="fwd">Step ⏭</button>
        <button class="ghost" id="restart">↺ Restart</button>
      </div>
      <input type="range" id="scrub" min="0" max="60" value="${state.step}">
      <div class="queue">${queue}</div>
      <div class="meta" style="margin-top:8px">teal outline = leg 2, seats swapped, capacity reset to 24</div>
    </section>${card("B")}</div>`;
}
function bindDuel() {
  bindControls();
  const set = (n) => { state.step = Math.max(0, Math.min(60, n)); render(); };
  $("#back").onclick = () => set(state.step - 1);
  $("#fwd").onclick = () => set(state.step + 1);
  $("#restart").onclick = () => set(0);
  $("#scrub").oninput = (e) => set(Number(e.target.value));
  document.querySelectorAll(".q").forEach((el) => el.onclick = () => set(Number(el.dataset.step)));
  $("#play").onclick = () => {
    state.playing = !state.playing;
    clearInterval(state.timer);
    if (state.playing) state.timer = setInterval(() => {
      if (state.step >= 60) { state.playing = false; clearInterval(state.timer); }
      else state.step++;
      render();
    }, 650);
    render();
  };
}

// Round-robin: every pair, 3 seeds, each duel already plays both seat orders.
export function roundRobin(seeds = [11, 42, 99]) {
  const table = new Map(BUILTIN_BOTS.map((b) => [b.id, { bot: b, w: 0, d: 0, l: 0, pts: 0, score: 0, games: 0 }]));
  for (let i = 0; i < BUILTIN_BOTS.length; i++) for (let j = i + 1; j < BUILTIN_BOTS.length; j++) {
    for (const seed of seeds) {
      const log = playDuel(seed, BUILTIN_BOTS[i], BUILTIN_BOTS[j]);
      const a = table.get(log.botX), b = table.get(log.botY);
      a.games++; b.games++; a.score += log.totals[log.botX]; b.score += log.totals[log.botY];
      if (log.winner === "draw") { a.d++; b.d++; a.pts++; b.pts++; }
      else if (log.winner === log.botX) { a.w++; b.l++; a.pts += 3; }
      else { b.w++; a.l++; b.pts += 3; }
    }
  }
  return [...table.values()].sort((p, q) => q.pts - p.pts || q.score - p.score);
}
function leaderboardScreen() {
  const rows = roundRobin();
  return `<section class="card"><h3>🏆 Round-robin leaderboard — every pair, both seat orders, seeds 11 · 42 · 99</h3>
  <table><tr><th>#</th><th>Bot</th><th>W</th><th>D</th><th>L</th><th>League pts (3/1)</th><th>Avg score / duel</th><th>Style</th></tr>
  ${rows.map((r, i) => `<tr><td>${i + 1}</td><td><span class="dot" style="background:${r.bot.color}"></span><b>${esc(r.bot.name)}</b></td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td><b>${r.pts}</b></td><td>${(r.score / r.games).toFixed(1)}</td><td class="meta">${esc(r.bot.blurb)}</td></tr>`).join("")}
  </table><p class="meta">Each duel = 30 orders played twice with seats swapped, so seat-A tie priority can never decide a pairing by itself.</p></section>`;
}

// Version X vs version Y against the same three opponents on the same seeds.
export function compareVersions(xId, yId, opponents = ["sprint", "marge", "value"], seeds = [42, 7, 99]) {
  const runs = [], changed = [];
  let totalX = 0, totalY = 0;
  for (const oppId of opponents) for (const seed of seeds) {
    const lx = playDuel(seed, botById(xId), botById(oppId));
    const ly = playDuel(seed, botById(yId), botById(oppId));
    totalX += lx.totals[xId]; totalY += ly.totals[yId];
    runs.push({ oppId, seed, x: lx.totals[xId], y: ly.totals[yId], oppX: lx.totals[oppId], oppY: ly.totals[oppId] });
    flatRows(lx).forEach((rx, i) => {
      const ry = flatRows(ly)[i];
      const wx = rx.winnerBot === xId ? "won" : rx.winnerBot === oppId ? "lost" : "nobody";
      const wy = ry.winnerBot === yId ? "won" : ry.winnerBot === oppId ? "lost" : "nobody";
      if (wx !== wy) changed.push({ oppId, seed, leg: rx.leg, index: rx.index, size: rx.size, ceiling: rx.ceiling, wx, wy, bidX: rx.leg === 1 ? rx.bidA : rx.bidB, bidY: ry.leg === 1 ? ry.bidA : ry.bidB });
    });
  }
  return { runs, changed, totalX, totalY };
}
function compareScreen() {
  const c = compareVersions(state.cmpX, state.cmpY);
  const diff = c.totalY - c.totalX;
  return `<div class="controls">
    <label>Version X<select id="cmpX">${botOptions(state.cmpX)}</select></label>
    <label>Version Y<select id="cmpY">${botOptions(state.cmpY)}</select></label>
    <span class="meta">same 3 opponents (Sprint · Marge · Value) · same seeds 42 · 7 · 99 · identical order sequences</span></div>
  <div class="two">
    <section class="card"><h3>⇄ ${esc(botById(state.cmpX).name)} → ${esc(botById(state.cmpY).name)}</h3>
      <div class="score">${c.totalX} <span style="color:#9fb0d8">→</span> ${c.totalY}</div>
      <p class="${diff >= 0 ? "pos" : "neg"}" style="font-size:22px">${diff >= 0 ? "+" : ""}${diff} points over 9 duels · ${c.changed.length} orders changed hands</p>
      <table><tr><th>Opponent</th><th>Seed</th><th>X score</th><th>Y score</th><th>Δ</th></tr>
      ${c.runs.map((r) => `<tr><td>${esc(botById(r.oppId).name)}</td><td>${r.seed}</td><td>${r.x}–${r.oppX}</td><td>${r.y}–${r.oppY}</td><td class="${r.y - r.x >= 0 ? "pos" : "neg"}">${r.y - r.x >= 0 ? "+" : ""}${r.y - r.x}</td></tr>`).join("")}</table>
    </section>
    <section class="card"><h3>Orders where the result changed (first 14 of ${c.changed.length})</h3>
      <table><tr><th>vs</th><th>Seed</th><th>Order</th><th>X bid →</th><th>Y bid →</th></tr>
      ${c.changed.slice(0, 14).map((r) => `<tr><td>${esc(botById(r.oppId).name)}</td><td>${r.seed}</td><td>L${r.leg} #${r.index} (×${r.size}, ≤${r.ceiling})</td><td>${r.bidX ?? "pass"} ${r.wx}</td><td>${r.bidY ?? "pass"} ${r.wy}</td></tr>`).join("") || "<tr><td colspan=5>No order changed hands.</td></tr>"}
      </table><p class="meta">Because the order sequences are identical, every changed order is caused by the bot change alone — that is the point of replayable duels.</p>
    </section></div>`;
}

function developerScreen(log) {
  return `<div class="two">
  <section class="card"><h3>&lt;/&gt; Bot interface — add your own bot</h3>
<pre>// A bot is a plain object with a bid(state) function.
// state = { seed, leg, seat, ordersLeft, ordersTotal,
//   order: { index, size, ceiling, cost },
//   capacityLeft, score, opponentScore, history }
// Return an integer bid, or null to pass.
// Valid only if: cost &lt; bid &lt;= ceiling
//            and capacityLeft &gt;= order.size.
import { BUILTIN_BOTS } from "./src/bots.js";
BUILTIN_BOTS.push({
  id: "mine", name: "Mine", color: "#ffffff",
  blurb: "Bids cost+2, passes on size-5 orders.",
  bid: (s) =&gt; s.order.size === 5 ? null
             : s.order.cost + 2,
});</pre>
  <p class="meta">Built-ins: ${BUILTIN_BOTS.map((b) => `<b style="color:${b.color}">${esc(b.name)}</b>`).join(" · ")}. Bots must be deterministic — Zufall-fix seeds its randomness from the duel seed, so replays stay exact.</p></section>
  <section class="card"><h3>⇅ Duel-log JSON export / import</h3>
    <p class="meta">Export the current duel (seed ${log.seed}, hash ${log.hash}), or paste a log to import it — the hash is recomputed and checked before it opens in Replay.</p>
    <textarea id="logText">${esc(exportDuelLogJson(log))}</textarea>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
      <button class="act" id="download">⬇ Download JSON</button>
      <button class="ghost" id="importBtn">⬆ Import &amp; open replay</button>
    </div><p id="importMsg" class="meta">${esc(state.importMsg)}</p></section></div>`;
}

function render() {
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.screen === state.screen));
  const log = duel();
  banner(log);
  if (state.screen === "arena" || state.screen === "replay") { $("#app").innerHTML = duelScreen(log, state.screen === "replay"); bindDuel(); }
  else if (state.screen === "leaderboard") $("#app").innerHTML = leaderboardScreen();
  else if (state.screen === "compare") {
    $("#app").innerHTML = compareScreen();
    $("#cmpX").onchange = (e) => { state.cmpX = e.target.value; render(); };
    $("#cmpY").onchange = (e) => { state.cmpY = e.target.value; render(); };
  } else {
    $("#app").innerHTML = developerScreen(log);
    $("#download").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([exportDuelLogJson(log)], { type: "application/json" }));
      a.download = `botarena-duel-seed-${log.seed}-${log.hash}.json`; a.click(); URL.revokeObjectURL(a.href);
    };
    $("#importBtn").onclick = () => {
      try {
        const imported = importDuelLogJson($("#logText").value);
        state.imported = imported; state.seed = imported.seed; state.botA = imported.botX; state.botB = imported.botY;
        state.step = 60; state.screen = "replay"; state.importMsg = "";
      } catch (e) { state.importMsg = "Import failed: " + e.message; }
      render();
    };
  }
}
document.querySelectorAll("#tabs button").forEach((b) => b.onclick = () => { state.screen = b.dataset.screen; state.playing = false; clearInterval(state.timer); render(); });
render();
