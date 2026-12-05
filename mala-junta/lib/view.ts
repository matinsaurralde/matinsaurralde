// Per-player projection of the room. This is the ONLY thing clients receive.
// Never put secret votes, other players' answers before reveal, missions of
// others, or confession authors (before reveal) in here.
import {
  DIFFICULTY_LABEL,
  DILEMAS_BY_ID,
  MISIONES_BY_ID,
  MISSION_TYPE_LABEL,
  POINTS,
  QUIZ,
  QUIZ_BY_ID,
  TRIBUNAL_BY_ID,
  fill,
} from "./content";
import { MISSION_WEIGHT, ONLINE_MS, activePlayers, awards, groomOf, phaseKey, totals } from "./engine";
import type { Presence, RoomState } from "./types";

export function viewFor(s: RoomState, me: string, presence: Presence, now: number) {
  const names = { groom: s.settings.groomName || groomOf(s)?.name || "el novio", bride: s.settings.brideName || "Cruz" };
  const f = (t: string) => fill(t, names);
  const isHost = s.hostId === me;
  const meP = s.players[me];
  const players = activePlayers(s).map((p) => ({
    id: p.id,
    name: p.name,
    isGroom: p.isGroom,
    isHost: p.id === s.hostId,
    color: p.color,
    online: now - (presence[p.id] ?? 0) < ONLINE_MS,
  }));

  const p = s.phase;
  let phase: Record<string, unknown> = { kind: p.kind };
  if (p.kind === "tribunal") {
    const q = TRIBUNAL_BY_ID.get(p.qid);
    const revealed = p.step !== "vote";
    phase = {
      kind: p.kind,
      round: p.round,
      total: p.total,
      step: p.step,
      question: q ? f(q.text) : "",
      deadline: p.deadline,
      votedIds: Object.keys(p.votes),
      myVote: p.votes[me] ?? null,
      counts: revealed ? p.counts : null,
      accused: revealed ? p.accused : [],
      verdictVotedIds: Object.keys(p.verdictVotes),
      myVerdict: p.verdictVotes[me] ?? null,
      verdictCounts: p.step === "verdictReveal" ? p.verdictCounts : null,
      verdict: p.step === "verdictReveal" ? p.verdict : null,
    };
  } else if (p.kind === "dilema") {
    const d = DILEMAS_BY_ID.get(p.qid);
    const revealed = p.step === "reveal";
    const g = groomOf(s);
    const votes = Object.entries(p.votes);
    phase = {
      kind: p.kind,
      round: p.round,
      total: p.total,
      step: p.step,
      a: d ? f(d.a) : "",
      b: d ? f(d.b) : "",
      deadline: p.deadline,
      votedIds: Object.keys(p.votes),
      myVote: p.votes[me] ?? null,
      groomVoted: g ? g.id in p.votes : false,
      result: revealed
        ? {
            a: votes.filter(([, v]) => v === "a").length,
            b: votes.filter(([, v]) => v === "b").length,
            groom: g ? (p.votes[g.id] ?? null) : null,
            matched: g ? votes.filter(([id, v]) => id !== g.id && v === p.votes[g.id]).map(([id]) => id) : [],
          }
        : null,
    };
  } else if (p.kind === "quiz") {
    const q = QUIZ_BY_ID.get(p.qid);
    const chapter = QUIZ.chapters.find((c) => c.id === q?.chapter);
    const revealed = p.step !== "answer";
    const isGroom = Boolean(meP?.isGroom);
    phase = {
      kind: p.kind,
      round: p.round,
      total: p.total,
      step: p.step,
      question: q ? f(q.text) : "",
      chapter: chapter?.name ?? "",
      type: q?.type ?? "text",
      options: (q?.options ?? []).map(f),
      deadline: p.deadline,
      answeredIds: Object.keys(p.answers),
      groomAnswered: p.groomAnswer !== null,
      myAnswer: isGroom ? p.groomAnswer : (p.answers[me] ?? null),
      groomAnswer: revealed ? p.groomAnswer : null,
      answers: revealed ? p.answers : null,
      correct: revealed ? p.correct : [],
    };
  } else if (p.kind === "prontuario") {
    const conf = p.step !== "write" ? s.confessions[p.deck[p.idx]] : undefined;
    const revealed = p.step === "reveal";
    const all = Object.values(s.confessions).filter((c) => !s.revealedConfessions.includes(c.id));
    phase = {
      kind: p.kind,
      step: p.step,
      deadline: p.deadline,
      // write step: only my own confessions; counts are aggregate only
      mine:
        p.step === "write"
          ? Object.values(s.confessions)
              .filter((c) => c.authorId === me && !s.revealedConfessions.includes(c.id))
              .sort((a, b) => a.createdAt - b.createdAt)
              .map((c) => ({ id: c.id, text: c.text, category: c.category ?? null }))
          : [],
      totalSubmitted: all.length,
      authorsCount: new Set(all.map((c) => c.authorId)).size,
      idx: p.idx,
      deckSize: p.deck.length,
      text: conf?.text ?? null,
      isMine: conf ? conf.authorId === me : false, // only ever true for the author
      votedCount: Object.keys(p.guesses).length,
      myGuess: p.guesses[me] ?? null,
      author: revealed && conf ? conf.authorId : null,
      guessCounts: revealed
        ? Object.values(p.guesses).reduce<Record<string, number>>((acc, t) => ((acc[t] = (acc[t] ?? 0) + 1), acc), {})
        : null,
      rightIds:
        revealed && conf
          ? Object.entries(p.guesses)
              .filter(([g, t]) => g !== conf.authorId && t === conf.authorId)
              .map(([g]) => g)
          : [],
    };
  } else if (p.kind === "end") {
    phase = { kind: "end", awards: awards(s) };
  }

  // Missions: only my own hand; public feed of claims without strangers' data.
  const mb = s.missions.byPlayer[me];
  const mission = (mid: string) => {
    const m = MISIONES_BY_ID.get(mid);
    return m
      ? {
          text: f(m.text),
          difficulty: m.difficulty,
          difficultyLabel: DIFFICULTY_LABEL[m.difficulty],
          type: MISSION_TYPE_LABEL[m.type] ?? m.type,
          mode: m.mode,
          points: POINTS[m.difficulty],
        }
      : null;
  };
  const missions = s.settings.missionsEnabled
    ? {
        active: (mb?.active ?? []).map((a) => ({ iid: a.iid, ...mission(a.mid) })),
        rerollsLeft: mb?.rerollsLeft ?? 0,
        // claims that I can review (others', pending) + my own recent ones
        toReview: s.missions.claims
          .filter((c) => c.status === "pending" && c.playerId !== me)
          .map((c) => ({
            id: c.id,
            playerId: c.playerId,
            partnerId: c.partnerId ?? null,
            note: c.note ?? null,
            createdAt: c.createdAt,
            ...mission(c.mid),
          })),
        mine: s.missions.claims
          .filter((c) => c.playerId === me)
          .slice(-10)
          .reverse()
          .map((c) => ({ id: c.id, status: c.status, createdAt: c.createdAt, ...mission(c.mid) })),
        weight: MISSION_WEIGHT,
      }
    : null;

  return {
    code: s.code,
    version: s.version,
    phaseKey: phaseKey(s),
    serverNow: now,
    me: meP ? { id: me, name: meP.name, isGroom: meP.isGroom, isHost } : null,
    settings: s.settings,
    names,
    mode: s.mode,
    playlist: s.mode === "despedida" ? { idx: s.playlistIdx, total: s.playlist.length } : null,
    paused: Boolean(s.paused),
    players,
    phase,
    leaderboard: totals(s),
    missions,
    feed: s.feed.slice(-15).reverse(),
  };
}

export type View = ReturnType<typeof viewFor>;
