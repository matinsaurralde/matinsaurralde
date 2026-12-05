import { NextResponse } from "next/server";
import { GameError } from "./types";

export function ok(data: unknown) {
  return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
}

export async function handle(fn: () => Promise<unknown>) {
  try {
    return ok(await fn());
  } catch (e) {
    if (e instanceof GameError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Se pudrió todo en el servidor. Probá de nuevo." }, { status: 500 });
  }
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const text = await req.text();
    if (text.length > 20_000) throw new GameError("Muy largo", 413);
    return text ? JSON.parse(text) : {};
  } catch (e) {
    if (e instanceof GameError) throw e;
    throw new GameError("JSON inválido");
  }
}
