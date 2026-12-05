"use client";
// Polling client: resilient to bad boliche connectivity. Polls every ~1.2s
// while visible (slower in background), retries actions (they're idempotent
// server-side), and keeps the last good state on screen when offline.
import { useCallback, useEffect, useRef, useState } from "react";
import type { View } from "@/lib/view";
import type { Action } from "@/lib/types";

export type Session = { playerId: string; token: string };
const key = (code: string) => `mj:${code.toUpperCase()}`;

export function loadSession(code: string): Session | null {
  try {
    const raw = localStorage.getItem(key(code));
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}
export function saveSession(code: string, s: Session) {
  localStorage.setItem(key(code), JSON.stringify(s));
  localStorage.setItem("mj:last", code.toUpperCase());
}
export function clearSession(code: string) {
  localStorage.removeItem(key(code));
}

async function fetchJson(url: string, init: RequestInit & { timeout?: number } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), init.timeout ?? 8000);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || "Error"), { status: res.status });
    return data;
  } finally {
    clearTimeout(t);
  }
}

export async function api(path: string, body?: unknown) {
  return fetchJson(path, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

export function useRoom(code: string, session: Session | null, onKicked: () => void) {
  const [view, setView] = useState<View | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const offset = useRef(0); // serverNow - clientNow
  const lastVersion = useRef(0);
  const inflight = useRef(false);
  const phaseKeyRef = useRef<string | null>(null);

  const headers = useCallback(
    () => ({ "content-type": "application/json", "x-player": session?.playerId ?? "", "x-token": session?.token ?? "" }),
    [session],
  );

  const accept = useCallback((v: View) => {
    offset.current = v.serverNow - Date.now();
    lastVersion.current = v.version;
    phaseKeyRef.current = v.phaseKey;
    setView(v);
    setOffline(false);
  }, []);

  const poll = useCallback(async () => {
    if (!session || inflight.current) return;
    inflight.current = true;
    try {
      const v = await fetchJson(`/api/rooms/${code}/state`, { headers: headers(), timeout: 7000 });
      accept(v);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 401 || status === 404) onKicked();
      else setOffline(true);
    } finally {
      inflight.current = false;
    }
  }, [code, session, headers, accept, onKicked]);

  useEffect(() => {
    if (!session) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      await poll();
      if (stop) return;
      const hidden = typeof document !== "undefined" && document.hidden;
      timer = setTimeout(loop, hidden ? 6000 : 1200);
    };
    loop();
    const wake = () => {
      if (!document.hidden) poll();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [session, poll]);

  const send = useCallback(
    async (action: Action): Promise<boolean> => {
      if (!session) return false;
      setBusy(true);
      setError(null);
      // Bind the action to the phase on screen so late retries can't hit the next round.
      const bound = { ...action, at: action.at ?? phaseKeyRef.current ?? undefined };
      try {
        for (let attempt = 0; ; attempt++) {
          try {
            const v = await fetchJson(`/api/rooms/${code}/action`, {
              method: "POST",
              headers: headers(),
              body: JSON.stringify({ action: bound }),
              timeout: 9000,
            });
            accept(v);
            if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(15);
            return true;
          } catch (e) {
            const status = (e as { status?: number }).status;
            if (status && status < 500) {
              setError((e as Error).message);
              if (status === 401) onKicked();
              return false;
            }
            if (attempt >= 3) {
              setError("Sin señal. Probá de nuevo en un toque.");
              setOffline(true);
              return false;
            }
            await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          }
        }
      } finally {
        setBusy(false);
      }
    },
    [code, session, headers, accept, onKicked],
  );

  const serverNow = useCallback(() => Date.now() + offset.current, []);
  return { view, offline, error, setError, busy, send, serverNow, refresh: poll };
}
