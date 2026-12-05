"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from "react";
import type { View } from "@/lib/view";
import type { Action } from "@/lib/types";
import { Avatar, Bar, Big, Countdown, GAME_META, Kicker, PlayerPick, Waiting, beep, buzz } from "./ui";

export type GameProps = {
  view: View;
  send: (a: Action) => Promise<boolean>;
  busy: boolean;
  serverNow: () => number;
};

const nameOf = (view: View, id: string | null | undefined) => view.players.find((p) => p.id === id)?.name ?? "?";
const playerOf = (view: View, id: string) => view.players.find((p) => p.id === id);

function useRevealFx(key: string, active: boolean) {
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (active && seen.current !== key) {
      seen.current = key;
      buzz([60, 50, 120]);
      beep(880, 140);
    }
  }, [key, active]);
}

function RoundHead({ meta, round, total, deadline, serverNow }: { meta: { name: string; color: string }; round?: number; total?: number; deadline: number | null; serverNow: () => number }) {
  return (
    <div className="mb-5 flex items-start justify-between gap-3">
      <div>
        <Kicker color={meta.color}>{meta.name}</Kicker>
        {round ? <div className="mt-1 text-sm font-bold text-bone/50">Ronda {round} de {total}</div> : null}
      </div>
      <Countdown deadline={deadline} serverNow={serverNow} color={meta.color} />
    </div>
  );
}

function HostNext({ view, send, busy, label = "Siguiente", color }: GameProps & { label?: string; color: string }) {
  if (!view.me?.isHost) return <p className="mt-6 text-center text-sm font-bold text-bone/40">Esperando al anfitrión…</p>;
  return (
    <button className="btn mt-6 w-full text-ink" style={{ background: color }} disabled={busy} onClick={() => send({ type: "next" })} data-testid="next">
      {label} →
    </button>
  );
}

// ================================================================ TRIBUNAL
export function Tribunal(props: GameProps) {
  const { view, send, busy, serverNow } = props;
  const p = view.phase as any;
  const meta = GAME_META.tribunal;
  const me = view.me!.id;
  const others = view.players.filter((x) => x.id !== me);
  useRevealFx(`${p.round}-${p.step}-${p.question}`, p.step === "reveal" || p.step === "verdictReveal");

  if (p.step === "vote") {
    return (
      <div>
        <RoundHead meta={meta} round={p.round} total={p.total} deadline={p.deadline} serverNow={serverNow} />
        <Big className="animate-rise">{p.question}</Big>
        <p className="mb-3 mt-6 text-sm font-bold text-bone/50">{p.myVote ? "Ya votaste. Podés cambiar hasta que cierre." : "Votá sin códigos. Nadie ve tu voto."}</p>
        <PlayerPick players={others} selected={p.myVote} onPick={(id) => send({ type: "vote", target: id })} color={meta.color} testid="vote" />
        <Waiting done={p.votedIds.length} total={view.players.filter((x) => x.online).length} />
      </div>
    );
  }

  const counts: Record<string, number> = p.counts ?? {};
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = ranked[0]?.[1] ?? 0;
  const accusedNames = p.accused.map((id: string) => nameOf(view, id));
  const iAmAccused = p.accused.includes(me);

  if (p.step === "reveal") {
    return (
      <div>
        <RoundHead meta={meta} round={p.round} total={p.total} deadline={null} serverNow={serverNow} />
        <p className="text-lg font-bold text-bone/60">{p.question}</p>
        <div className="my-6 text-center">
          <Kicker color={meta.color}>El tribunal ha hablado</Kicker>
          {p.accused.length ? (
            <div className="mt-4 flex flex-col items-center gap-3">
              <div className="flex -space-x-3">
                {p.accused.map((id: string, i: number) => (
                  <span key={id} className="animate-pop" style={{ animationDelay: `${300 + i * 150}ms` }}>
                    <Avatar name={nameOf(view, id)} color={playerOf(view, id)?.color ?? 0} size={92} />
                  </span>
                ))}
              </div>
              <div className="font-display animate-pop text-6xl text-tribunal" style={{ animationDelay: "500ms" }} data-testid="accused">
                {accusedNames.join(" y ")}
              </div>
              <div className="animate-rise text-xl font-extrabold" style={{ animationDelay: "800ms" }}>
                {iAmAccused ? "Presentá tu defensa. No te hagás el boludo." : p.accused.length > 1 ? "Empate. Que declaren los dos." : "Presentá tu defensa."}
              </div>
            </div>
          ) : (
            <div className="font-display mt-4 text-5xl">Nadie votó. Sos inimputable.</div>
          )}
        </div>
        <div className="card space-y-3 p-4">
          {ranked.map(([id, c], i) => (
            <Bar key={id} value={c} max={max} color={meta.color} delay={900 + i * 120} label={nameOf(view, id)} />
          ))}
        </div>
        <p className="mt-2 text-center text-xs font-semibold text-bone/40">Los que votaron con el tribunal suman 100, pero se acreditan al final del juego para no delatar a nadie.</p>
        {view.me?.isHost && p.accused.length > 0 && (
          <button className="btn mt-6 w-full border-2 border-tribunal text-tribunal" disabled={busy} onClick={() => send({ type: "startVerdict" })} data-testid="start-verdict">
            ⚖️ Votar veredicto
          </button>
        )}
        <HostNext {...props} color={meta.color} />
      </div>
    );
  }

  if (p.step === "verdict") {
    const opts = [
      ["culpable", "Culpable", "#FF3B30"],
      ["inocente", "Inocente", "#2BFF88"],
      ["abogado", "Que no declare sin abogado", "#FFD60A"],
    ] as const;
    return (
      <div>
        <RoundHead meta={meta} deadline={p.deadline} serverNow={serverNow} />
        <Kicker>El veredicto sobre</Kicker>
        <Big className="mt-2 text-tribunal">{accusedNames.join(" y ")}</Big>
        {iAmAccused ? (
          <p className="mt-8 text-2xl font-extrabold">Vos no votás. Rezá.</p>
        ) : (
          <div className="mt-8 space-y-3">
            {opts.map(([v, l, c]) => (
              <button
                key={v}
                data-testid={`verdict-${v}`}
                className="btn w-full border-2"
                style={{ borderColor: c, background: p.myVerdict === v ? c : "transparent", color: p.myVerdict === v ? "#0B0B0D" : c }}
                onClick={() => send({ type: "verdict", verdict: v })}
              >
                {l}
              </button>
            ))}
          </div>
        )}
        <Waiting done={p.verdictVotedIds.length} total={view.players.filter((x) => x.online && !p.accused.includes(x.id)).length} />
      </div>
    );
  }

  // verdictReveal
  const label: Record<string, string> = { culpable: "CULPABLE", inocente: "INOCENTE", abogado: "NO DECLARA SIN ABOGADO" };
  const vc = p.verdictCounts ?? {};
  return (
    <div>
      <RoundHead meta={meta} round={p.round} total={p.total} deadline={null} serverNow={serverNow} />
      <Kicker>Veredicto para {accusedNames.join(" y ")}</Kicker>
      <div className="my-10 flex justify-center">
        <div
          className="font-display animate-stamp rounded-xl border-[6px] px-5 py-3 text-center text-5xl"
          style={{ borderColor: p.verdict === "inocente" ? "#2BFF88" : p.verdict === "culpable" ? "#FF3B30" : "#FFD60A", color: p.verdict === "inocente" ? "#2BFF88" : p.verdict === "culpable" ? "#FF3B30" : "#FFD60A" }}
          data-testid="verdict"
        >
          {label[p.verdict]}
        </div>
      </div>
      <div className="card grid grid-cols-3 gap-2 p-4 text-center">
        {(["culpable", "inocente", "abogado"] as const).map((k) => (
          <div key={k}>
            <div className="font-display text-4xl">{vc[k] ?? 0}</div>
            <div className="text-xs font-bold uppercase text-bone/50">{k === "abogado" ? "abogado" : k}</div>
          </div>
        ))}
      </div>
      {p.verdict === "inocente" && <p className="mt-4 text-center font-bold text-misiones">Buena defensa: +150 para el acusado.</p>}
      <HostNext {...props} color={meta.color} />
    </div>
  );
}

// ================================================================ DILEMA
export function Dilema(props: GameProps) {
  const { view, send, serverNow } = props;
  const p = view.phase as any;
  const meta = GAME_META.dilema;
  useRevealFx(`${p.round}-${p.a}`, p.step === "reveal");
  const groom = view.players.find((x) => x.isGroom);
  const iAmGroom = view.me?.isGroom;

  if (p.step === "vote") {
    return (
      <div>
        <RoundHead meta={meta} round={p.round} total={p.total} deadline={p.deadline} serverNow={serverNow} />
        <Big className="text-dilema">¿Qué preferirías?</Big>
        <p className="mt-2 text-sm font-bold text-bone/50">
          {iAmGroom ? "Sos el novio: tu voto es el que importa." : `Votá vos. Si coincidís con ${view.names.groom}, sumás.`}
        </p>
        <div className="mt-5 space-y-3">
          {(["a", "b"] as const).map((k) => {
            const sel = p.myVote === k;
            return (
              <button
                key={k}
                data-testid={`dilema-${k}`}
                onClick={() => send({ type: "dilemaVote", choice: k })}
                className="block w-full rounded-3xl border-2 p-5 text-left text-xl font-extrabold leading-snug transition-transform active:scale-[.98]"
                style={{ borderColor: sel ? meta.color : "#26262C", background: sel ? meta.color : "#16161A", color: sel ? "#0B0B0D" : undefined }}
              >
                <span className="font-display mr-2 text-3xl">{k.toUpperCase()}.</span>
                {k === "a" ? p.a : p.b}
              </button>
            );
          })}
        </div>
        <Waiting done={p.votedIds.length} total={view.players.filter((x) => x.online).length} />
        {!iAmGroom && <p className="mt-1 text-center text-xs font-bold text-bone/40">{p.groomVoted ? `${view.names.groom} ya eligió 🤐` : `${view.names.groom} todavía está pensando`}</p>}
      </div>
    );
  }

  const r = p.result;
  const total = r.a + r.b;
  return (
    <div>
      <RoundHead meta={meta} round={p.round} total={p.total} deadline={null} serverNow={serverNow} />
      <Kicker color={meta.color}>Se pudrió todo</Kicker>
      <div className="mt-4 space-y-3">
        {(["a", "b"] as const).map((k, i) => {
          const isGroomPick = r.groom === k;
          const n = r[k];
          return (
            <div
              key={k}
              className="animate-rise relative overflow-hidden rounded-3xl border-2 p-5"
              style={{ borderColor: isGroomPick ? meta.color : "#26262C", animationDelay: `${i * 200}ms` }}
            >
              <div className="absolute inset-y-0 left-0 origin-left animate-grow bg-dilema/15" style={{ width: `${total ? (n / total) * 100 : 0}%`, animationDelay: `${300 + i * 200}ms` }} />
              <div className="relative">
                <div className="flex items-center justify-between">
                  <span className="font-display text-3xl">{k.toUpperCase()}</span>
                  <span className="font-display text-3xl">{n}</span>
                </div>
                <p className="mt-1 text-lg font-bold leading-snug">{k === "a" ? p.a : p.b}</p>
                {isGroomPick && (
                  <div className="font-display animate-stamp mt-3 inline-block rounded-lg bg-dilema px-3 py-1 text-xl text-ink" style={{ animationDelay: "900ms" }} data-testid="groom-pick">
                    💍 Eligió {groom?.name ?? view.names.groom}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {r.groom ? (
        <div className="card mt-4 p-4">
          <Kicker>Pensaron como el novio (+100)</Kicker>
          <div className="mt-2 flex flex-wrap gap-2">
            {r.matched.length ? r.matched.map((id: string) => <span key={id} className="rounded-full bg-smoke px-3 py-1 font-bold">{nameOf(view, id)}</span>) : <span className="font-bold text-bone/50">Nadie. Lo conocen cero.</span>}
          </div>
        </div>
      ) : (
        <p className="mt-4 font-bold text-bone/60">El novio no votó. Se hizo el boludo.</p>
      )}
      <p className="mt-4 text-center text-lg font-extrabold">Ahora: ¿por qué eligieron eso? 🎤</p>
      <HostNext {...props} color={meta.color} />
    </div>
  );
}

// ================================================================ QUIZ
export function Quiz(props: GameProps) {
  const { view, send, busy, serverNow } = props;
  const p = view.phase as any;
  const meta = GAME_META.quiz;
  const iAmGroom = view.me?.isGroom;
  const [text, setText] = useState("");
  useEffect(() => setText(""), [p.question]);
  useRevealFx(`${p.round}-${p.question}`, p.step === "reveal");
  const friends = view.players.filter((x) => !x.isGroom);

  if (p.step === "answer") {
    const answered = p.myAnswer !== null;
    return (
      <div>
        <RoundHead meta={meta} round={p.round} total={p.total} deadline={p.deadline} serverNow={serverNow} />
        <Kicker>{p.chapter}</Kicker>
        <Big className="mt-2">{p.question}</Big>
        <p className="mt-3 text-sm font-bold" style={{ color: meta.color }}>
          {iAmGroom ? "Respondé la verdad. Nadie la ve hasta el final." : `Adiviná qué va a responder ${view.names.groom}.`}
        </p>
        {p.type === "choice" ? (
          <div className="mt-5 space-y-2">
            {p.options.map((o: string) => (
              <button
                key={o}
                data-testid={`option-${o}`}
                onClick={() => send({ type: "quizAnswer", text: o })}
                className="btn w-full justify-start border-2 text-left"
                style={{ borderColor: p.myAnswer === o ? meta.color : "#26262C", background: p.myAnswer === o ? meta.color : "#16161A", color: p.myAnswer === o ? "#0B0B0D" : undefined }}
              >
                {o}
              </button>
            ))}
          </div>
        ) : (
          <form
            className="mt-5 space-y-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (text.trim() && (await send({ type: "quizAnswer", text }))) setText("");
            }}
          >
            {answered && <p className="rounded-2xl bg-smoke p-3 font-bold" data-testid="my-answer">Tu respuesta: {p.myAnswer}</p>}
            <input className="input" maxLength={140} value={text} onChange={(e) => setText(e.target.value)} placeholder={answered ? "Cambiar respuesta" : "Tu respuesta"} data-testid="quiz-input" />
            <button className="btn w-full text-ink" style={{ background: meta.color }} disabled={busy || !text.trim()} data-testid="quiz-send">
              {answered ? "Cambiar" : "Mandar"}
            </button>
          </form>
        )}
        <Waiting done={p.answeredIds.length} total={friends.filter((x) => x.online).length} label="amigos respondieron" />
        <p className="mt-1 text-center text-xs font-bold text-bone/40">{p.groomAnswered ? `${view.names.groom} ya respondió` : `Esperando a ${view.names.groom}`}</p>
        {iAmGroom && (
          <button className="btn mt-4 w-full border-2 border-smoke text-bone/70" onClick={() => send({ type: "quizSkip" })} data-testid="quiz-skip">
            No aplica / saltear
          </button>
        )}
      </div>
    );
  }

  const canJudge = p.step === "reveal" && (iAmGroom || (view.me?.isHost && !view.players.some((x) => x.isGroom && x.online)));
  const answers: [string, string][] = Object.entries(p.answers ?? {});
  return (
    <div>
      <RoundHead meta={meta} round={p.round} total={p.total} deadline={null} serverNow={serverNow} />
      <p className="text-lg font-bold text-bone/60">{p.question}</p>
      <div className="card mt-4 animate-pop p-5" style={{ borderColor: meta.color }}>
        <Kicker color={meta.color}>Respuesta de {view.names.groom}</Kicker>
        <div className="font-display mt-2 text-5xl" data-testid="groom-answer">{p.groomAnswer}</div>
      </div>
      <div className="mt-4 space-y-2">
        {answers.length === 0 && <p className="font-bold text-bone/50">Nadie arriesgó nada.</p>}
        {answers.map(([id, a], i) => {
          const ok = p.correct.includes(id);
          const pl = playerOf(view, id);
          return (
            <div key={id} className="animate-rise flex items-center gap-3 rounded-2xl border-2 p-3" style={{ borderColor: ok ? "#2BFF88" : "#26262C", animationDelay: `${200 + i * 80}ms` }}>
              <Avatar name={pl?.name ?? "?"} color={pl?.color ?? 0} size={36} />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-bone/50">{pl?.name}</div>
                <div className="break-words text-lg font-extrabold">{a}</div>
              </div>
              {canJudge ? (
                <button
                  data-testid={`judge-${pl?.name}`}
                  onClick={() => send({ type: "quizJudge", playerId: id, correct: !ok })}
                  className="h-12 w-12 shrink-0 rounded-xl border-2 text-2xl"
                  style={{ borderColor: ok ? "#2BFF88" : "#26262C", background: ok ? "#2BFF88" : "transparent" }}
                  aria-label={ok ? "Marcar incorrecta" : "Marcar correcta"}
                >
                  {ok ? "✓" : ""}
                </button>
              ) : (
                <span className="text-2xl">{ok ? "✅" : p.step === "scored" ? "❌" : ""}</span>
              )}
            </div>
          );
        })}
      </div>
      {p.step === "reveal" && (
        <>
          {canJudge ? (
            <button className="btn mt-6 w-full text-ink" style={{ background: meta.color }} disabled={busy} onClick={() => send({ type: "quizConfirm" })} data-testid="quiz-confirm">
              Confirmar correcciones
            </button>
          ) : (
            <p className="mt-6 text-center font-bold text-bone/50">{view.names.groom} está corrigiendo. Tocá lo que esté bien o “casi”.</p>
          )}
        </>
      )}
      {p.step === "scored" && (
        <>
          <p className="mt-5 text-center text-lg font-extrabold">{view.names.groom}: contá la historia completa 🎤</p>
          <HostNext {...props} color={meta.color} />
        </>
      )}
    </div>
  );
}

// ================================================================ PRONTUARIO
type Prompts = { categories: { id: string; name: string; emoji?: string }[]; prompts: { id: string; category: string; text: string; level: number }[]; starters: string[] };

export function Prontuario(props: GameProps & { inspiration: Prompts }) {
  const { view, send, busy, serverNow, inspiration } = props;
  const p = view.phase as any;
  const meta = GAME_META.prontuario;
  useRevealFx(`${p.idx}-${p.step}`, p.step === "reveal");
  const me = view.me!.id;

  if (p.step === "write") return <ProntuarioWrite {...props} />;

  if (p.step === "guess") {
    return (
      <div>
        <RoundHead meta={meta} deadline={p.deadline} serverNow={serverNow} />
        <Kicker>Confesión {p.idx + 1} de {p.deckSize}</Kicker>
        <div className="card mt-3 animate-pop p-6" style={{ borderColor: meta.color }}>
          <p className="text-2xl font-extrabold leading-snug" data-testid="confession">“{p.text}”</p>
        </div>
        <p className="mb-3 mt-5 text-sm font-bold text-bone/50">
          {p.isMine ? "Es la tuya. Votá a cualquiera para disimular. Nadie vio nada." : "¿Quién se mandó esta?"}
        </p>
        <PlayerPick players={view.players.filter((x) => x.id !== me)} selected={p.myGuess} onPick={(id) => send({ type: "guess", target: id })} color={meta.color} testid="guess" />
        <Waiting done={p.votedCount} total={view.players.filter((x) => x.online).length} />
      </div>
    );
  }

  const author = playerOf(view, p.author);
  const gc: Record<string, number> = p.guessCounts ?? {};
  const max = Math.max(1, ...Object.values(gc));
  return (
    <div>
      <RoundHead meta={meta} deadline={null} serverNow={serverNow} />
      <p className="text-lg font-bold italic text-bone/60">“{p.text}”</p>
      <div className="my-6 flex flex-col items-center gap-3 text-center">
        <Kicker color={meta.color}>Confesá</Kicker>
        <span className="animate-pop" style={{ animationDelay: "300ms" }}>
          <Avatar name={author?.name ?? "?"} color={author?.color ?? 0} size={96} />
        </span>
        <div className="font-display animate-pop text-6xl" style={{ color: meta.color, animationDelay: "500ms" }} data-testid="author">{author?.name}</div>
        <p className="text-xl font-extrabold">{p.author === me ? "Te agarraron (o no). Contá la historia completa." : "Que cuente la historia completa 🎤"}</p>
      </div>
      <div className="card space-y-3 p-4">
        {Object.entries(gc)
          .sort((a, b) => b[1] - a[1])
          .map(([id, c], i) => (
            <Bar key={id} value={c} max={max} color={id === p.author ? meta.color : "#555"} delay={600 + i * 100} label={`${nameOf(view, id)}${id === p.author ? " ✓" : ""}`} />
          ))}
      </div>
      <p className="mt-3 text-center text-sm font-bold text-bone/60">
        {p.rightIds.length ? `Detectives: ${p.rightIds.map((id: string) => nameOf(view, id)).join(", ")} (+150)` : "Nadie lo descubrió. Prontuario limpio… por ahora."}
      </p>
      <HostNext {...props} color={meta.color} label={p.idx + 1 >= p.deckSize ? "Cerrar el prontuario" : "Siguiente confesión"} />
      <span hidden>{inspiration.categories.length}</span>
    </div>
  );
}

function ProntuarioWrite(props: GameProps & { inspiration: Prompts }) {
  const { view, send, busy, inspiration } = props;
  const p = view.phase as any;
  const meta = GAME_META.prontuario;
  const [text, setText] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const level = view.settings.intensity;
  const pool = inspiration.prompts.filter((x) => x.level <= level && !skipped.includes(x.category) && (!cat || x.category === cat));
  const prompt = pool.length ? pool[idx % pool.length] : null;
  const fillN = (t: string) => t.replaceAll("{novio}", view.names.groom).replaceAll("{novia}", view.names.bride);
  useEffect(() => setIdx(Math.floor(Math.random() * 1000)), [cat]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    const ok = editing ? await send({ type: "editConfession", id: editing, text }) : await send({ type: "confess", text, category: prompt?.category });
    if (ok) {
      setText("");
      setEditing(null);
    }
  }

  return (
    <div>
      <Kicker color={meta.color}>El Prontuario</Kicker>
      <Big className="mt-2">Confesá.</Big>
      <p className="mt-2 font-semibold text-bone/60">Escribí una anécdota real tuya: papelón, cita desastrosa, noche que se fue de mambo. Es anónima: los demás tienen que adivinar quién fue.</p>

      <div className="card mt-5 p-4">
        <div className="flex items-center justify-between">
          <Kicker>Inspiración (solo la ves vos)</Kicker>
          <button className="text-sm font-black" style={{ color: meta.color }} onClick={() => setIdx((i) => i + 1 + Math.floor(Math.random() * 7))} data-testid="another-prompt">
            Otra 🎲
          </button>
        </div>
        <p className="mt-2 min-h-[3.5rem] text-xl font-extrabold leading-snug">{prompt ? fillN(prompt.text) : "Saltaste todo. Escribí lo que quieras."}</p>
        <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto pb-1">
          <button onClick={() => setCat(null)} className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-bold ${!cat ? "bg-prontuario text-ink" : "bg-smoke"}`}>Todas</button>
          {inspiration.categories
            .filter((c) => !skipped.includes(c.id))
            .map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-bold ${cat === c.id ? "bg-prontuario text-ink" : "bg-smoke"}`}>
                {c.emoji} {c.name}
              </button>
            ))}
        </div>
        {cat && (
          <button className="mt-2 text-xs font-bold text-bone/40 underline" onClick={() => { setSkipped([...skipped, cat]); setCat(null); }}>
            Esta categoría no, gracias
          </button>
        )}
      </div>

      <form onSubmit={submit} className="mt-4 space-y-2">
        <textarea
          className="input min-h-[140px] resize-none"
          maxLength={400}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={inspiration.starters[idx % inspiration.starters.length] ?? "Una vez…"}
          data-testid="confession-input"
        />
        <div className="flex gap-2">
          {!text && (
            <button type="button" className="btn shrink-0 bg-smoke text-base" onClick={() => setText(fillN(inspiration.starters[idx % inspiration.starters.length] ?? "") + " ")}>
              Arrancame
            </button>
          )}
          <button className="btn flex-1 text-ink" style={{ background: meta.color }} disabled={busy || !text.trim()} data-testid="confess">
            {editing ? "Guardar cambios" : "Mandar al prontuario"}
          </button>
        </div>
        <p className="text-right text-xs font-bold text-bone/30">{text.length}/400</p>
      </form>

      {p.mine.length > 0 && (
        <div className="mt-4 space-y-2">
          <Kicker>Tus confesiones ({p.mine.length}/5)</Kicker>
          {p.mine.map((c: { id: string; text: string }) => (
            <div key={c.id} className="rounded-2xl bg-smoke p-3">
              <p className="font-semibold">{c.text}</p>
              <div className="mt-2 flex gap-4 text-sm font-bold">
                <button className="text-prontuario" onClick={() => { setEditing(c.id); setText(c.text); }}>Editar</button>
                <button className="text-tribunal" onClick={() => send({ type: "deleteConfession", id: c.id })}>Borrar</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-6 rounded-2xl border-2 border-dashed border-smoke p-4 text-center">
        <div className="font-display text-4xl" data-testid="confession-count">{p.totalSubmitted}</div>
        <div className="text-sm font-bold text-bone/50">confesiones de {p.authorsCount} de {view.players.length} jugadores</div>
      </div>
      {view.me?.isHost && (
        <button className="btn mt-4 w-full text-ink" style={{ background: meta.color }} disabled={busy || p.totalSubmitted < 2} onClick={() => send({ type: "startGuessing" })} data-testid="start-guessing">
          Abrir el prontuario →
        </button>
      )}
    </div>
  );
}
