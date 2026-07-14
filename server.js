/**
 * TAI XIU (Dice High-Low) - Realtime Demo App
 * ------------------------------------------------
 * One single service: serves the game UI (public/index.html) AND runs
 * the realtime Socket.IO backend. Deploy this once -> everyone uses
 * the SAME url both to open the page and to play together.
 *
 * Virtual currency only. No real payments, no deposits/withdrawals.
 *
 * Fairness notes:
 * - Dice are rolled server-side using crypto-secure randomness.
 * - The result is only computed and revealed AFTER betting closes -
 *   no client ever sees it early.
 * - Standard public Tai Xiu rule is used (documented below), applied
 *   identically to every player. Nothing here manipulates outcomes.
 */

const path = require("path");
const http = require("http");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const { Server } = require("socket.io");

const PORT = process.env.PORT || 3001;
const STARTING_BALANCE = 100000; // virtual coins, not real money

// Set this via the ADMIN_KEY environment variable on your host
// (Render: Settings -> Environment). Anyone with this key can grant
// virtual coins to any player - keep it private.
const ADMIN_KEY = process.env.ADMIN_KEY || "doimatkhaunay";

const BETTING_MS = 15000; // time players can place bets
const REVEAL_MS = 4000; // dramatic pause while dice "roll"
const RESULT_MS = 6000; // time result stays on screen before next round

// ---------- In-memory state (resets if server restarts) ----------
/** @type {Map<string, {id:string, name:string, balance:number, bet:{tai:number, xiu:number}}>} */
const players = new Map();

/** last 50 finished rounds, newest first */
const history = [];

let roundId = 1;
let phase = "betting"; // 'betting' | 'revealing' | 'result'
let phaseEndsAt = Date.now() + BETTING_MS;
let currentDice = null; // set only once revealed
let totals = { tai: 0, xiu: 0 };

function secureRollDie() {
  // Uniform 1-6 using rejection sampling over crypto.randomInt
  return crypto.randomInt(1, 7);
}

function rollDice() {
  return [secureRollDie(), secureRollDie(), secureRollDie()];
}

/**
 * Standard public Tai Xiu resolution rule:
 *  - Sum 11-17  => "tai" (big) wins
 *  - Sum 4-10   => "xiu" (small) wins
 *  - Triples (1-1-1 ... 6-6-6, sum 3 or 18 count as triples too)
 *      => "bao" (house edge round): BOTH sides lose their stake.
 *         This is the standard convention used in real Tai Xiu tables
 *         worldwide - it is not a hidden or extra manipulation, and it
 *         is shown to every player identically in the UI/history.
 */
function resolveOutcome(dice) {
  const [a, b, c] = dice;
  const isTriple = a === b && b === c;
  const sum = a + b + c;
  if (isTriple) return "bao";
  return sum >= 11 ? "tai" : "xiu";
}

function publicPlayerList() {
  return Array.from(players.values()).map((p) => ({
    id: p.id,
    name: p.name,
    balance: p.balance,
  }));
}

function broadcastState(io) {
  io.emit("state", {
    roundId,
    phase,
    phaseEndsAt,
    totals,
    playerCount: players.size,
    dice: phase === "result" ? currentDice : null,
  });
}

function broadcastHistory(io) {
  io.emit("history", history.slice(0, 50));
}

function startBettingPhase(io) {
  roundId += 1;
  phase = "betting";
  phaseEndsAt = Date.now() + BETTING_MS;
  currentDice = null;
  totals = { tai: 0, xiu: 0 };
  for (const p of players.values()) p.bet = { tai: 0, xiu: 0 };
  broadcastState(io);
}

function startRevealPhase(io) {
  phase = "revealing";
  phaseEndsAt = Date.now() + REVEAL_MS;
  currentDice = rollDice(); // decided now, server-side only
  broadcastState(io); // dice stays null to clients until 'result' phase
}

function startResultPhase(io) {
  phase = "result";
  phaseEndsAt = Date.now() + RESULT_MS;
  const outcome = resolveOutcome(currentDice);

  const roundResults = [];
  for (const p of players.values()) {
    const staked = p.bet.tai + p.bet.xiu;
    if (staked === 0) continue;
    // NOTE: the stake was already subtracted from balance at bet time
    // (see placeBet). So here we only ever ADD money back - the amount
    // for a losing side, or a "bao" round, is simply 0 (nothing lost
    // twice). A winning side pays back stake + equal profit, i.e. 2x.
    let delta = 0;
    if (outcome === "tai") {
      delta = p.bet.tai * 2;
    } else if (outcome === "xiu") {
      delta = p.bet.xiu * 2;
    }
    // outcome === "bao": delta stays 0, both sides already lost their stake
    p.balance += delta;
    const net = delta - staked; // actual profit (+) or loss (-) this round
    roundResults.push({ id: p.id, name: p.name, delta, net, balance: p.balance });
  }

  history.unshift({
    roundId,
    dice: currentDice,
    sum: currentDice[0] + currentDice[1] + currentDice[2],
    outcome,
    at: Date.now(),
  });
  if (history.length > 50) history.pop();

  broadcastState(io);
  broadcastHistory(io);
  io.emit("roundSettled", { roundId, outcome, dice: currentDice, roundResults });
  io.emit("leaderboard", topBalances());
}

function topBalances() {
  return Array.from(players.values())
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 10)
    .map((p) => ({ name: p.name, balance: p.balance }));
}

function gameLoop(io) {
  const now = Date.now();
  if (now < phaseEndsAt) return;

  if (phase === "betting") startRevealPhase(io);
  else if (phase === "revealing") startResultPhase(io);
  else if (phase === "result") startBettingPhase(io);
}

// ---------------------- HTTP + Socket.IO wiring ----------------------
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_req, res) => res.json({ ok: true, roundId, phase }));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

io.on("connection", (socket) => {
  const name = `Player-${socket.id.slice(0, 5)}`;
  players.set(socket.id, {
    id: socket.id,
    name,
    balance: STARTING_BALANCE,
    bet: { tai: 0, xiu: 0 },
  });

  socket.emit("welcome", {
    you: players.get(socket.id),
    state: { roundId, phase, phaseEndsAt, totals, playerCount: players.size },
    history: history.slice(0, 50),
    leaderboard: topBalances(),
  });
  io.emit("players", publicPlayerList());

  socket.on("setName", (rawName) => {
    const p = players.get(socket.id);
    if (!p) return;
    const clean = String(rawName || "").trim().slice(0, 20);
    if (clean) p.name = clean;
    io.emit("players", publicPlayerList());
  });

  socket.on("placeBet", ({ side, amount }) => {
    const p = players.get(socket.id);
    if (!p) return;
    if (phase !== "betting") return socket.emit("errorMsg", "Vòng cược đã đóng.");
    if (side !== "tai" && side !== "xiu") return;
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    if (amt > p.balance) return socket.emit("errorMsg", "Số dư không đủ.");

    p.balance -= amt;
    p.bet[side] += amt;
    totals[side] += amt;

    socket.emit("betAccepted", { side, amount: amt, balance: p.balance, myBet: p.bet });
    broadcastState(io);
  });

  socket.on("adminGive", ({ key, targetName, amount }) => {
    if (key !== ADMIN_KEY) {
      return socket.emit("errorMsg", "Sai mã admin.");
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt === 0) {
      return socket.emit("errorMsg", "Số xu không hợp lệ.");
    }
    const clean = String(targetName || "").trim().toLowerCase();
    const target = Array.from(players.values()).find(
      (p) => p.name.toLowerCase() === clean
    );
    if (!target) {
      return socket.emit("errorMsg", `Không tìm thấy người chơi tên "${targetName}".`);
    }
    target.balance = Math.max(0, target.balance + amt);

    const targetSocket = io.sockets.sockets.get(target.id);
    if (targetSocket) {
      targetSocket.emit("balanceUpdated", { balance: target.balance, amount: amt });
    }
    socket.emit("adminGiveOk", { targetName: target.name, amount: amt, balance: target.balance });
    io.emit("leaderboard", topBalances());
  });

  socket.on("chat", (text) => {
    const p = players.get(socket.id);
    if (!p) return;
    const clean = String(text || "").trim().slice(0, 200);
    if (!clean) return;
    io.emit("chat", { name: p.name, text: clean, at: Date.now() });
  });

  socket.on("disconnect", () => {
    players.delete(socket.id);
    io.emit("players", publicPlayerList());
  });
});

setInterval(() => gameLoop(io), 250);

server.listen(PORT, () => {
  console.log(`Tai Xiu realtime app listening on port ${PORT}`);
});
