"use client";
import { useEffect, useState } from "react";

export const PLAYER_COLORS = [
  "#FF3B30", "#FFD60A", "#2BFF88", "#3DA9FF", "#FF5FA2", "#A66BFF",
  "#FF9F0A", "#64FFDA", "#FF6B6B", "#C6FF00", "#00E5FF", "#FFAB91",
];

export const GAME_META = {
  tribunal: { name: "El Tribunal de Amigos", short: "Tribunal", color: "#FF3B30", emoji: "⚖️", tagline: "Votá sin códigos. Alguien va a tener que presentar su defensa." },
  dilema: { name: "Elegí tu Desgracia", short: "Desgracia", color: "#FFD60A", emoji: "🫠", tagline: "Dos opciones horribles. El novio también vota." },
  quiz: { name: "El Último Día de Libertad", short: "Quiz del novio", color: "#FF5FA2", emoji: "💍", tagline: "¿Quién conoce de verdad al novio?" },
  prontuario: { name: "El Prontuario", short: "Prontuario", color: "#A66BFF", emoji: "🕵️", tagline: "Confesá anónimo. Los demás adivinan quién fue." },
  misiones: { name: "Misiones Secretas", short: "Misiones", color: "#2BFF88", emoji: "🎯", tagline: "Corren toda la noche, en paralelo." },
} as const;
export type GameId = keyof typeof GAME_META;

export function Avatar({ name, color, size = 44 }: { name: string; color: number; size?: number }) {
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-display text-ink"
      style={{ width: size, height: size, background: PLAYER_COLORS[color % 12], fontSize: size * 0.42 }}
      aria-hidden
    >
      {initials}
    </span>
  );
}

export function Countdown({ deadline, serverNow, color = "#F4EFE6" }: { deadline: number | null; serverNow: () => number; color?: string }) {
  const [now, setNow] = useState(serverNow());
  useEffect(() => {
    const t = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(t);
  }, [serverNow]);
  if (!deadline) return null;
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  const urgent = left <= 5;
  return (
    <div
      className={`font-display text-4xl tabular-nums ${urgent ? "animate-pulse" : ""}`}
      style={{ color: urgent ? "#FF3B30" : color }}
      aria-live="polite"
      data-testid="countdown"
    >
      {left}
    </div>
  );
}

export function Big({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <h1 className={`font-display text-[2.6rem] leading-[0.95] sm:text-6xl ${className}`}>{children}</h1>;
}

export function Kicker({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <div className="text-xs font-black uppercase tracking-[0.25em]" style={{ color: color ?? "rgba(244,239,230,.55)" }}>
      {children}
    </div>
  );
}

export function Waiting({ done, total, label = "votaron" }: { done: number; total: number; label?: string }) {
  return (
    <div className="mt-4 text-center text-sm font-bold text-bone/60" data-testid="waiting">
      {done}/{total} {label}
    </div>
  );
}

export function PlayerPick({
  players,
  selected,
  onPick,
  disabledIds = [],
  color,
  testid = "pick",
}: {
  players: { id: string; name: string; color: number; isGroom?: boolean }[];
  selected: string | null;
  onPick: (id: string) => void;
  disabledIds?: string[];
  color: string;
  testid?: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {players.map((p) => {
        const sel = selected === p.id;
        const dis = disabledIds.includes(p.id);
        return (
          <button
            key={p.id}
            disabled={dis}
            data-testid={`${testid}-${p.name}`}
            onClick={() => onPick(p.id)}
            className="flex min-h-[60px] items-center gap-2 rounded-2xl border-2 px-3 py-2 text-left font-extrabold transition-transform active:scale-95 disabled:opacity-30"
            style={{ borderColor: sel ? color : "#26262C", background: sel ? color : "#16161A", color: sel ? "#0B0B0D" : undefined }}
          >
            <Avatar name={p.name} color={p.color} size={34} />
            <span className="truncate">
              {p.name}
              {p.isGroom ? " 💍" : ""}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Bar({ value, max, color, label, delay = 0 }: { value: number; max: number; color: string; label: React.ReactNode; delay?: number }) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <div className="animate-rise" style={{ animationDelay: `${delay}ms` }}>
      <div className="mb-1 flex items-center justify-between text-sm font-bold">
        <span className="truncate">{label}</span>
        <span className="font-display text-xl">{value}</span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-smoke">
        <div className="h-full origin-left animate-grow rounded-full" style={{ width: `${pct}%`, background: color, animationDelay: `${delay}ms` }} />
      </div>
    </div>
  );
}

export function beep(freq = 660, ms = 90) {
  try {
    if (localStorage.getItem("mj:mute") === "1") return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = freq;
    o.type = "square";
    g.gain.value = 0.04;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + ms / 1000);
    o.onended = () => ctx.close();
  } catch {}
}
export function buzz(pattern: number | number[] = [30, 40, 30]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {}
}
