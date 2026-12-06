// Persistence. Postgres (Supabase / Neon / Vercel Postgres) when DATABASE_URL
// or POSTGRES_URL is set; otherwise an in-memory store (single server only,
// great for local dev, tests and single-instance hosts).
import type { Pool, PoolClient } from "pg";
import { GameError, type Presence, type RoomState } from "./types";

export interface Store {
  kind: "postgres" | "memory";
  create(state: RoomState): Promise<boolean>; // false if code exists
  get(code: string): Promise<RoomState | null>;
  /** Serialized read-modify-write. fn mutates the draft; return value passed through. */
  update<R>(code: string, fn: (draft: RoomState) => R | Promise<R>): Promise<{ state: RoomState; result: R } | null>;
  presence(code: string): Promise<Presence>;
  heartbeat(code: string, playerId: string, now: number): Promise<void>;
}

// ---------------------------------------------------------------- memory
class MemoryStore implements Store {
  kind = "memory" as const;
  rooms = new Map<string, string>();
  pres = new Map<string, Presence>();
  locks = new Map<string, Promise<unknown>>();

  async create(state: RoomState) {
    if (this.rooms.has(state.code)) return false;
    this.rooms.set(state.code, JSON.stringify(state));
    return true;
  }
  async get(code: string) {
    const raw = this.rooms.get(code);
    return raw ? (JSON.parse(raw) as RoomState) : null;
  }
  async update<R>(code: string, fn: (d: RoomState) => R | Promise<R>) {
    const prev = this.locks.get(code) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((r) => (release = r));
    const chain = prev.then(() => mine);
    this.locks.set(code, chain);
    await prev;
    try {
      const raw = this.rooms.get(code);
      if (!raw) return null;
      const draft = JSON.parse(raw) as RoomState;
      const result = await fn(draft);
      draft.version++;
      this.rooms.set(code, JSON.stringify(draft));
      return { state: draft, result };
    } finally {
      release();
      if (this.locks.get(code) === chain) this.locks.delete(code);
    }
  }
  async presence(code: string) {
    return { ...(this.pres.get(code) ?? {}) };
  }
  async heartbeat(code: string, playerId: string, now: number) {
    const p = this.pres.get(code) ?? {};
    p[playerId] = now;
    this.pres.set(code, p);
  }
}

// ---------------------------------------------------------------- postgres
export const SCHEMA_SQL = `
create table if not exists mj_rooms (
  code text primary key,
  state jsonb not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists mj_presence (
  code text not null references mj_rooms(code) on delete cascade,
  player_id text not null,
  last_seen bigint not null,
  primary key (code, player_id)
);
alter table mj_rooms enable row level security;
alter table mj_presence enable row level security;
`;

class PgStore implements Store {
  kind = "postgres" as const;
  private ready: Promise<void> | null = null;
  constructor(private pool: Pool) {}

  private init() {
    // Create the schema only if it's missing, serialized with an advisory
    // lock. Running DDL on every cold start takes AccessExclusive locks and
    // deadlocks with live traffic when several instances boot at once.
    // RLS is enabled with no policies, so public Supabase keys can't read
    // rooms: only this server, as table owner, can.
    this.ready ??= (async () => {
      const r = await this.pool.query(
        "select to_regclass('mj_rooms') is not null and to_regclass('mj_presence') is not null as ok",
      );
      if (r.rows[0]?.ok) return;
      const c = await this.pool.connect();
      try {
        await c.query("begin");
        await c.query("select pg_advisory_xact_lock(424242)");
        await c.query(SCHEMA_SQL);
        await c.query("commit");
      } catch (e) {
        await c.query("rollback").catch(() => {});
        throw e;
      } finally {
        c.release();
      }
    })().catch((e) => {
      this.ready = null;
      throw e;
    });
    return this.ready;
  }
  async create(state: RoomState) {
    await this.init();
    const r = await this.pool.query(
      "insert into mj_rooms(code, state, version) values ($1, $2, $3) on conflict (code) do nothing",
      [state.code, state, state.version],
    );
    return r.rowCount === 1;
  }
  async get(code: string) {
    await this.init();
    const r = await this.pool.query("select state from mj_rooms where code = $1", [code]);
    return r.rows[0]?.state ?? null;
  }
  async update<R>(code: string, fn: (d: RoomState) => R | Promise<R>) {
    // Retry transient lock conflicts instead of surfacing a 500.
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.updateOnce(code, fn);
      } catch (e) {
        const pgCode = (e as { code?: string }).code;
        if ((pgCode === "40P01" || pgCode === "40001") && attempt < 3) {
          await new Promise((r) => setTimeout(r, 40 + Math.random() * 120));
          continue;
        }
        throw e;
      }
    }
  }
  private async updateOnce<R>(code: string, fn: (d: RoomState) => R | Promise<R>) {
    await this.init();
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query("begin");
      const r = await client.query("select state from mj_rooms where code = $1 for update", [code]);
      if (!r.rows[0]) {
        await client.query("rollback");
        return null;
      }
      const draft = r.rows[0].state as RoomState;
      let result: R;
      try {
        result = await fn(draft);
      } catch (e) {
        await client.query("rollback");
        throw e;
      }
      draft.version++;
      await client.query("update mj_rooms set state = $2, version = $3, updated_at = now() where code = $1", [
        code,
        draft,
        draft.version,
      ]);
      await client.query("commit");
      return { state: draft, result };
    } catch (e) {
      try {
        await client.query("rollback");
      } catch {}
      throw e;
    } finally {
      client.release();
    }
  }
  async presence(code: string) {
    await this.init();
    const r = await this.pool.query("select player_id, last_seen from mj_presence where code = $1", [code]);
    const out: Presence = {};
    for (const row of r.rows) out[row.player_id] = Number(row.last_seen);
    return out;
  }
  async heartbeat(code: string, playerId: string, now: number) {
    await this.init();
    await this.pool.query(
      `insert into mj_presence(code, player_id, last_seen) values ($1, $2, $3)
       on conflict (code, player_id) do update set last_seen = greatest(mj_presence.last_seen, excluded.last_seen)`,
      [code, playerId, now],
    );
  }
}

const g = globalThis as unknown as { __mjStore?: Store };

export function getStore(): Store {
  if (g.__mjStore) return g.__mjStore;
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pool } = require("pg") as typeof import("pg");
    const local = /localhost|127\.0\.0\.1/.test(url);
    // Drop sslmode from the URL so our ssl option wins (Supabase/Neon poolers
    // use certificates that node does not trust by default).
    const cleanUrl = url.replace(/([?&])sslmode=[^&]*&?/, "$1").replace(/[?&]$/, "");
    const pool = new Pool({
      connectionString: local ? url : cleanUrl,
      max: Number(process.env.PG_POOL_MAX || 4),
      ssl: local || /sslmode=disable/.test(url) ? undefined : { rejectUnauthorized: false },
      idleTimeoutMillis: 10_000,
    });
    g.__mjStore = new PgStore(pool);
  } else {
    // Serverless hosts run many instances: memory would split the party.
    if (process.env.VERCEL || process.env.NETLIFY)
      throw new GameError("Falta configurar la base de datos (DATABASE_URL). Mirá el README.", 503);
    g.__mjStore = new MemoryStore();
  }
  return g.__mjStore;
}
