import { describe, expect, it } from "vitest";
import { createParty, joinParty, getView, act } from "@/lib/rooms";
import type { Action } from "@/lib/types";

type P = { playerId: string; token: string; name: string };

async function party(n = 11, opts: Record<string, unknown> = {}) {
  const host = await createParty({ hostName: "Host", groomName: "Juan", roundSeconds: 60, rounds: 2, ...opts });
  const players: P[] = [{ ...host, name: "Host" }];
  const names = ["Juan", "Pepe", "Tincho", "Facu", "Nacho", "Lucho", "Santi", "Rama", "Gonza", "Mati", "Fede", "Toto"];
  for (let i = 1; i < n; i++) {
    const j = await joinParty(host.code, { name: names[i - 1] });
    players.push({ ...j, name: names[i - 1] });
  }
  return { code: host.code, players };
}
const A = (code: string, p: P, action: Action) => act(code, p.playerId, p.token, action);
const V = (code: string, p: P) => getView(code, p.playerId, p.token);

describe("rooms", () => {
  it("creates, joins and identifies the groom by name", async () => {
    const { code, players } = await party(11);
    const v = await V(code, players[0]);
    expect(v.players).toHaveLength(11);
    expect(v.players.filter((p) => p.isGroom).map((p) => p.name)).toEqual(["Juan"]);
    expect(v.me?.isHost).toBe(true);
  });

  it("rejects wrong tokens and duplicate online names", async () => {
    const { code, players } = await party(3);
    await expect(getView(code, players[1].playerId, "nope")).rejects.toThrow();
    await expect(joinParty(code, { name: "juan" })).rejects.toThrow(/ya está jugando/);
  });

  it("tribunal: secret simultaneous votes, reveal, verdict, scoring", async () => {
    const { code, players } = await party(11);
    const [host] = players;
    await A(code, host, { type: "start" });
    await A(code, host, { type: "startGame", game: "tribunal", rounds: 2 });
    const target = players[3];
    // everyone votes at once
    await Promise.all(
      players.map((p, i) => A(code, p, { type: "vote", target: p === target ? players[4].playerId : target.playerId })),
    );
    // duplicate vote is idempotent
    await A(code, players[1], { type: "vote", target: target.playerId });
    const v = await V(code, players[2]);
    const ph = v.phase as any;
    expect(ph.step).toBe("reveal");
    expect(ph.accused).toEqual([target.playerId]);
    expect(ph.counts[target.playerId]).toBe(10);
    // verdict
    await A(code, host, { type: "startVerdict" });
    await Promise.all(players.filter((p) => p !== target).map((p) => A(code, p, { type: "verdict", verdict: "inocente" })));
    const v2 = (await V(code, host)).phase as any;
    expect(v2.step).toBe("verdictReveal");
    expect(v2.verdict).toBe("inocente");
    // voting points are withheld until the block ends (no vote leak via leaderboard)
    let lb = (await V(code, host)).leaderboard;
    expect(lb.find((x) => x.id === players[1].playerId)!.tribunal).toBe(0);
    await A(code, host, { type: "toMenu" });
    lb = (await V(code, host)).leaderboard;
    expect(lb.find((x) => x.id === target.playerId)!.tribunal).toBe(150);
    expect(lb.find((x) => x.id === players[1].playerId)!.tribunal).toBe(100);
  });

  it("tribunal: votes are not visible before reveal", async () => {
    const { code, players } = await party(4);
    await A(code, players[0], { type: "start" });
    await A(code, players[0], { type: "startGame", game: "tribunal" });
    await A(code, players[1], { type: "vote", target: players[2].playerId });
    const v = await V(code, players[3]);
    const raw = JSON.stringify(v);
    expect((v.phase as any).counts).toBeNull();
    expect((v.phase as any).myVote).toBeNull();
    expect(raw).not.toContain(`"${players[1].playerId}":"${players[2].playerId}"`);
    await expect(A(code, players[1], { type: "vote", target: players[1].playerId })).rejects.toThrow();
  });

  it("dilema: groom vote and matches", async () => {
    const { code, players } = await party(5);
    await A(code, players[0], { type: "start" });
    await A(code, players[0], { type: "startGame", game: "dilema", rounds: 1 });
    const groom = players[1];
    await A(code, groom, { type: "dilemaVote", choice: "a" });
    await A(code, players[0], { type: "dilemaVote", choice: "a" });
    await A(code, players[2], { type: "dilemaVote", choice: "b" });
    await A(code, players[3], { type: "dilemaVote", choice: "b" });
    await A(code, players[4], { type: "dilemaVote", choice: "a" });
    const ph = (await V(code, players[2])).phase as any;
    expect(ph.step).toBe("reveal");
    expect(ph.result.groom).toBe("a");
    expect(ph.result.a).toBe(3);
    expect(new Set(ph.result.matched)).toEqual(new Set([players[0].playerId, players[4].playerId]));
    await A(code, players[0], { type: "next" });
    expect((await V(code, players[0])).phase.kind).toBe("menu");
  });

  it("quiz: groom answers, friends guess, groom approves", async () => {
    const { code, players } = await party(4);
    const groom = players[1];
    await A(code, players[0], { type: "start" });
    await A(code, players[0], { type: "startGame", game: "quiz", rounds: 1 });
    let ph = (await V(code, groom)).phase as any;
    if (ph.type === "choice") {
      await A(code, groom, { type: "quizSkip" });
      ph = (await V(code, groom)).phase as any;
    }
    // friends' answers hidden from the groom before reveal
    await A(code, players[0], { type: "quizAnswer", text: "En un boliche" });
    expect(((await V(code, groom)).phase as any).answers).toBeNull();
    await A(code, players[2], { type: "quizAnswer", text: "en la facu" });
    await A(code, groom, { type: "quizAnswer", text: "En la facu" });
    await A(code, players[3], { type: "quizAnswer", text: "Por Tinder" });
    ph = (await V(code, groom)).phase as any;
    expect(ph.step).toBe("reveal");
    expect(ph.correct).toEqual([players[2].playerId]);
    await expect(A(code, players[3], { type: "quizJudge", playerId: players[3].playerId, correct: true })).rejects.toThrow();
    await A(code, groom, { type: "quizJudge", playerId: players[3].playerId, correct: true });
    await A(code, groom, { type: "quizConfirm" });
    const lb = (await V(code, groom)).leaderboard;
    expect(lb.find((x) => x.id === players[3].playerId)!.quiz).toBe(200);
    expect(lb.find((x) => x.id === players[0].playerId)!.quiz).toBe(0);
  });

  it("prontuario: anonymity and author exclusion", async () => {
    const { code, players } = await party(5);
    await A(code, players[0], { type: "start" });
    await A(code, players[0], { type: "startGame", game: "prontuario" });
    for (const p of players) await A(code, p, { type: "confess", text: `Confesion de ${p.name}` });
    // double tap dedupe
    await A(code, players[2], { type: "confess", text: `Confesion de ${players[2].name}` });
    let v = await V(code, players[3]);
    expect((v.phase as any).mine).toHaveLength(1);
    expect((v.phase as any).totalSubmitted).toBe(5);
    await A(code, players[0], { type: "startGuessing" });
    for (const viewer of players) {
      const raw = JSON.stringify(await V(code, viewer));
      // no other player's id appears linked to the confession
      expect(raw).not.toContain("authorId");
    }
    const views = await Promise.all(players.map((p) => V(code, p)));
    const authorIdx = views.findIndex((x) => (x.phase as any).isMine);
    expect(authorIdx).toBeGreaterThanOrEqual(0);
    expect(views.filter((x) => (x.phase as any).isMine)).toHaveLength(1);
    const author = players[authorIdx];
    await Promise.all(players.map((p) => A(code, p, { type: "guess", target: author.playerId === p.playerId ? players[(authorIdx + 1) % 5].playerId : author.playerId })));
    v = await V(code, players[0]);
    expect((v.phase as any).step).toBe("reveal");
    expect((v.phase as any).author).toBe(author.playerId);
    const lb = v.leaderboard;
    for (const p of players) if (p !== author) expect(lb.find((x) => x.id === p.playerId)!.prontuario).toBe(150);
  });

  it("missions: 3 private, claim, validation, reroll, groom pool, weighting", async () => {
    const { code, players } = await party(11);
    await A(code, players[0], { type: "start" });
    const views = await Promise.all(players.map((p) => V(code, p)));
    const all = views.flatMap((v) => v.missions!.active.map((m) => m.text));
    for (const v of views) expect(v.missions!.active).toHaveLength(3);
    expect(new Set(all).size).toBe(all.length); // no overlap
    const p = players[2];
    const m = views[2].missions!.active[0];
    await A(code, p, { type: "missionReroll", iid: views[2].missions!.active[1].iid });
    let v = await V(code, p);
    expect(v.missions!.rerollsLeft).toBe(2);
    await A(code, p, { type: "missionClaim", iid: m.iid });
    await A(code, p, { type: "missionClaim", iid: m.iid }); // idempotent retry
    v = await V(code, p);
    expect(v.missions!.active).toHaveLength(3);
    const other = await V(code, players[3]);
    const claim = other.missions!.toReview.find((c) => c.playerId === p.playerId)!;
    expect(claim).toBeTruthy();
    expect(JSON.stringify(other)).not.toContain(views[2].missions!.active[2].text);
    await expect(A(code, p, { type: "claimReview", claimId: claim.id, ok: true })).rejects.toThrow();
    await A(code, players[3], { type: "claimReview", claimId: claim.id, ok: true });
    const lb = (await V(code, p)).leaderboard.find((x) => x.id === p.playerId)!;
    expect(lb.misiones).toBe(m.points);
    expect(lb.total).toBe(Math.round(m.points! * 0.5));
  });

  it("host transfer, kick, reclaim identity, late join, end awards", async () => {
    const { code, players } = await party(4);
    await A(code, players[0], { type: "start" });
    const late = await joinParty(code, { name: "Tardío" });
    const lv = await getView(code, late.playerId, late.token);
    expect(lv.missions!.active).toHaveLength(3);
    expect(lv.phase.kind).toBe("menu");
    await A(code, players[0], { type: "transferHost", to: players[2].playerId });
    expect((await V(code, players[2])).me?.isHost).toBe(true);
    await expect(A(code, players[0], { type: "startGame", game: "tribunal" })).rejects.toThrow();
    await A(code, players[2], { type: "endParty" });
    const end = (await V(code, players[1])).phase as any;
    expect(end.kind).toBe("end");
    expect(end.awards).toHaveLength(8);
  });

  it("despedida mode runs through the playlist", async () => {
    const { code, players } = await party(4, { mode: "despedida", rounds: 2 });
    await A(code, players[0], { type: "start" });
    const v = await V(code, players[0]);
    expect(v.phase.kind).toBe("tribunal");
    expect(v.playlist).toEqual({ idx: 0, total: 9 });
    for (let i = 0; i < 2; i++) {
      await A(code, players[0], { type: "closeVoting" });
      await A(code, players[0], { type: "next" });
    }
    expect((await V(code, players[0])).phase.kind).toBe("quiz");
    await A(code, players[0], { type: "pause" });
    expect((await V(code, players[0])).paused).toBe(true);
    await A(code, players[0], { type: "resume" });
    await A(code, players[0], { type: "skip" }); // replaces question
    await A(code, players[0], { type: "toMenu" });
    expect((await V(code, players[0])).phase.kind).toBe("menu");
  });

  it("review fixes: reclaim, kick, stale actions, groomless quiz, despedida resume", async () => {
    const { code, players } = await party(5, { mode: "despedida", rounds: 2 });
    const [host] = players;
    // reclaim needs explicit confirmation and the old player offline
    await expect(joinParty(code, { name: "Pepe" })).rejects.toThrow();
    // kicked players can't come back under the same name
    await A(code, host, { type: "kick", playerId: players[4].playerId });
    await expect(joinParty(code, { name: players[4].name })).rejects.toThrow(/sacó/);
    await A(code, host, { type: "start" });
    let v = await V(code, host);
    expect(v.phase.kind).toBe("tribunal");
    // stale "skip" from an old phase is ignored
    const oldKey = v.phaseKey;
    await A(code, host, { type: "closeVoting" });
    await A(code, host, { type: "next" });
    const q2 = (await V(code, host)).phase as any;
    await A(code, host, { type: "skip", at: oldKey });
    expect(((await V(code, host)).phase as any).question).toBe(q2.question);
    // late vote for an old round is rejected
    await expect(A(code, players[2], { type: "vote", target: host.playerId, at: oldKey })).rejects.toThrow(/cambió/);
    // skip during verdict reveals the verdict instead of killing the game
    await A(code, players[2], { type: "vote", target: players[3].playerId });
    await A(code, host, { type: "closeVoting" });
    await A(code, host, { type: "startVerdict" });
    await A(code, host, { type: "skip" });
    expect(((await V(code, host)).phase as any).step).toBe("verdictReveal");
    await A(code, host, { type: "next" });
    // quiz without the groom answering: host can move on
    v = await V(code, host);
    expect(v.phase.kind).toBe("quiz");
    expect((v.phase as any).round).toBe(1);
    await A(code, host, { type: "closeVoting" });
    expect(((await V(code, host)).phase as any).round).toBe(2);
    // toMenu then "Modo despedida" resumes instead of restarting
    await A(code, host, { type: "toMenu" });
    await A(code, host, { type: "setMode", mode: "despedida" });
    v = await V(code, host);
    expect(v.phase.kind).toBe("dilema");
    expect(v.playlist!.idx).toBe(2);
  });
});
