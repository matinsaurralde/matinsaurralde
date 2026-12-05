// Pure, server-authoritative game logic. Every mutation goes through
// applyAction() or tick() while the store holds a per-room lock.
import { randomBytes, randomInt } from "crypto";
import {
  DILEMAS,
  MISIONES,
  MISIONES_BY_ID,
  POINTS,
  QUIZ,
  QUIZ_BY_ID,
  TRIBUNAL,
  fill,
} from "./content";
import {
  Action,
  GameError,
  GameKey,
  Phase,
  Player,
  Presence,
  RoomState,
  Settings,
  Stats,
  SyncGame,
  Verdict,
} from "./types";

export const MAX_PLAYERS = 24;
export const ONLINE_MS = Number(process.env.MJ_ONLINE_MS || 35_000); // considered "connected"
export const HOST_TIMEOUT_MS = Number(process.env.MJ_HOST_TIMEOUT_MS || 60_000); // host considered gone
export const CLAIM_AUTO_OK_MS = 15 * 60_000;
export const MISSION_WEIGHT = 0.5; // missions count 50% in the global ranking
export const ACTIVE_MISSIONS = 3;
export const REROLLS = 3;
export const REVEAL_GRACE_MS = 1500;

export const GAME_LABEL: Record<GameKey, string> = {
  tribunal: "El Tribunal de Amigos",
  dilema: "Elegí tu Desgracia",
  quiz: "El Último Día de Libertad",
  prontuario: "El Prontuario",
  misiones: "Misiones Secretas",
};

export const rid = (bytes = 12) => randomBytes(bytes).toString("base64url");

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newRoomCode(): string {
  let s = "";
  for (let i = 0; i < 4; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

export function cleanName(name: unknown): string {
  if (typeof name !== "string") throw new GameError("Poné un nombre");
  const n = name.replace(/\s+/g, " ").trim().slice(0, 20);
  if (!n) throw new GameError("Poné un nombre");
  return n;
}
const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

function emptyStats(): Stats {
  return {
    votesReceived: 0,
    timesAccused: 0,
    minority: 0,
    inocenteVotes: 0,
    quizCorrect: 0,
    missionsDone: 0,
    chamuyoDone: 0,
    fooled: 0,
    detective: 0,
    participation: 0,
  };
}
const emptyScores = (): Record<GameKey, number> => ({
  tribunal: 0,
  dilema: 0,
  quiz: 0,
  prontuario: 0,
  misiones: 0,
});

export function sanitizeSettings(input: Partial<Settings>, base?: Settings): Settings {
  const b: Settings = base ?? {
    partyName: "La despedida",
    groomName: "",
    brideName: "Cruz",
    intensity: 2,
    roundSeconds: 45,
    rounds: 4,
    missionsEnabled: true,
  };
  const str = (v: unknown, d: string, max: number) =>
    typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : d;
  const num = (v: unknown, d: number, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d;
  return {
    partyName: str(input.partyName, b.partyName, 40),
    groomName: str(input.groomName, b.groomName, 20),
    brideName: str(input.brideName, b.brideName, 20),
    intensity: ([1, 2, 3].includes(input.intensity as number) ? input.intensity : b.intensity) as 1 | 2 | 3,
    roundSeconds: num(input.roundSeconds, b.roundSeconds, 15, 300),
    rounds: num(input.rounds, b.rounds, 1, 30),
    missionsEnabled: typeof input.missionsEnabled === "boolean" ? input.missionsEnabled : b.missionsEnabled,
  };
}

export function createRoom(code: string, settings: Settings, now: number): RoomState {
  return {
    code,
    version: 1,
    createdAt: now,
    settings,
    players: {},
    order: [],
    hostId: "",
    mode: "libre",
    playlist: [],
    playlistIdx: 0,
    phase: { kind: "lobby" },
    paused: null,
    scores: {},
    stats: {},
    used: { tribunal: [], dilema: [], quiz: [], prontuario: [], misiones: [] },
    missions: { byPlayer: {}, claims: [], everAssigned: [] },
    confessions: {},
    revealedConfessions: [],
    feed: [],
  };
}

export const activePlayers = (s: RoomState) => s.order.map((id) => s.players[id]).filter((p) => p && !p.kicked);
export const groomOf = (s: RoomState) => activePlayers(s).find((p) => p.isGroom);

/** Adds a player. Returns the player id. Token hash is computed by the caller. */
export function addPlayer(
  s: RoomState,
  opts: { name: string; tokenHash: string; wantsGroom?: boolean; reclaim?: boolean },
  presence: Presence,
  now: number,
): { playerId: string; reclaimed: boolean } {
  const name = cleanName(opts.name);
  if ((s.kickedNames ?? []).includes(norm(name))) throw new GameError("El anfitrión te sacó de la sala. Hablalo con él.", 403);
  const existing = activePlayers(s).find((p) => norm(p.name) === norm(name));
  if (existing) {
    const last = presence[existing.id] ?? 0;
    if (now - last < ONLINE_MS) throw new GameError("Ese nombre ya está jugando. Elegí otro (o un apodo).", 409);
    // Only hand over the identity when the person explicitly says it's them.
    if (!opts.reclaim) throw new GameError("RECLAIM", 409);
    // Same person on a new phone / cleared browser: hand over the identity.
    existing.tokenHash = opts.tokenHash;
    return { playerId: existing.id, reclaimed: true };
  }
  if (activePlayers(s).length >= MAX_PLAYERS) throw new GameError("La sala está llena", 409);
  const id = rid(9);
  const isGroom =
    !groomOf(s) &&
    (Boolean(opts.wantsGroom) || (s.settings.groomName !== "" && norm(name) === norm(s.settings.groomName)));
  const player: Player = { id, name, tokenHash: opts.tokenHash, isGroom, joinedAt: now, color: s.order.length % 12 };
  s.players[id] = player;
  s.order.push(id);
  s.scores[id] = emptyScores();
  s.stats[id] = emptyStats();
  if (!s.hostId) s.hostId = id;
  if (s.settings.missionsEnabled && s.phase.kind !== "lobby") refillMissions(s, id, now);
  pushFeed(s, now, `${name} se sumó a la junta`);
  return { playerId: id, reclaimed: false };
}

function pushFeed(s: RoomState, now: number, text: string) {
  s.feed.push({ at: now, text });
  if (s.feed.length > 60) s.feed.splice(0, s.feed.length - 60);
}

// ---------------------------------------------------------------- content picks
function pick<T extends { id: string; level: number }>(
  s: RoomState,
  game: SyncGame,
  pool: T[],
  filter: (x: T) => boolean = () => true,
): T {
  const allowed = pool.filter((x) => x.level <= s.settings.intensity && filter(x));
  const source = allowed.length ? allowed : pool;
  let fresh = source.filter((x) => !s.used[game].includes(x.id));
  if (!fresh.length) {
    s.used[game] = s.used[game].filter((id) => !source.some((x) => x.id === id));
    fresh = source;
  }
  const item = fresh[randomInt(fresh.length)];
  s.used[game].push(item.id);
  return item;
}

function nextQuizQuestion(s: RoomState) {
  // Chronological campaign: walk chapters in order, skipping used questions.
  const allowed = QUIZ.questions.filter((q) => q.level <= s.settings.intensity);
  let q = allowed.find((x) => !s.used.quiz.includes(x.id));
  if (!q) {
    s.used.quiz = [];
    q = allowed[0];
  }
  s.used.quiz.push(q.id);
  return q;
}

// ---------------------------------------------------------------- phases
const deadlineFrom = (s: RoomState, now: number, secs = s.settings.roundSeconds) => now + secs * 1000;

function startRound(s: RoomState, game: SyncGame, round: number, total: number, now: number) {
  switch (game) {
    case "tribunal":
      s.phase = {
        kind: "tribunal",
        round,
        total,
        step: "vote",
        qid: pick(s, "tribunal", TRIBUNAL).id,
        deadline: deadlineFrom(s, now),
        votes: {},
        accused: [],
        counts: {},
        verdictVotes: {},
      };
      break;
    case "dilema":
      s.phase = {
        kind: "dilema",
        round,
        total,
        step: "vote",
        qid: pick(s, "dilema", DILEMAS).id,
        deadline: deadlineFrom(s, now),
        votes: {},
      };
      break;
    case "quiz":
      s.phase = {
        kind: "quiz",
        round,
        total,
        step: "answer",
        qid: nextQuizQuestion(s).id,
        deadline: deadlineFrom(s, now, Math.max(s.settings.roundSeconds, 45)),
        groomAnswer: null,
        answers: {},
        correct: [],
      };
      break;
    case "prontuario":
      s.phase = { kind: "prontuario", step: "write", deck: [], idx: 0, deadline: null, guesses: {} };
      break;
  }
}

function startGame(s: RoomState, game: SyncGame, rounds: number, now: number) {
  if ((game === "quiz" || game === "dilema") && !groomOf(s))
    throw new GameError("Primero marcá quién es el novio (en Jugadores)");
  startRound(s, game, 1, rounds, now);
  pushFeed(s, now, `Arrancó ${GAME_LABEL[game]}`);
}

function buildDespedidaPlaylist(rounds: number): { game: SyncGame; rounds: number }[] {
  const r = Math.max(2, Math.min(rounds, 6));
  return [
    { game: "tribunal", rounds: r },
    { game: "quiz", rounds: r },
    { game: "dilema", rounds: r },
    { game: "tribunal", rounds: r },
    { game: "prontuario", rounds: 0 },
    { game: "quiz", rounds: r },
    { game: "dilema", rounds: r },
    { game: "tribunal", rounds: r },
    { game: "quiz", rounds: r },
  ];
}

/** Called when the current game block finished its rounds. */
function finishBlock(s: RoomState, now: number) {
  flushTribunal(s);
  if (s.mode === "despedida") {
    s.playlistIdx++;
    while (s.playlistIdx < s.playlist.length) {
      const step = s.playlist[s.playlistIdx];
      try {
        startGame(s, step.game, step.rounds, now);
        return;
      } catch {
        s.playlistIdx++; // e.g. no groom -> skip quiz blocks
      }
    }
    s.phase = { kind: "end" };
    pushFeed(s, now, "Se terminó la despedida");
    return;
  }
  s.phase = { kind: "menu" };
}

function advanceRound(s: RoomState, now: number) {
  const p = s.phase;
  if (p.kind === "tribunal" || p.kind === "dilema" || p.kind === "quiz") {
    if (p.round >= p.total) finishBlock(s, now);
    else startRound(s, p.kind, p.round + 1, p.total, now);
  }
}

function connected(s: RoomState, presence: Presence, now: number) {
  return activePlayers(s).filter((p) => now - (presence[p.id] ?? 0) < ONLINE_MS);
}

export function phaseKey(s: RoomState): string {
  const p = s.phase as Record<string, unknown>;
  return [p.kind, p.round ?? "", p.idx ?? "", p.qid ?? "", p.step ?? ""].join(":");
}

function flushTribunal(s: RoomState) {
  for (const [pid, pts] of Object.entries(s.pendingTribunal ?? {})) if (s.players[pid]) add(s, pid, "tribunal", pts);
  s.pendingTribunal = {};
}

// ---------------------------------------------------------------- reveals / scoring
function add(s: RoomState, pid: string, game: GameKey, pts: number) {
  if (!s.scores[pid]) s.scores[pid] = emptyScores();
  s.scores[pid][game] += pts;
}
const stat = (s: RoomState, pid: string) => (s.stats[pid] ??= emptyStats());

function revealTribunal(s: RoomState, now: number) {
  const p = s.phase;
  if (p.kind !== "tribunal" || p.step !== "vote") return;
  const counts: Record<string, number> = {};
  for (const [voter, target] of Object.entries(p.votes)) {
    if (!s.players[target] || s.players[target].kicked || !s.players[voter] || s.players[voter].kicked) continue;
    counts[target] = (counts[target] ?? 0) + 1;
    stat(s, voter).participation++;
  }
  const max = Math.max(0, ...Object.values(counts));
  const accused = max > 0 ? Object.keys(counts).filter((k) => counts[k] === max) : [];
  for (const [t, c] of Object.entries(counts)) stat(s, t).votesReceived += c;
  for (const a of accused) stat(s, a).timesAccused++;
  // Voting with the tribunal (for the accused) earns points.
  s.pendingTribunal ??= {};
  for (const [voter, target] of Object.entries(p.votes))
    if (accused.includes(target)) s.pendingTribunal[voter] = (s.pendingTribunal[voter] ?? 0) + 100;
  p.counts = counts;
  p.accused = accused;
  p.step = "reveal";
  p.deadline = null;
  if (accused.length) pushFeed(s, now, `El tribunal acusó a ${accused.map((a) => s.players[a]?.name).join(" y ")}`);
}

function revealVerdict(s: RoomState) {
  const p = s.phase;
  if (p.kind !== "tribunal" || p.step !== "verdict") return;
  const vc: Record<Verdict, number> = { culpable: 0, inocente: 0, abogado: 0 };
  for (const [voter, v] of Object.entries(p.verdictVotes)) {
    vc[v]++;
    stat(s, voter).participation++;
    if (v === "inocente") stat(s, voter).inocenteVotes++;
  }
  const order: Verdict[] = ["culpable", "abogado", "inocente"];
  const max = Math.max(...order.map((v) => vc[v]));
  const verdict = max === 0 ? "abogado" : order.find((v) => vc[v] === max)!;
  for (const [voter, v] of Object.entries(p.verdictVotes)) if (v !== verdict) stat(s, voter).minority++;
  // A good defense pays off.
  if (verdict === "inocente") for (const a of p.accused) add(s, a, "tribunal", 150);
  p.verdictCounts = vc;
  p.verdict = verdict;
  p.step = "verdictReveal";
  p.deadline = null;
}

function revealDilema(s: RoomState) {
  const p = s.phase;
  if (p.kind !== "dilema" || p.step !== "vote") return;
  const g = groomOf(s);
  const groomChoice = g ? p.votes[g.id] : undefined;
  const ca = Object.values(p.votes).filter((v) => v === "a").length;
  const cb = Object.values(p.votes).filter((v) => v === "b").length;
  for (const [voter, v] of Object.entries(p.votes)) {
    stat(s, voter).participation++;
    if (ca !== cb && (v === "a" ? ca < cb : cb < ca)) stat(s, voter).minority++;
    if (groomChoice && g && voter !== g.id && v === groomChoice) add(s, voter, "dilema", 100);
  }
  p.step = "reveal";
  p.deadline = null;
}

function revealQuiz(s: RoomState) {
  const p = s.phase;
  if (p.kind !== "quiz" || p.step !== "answer" || p.groomAnswer === null) return;
  const q = QUIZ_BY_ID.get(p.qid);
  // Multiple choice: pre-mark exact matches; the groom can still adjust.
  if (q?.type === "choice") {
    p.correct = Object.entries(p.answers)
      .filter(([, a]) => norm(a) === norm(p.groomAnswer!))
      .map(([pid]) => pid);
  } else {
    p.correct = Object.entries(p.answers)
      .filter(([, a]) => norm(a) === norm(p.groomAnswer!))
      .map(([pid]) => pid);
  }
  for (const pid of Object.keys(p.answers)) stat(s, pid).participation++;
  p.step = "reveal";
  p.deadline = null;
}

function scoreQuiz(s: RoomState, now: number) {
  const p = s.phase;
  if (p.kind !== "quiz" || p.step !== "reveal") return;
  for (const pid of p.correct) {
    if (!p.answers[pid]) continue;
    add(s, pid, "quiz", 200);
    stat(s, pid).quizCorrect++;
  }
  p.step = "scored";
  if (p.correct.length) pushFeed(s, now, `${p.correct.length} acertaron sobre ${s.settings.groomName || "el novio"}`);
}

function revealProntuario(s: RoomState) {
  const p = s.phase;
  if (p.kind !== "prontuario" || p.step !== "guess") return;
  const conf = s.confessions[p.deck[p.idx]];
  if (!conf) return;
  let fooled = 0;
  for (const [guesser, target] of Object.entries(p.guesses)) {
    if (guesser === conf.authorId) continue; // decoy vote from the author
    stat(s, guesser).participation++;
    if (target === conf.authorId) {
      add(s, guesser, "prontuario", 150);
      stat(s, guesser).detective++;
    } else fooled++;
  }
  add(s, conf.authorId, "prontuario", Math.min(fooled, 6) * 50);
  stat(s, conf.authorId).fooled += fooled;
  if (!s.revealedConfessions.includes(conf.id)) s.revealedConfessions.push(conf.id);
  p.step = "reveal";
  p.deadline = null;
}

function buildDeck(s: RoomState, max: number): string[] {
  // Round-robin across authors so nobody dominates, then shuffle the whole deck.
  const byAuthor = new Map<string, string[]>();
  for (const c of shuffle(Object.values(s.confessions))) {
    if (s.revealedConfessions.includes(c.id) || !s.players[c.authorId] || s.players[c.authorId].kicked) continue;
    byAuthor.set(c.authorId, [...(byAuthor.get(c.authorId) ?? []), c.id]);
  }
  const picked: string[] = [];
  let progress = true;
  while (picked.length < max && progress) {
    progress = false;
    for (const ids of byAuthor.values()) {
      const id = ids.shift();
      if (id && picked.length < max) {
        picked.push(id);
        progress = true;
      }
    }
  }
  return shuffle(picked);
}

// ---------------------------------------------------------------- missions
function missionPool(s: RoomState, pid: string) {
  const isGroom = Boolean(s.players[pid]?.isGroom);
  return MISIONES.filter((m) => m.groom === isGroom && m.level <= s.settings.intensity);
}

function drawMission(s: RoomState, pid: string, now: number) {
  const mine = s.missions.byPlayer[pid];
  const pool = missionPool(s, pid);
  const activeEverywhere = new Set(
    Object.values(s.missions.byPlayer).flatMap((b) => b.active.map((a) => a.mid)),
  );
  const notMine = (m: { id: string }) => !mine.done.includes(m.id) && !mine.active.some((a) => a.mid === m.id);
  // Prefer: never assigned to anyone > not active for anyone > anything not mine
  let candidates = pool.filter((m) => notMine(m) && !s.missions.everAssigned.includes(m.id));
  if (!candidates.length) candidates = pool.filter((m) => notMine(m) && !activeEverywhere.has(m.id));
  if (!candidates.length) candidates = pool.filter(notMine);
  if (!candidates.length) return null;
  // Keep a playable mix: weight easier missions higher, cap legendaries per hand.
  const legendaryInHand = mine.active.filter((a) => MISIONES_BY_ID.get(a.mid)?.difficulty === "legendaria").length;
  const weights: Record<string, number> = { facil: 4, intermedia: 4, dificil: 2.5, legendaria: legendaryInHand ? 0 : 1 };
  const weighted = candidates.flatMap((m) => Array(Math.max(0, Math.round(weights[m.difficulty] * 2))).fill(m));
  const list = weighted.length ? weighted : candidates;
  const m = list[randomInt(list.length)];
  if (!s.missions.everAssigned.includes(m.id)) s.missions.everAssigned.push(m.id);
  return { iid: rid(9), mid: m.id, assignedAt: now };
}

export function refillMissions(s: RoomState, pid: string, now: number) {
  const b = (s.missions.byPlayer[pid] ??= { active: [], rerollsLeft: REROLLS, done: [] });
  while (b.active.length < ACTIVE_MISSIONS) {
    const m = drawMission(s, pid, now);
    if (!m) break;
    b.active.push(m);
  }
}

function approveClaim(s: RoomState, claimId: string, reviewerId: string | undefined, now: number) {
  const c = s.missions.claims.find((x) => x.id === claimId);
  if (!c || c.status !== "pending") return;
  const m = MISIONES_BY_ID.get(c.mid);
  c.status = "ok";
  c.reviewerId = reviewerId;
  c.resolvedAt = now;
  const pts = m ? POINTS[m.difficulty] : 0;
  add(s, c.playerId, "misiones", pts);
  stat(s, c.playerId).missionsDone++;
  if (m?.type === "chamuyo") stat(s, c.playerId).chamuyoDone++;
  if (c.partnerId && s.players[c.partnerId]) add(s, c.partnerId, "misiones", Math.round(pts / 2));
  pushFeed(s, now, `${s.players[c.playerId]?.name} cumplió una misión ${m ? m.difficulty : ""} (+${pts})`);
}

// ---------------------------------------------------------------- tick
/** Time-based transitions. Returns true when the state changed. */
export function tick(s: RoomState, presence: Presence, now: number): boolean {
  let changed = false;
  // Host transfer if the host vanished.
  const host = s.players[s.hostId];
  const hostSeen = presence[s.hostId] ?? 0;
  if (!host || host.kicked || now - hostSeen > HOST_TIMEOUT_MS) {
    const candidates = connected(s, presence, now).filter((p) => p.id !== s.hostId);
    const next = candidates.find((p) => !p.isGroom) ?? candidates[0];
    if (next) {
      s.hostId = next.id;
      pushFeed(s, now, `${next.name} quedó a cargo (el anfitrión se borró)`);
      changed = true;
    }
  }
  // Mission claims auto-approve if nobody objected.
  for (const c of s.missions.claims) {
    if (c.status === "pending" && now - c.createdAt > CLAIM_AUTO_OK_MS) {
      approveClaim(s, c.id, undefined, now);
      changed = true;
    }
  }
  if (s.paused) return changed;
  const p = s.phase;
  if ("deadline" in p && p.deadline !== null && now >= p.deadline) {
    if (p.kind === "tribunal" && p.step === "vote") revealTribunal(s, now);
    else if (p.kind === "tribunal" && p.step === "verdict") revealVerdict(s);
    else if (p.kind === "dilema" && p.step === "vote") revealDilema(s);
    else if (p.kind === "quiz" && p.step === "answer") {
      if (p.groomAnswer !== null) revealQuiz(s);
      else p.deadline = null; // wait for the groom
    } else if (p.kind === "prontuario" && p.step === "guess") revealProntuario(s);
    else p.deadline = null;
    changed = true;
  }
  return changed;
}

/** Whether tick() would change anything (cheap check before taking the lock). */
export function needsTick(s: RoomState, presence: Presence, now: number): boolean {
  const host = s.players[s.hostId];
  if (!host || host.kicked || now - (presence[s.hostId] ?? 0) > HOST_TIMEOUT_MS) {
    if (connected(s, presence, now).some((p) => p.id !== s.hostId)) return true;
  }
  if (s.missions.claims.some((c) => c.status === "pending" && now - c.createdAt > CLAIM_AUTO_OK_MS)) return true;
  if (s.paused) return false;
  const p = s.phase;
  return "deadline" in p && p.deadline !== null && now >= p.deadline;
}

// Close a voting step early once every connected eligible player has voted.
function maybeCloseEarly(s: RoomState, presence: Presence, now: number) {
  const p = s.phase;
  const online = connected(s, presence, now);
  const allIn = (voters: Record<string, unknown>, eligible: Player[]) =>
    eligible.length > 0 && eligible.every((pl) => pl.id in voters);
  if (p.kind === "tribunal" && p.step === "vote" && allIn(p.votes, online)) revealTribunal(s, now);
  else if (p.kind === "tribunal" && p.step === "verdict")
    allIn(p.verdictVotes, online.filter((pl) => !p.accused.includes(pl.id))) && revealVerdict(s);
  else if (p.kind === "dilema" && p.step === "vote" && allIn(p.votes, online)) revealDilema(s);
  else if (p.kind === "quiz" && p.step === "answer" && p.groomAnswer !== null) {
    if (allIn(p.answers, online.filter((pl) => !pl.isGroom))) revealQuiz(s);
  } else if (p.kind === "prontuario" && p.step === "guess" && allIn(p.guesses, online)) revealProntuario(s);
}

// ---------------------------------------------------------------- actions
const HOST_ONLY = new Set<Action["type"]>([
  "start",
  "setMode",
  "startGame",
  "next",
  "closeVoting",
  "skip",
  "pause",
  "resume",
  "toMenu",
  "endParty",
  "transferHost",
  "kick",
  "setGroom",
  "updateSettings",
  "startVerdict",
  "startGuessing",
]);

const PHASE_BOUND = new Set<Action["type"]>([
  "next", "closeVoting", "skip", "startVerdict", "startGuessing",
  "vote", "verdict", "dilemaVote", "quizAnswer", "quizJudge", "quizConfirm", "quizSkip", "guess",
]);

function requireTarget(s: RoomState, id: unknown): string {
  if (typeof id !== "string" || !s.players[id] || s.players[id].kicked) throw new GameError("Jugador inválido");
  return id;
}

function cleanText(t: unknown, max: number, empty = "Escribí algo"): string {
  if (typeof t !== "string") throw new GameError(empty);
  const v = t.trim().slice(0, max);
  if (!v) throw new GameError(empty);
  return v;
}

export function applyAction(s: RoomState, actorId: string, a: Action, presence: Presence, now: number): void {
  const actor = s.players[actorId];
  if (!actor || actor.kicked) throw new GameError("No estás en esta sala", 403);
  if (!a || typeof a !== "object" || typeof a.type !== "string") throw new GameError("Acción inválida");
  if (HOST_ONLY.has(a.type) && s.hostId !== actorId) throw new GameError("Eso lo maneja el anfitrión", 403);
  const p = s.phase;
  // A retried / late action aimed at a phase that already changed is dropped.
  if (typeof a.at === "string" && a.at !== phaseKey(s) && PHASE_BOUND.has(a.type)) {
    if (HOST_ONLY.has(a.type)) return;
    throw new GameError("Esa ronda ya cambió", 409);
  }

  switch (a.type) {
    // ---------------- host controls
    case "start": {
      if (p.kind !== "lobby") return;
      if (s.settings.missionsEnabled) for (const pl of activePlayers(s)) refillMissions(s, pl.id, now);
      if (s.mode === "despedida") {
        s.playlist = buildDespedidaPlaylist(s.settings.rounds);
        s.playlistIdx = -1;
        finishBlock(s, now);
      } else s.phase = { kind: "menu" };
      pushFeed(s, now, "Que arranque el quilombo");
      return;
    }
    case "setMode": {
      if (a.mode !== "libre" && a.mode !== "despedida") throw new GameError("Modo inválido");
      s.mode = a.mode;
      if (a.mode === "despedida" && p.kind === "menu") {
        // Resume where the night was; only rebuild when there's nothing left.
        if (!s.playlist.length || s.playlistIdx >= s.playlist.length - 1) {
          s.playlist = buildDespedidaPlaylist(s.settings.rounds);
          s.playlistIdx = -1;
        }
        finishBlock(s, now);
      }
      return;
    }
    case "startGame": {
      if (!["tribunal", "dilema", "quiz", "prontuario"].includes(a.game)) throw new GameError("Juego inválido");
      if (p.kind === "lobby") throw new GameError("Primero arrancá la partida");
      if (p.kind !== "menu" && p.kind !== "end") return; // stale retry
      flushTribunal(s);
      s.mode = "libre";
      s.paused = null;
      const rounds = typeof a.rounds === "number" ? Math.min(30, Math.max(1, Math.round(a.rounds))) : s.settings.rounds;
      startGame(s, a.game, rounds, now);
      return;
    }
    case "next": {
      if (p.kind === "tribunal" && (p.step === "reveal" || p.step === "verdictReveal")) advanceRound(s, now);
      else if (p.kind === "dilema" && p.step === "reveal") advanceRound(s, now);
      else if (p.kind === "quiz" && p.step === "scored") advanceRound(s, now);
      else if (p.kind === "quiz" && p.step === "reveal") {
        scoreQuiz(s, now);
        advanceRound(s, now);
      } else if (p.kind === "prontuario" && p.step === "reveal") {
        if (p.idx + 1 >= p.deck.length) finishBlock(s, now);
        else {
          p.idx++;
          p.step = "guess";
          p.guesses = {};
          p.deadline = deadlineFrom(s, now);
        }
      } else if (p.kind === "menu" && s.mode === "despedida") finishBlock(s, now);
      return;
    }
    case "closeVoting": {
      if (p.kind === "tribunal" && p.step === "vote") revealTribunal(s, now);
      else if (p.kind === "tribunal" && p.step === "verdict") revealVerdict(s);
      else if (p.kind === "dilema" && p.step === "vote") revealDilema(s);
      else if (p.kind === "quiz" && p.step === "answer") {
        if (p.groomAnswer === null) advanceRound(s, now); // groom missing: move on, no points
        else revealQuiz(s);
      } else if (p.kind === "prontuario" && p.step === "guess") revealProntuario(s);
      return;
    }
    case "skip": {
      // Replace the current question (or skip a whole game block).
      if (p.kind === "tribunal" && p.step === "vote") {
        p.qid = pick(s, "tribunal", TRIBUNAL).id;
        p.votes = {};
        p.deadline = deadlineFrom(s, now);
      } else if (p.kind === "dilema" && p.step === "vote") {
        p.qid = pick(s, "dilema", DILEMAS).id;
        p.votes = {};
        p.deadline = deadlineFrom(s, now);
      } else if (p.kind === "quiz" && p.step === "answer") {
        p.qid = nextQuizQuestion(s).id;
        p.answers = {};
        p.groomAnswer = null;
        p.deadline = deadlineFrom(s, now, Math.max(s.settings.roundSeconds, 45));
      } else if (p.kind === "tribunal" && p.step === "verdict") {
        revealVerdict(s);
      } else if (p.kind === "tribunal" || p.kind === "dilema" || p.kind === "quiz" || p.kind === "prontuario") {
        if (p.kind === "quiz" && p.step === "reveal") scoreQuiz(s, now);
        finishBlock(s, now);
      }
      return;
    }
    case "pause": {
      if (!s.paused) s.paused = { at: now };
      return;
    }
    case "resume": {
      if (!s.paused) return;
      const delta = now - s.paused.at;
      if ("deadline" in p && p.deadline !== null) p.deadline += delta;
      s.paused = null;
      return;
    }
    case "toMenu": {
      if (p.kind === "lobby") return;
      if (p.kind === "quiz" && p.step === "reveal") scoreQuiz(s, now);
      flushTribunal(s);
      s.paused = null;
      s.phase = { kind: "menu" }; // keeps despedida progress: "Modo despedida" resumes it
      return;
    }
    case "endParty": {
      if (p.kind === "quiz" && p.step === "reveal") scoreQuiz(s, now);
      flushTribunal(s);
      s.paused = null;
      s.phase = { kind: "end" };
      pushFeed(s, now, "Se terminó la despedida");
      return;
    }
    case "transferHost": {
      s.hostId = requireTarget(s, a.to);
      return;
    }
    case "kick": {
      const id = requireTarget(s, a.playerId);
      if (id === actorId) throw new GameError("No te podés echar a vos mismo");
      s.players[id].kicked = true;
      s.kickedNames = [...(s.kickedNames ?? []), norm(s.players[id].name)];
      if (s.hostId === id) s.hostId = actorId;
      s.order = s.order.filter((x) => x !== id);
      delete s.missions.byPlayer[id];
      return;
    }
    case "setGroom": {
      const id = requireTarget(s, a.playerId);
      for (const pl of Object.values(s.players)) pl.isGroom = pl.id === id;
      if (!s.settings.groomName) s.settings.groomName = s.players[id].name;
      // Missions pools differ: re-deal the groom's (and the ex-groom's) hands.
      if (s.settings.missionsEnabled && p.kind !== "lobby") {
        for (const pl of activePlayers(s)) {
          const b = s.missions.byPlayer[pl.id];
          if (!b) continue;
          b.active = b.active.filter((m) => MISIONES_BY_ID.get(m.mid)?.groom === pl.isGroom);
          refillMissions(s, pl.id, now);
        }
      }
      return;
    }
    case "updateSettings": {
      const before = s.settings.missionsEnabled;
      s.settings = sanitizeSettings(a.settings ?? {}, s.settings);
      if (!before && s.settings.missionsEnabled && p.kind !== "lobby")
        for (const pl of activePlayers(s)) refillMissions(s, pl.id, now);
      return;
    }
    case "startVerdict": {
      if (p.kind !== "tribunal" || p.step !== "reveal" || !p.accused.length) return;
      p.step = "verdict";
      p.verdictVotes = {};
      p.deadline = deadlineFrom(s, now, Math.min(30, s.settings.roundSeconds));
      return;
    }
    case "startGuessing": {
      if (p.kind !== "prontuario" || p.step !== "write") return;
      const deck = buildDeck(s, Math.max(4, Math.min(20, activePlayers(s).length + 2)));
      if (deck.length < 2) throw new GameError("Necesitamos al menos 2 confesiones para arrancar");
      p.deck = deck;
      p.idx = 0;
      p.step = "guess";
      p.guesses = {};
      p.deadline = deadlineFrom(s, now);
      return;
    }

    // ---------------- player actions
    case "vote": {
      if (p.kind === "tribunal" && p.votes[actorId] === a.target && p.step !== "vote") return; // retried request
      if (p.kind !== "tribunal" || p.step !== "vote") throw new GameError("La votación ya cerró");
      const target = requireTarget(s, a.target);
      if (target === actorId) throw new GameError("No te podés votar a vos mismo");
      p.votes[actorId] = target; // idempotent: re-voting replaces, never duplicates
      break;
    }
    case "verdict": {
      if (p.kind === "tribunal" && p.verdictVotes[actorId] === a.verdict && p.step === "verdictReveal") return;
      if (p.kind !== "tribunal" || p.step !== "verdict") throw new GameError("No hay juicio en curso");
      if (p.accused.includes(actorId)) throw new GameError("El acusado no vota su propio veredicto");
      if (!["culpable", "inocente", "abogado"].includes(a.verdict)) throw new GameError("Veredicto inválido");
      p.verdictVotes[actorId] = a.verdict;
      break;
    }
    case "dilemaVote": {
      if (p.kind === "dilema" && p.votes[actorId] === a.choice && p.step !== "vote") return;
      if (p.kind !== "dilema" || p.step !== "vote") throw new GameError("La votación ya cerró");
      if (a.choice !== "a" && a.choice !== "b") throw new GameError("Elegí A o B");
      p.votes[actorId] = a.choice;
      break;
    }
    case "quizAnswer": {
      if (p.kind === "quiz" && p.step !== "answer" && (actor.isGroom ? p.groomAnswer : p.answers[actorId]) === a.text?.trim?.()) return;
      if (p.kind !== "quiz" || p.step !== "answer") throw new GameError("Ya no se puede responder");
      const text = cleanText(a.text, 140);
      const q = QUIZ_BY_ID.get(p.qid);
      if (q?.type === "choice") {
        const opts = (q.options ?? []).map((o) =>
          fill(o, { groom: s.settings.groomName, bride: s.settings.brideName }),
        );
        if (!opts.includes(text)) throw new GameError("Opción inválida");
      }
      if (actor.isGroom) p.groomAnswer = text;
      else p.answers[actorId] = text;
      break;
    }
    case "quizJudge": {
      if (p.kind !== "quiz" || p.step !== "reveal") throw new GameError("No hay nada para corregir");
      if (!actor.isGroom && s.hostId !== actorId) throw new GameError("Corrige el novio");
      const id = requireTarget(s, a.playerId);
      if (!(id in p.answers)) throw new GameError("Ese no respondió");
      p.correct = p.correct.filter((x) => x !== id);
      if (a.correct) p.correct.push(id);
      return;
    }
    case "quizConfirm": {
      if (p.kind !== "quiz" || p.step !== "reveal") return;
      if (!actor.isGroom && s.hostId !== actorId) throw new GameError("Confirma el novio");
      scoreQuiz(s, now);
      return;
    }
    case "quizSkip": {
      if (p.kind !== "quiz" || p.step !== "answer") return;
      if (!actor.isGroom && s.hostId !== actorId) throw new GameError("Solo el novio puede saltear");
      p.qid = nextQuizQuestion(s).id;
      p.answers = {};
      p.groomAnswer = null;
      p.deadline = deadlineFrom(s, now, Math.max(s.settings.roundSeconds, 45));
      return;
    }
    case "confess": {
      if (p.kind !== "prontuario" || p.step !== "write") throw new GameError("Ahora no se reciben confesiones");
      const text = cleanText(a.text, 400, "Escribí tu anécdota");
      const mine = Object.values(s.confessions).filter(
        (c) => c.authorId === actorId && !s.revealedConfessions.includes(c.id),
      ).length;
      if (mine >= 5) throw new GameError("Máximo 5 anécdotas por persona");
      // Dedupe double-taps: identical text from the same author is ignored.
      if (Object.values(s.confessions).some((c) => c.authorId === actorId && c.text === text)) return;
      const id = rid(12);
      s.confessions[id] = {
        id,
        authorId: actorId,
        text,
        category: typeof a.category === "string" ? a.category.slice(0, 30) : undefined,
        createdAt: now,
      };
      return;
    }
    case "editConfession": {
      if (p.kind !== "prontuario" || p.step !== "write") throw new GameError("Ya no se puede editar");
      const c = s.confessions[a.id];
      if (!c || c.authorId !== actorId) throw new GameError("No encontrada", 404);
      c.text = cleanText(a.text, 400, "Escribí tu anécdota");
      return;
    }
    case "deleteConfession": {
      if (p.kind !== "prontuario" || p.step !== "write") throw new GameError("Ya no se puede borrar");
      const c = s.confessions[a.id];
      if (!c || c.authorId !== actorId) throw new GameError("No encontrada", 404);
      delete s.confessions[a.id];
      return;
    }
    case "guess": {
      if (p.kind === "prontuario" && p.guesses[actorId] === a.target && p.step === "reveal") return;
      if (p.kind !== "prontuario" || p.step !== "guess") throw new GameError("No hay nada para adivinar");
      const target = requireTarget(s, a.target);
      p.guesses[actorId] = target; // the author's own pick is a decoy, ignored at reveal
      break;
    }
    case "missionClaim": {
      if (!s.settings.missionsEnabled) throw new GameError("Las misiones están apagadas");
      const b = s.missions.byPlayer[actorId];
      const inst = b?.active.find((m) => m.iid === a.iid);
      if (!b || !inst) {
        // Idempotency: a retried claim for an already-claimed instance is fine.
        if (s.missions.claims.some((c) => c.iid === a.iid && c.playerId === actorId)) return;
        throw new GameError("Esa misión no está activa");
      }
      const partnerId = a.partnerId ? requireTarget(s, a.partnerId) : undefined;
      if (partnerId === actorId) throw new GameError("Elegí a otro compañero");
      s.missions.claims.push({
        id: rid(9),
        playerId: actorId,
        iid: inst.iid,
        mid: inst.mid,
        partnerId,
        note: typeof a.note === "string" ? a.note.trim().slice(0, 140) || undefined : undefined,
        createdAt: now,
        status: "pending",
      });
      b.active = b.active.filter((m) => m.iid !== inst.iid);
      b.done.push(inst.mid);
      refillMissions(s, actorId, now);
      return;
    }
    case "missionReroll": {
      const b = s.missions.byPlayer[actorId];
      const inst = b?.active.find((m) => m.iid === a.iid);
      if (!b || !inst) return; // idempotent
      if (b.rerollsLeft <= 0) throw new GameError("No te quedan cambios");
      const replacement = drawMission(s, actorId, now);
      if (!replacement) throw new GameError("No hay más misiones disponibles");
      b.rerollsLeft--;
      b.active = b.active.map((m) => (m.iid === inst.iid ? replacement : m));
      return;
    }
    case "claimReview": {
      const c = s.missions.claims.find((x) => x.id === a.claimId);
      if (!c) throw new GameError("Reclamo no encontrado", 404);
      if (c.playerId === actorId) throw new GameError("No te podés validar a vos mismo");
      if (c.status !== "pending") return; // idempotent
      if (a.ok) approveClaim(s, c.id, actorId, now);
      else {
        c.status = "rejected";
        c.reviewerId = actorId;
        c.resolvedAt = now;
        pushFeed(s, now, `Le bocharon una misión a ${s.players[c.playerId]?.name}. Nadie vio nada.`);
      }
      return;
    }
    default:
      throw new GameError("Acción desconocida");
  }
  // Voting actions fall through here.
  maybeCloseEarly(s, presence, now);
}

// ---------------------------------------------------------------- ranking & awards
export function totals(s: RoomState) {
  return activePlayers(s)
    .map((p) => {
      const sc = s.scores[p.id] ?? emptyScores();
      const total = Math.round(sc.tribunal + sc.dilema + sc.quiz + sc.prontuario + sc.misiones * MISSION_WEIGHT);
      return { id: p.id, name: p.name, total, ...sc };
    })
    .sort((a, b) => b.total - a.total);
}

export function awards(s: RoomState) {
  const ps = activePlayers(s);
  const best = (f: (st: Stats, id: string) => number) => {
    let top: { id: string; v: number } | null = null;
    for (const p of ps) {
      const v = f(s.stats[p.id] ?? emptyStats(), p.id);
      if (v > 0 && (!top || v > top.v)) top = { id: p.id, v };
    }
    return top;
  };
  const t = totals(s);
  const list = [
    { key: "acusado", title: "El más acusado", desc: "votos en el tribunal", w: best((st) => st.votesReceived) },
    { key: "abogado", title: "El abogado del diablo", desc: "votos a contramano", w: best((st) => st.minority + st.inocenteVotes) },
    { key: "conoce", title: "El que más conoce al novio", desc: "aciertos sobre el novio", w: best((st) => st.quizCorrect) },
    { key: "chamuyo", title: "El rey del chamuyo", desc: "misiones de chamuyo", w: best((st) => st.chamuyoDone * 10 + st.missionsDone) },
    { key: "turbio", title: "El del prontuario más turbio", desc: "gente engañada", w: best((st) => st.fooled) },
    { key: "detective", title: "El detective de la noche", desc: "autores descubiertos", w: best((st) => st.detective) },
    { key: "puntos", title: "El que vino a hacer puntos", desc: "puntos totales", w: t[0] && t[0].total > 0 ? { id: t[0].id, v: t[0].total } : null },
    { key: "alma", title: "El alma de la despedida", desc: "participaciones", w: best((st) => st.participation + st.missionsDone * 2) },
  ];
  return list.map((x) => ({ key: x.key, title: x.title, desc: x.desc, playerId: x.w?.id ?? null, value: x.w?.v ?? 0 }));
}
