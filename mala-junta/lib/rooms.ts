// Service layer used by the API routes (and by tests directly).
import { createHash, timingSafeEqual } from "crypto";
import { addPlayer, applyAction, createRoom, needsTick, newRoomCode, rid, sanitizeSettings, tick } from "./engine";
import { getStore } from "./store";
import { Action, GameError, RoomState, Settings } from "./types";
import { viewFor } from "./view";

const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const now = () => Date.now();

export function normalizeCode(code: unknown): string {
  if (typeof code !== "string") throw new GameError("Código inválido", 404);
  const c = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,6}$/.test(c)) throw new GameError("Código inválido", 404);
  return c;
}

function auth(s: RoomState, playerId: unknown, token: unknown): string {
  if (typeof playerId !== "string" || typeof token !== "string") throw new GameError("Sin sesión", 401);
  const p = s.players[playerId];
  if (!p || p.kicked) throw new GameError("No estás en esta sala", 401);
  const a = Buffer.from(p.tokenHash, "hex");
  const b = Buffer.from(hash(token), "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new GameError("Sesión inválida", 401);
  return playerId;
}

export async function createParty(input: Partial<Settings> & { hostName?: string; mode?: string }) {
  const store = getStore();
  const settings = sanitizeSettings(input);
  const t = now();
  for (let i = 0; i < 12; i++) {
    const code = newRoomCode();
    const state = createRoom(code, settings, t);
    if (input.mode === "despedida") state.mode = "despedida";
    if (await store.create(state)) {
      const joined = await joinParty(code, { name: input.hostName ?? "Anfitrión", wantsGroom: false });
      return { code, ...joined };
    }
  }
  throw new GameError("No pude generar un código, probá de nuevo", 500);
}

export async function joinParty(rawCode: string, input: { name?: unknown; wantsGroom?: unknown; reclaim?: unknown }) {
  const code = normalizeCode(rawCode);
  const store = getStore();
  const token = rid(24);
  const t = now();
  const presence = await store.presence(code);
  const res = await store.update(code, (s) =>
    addPlayer(s, { name: String(input.name ?? ""), tokenHash: hash(token), wantsGroom: Boolean(input.wantsGroom), reclaim: input.reclaim === true }, presence, t),
  );
  if (!res) throw new GameError("No existe esa sala. Revisá el código.", 404);
  await store.heartbeat(code, res.result.playerId, t);
  return { playerId: res.result.playerId, token, reclaimed: res.result.reclaimed };
}

export async function getView(rawCode: string, playerId: unknown, token: unknown, heartbeat = true) {
  const code = normalizeCode(rawCode);
  const store = getStore();
  let s = await store.get(code);
  if (!s) throw new GameError("No existe esa sala", 404);
  const me = auth(s, playerId, token);
  const t = now();
  if (heartbeat) await store.heartbeat(code, me, t);
  const presence = await store.presence(code);
  if (needsTick(s, presence, t)) {
    const res = await store.update(code, (d) => tick(d, presence, t));
    if (res) s = res.state;
  }
  return viewFor(s, me, presence, t);
}

export async function act(rawCode: string, playerId: unknown, token: unknown, action: Action) {
  const code = normalizeCode(rawCode);
  const store = getStore();
  const pre = await store.get(code);
  if (!pre) throw new GameError("No existe esa sala", 404);
  const me = auth(pre, playerId, token);
  const t = now();
  await store.heartbeat(code, me, t);
  const presence = await store.presence(code);
  const res = await store.update(code, (s) => {
    auth(s, playerId, token); // re-check under lock (kicks / reclaims)
    tick(s, presence, t);
    applyAction(s, me, action, presence, t);
  });
  if (!res) throw new GameError("No existe esa sala", 404);
  return viewFor(res.state, me, presence, t);
}
