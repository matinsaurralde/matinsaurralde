// Core types for Mala Junta. The whole room lives in one server-side document
// (RoomState). Clients never see it directly: they receive a per-player
// projection built in lib/view.ts.

export type GameKey = "tribunal" | "dilema" | "quiz" | "prontuario" | "misiones";
export type SyncGame = Exclude<GameKey, "misiones">;
export type Intensity = 1 | 2 | 3;
export type Difficulty = "facil" | "intermedia" | "dificil" | "legendaria";
export type Verdict = "culpable" | "inocente" | "abogado";

export interface Settings {
  partyName: string;
  groomName: string;
  brideName: string;
  intensity: Intensity;
  roundSeconds: number; // voting / answering time
  rounds: number; // rounds per game block
  missionsEnabled: boolean;
}

export interface Player {
  id: string;
  name: string;
  tokenHash: string;
  isGroom: boolean;
  joinedAt: number;
  color: number; // palette index
  kicked?: boolean;
}

export interface Stats {
  votesReceived: number; // tribunal votes received
  timesAccused: number;
  minority: number; // votes in the minority (dilemas + veredictos)
  inocenteVotes: number;
  quizCorrect: number;
  missionsDone: number;
  chamuyoDone: number;
  fooled: number; // people fooled with own confessions
  detective: number; // correct prontuario guesses
  participation: number;
}

export interface MissionInst {
  iid: string; // instance id (random)
  mid: string; // content id
  assignedAt: number;
}

export interface MissionClaim {
  id: string;
  playerId: string;
  iid: string;
  mid: string;
  partnerId?: string;
  note?: string;
  createdAt: number;
  status: "pending" | "ok" | "rejected";
  reviewerId?: string;
  resolvedAt?: number;
}

export interface MissionsState {
  byPlayer: Record<string, { active: MissionInst[]; rerollsLeft: number; done: string[] }>;
  claims: MissionClaim[];
  everAssigned: string[]; // content ids ever handed out (for spreading)
}

export interface Confession {
  id: string; // random, unguessable
  authorId: string;
  text: string;
  category?: string;
  createdAt: number;
}

export type Phase =
  | { kind: "lobby" }
  | { kind: "menu" }
  | {
      kind: "tribunal";
      round: number;
      total: number;
      step: "vote" | "reveal" | "verdict" | "verdictReveal";
      qid: string;
      deadline: number | null;
      votes: Record<string, string>; // voter -> target (secret)
      accused: string[];
      counts: Record<string, number>; // filled at reveal
      verdictVotes: Record<string, Verdict>;
      verdictCounts?: Record<Verdict, number>;
      verdict?: Verdict;
    }
  | {
      kind: "dilema";
      round: number;
      total: number;
      step: "vote" | "reveal";
      qid: string;
      deadline: number | null;
      votes: Record<string, "a" | "b">;
    }
  | {
      kind: "quiz";
      round: number;
      total: number;
      step: "answer" | "reveal" | "scored";
      qid: string;
      deadline: number | null;
      groomAnswer: string | null;
      answers: Record<string, string>;
      correct: string[];
    }
  | {
      kind: "prontuario";
      step: "write" | "guess" | "reveal";
      deck: string[];
      idx: number;
      deadline: number | null;
      guesses: Record<string, string>; // guesser -> suspected author
    }
  | { kind: "end" };

export interface FeedItem {
  at: number;
  text: string;
}

export interface RoomState {
  code: string;
  version: number;
  createdAt: number;
  settings: Settings;
  players: Record<string, Player>;
  order: string[];
  hostId: string;
  mode: "libre" | "despedida";
  playlist: { game: SyncGame; rounds: number }[];
  playlistIdx: number;
  phase: Phase;
  paused: { at: number } | null;
  scores: Record<string, Record<GameKey, number>>;
  stats: Record<string, Stats>;
  used: Record<SyncGame | "misiones", string[]>;
  missions: MissionsState;
  confessions: Record<string, Confession>;
  revealedConfessions: string[];
  feed: FeedItem[];
  pendingTribunal?: Record<string, number>; // flushed at block end so points don't reveal votes
  kickedNames?: string[];
}

export type Presence = Record<string, number>; // playerId -> lastSeen ms

export type Action = ActionBody & { at?: string }; // `at`: phase key the client saw
export type ActionBody =
  | { type: "start" }
  | { type: "setMode"; mode: "libre" | "despedida" }
  | { type: "startGame"; game: SyncGame; rounds?: number }
  | { type: "next" }
  | { type: "closeVoting" }
  | { type: "skip" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "toMenu" }
  | { type: "endParty" }
  | { type: "transferHost"; to: string }
  | { type: "kick"; playerId: string }
  | { type: "setGroom"; playerId: string }
  | { type: "updateSettings"; settings: Partial<Settings> }
  | { type: "vote"; target: string }
  | { type: "startVerdict" }
  | { type: "verdict"; verdict: Verdict }
  | { type: "dilemaVote"; choice: "a" | "b" }
  | { type: "quizAnswer"; text: string }
  | { type: "quizJudge"; playerId: string; correct: boolean }
  | { type: "quizConfirm" }
  | { type: "quizSkip" }
  | { type: "confess"; text: string; category?: string }
  | { type: "editConfession"; id: string; text: string }
  | { type: "deleteConfession"; id: string }
  | { type: "startGuessing" }
  | { type: "guess"; target: string }
  | { type: "missionClaim"; iid: string; partnerId?: string; note?: string }
  | { type: "missionReroll"; iid: string }
  | { type: "claimReview"; claimId: string; ok: boolean };

export class GameError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}
