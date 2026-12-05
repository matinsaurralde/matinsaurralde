"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import inspiration from "@/content/prontuario.json";
import type { View } from "@/lib/view";
import type { Action, SyncGame } from "@/lib/types";
import { api, clearSession, loadSession, saveSession, Session, useRoom } from "./useRoom";
import { Avatar, Big, GAME_META, Kicker, PLAYER_COLORS } from "./ui";
import { Dilema, Prontuario, Quiz, Tribunal } from "./games";
import { Missions } from "./Missions";

type Tab = "game" | "missions" | "ranking";

export default function Room({ code }: { code: string }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => setSession(loadSession(code)), [code]);
  const kicked = useCallback(() => {
    clearSession(code);
    setSession(null);
  }, [code]);

  if (session === undefined) return <Splash />;
  if (!session) return <Join code={code} onJoined={(s) => { saveSession(code, s); setSession(s); }} />;
  return <Game code={code} session={session} onKicked={kicked} />;
}

function Splash({ text = "Cargando…" }: { text?: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center">
      <div className="font-display animate-pulse text-5xl text-tribunal">{text}</div>
    </main>
  );
}

// ================================================================ JOIN
function Join({ code, onJoined }: { code: string; onJoined: (s: Session) => void }) {
  const [name, setName] = useState("");
  const [groom, setGroom] = useState(false);
  const [reclaim, setReclaim] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <main className="grain mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-10 pt-12">
      <Kicker color="#FF3B30">Sala {code}</Kicker>
      <h1 className="font-display mt-3 text-7xl leading-[0.85]">
        Mala <span className="text-tribunal">Junta</span>
      </h1>
      <p className="mt-4 text-lg font-semibold text-bone/70">Poné tu nombre o apodo y adentro. Sin cuentas, sin vueltas.</p>
      <form
        className="mt-8 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          if (!name.trim()) return setErr("Poné un nombre");
          setBusy(true);
          try {
            const r = await api(`/api/rooms/${code}/join`, { name, wantsGroom: groom, reclaim });
            onJoined({ playerId: r.playerId, token: r.token });
          } catch (e) {
            const msg = (e as Error).message;
            if (msg === "RECLAIM") {
              setReclaim(true);
              setErr(null);
            } else setErr(msg);
            setBusy(false);
          }
        }}
      >
        <input className="input text-2xl" autoFocus maxLength={20} value={name} onChange={(e) => { setName(e.target.value); setReclaim(false); }} placeholder="Tu nombre" data-testid="join-name" />
        <label className="flex items-center justify-between rounded-2xl border-2 border-smoke px-4 py-4 font-extrabold">
          <span>💍 Soy el novio</span>
          <input type="checkbox" className="h-6 w-6 accent-[#FF5FA2]" checked={groom} onChange={(e) => setGroom(e.target.checked)} />
        </label>
        {reclaim && (
          <p className="rounded-2xl bg-dilema/15 p-3 font-bold text-dilema" data-testid="reclaim-msg">
            Ya hay un “{name}” en la sala, desconectado. Si sos vos (cambiaste de celu), recuperá tu lugar. Si no, elegí otro nombre.
          </p>
        )}
        <button className="btn w-full bg-tribunal text-ink" disabled={busy} data-testid="join-btn">
          {busy ? "Entrando…" : reclaim ? "Soy yo, recuperar mi lugar" : "Mandarme al frente"}
        </button>
        {err && <p className="rounded-2xl bg-tribunal/15 p-3 font-bold text-tribunal" data-testid="join-error">{err}</p>}
      </form>
      <p className="mt-auto pt-10 text-center text-xs font-semibold text-bone/35">Si ya estabas y cambiaste de celu, poné el mismo nombre.</p>
    </main>
  );
}

// ================================================================ GAME SHELL
function Game({ code, session, onKicked }: { code: string; session: Session; onKicked: () => void }) {
  const { view, offline, error, setError, busy, send, serverNow } = useRoom(code, session, onKicked);
  const [tab, setTab] = useState<Tab>("game");
  const [night, setNight] = useState(false);
  const [hostOpen, setHostOpen] = useState(false);

  useEffect(() => {
    setNight(localStorage.getItem("mj:night") === "1");
  }, []);
  const setNightP = (v: boolean) => {
    localStorage.setItem("mj:night", v ? "1" : "0");
    setNight(v);
    if (v) setTab("missions");
  };
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 3500);
    return () => clearTimeout(t);
  }, [error, setError]);

  if (!view) return <Splash text={offline ? "Sin señal…" : "Cargando…"} />;
  const phase = view.phase as any;
  const gameKey = ["tribunal", "dilema", "quiz", "prontuario"].includes(phase.kind) ? (phase.kind as SyncGame) : null;
  const accent = gameKey ? GAME_META[gameKey].color : "#FF3B30";
  const reviewCount = view.missions?.toReview.length ?? 0;

  return (
    <main className={`mx-auto min-h-dvh max-w-md ${night ? "bg-black" : "grain"}`}>
      <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-smoke bg-ink/95 px-4 py-3 backdrop-blur">
        <div className="min-w-0">
          <div className="truncate text-sm font-black">{view.settings.partyName}</div>
          <div className="text-xs font-bold text-bone/40">
            Sala <span className="text-bone" data-testid="room-code">{view.code}</span> · {view.players.filter((p) => p.online).length}/{view.players.length} conectados
          </div>
        </div>
        <div className="flex items-center gap-2">
          {offline && <span className="rounded-full bg-tribunal px-2 py-1 text-xs font-black text-ink" data-testid="offline">sin señal</span>}
          {view.paused && <span className="rounded-full bg-dilema px-2 py-1 text-xs font-black text-ink">pausa</span>}
          {view.me?.isHost && (
            <button onClick={() => setHostOpen(true)} className="rounded-full bg-bone px-3 py-1.5 text-sm font-black text-ink" data-testid="host-menu">
              Anfitrión
            </button>
          )}
          <span title={view.me?.name}>
            <Avatar name={view.me?.name ?? "?"} color={view.players.find((p) => p.id === view.me?.id)?.color ?? 0} size={34} />
          </span>
        </div>
      </header>

      <section className="px-5 pb-32 pt-5">
        {tab === "game" && <GameArea view={view} send={send} busy={busy} serverNow={serverNow} />}
        {tab === "missions" && <Missions view={view} send={send} busy={busy} night={night} setNight={setNightP} />}
        {tab === "ranking" && <Ranking view={view} />}
      </section>

      {error && (
        <div className="fixed inset-x-4 bottom-24 z-30 mx-auto max-w-md animate-rise rounded-2xl bg-tribunal p-4 font-extrabold text-ink" data-testid="error">
          {error}
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-20 mx-auto grid max-w-md grid-cols-3 gap-1 border-t border-smoke bg-ink/95 px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-2 backdrop-blur">
        {(
          [
            ["game", gameKey ? GAME_META[gameKey].short : "Juego", accent],
            ["missions", "Misiones", "#2BFF88"],
            ["ranking", "Ranking", "#FFD60A"],
          ] as const
        ).map(([k, l, c]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            data-testid={`tab-${k}`}
            className="relative rounded-xl py-3 text-base font-black"
            style={{ background: tab === k ? c : "transparent", color: tab === k ? "#0B0B0D" : "rgba(244,239,230,.7)" }}
          >
            {l}
            {k === "missions" && reviewCount > 0 && (
              <span className="absolute right-2 top-1 rounded-full bg-dilema px-1.5 text-xs text-ink">{reviewCount}</span>
            )}
          </button>
        ))}
      </nav>

      {hostOpen && view.me?.isHost && <HostPanel view={view} send={send} busy={busy} onClose={() => setHostOpen(false)} />}
    </main>
  );
}

function GameArea({ view, send, busy, serverNow }: { view: View; send: (a: Action) => Promise<boolean>; busy: boolean; serverNow: () => number }) {
  const phase = view.phase as any;
  const props = { view, send, busy, serverNow };
  const content = (() => {
    switch (phase.kind) {
      case "lobby":
        return <Lobby {...props} />;
      case "menu":
        return <Menu {...props} />;
      case "tribunal":
        return <Tribunal {...props} />;
      case "dilema":
        return <Dilema {...props} />;
      case "quiz":
        return <Quiz {...props} />;
      case "prontuario":
        return <Prontuario {...props} inspiration={inspiration as any} />;
      case "end":
        return <End view={view} />;
      default:
        return null;
    }
  })();
  return (
    <div key={`${phase.kind}-${phase.round ?? ""}-${phase.idx ?? ""}`} className="animate-rise">
      {view.paused && phase.kind !== "lobby" && (
        <div className="mb-4 rounded-2xl bg-dilema p-3 text-center font-black text-ink">Pausa. Andá a buscar hielo.</div>
      )}
      {content}
    </div>
  );
}

// ================================================================ LOBBY
function Lobby({ view, send, busy }: { view: View; send: (a: Action) => Promise<boolean>; busy: boolean }) {
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const url = typeof window !== "undefined" ? `${window.location.origin}/r/${view.code}` : "";
  useEffect(() => {
    if (url) QRCode.toDataURL(url, { margin: 1, width: 520, color: { dark: "#0B0B0D", light: "#F4EFE6" } }).then(setQr);
  }, [url]);
  const groom = view.players.find((p) => p.isGroom);
  return (
    <div>
      <Kicker color="#FF3B30">Escaneá y entrá</Kicker>
      <div className="mt-3 flex items-center gap-4">
        <div className="w-40 shrink-0 overflow-hidden rounded-2xl bg-bone p-2">{qr ? <img src={qr} alt={`QR para entrar a la sala ${view.code}`} className="w-full" /> : <div className="aspect-square" />}</div>
        <div>
          <div className="text-xs font-bold uppercase tracking-widest text-bone/50">Código</div>
          <div className="font-display text-6xl tracking-wider" data-testid="lobby-code">{view.code}</div>
          <button
            className="mt-2 rounded-full bg-smoke px-3 py-2 text-sm font-black"
            onClick={async () => {
              try {
                if (navigator.share) await navigator.share({ title: "Mala Junta", text: `Entrá a la despedida: ${view.code}`, url });
                else {
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                }
              } catch {}
            }}
          >
            {copied ? "¡Copiado!" : "Compartir link"}
          </button>
        </div>
      </div>

      <div className="mt-8 flex items-end justify-between">
        <Big>La junta</Big>
        <span className="font-display text-4xl text-tribunal" data-testid="player-count">{view.players.length}</span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {view.players.map((p, i) => (
          <div key={p.id} className="flex animate-pop items-center gap-2 rounded-2xl bg-coal p-2.5" style={{ animationDelay: `${i * 40}ms` }}>
            <Avatar name={p.name} color={p.color} size={36} />
            <div className="min-w-0">
              <div className="truncate font-extrabold">{p.name}</div>
              <div className="text-xs font-bold text-bone/40">
                {p.isGroom ? "💍 el novio" : p.isHost ? "anfitrión" : p.online ? "listo" : "desconectado"}
              </div>
            </div>
          </div>
        ))}
      </div>
      {!groom && <p className="mt-4 rounded-2xl bg-quiz/15 p-3 font-bold text-quiz">Falta marcar al novio. Que entre con “Soy el novio” o el anfitrión lo marca en el menú.</p>}
      {view.me?.isHost ? (
        <button className="btn mt-8 w-full bg-tribunal text-2xl text-ink" disabled={busy || view.players.length < 2} onClick={() => send({ type: "start" })} data-testid="start">
          Que arranque el quilombo
        </button>
      ) : (
        <p className="mt-8 text-center text-lg font-bold text-bone/60">Esperando que el anfitrión arranque…</p>
      )}
      <p className="mt-3 text-center text-sm font-bold text-bone/40">
        {view.mode === "despedida" ? "Modo despedida: la app arma la noche." : "Modo libre: el anfitrión elige cada juego."}
      </p>
    </div>
  );
}

// ================================================================ MENU
function Menu({ view, send, busy }: { view: View; send: (a: Action) => Promise<boolean>; busy: boolean }) {
  const games: SyncGame[] = ["tribunal", "quiz", "dilema", "prontuario"];
  if (!view.me?.isHost) {
    return (
      <div className="pt-6 text-center">
        <Big>Ahora elige el anfitrión</Big>
        <p className="mt-4 font-bold text-bone/60">Mientras tanto, mirá tus misiones secretas 👀</p>
        <div className="mt-8 grid grid-cols-2 gap-2">
          {games.map((g) => (
            <div key={g} className="rounded-2xl p-4 text-left text-ink" style={{ background: GAME_META[g].color }}>
              <div className="text-2xl">{GAME_META[g].emoji}</div>
              <div className="font-display mt-1 text-xl">{GAME_META[g].name}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div>
      <Kicker>Anfitrión</Kicker>
      <Big className="mt-2">¿A qué jugamos?</Big>
      <div className="mt-6 space-y-3">
        {games.map((g) => (
          <button
            key={g}
            disabled={busy}
            data-testid={`game-${g}`}
            onClick={() => send({ type: "startGame", game: g, rounds: view.settings.rounds })}
            className="block w-full rounded-3xl p-5 text-left text-ink transition-transform active:scale-[.98]"
            style={{ background: GAME_META[g].color }}
          >
            <div className="flex items-center justify-between">
              <span className="font-display text-3xl">{GAME_META[g].name}</span>
              <span className="text-3xl">{GAME_META[g].emoji}</span>
            </div>
            <p className="mt-1 font-bold opacity-75">{GAME_META[g].tagline}</p>
          </button>
        ))}
      </div>
      <button className="btn mt-4 w-full border-2 border-bone" disabled={busy} onClick={() => send({ type: "setMode", mode: "despedida" })} data-testid="despedida-mode">
        🎬 Modo despedida (la app arma la noche)
      </button>
      <button className="btn mt-3 w-full bg-smoke" disabled={busy} onClick={() => confirm("¿Terminar la despedida y ver los premios?") && send({ type: "endParty" })} data-testid="end-party">
        Terminar y ver premios
      </button>
    </div>
  );
}

// ================================================================ RANKING
function Ranking({ view }: { view: View }) {
  const [game, setGame] = useState<"total" | "tribunal" | "dilema" | "quiz" | "prontuario" | "misiones">("total");
  const rows = [...view.leaderboard].sort((a: any, b: any) => b[game] - a[game]);
  const top = rows[0] ? (rows[0] as any)[game] : 0;
  return (
    <div>
      <Big>Ranking</Big>
      <div className="-mx-1 mt-4 flex gap-1.5 overflow-x-auto pb-1">
        {(["total", "tribunal", "quiz", "dilema", "prontuario", "misiones"] as const).map((g) => (
          <button
            key={g}
            onClick={() => setGame(g)}
            className="shrink-0 rounded-full px-3 py-2 text-sm font-black"
            style={{ background: game === g ? (g === "total" ? "#F4EFE6" : GAME_META[g].color) : "#26262C", color: game === g ? "#0B0B0D" : undefined }}
          >
            {g === "total" ? "General" : GAME_META[g].short}
          </button>
        ))}
      </div>
      <div className="mt-4 space-y-2" data-testid="leaderboard">
        {rows.map((r: any, i) => {
          const p = view.players.find((x) => x.id === r.id);
          const v = r[game];
          return (
            <div key={r.id} className={`flex items-center gap-3 rounded-2xl p-3 ${r.id === view.me?.id ? "bg-smoke" : "bg-coal"}`}>
              <span className="font-display w-8 text-center text-3xl" style={{ color: i === 0 && v > 0 ? "#FFD60A" : undefined }}>{i + 1}</span>
              <Avatar name={r.name} color={p?.color ?? 0} size={36} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-extrabold">{r.name}{p?.isGroom ? " 💍" : ""}</div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink">
                  <div className="h-full rounded-full" style={{ width: `${top ? (v / top) * 100 : 0}%`, background: PLAYER_COLORS[(p?.color ?? 0) % 12] }} />
                </div>
              </div>
              <span className="font-display text-3xl tabular-nums">{v}</span>
            </div>
          );
        })}
      </div>
      {game === "total" && <p className="mt-4 text-xs font-semibold text-bone/40">Las misiones cuentan {Math.round((view.missions?.weight ?? 0.5) * 100)}% en el general, para que el boliche no se coma todo.</p>}
      {view.feed.length > 0 && (
        <div className="mt-8">
          <Kicker>Lo último</Kicker>
          <ul className="mt-2 space-y-1 text-sm font-semibold text-bone/60">
            {view.feed.map((f, i) => (
              <li key={i}>· {f.text}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ================================================================ END / RECAP
function End({ view }: { view: View }) {
  const awards = (view.phase as any).awards as { key: string; title: string; desc: string; playerId: string | null; value: number }[];
  const nameOf = (id: string | null) => view.players.find((p) => p.id === id)?.name ?? "—";
  const top = view.leaderboard.slice(0, 5);

  async function download() {
    const W = 1080, H = 1920;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    g.fillStyle = "#0B0B0D";
    g.fillRect(0, 0, W, H);
    const colors = ["#FF3B30", "#FFD60A", "#FF5FA2", "#A66BFF", "#2BFF88"];
    colors.forEach((col, i) => {
      g.fillStyle = col;
      g.fillRect(80 + i * 188, 80, 170, 18);
    });
    await document.fonts.ready;
    const display = getComputedStyle(document.documentElement).getPropertyValue("--font-display") || "Impact";
    g.fillStyle = "#F4EFE6";
    g.font = `150px ${display}, Impact, sans-serif`;
    g.fillText("MALA", 80, 290);
    g.fillStyle = "#FF3B30";
    g.fillText("JUNTA", 80, 440);
    g.fillStyle = "#F4EFE6";
    g.font = "bold 44px system-ui, sans-serif";
    g.fillText(view.settings.partyName.slice(0, 36), 80, 520);
    let y = 640;
    g.font = `64px ${display}, Impact, sans-serif`;
    g.fillStyle = "#FFD60A";
    g.fillText("PREMIOS DE LA NOCHE", 80, y);
    y += 40;
    for (const a of awards.filter((x) => x.playerId)) {
      y += 100;
      g.fillStyle = "rgba(244,239,230,.6)";
      g.font = "bold 34px system-ui, sans-serif";
      g.fillText(a.title.toUpperCase(), 80, y);
      g.fillStyle = "#F4EFE6";
      g.font = `58px ${display}, Impact, sans-serif`;
      g.fillText(nameOf(a.playerId).toUpperCase(), 80, y + 58);
    }
    y += 170;
    g.fillStyle = "#2BFF88";
    g.font = `64px ${display}, Impact, sans-serif`;
    g.fillText("PODIO", 80, y);
    top.slice(0, 3).forEach((r, i) => {
      y += 80;
      g.fillStyle = "#F4EFE6";
      g.font = "bold 48px system-ui, sans-serif";
      g.fillText(`${i + 1}. ${r.name} — ${r.total}`, 80, y);
    });
    g.fillStyle = "rgba(244,239,230,.4)";
    g.font = "bold 30px system-ui, sans-serif";
    g.fillText("Lo que pasó en Carlos Paz, queda en Carlos Paz.", 80, H - 90);
    const a = document.createElement("a");
    a.download = `mala-junta-${view.code}.png`;
    a.href = c.toDataURL("image/png");
    a.click();
  }

  return (
    <div>
      <Kicker color="#FFD60A">Fin de la despedida</Kicker>
      <Big className="mt-2">Premios de la noche</Big>
      <div className="mt-6 space-y-3">
        {awards.map((a, i) => (
          <div key={a.key} className="card animate-rise p-4" style={{ animationDelay: `${i * 140}ms` }} data-testid="award">
            <div className="text-xs font-black uppercase tracking-widest text-bone/50">{a.title}</div>
            <div className="font-display mt-1 text-4xl" style={{ color: ["#FF3B30", "#FFD60A", "#FF5FA2", "#2BFF88", "#A66BFF", "#3DA9FF", "#FF9F0A", "#F4EFE6"][i] }}>
              {a.playerId ? nameOf(a.playerId) : "Desierto"}
            </div>
            {a.playerId && <div className="text-sm font-bold text-bone/40">{a.value} {a.desc}</div>}
          </div>
        ))}
      </div>
      <div className="card mt-6 p-4">
        <Kicker>Podio</Kicker>
        {top.map((r, i) => (
          <div key={r.id} className="mt-2 flex justify-between text-xl font-extrabold">
            <span>{i + 1}. {r.name}</span>
            <span className="font-display">{r.total}</span>
          </div>
        ))}
      </div>
      <button className="btn mt-6 w-full bg-dilema text-ink" onClick={download} data-testid="download-recap">
        Descargar recap 📸
      </button>
      <p className="mt-3 text-center text-xs font-semibold text-bone/40">El recap no incluye confesiones ni datos de nadie. Esto queda entre nosotros.</p>
    </div>
  );
}

// ================================================================ HOST PANEL
function HostPanel({ view, send, busy, onClose }: { view: View; send: (a: Action) => Promise<boolean>; busy: boolean; onClose: () => void }) {
  const phase = view.phase as any;
  const inGame = ["tribunal", "dilema", "quiz", "prontuario"].includes(phase.kind);
  const voting = (phase.kind === "tribunal" && (phase.step === "vote" || phase.step === "verdict")) || (phase.kind === "dilema" && phase.step === "vote") || (phase.kind === "quiz" && phase.step === "answer") || (phase.kind === "prontuario" && phase.step === "guess");
  const [secs, setSecs] = useState(view.settings.roundSeconds);
  const [intensity, setIntensity] = useState(view.settings.intensity);
  const run = async (a: Action) => {
    if (await send(a)) onClose();
  };
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/70" onClick={onClose}>
      <div className="mx-auto max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-coal p-5 pb-10" onClick={(e) => e.stopPropagation()} data-testid="host-panel">
        <div className="flex items-center justify-between">
          <Big className="text-4xl">Anfitrión</Big>
          <button onClick={onClose} className="text-3xl font-black" aria-label="Cerrar">×</button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {voting && <button className="btn bg-tribunal text-base text-ink" disabled={busy} onClick={() => run({ type: "closeVoting" })} data-testid="close-voting">Cerrar votación ya</button>}
          {inGame && <button className="btn bg-smoke text-base" disabled={busy} onClick={() => run({ type: "skip" })} data-testid="skip">{voting && phase.kind !== "prontuario" ? "Otra pregunta" : "Saltar juego"}</button>}
          {inGame && voting && <button className="btn bg-smoke text-base" disabled={busy} onClick={() => confirm("¿Saltar este juego entero?") && run({ type: "toMenu" })}>Cortar juego</button>}
          {phase.kind !== "lobby" && (view.paused ? (
            <button className="btn bg-dilema text-base text-ink" disabled={busy} onClick={() => run({ type: "resume" })} data-testid="resume">Seguir</button>
          ) : (
            <button className="btn bg-smoke text-base" disabled={busy} onClick={() => run({ type: "pause" })} data-testid="pause">Pausa</button>
          ))}
          {phase.kind !== "lobby" && phase.kind !== "menu" && <button className="btn bg-smoke text-base" disabled={busy} onClick={() => run({ type: "toMenu" })} data-testid="to-menu">Menú principal</button>}
          {phase.kind !== "lobby" && phase.kind !== "end" && <button className="btn bg-smoke text-base" disabled={busy} onClick={() => confirm("¿Terminar y ver premios?") && run({ type: "endParty" })}>Terminar</button>}
        </div>

        <div className="mt-6">
          <Kicker>Ajustes</Kicker>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {([1, 2, 3] as const).map((v) => (
              <button key={v} onClick={() => setIntensity(v)} className={`rounded-xl py-3 font-extrabold ${intensity === v ? "bg-tribunal text-ink" : "bg-smoke"}`}>
                {["Tranqui", "Picante", "Sin filtro"][v - 1]}
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <select className="input" value={secs} onChange={(e) => setSecs(+e.target.value)} aria-label="Segundos por ronda">
              {[20, 30, 45, 60, 90, 120, 180].map((s) => <option key={s} value={s}>{s} segundos por ronda</option>)}
            </select>
            <button className="btn bg-bone text-base text-ink" disabled={busy} onClick={() => run({ type: "updateSettings", settings: { roundSeconds: secs, intensity } })}>OK</button>
          </div>
        </div>

        <div className="mt-6">
          <Kicker>Jugadores</Kicker>
          <div className="mt-2 space-y-2">
            {view.players.map((p) => (
              <div key={p.id} className="flex items-center gap-2 rounded-2xl bg-ink p-2">
                <Avatar name={p.name} color={p.color} size={32} />
                <span className="flex-1 truncate font-bold">
                  {p.name} {p.isGroom && "💍"} {!p.online && <span className="text-xs text-bone/40">(off)</span>}
                </span>
                {!p.isGroom && <button className="rounded-lg bg-quiz/20 px-2 py-1.5 text-xs font-black text-quiz" onClick={() => run({ type: "setGroom", playerId: p.id })} data-testid={`set-groom-${p.name}`}>Es el novio</button>}
                {p.id !== view.me?.id && <button className="rounded-lg bg-smoke px-2 py-1.5 text-xs font-black" onClick={() => run({ type: "transferHost", to: p.id })}>Anfitrión</button>}
                {p.id !== view.me?.id && <button className="rounded-lg bg-tribunal/20 px-2 py-1.5 text-xs font-black text-tribunal" onClick={() => confirm(`¿Echar a ${p.name}?`) && run({ type: "kick", playerId: p.id })}>Echar</button>}
              </div>
            ))}
          </div>
        </div>
        <button
          className="mt-6 w-full text-sm font-bold text-bone/40 underline"
          onClick={() => {
            const m = localStorage.getItem("mj:mute") === "1";
            localStorage.setItem("mj:mute", m ? "0" : "1");
            alert(m ? "Sonido activado" : "Sonido apagado");
          }}
        >
          Sonido on/off
        </button>
      </div>
    </div>
  );
}
