"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import type { View } from "@/lib/view";
import type { Action } from "@/lib/types";
import { Kicker } from "./ui";

const DIFF_COLOR: Record<string, string> = { facil: "#2BFF88", intermedia: "#3DA9FF", dificil: "#FF9F0A", legendaria: "#FF3B30" };

export function Missions({
  view,
  send,
  busy,
  night,
  setNight,
}: {
  view: View;
  send: (a: Action) => Promise<boolean>;
  busy: boolean;
  night: boolean;
  setNight: (v: boolean) => void;
}) {
  const m = view.missions;
  const [claiming, setClaiming] = useState<string | null>(null);
  const [partner, setPartner] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [justDone, setJustDone] = useState<string | null>(null);
  if (!m) return <p className="mt-10 text-center font-bold text-bone/50">Las misiones están apagadas en esta sala.</p>;
  const nameOf = (id: string | null) => view.players.find((p) => p.id === id)?.name ?? "?";
  const t = night ? "text-[1.7rem] leading-tight" : "text-xl leading-snug";
  const claimingMission = m.active.find((x: any) => x.iid === claiming) as any;

  return (
    <div className={night ? "pb-6" : ""}>
      <div className="flex items-center justify-between">
        <Kicker color="#2BFF88">Misiones secretas</Kicker>
        <button
          onClick={() => setNight(!night)}
          className="rounded-full border-2 border-misiones px-3 py-1.5 text-sm font-black text-misiones"
          data-testid="night-toggle"
        >
          {night ? "Salir modo boliche" : "🌙 Modo boliche"}
        </button>
      </div>
      {justDone && (
        <div className="font-display mt-4 animate-stamp rounded-2xl bg-misiones p-4 text-center text-4xl text-ink" onAnimationEnd={() => setTimeout(() => setJustDone(null), 1800)}>
          Misión cumplida
        </div>
      )}

      {claimingMission ? (
        <div className="card mt-4 border-misiones p-5">
          <Kicker>Reclamar</Kicker>
          <p className={`mt-2 font-extrabold ${t}`}>{claimingMission.text}</p>
          {claimingMission.mode !== "solo" && (
            <div className="mt-4">
              <Kicker>¿Con quién la hiciste? (suma la mitad)</Kicker>
              <div className="mt-2 flex flex-wrap gap-2">
                {view.players
                  .filter((p) => p.id !== view.me!.id)
                  .map((p) => (
                    <button key={p.id} onClick={() => setPartner(partner === p.id ? null : p.id)} className={`rounded-full px-3 py-2 font-bold ${partner === p.id ? "bg-misiones text-ink" : "bg-smoke"}`}>
                      {p.name}
                    </button>
                  ))}
              </div>
            </div>
          )}
          <input className="input mt-4" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota para la junta (opcional, sin datos de nadie)" />
          <p className="mt-2 text-xs font-semibold text-bone/40">Un amigo la confirma. Si nadie la rechaza en 15 min, se aprueba sola.</p>
          <div className="mt-4 flex gap-2">
            <button className="btn flex-1 bg-smoke" onClick={() => setClaiming(null)}>Volver</button>
            <button
              className="btn flex-[2] bg-misiones text-ink"
              disabled={busy}
              data-testid="claim-confirm"
              onClick={async () => {
                if (await send({ type: "missionClaim", iid: claimingMission.iid, partnerId: partner ?? undefined, note: note || undefined })) {
                  setClaiming(null);
                  setPartner(null);
                  setNote("");
                  setJustDone(claimingMission.iid);
                }
              }}
            >
              ¡La hice!
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3" data-testid="missions">
          {m.active.map((x: any) => (
            <div key={x.iid} className="card p-4" style={{ borderColor: DIFF_COLOR[x.difficulty] + "66" }} data-testid="mission">
              <div className="flex items-center justify-between text-xs font-black uppercase tracking-widest">
                <span style={{ color: DIFF_COLOR[x.difficulty] }}>{x.difficultyLabel} · {x.points} pts</span>
                <span className="text-bone/40">{x.mode === "duo" ? "dúo" : x.mode === "grupo" ? "grupal" : x.type}</span>
              </div>
              <p className={`mt-2 font-extrabold ${t}`}>{x.text}</p>
              <div className="mt-3 flex gap-2">
                <button className={`btn flex-1 bg-misiones text-ink ${night ? "py-6 text-2xl" : ""}`} onClick={() => setClaiming(x.iid)} data-testid="claim">
                  ✓ Cumplida
                </button>
                {!night && (
                  <button className="btn bg-smoke text-base" disabled={busy || m.rerollsLeft <= 0} onClick={() => send({ type: "missionReroll", iid: x.iid })} data-testid="reroll">
                    Cambiar ({m.rerollsLeft})
                  </button>
                )}
              </div>
            </div>
          ))}
          {m.active.length === 0 && <p className="font-bold text-bone/50">Te comiste todas las misiones. Sos una leyenda.</p>}
        </div>
      )}

      {m.toReview.length > 0 && (
        <div className="mt-6">
          <Kicker color="#FFD60A">Por confirmar ({m.toReview.length})</Kicker>
          <div className="mt-2 space-y-2">
            {m.toReview.map((c: any) => (
              <div key={c.id} className="rounded-2xl border-2 border-dilema/40 bg-coal p-4" data-testid="review">
                <div className="text-sm font-black text-dilema">
                  {nameOf(c.playerId)}
                  {c.partnerId ? ` + ${nameOf(c.partnerId)}` : ""} · {c.points} pts
                </div>
                <p className={`mt-1 font-bold ${night ? "text-xl" : ""}`}>{c.text}</p>
                {c.note && <p className="mt-1 text-sm italic text-bone/60">“{c.note}”</p>}
                <div className="mt-3 flex gap-2">
                  <button className="btn flex-1 bg-smoke text-base" onClick={() => send({ type: "claimReview", claimId: c.id, ok: false })} data-testid="review-no">
                    Ni en pedo
                  </button>
                  <button className="btn flex-1 bg-dilema text-base text-ink" onClick={() => send({ type: "claimReview", claimId: c.id, ok: true })} data-testid="review-ok">
                    Doy fe ✓
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!night && m.mine.length > 0 && (
        <div className="mt-6">
          <Kicker>Tus reclamos</Kicker>
          <div className="mt-2 space-y-1.5">
            {m.mine.map((c: any) => (
              <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl bg-coal px-3 py-2 text-sm">
                <span className="truncate font-semibold">{c.text}</span>
                <span className="shrink-0 font-black" style={{ color: c.status === "ok" ? "#2BFF88" : c.status === "rejected" ? "#FF3B30" : "#FFD60A" }}>
                  {c.status === "ok" ? `+${c.points}` : c.status === "rejected" ? "bochada" : "pendiente"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {!night && (
        <p className="mt-6 text-xs font-semibold leading-relaxed text-bone/35">
          Reglas de la casa: todo con buena onda. Nadie está obligado a nada, un “no” es un “no”, no se toman fotos de desconocidos y nunca se comparten datos de nadie. Las misiones valen {Math.round(m.weight * 100)}% en el ranking general.
        </p>
      )}
    </div>
  );
}
