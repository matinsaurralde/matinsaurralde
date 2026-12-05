"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, saveSession } from "@/components/useRoom";
import { GAME_META } from "@/components/ui";

export default function Home() {
  const router = useRouter();
  const [tab, setTab] = useState<"join" | "create">("join");
  const [code, setCode] = useState("");
  const [last, setLast] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    hostName: "",
    partyName: "",
    groomName: "",
    brideName: "Cruz",
    intensity: 2,
    roundSeconds: 45,
    rounds: 4,
    missionsEnabled: true,
    mode: "despedida",
  });

  useEffect(() => setLast(localStorage.getItem("mj:last")), []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!f.hostName.trim() || !f.groomName.trim()) return setErr("Falta tu nombre o el del novio");
    setBusy(true);
    try {
      const r = await api("/api/rooms", { ...f, partyName: f.partyName || `La despedida de ${f.groomName}` });
      saveSession(r.code, { playerId: r.playerId, token: r.token });
      router.push(`/r/${r.code}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="grain mx-auto min-h-dvh max-w-md px-5 pb-16 pt-10">
      <div className="mb-2 flex gap-1.5">
        {Object.values(GAME_META).map((g) => (
          <span key={g.name} className="h-2 flex-1 rounded-full" style={{ background: g.color }} />
        ))}
      </div>
      <h1 className="font-display mt-6 text-[5.2rem] leading-[0.85]">
        Mala
        <br />
        <span className="text-tribunal">Junta</span>
      </h1>
      <p className="mt-4 text-lg font-semibold text-bone/70">
        El juego de la despedida. Cinco juegos, un solo quilombo. Sin cuentas, sin apps: escaneás y jugás.
      </p>

      {last && (
        <button className="btn mt-6 w-full bg-smoke" onClick={() => router.push(`/r/${last}`)}>
          Volver a la sala {last}
        </button>
      )}

      <div className="mt-8 grid grid-cols-2 gap-2 rounded-2xl bg-coal p-1">
        {(["join", "create"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-xl py-3 font-extrabold ${tab === t ? "bg-bone text-ink" : "text-bone/60"}`}
          >
            {t === "join" ? "Entrar" : "Crear sala"}
          </button>
        ))}
      </div>

      {tab === "join" ? (
        <form
          className="mt-6 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim().length >= 4) router.push(`/r/${code.trim().toUpperCase()}`);
          }}
        >
          <label className="label" htmlFor="code">Código de la sala</label>
          <input
            id="code"
            className="input font-display text-center !text-5xl uppercase tracking-[0.3em]"
            maxLength={6}
            autoCapitalize="characters"
            autoComplete="off"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            placeholder="ABCD"
          />
          <button className="btn w-full bg-tribunal text-ink" disabled={code.length < 4}>
            Mandarme al frente
          </button>
        </form>
      ) : (
        <form className="mt-6 space-y-4" onSubmit={create}>
          <div>
            <label className="label" htmlFor="hostName">Tu nombre</label>
            <input id="hostName" className="input" maxLength={20} value={f.hostName} onChange={(e) => setF({ ...f, hostName: e.target.value })} placeholder="Ej: Mati" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="groomName">El novio</label>
              <input id="groomName" className="input" maxLength={20} value={f.groomName} onChange={(e) => setF({ ...f, groomName: e.target.value })} placeholder="Nombre" />
            </div>
            <div>
              <label className="label" htmlFor="brideName">La novia</label>
              <input id="brideName" className="input" maxLength={20} value={f.brideName} onChange={(e) => setF({ ...f, brideName: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="partyName">Nombre de la despedida (opcional)</label>
            <input id="partyName" className="input" maxLength={40} value={f.partyName} onChange={(e) => setF({ ...f, partyName: e.target.value })} placeholder="Carlos Paz 2026" />
          </div>
          <div>
            <span className="label">Intensidad</span>
            <div className="grid grid-cols-3 gap-2">
              {[
                [1, "Tranqui"],
                [2, "Picante"],
                [3, "Sin filtro"],
              ].map(([v, l]) => (
                <button
                  type="button"
                  key={v}
                  onClick={() => setF({ ...f, intensity: v as number })}
                  className={`rounded-2xl border-2 py-3 font-extrabold ${f.intensity === v ? "border-tribunal bg-tribunal text-ink" : "border-smoke"}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="label">Cómo jugamos</span>
            <div className="grid grid-cols-2 gap-2">
              {[
                ["despedida", "Modo despedida", "La app arma la secuencia"],
                ["libre", "Modo libre", "El anfitrión elige"],
              ].map(([v, l, d]) => (
                <button
                  type="button"
                  key={v}
                  onClick={() => setF({ ...f, mode: v })}
                  className={`rounded-2xl border-2 p-3 text-left ${f.mode === v ? "border-dilema bg-dilema text-ink" : "border-smoke"}`}
                >
                  <div className="font-extrabold">{l}</div>
                  <div className="text-xs font-semibold opacity-70">{d}</div>
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="secs">Segundos por ronda</label>
              <select id="secs" className="input" value={f.roundSeconds} onChange={(e) => setF({ ...f, roundSeconds: +e.target.value })}>
                {[20, 30, 45, 60, 90, 120].map((s) => (
                  <option key={s} value={s}>{s}s</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="rounds">Rondas por juego</label>
              <select id="rounds" className="input" value={f.rounds} onChange={(e) => setF({ ...f, rounds: +e.target.value })}>
                {[2, 3, 4, 5, 6, 8, 10].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
          <label className="flex items-center justify-between rounded-2xl border-2 border-smoke px-4 py-4 font-extrabold">
            <span>🎯 Misiones secretas toda la noche</span>
            <input type="checkbox" className="h-6 w-6 accent-[#2BFF88]" checked={f.missionsEnabled} onChange={(e) => setF({ ...f, missionsEnabled: e.target.checked })} />
          </label>
          <button className="btn w-full bg-tribunal text-ink" disabled={busy}>
            {busy ? "Armando la sala…" : "Que arranque el quilombo"}
          </button>
        </form>
      )}
      {err && <p className="mt-4 rounded-2xl bg-tribunal/15 p-3 font-bold text-tribunal">{err}</p>}
      <p className="mt-10 text-center text-xs font-semibold text-bone/35">Esto queda entre nosotros. 18+ · Tomá con moderación · Respetá a todos.</p>
    </main>
  );
}
