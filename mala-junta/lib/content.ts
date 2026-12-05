import tribunalRaw from "@/content/tribunal.json";
import dilemasRaw from "@/content/dilemas.json";
import prontuarioRaw from "@/content/prontuario.json";
import quizRaw from "@/content/ultimo-dia.json";
import misionesRaw from "@/content/misiones.json";
import type { Difficulty, Intensity } from "./types";

export interface TribunalItem { id: string; text: string; level: Intensity; tag?: string }
export interface DilemaItem { id: string; a: string; b: string; level: Intensity }
export interface QuizItem {
  id: string;
  chapter: string;
  text: string;
  type: "text" | "choice";
  options?: string[];
  level: Intensity;
}
export interface MissionItem {
  id: string;
  text: string;
  difficulty: Difficulty;
  type: string;
  mode: "solo" | "duo" | "grupo";
  groom: boolean;
  level: Intensity;
}
export interface ProntuarioContent {
  categories: { id: string; name: string; emoji?: string }[];
  prompts: { id: string; category: string; text: string; level: Intensity }[];
  starters: string[];
}
export interface QuizContent {
  chapters: { id: string; name: string }[];
  questions: QuizItem[];
}

export const TRIBUNAL = tribunalRaw as TribunalItem[];
export const DILEMAS = dilemasRaw as DilemaItem[];
export const PRONTUARIO = prontuarioRaw as ProntuarioContent;
export const QUIZ = quizRaw as QuizContent;
export const MISIONES = misionesRaw as MissionItem[];

export const POINTS: Record<Difficulty, number> = {
  facil: 100,
  intermedia: 250,
  dificil: 500,
  legendaria: 1000,
};

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  facil: "Fácil",
  intermedia: "Intermedia",
  dificil: "Difícil",
  legendaria: "Legendaria",
};

export const MISSION_TYPE_LABEL: Record<string, string> = {
  chamuyo: "Chamuyo",
  coincidencias: "Coincidencias improbables",
  social: "Habilidades sociales",
  boliche: "Boliche",
  aventura: "Aventuras",
  networking: "Networking absurdo",
  grupal: "Desafíos grupales",
  observacion: "Desafíos de observación",
};

const byId = <T extends { id: string }>(arr: T[]) => new Map(arr.map((x) => [x.id, x]));
export const TRIBUNAL_BY_ID = byId(TRIBUNAL);
export const DILEMAS_BY_ID = byId(DILEMAS);
export const QUIZ_BY_ID = byId(QUIZ.questions);
export const MISIONES_BY_ID = byId(MISIONES);

export function fill(text: string, names: { groom: string; bride: string }): string {
  return text.replaceAll("{novio}", names.groom || "el novio").replaceAll("{novia}", names.bride || "Cruz");
}
