// Full party with 11 independent phones (browser contexts).
import { test, expect, Browser, BrowserContext, Page } from "@playwright/test";

const NAMES = ["Mati", "Juan", "Pepe", "Tincho", "Facu", "Nacho", "Lucho", "Santi", "Rama", "Gonza", "Fede"];
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };

type Phone = { name: string; ctx: BrowserContext; page: Page };

async function phone(browser: Browser, name: string): Promise<Phone> {
  const ctx = await browser.newContext(PHONE);
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  return { name, ctx, page };
}

const phase = async (p: Page) =>
  p.evaluate(async () => {
    const code = location.pathname.split("/").pop()!;
    const s = JSON.parse(localStorage.getItem(`mj:${code}`)!);
    const r = await fetch(`/api/rooms/${code}/state`, { headers: { "x-player": s.playerId, "x-token": s.token } });
    return r.json();
  });

test("11 amigos juegan una despedida completa", async ({ browser }) => {
  // ---------- host creates the room
  const host = await phone(browser, "Mati");
  await host.page.goto("/");
  await host.page.getByRole("button", { name: "Crear sala" }).click();
  await host.page.fill("#hostName", "Mati");
  await host.page.fill("#groomName", "Juan");
  await host.page.getByRole("button", { name: "Modo libre" }).click();
  await host.page.selectOption("#secs", "60");
  await host.page.getByRole("button", { name: "Que arranque el quilombo" }).click();
  await expect(host.page.getByTestId("lobby-code")).toBeVisible();
  const code = (await host.page.getByTestId("lobby-code").textContent())!.trim();
  expect(code).toMatch(/^[A-Z0-9]{4}$/);

  // ---------- 9 friends join at the same time (one arrives late)
  const others = await Promise.all(NAMES.slice(1, 10).map((n) => phone(browser, n)));
  await Promise.all(
    others.map(async (o) => {
      await o.page.goto(`/r/${code}`);
      await o.page.getByTestId("join-name").fill(o.name);
      await o.page.getByTestId("join-btn").click();
      await expect(o.page.getByTestId("room-code")).toHaveText(code);
    }),
  );
  await expect(host.page.getByTestId("player-count")).toHaveText("10");
  // duplicate name while online is rejected
  const dup = await phone(browser, "dup");
  await dup.page.goto(`/r/${code}`);
  await dup.page.getByTestId("join-name").fill("pepe");
  await dup.page.getByTestId("join-btn").click();
  await expect(dup.page.getByTestId("join-error")).toContainText("ya está jugando");
  await dup.ctx.close();

  const all = [host, ...others];
  const byName = (n: string) => all.find((x) => x.name === n)!;
  const groom = byName("Juan");
  await expect(groom.page.getByText("💍 el novio")).toBeVisible();

  // ---------- start: everyone gets 3 private missions
  await host.page.getByTestId("start").click();
  await expect(host.page.getByTestId("game-tribunal")).toBeVisible();

  // ---------- late arrival
  const late = await phone(browser, "Fede");
  await late.page.goto(`/r/${code}`);
  await late.page.getByTestId("join-name").fill("Fede");
  await late.page.getByTestId("join-btn").click();
  await expect(late.page.getByText("Ahora elige el anfitrión")).toBeVisible();
  all.push(late);
  expect(all).toHaveLength(11);

  // ---------- TRIBUNAL: 11 simultaneous secret votes
  await host.page.getByTestId("game-tribunal").click();
  await Promise.all(all.map((p) => expect(p.page.getByTestId("vote-Pepe").or(p.page.getByTestId("vote-Tincho")).first()).toBeVisible()));
  // refresh mid-round keeps identity
  await byName("Santi").page.reload();
  await expect(byName("Santi").page.getByTestId("vote-Pepe")).toBeVisible();
  // nobody can see partial results
  const partial = await phase(byName("Rama").page);
  expect(partial.phase.counts).toBeNull();
  await Promise.all(
    all.map((p) => p.page.getByTestId(p.name === "Pepe" ? "vote-Tincho" : "vote-Pepe").click()),
  );
  await Promise.all(all.map((p) => expect(p.page.getByTestId("accused")).toHaveText("Pepe", { timeout: 15000 })));
  const t = await phase(host.page);
  expect(t.phase.counts[t.players.find((x: any) => x.name === "Pepe").id]).toBe(10);
  // verdict
  await host.page.getByTestId("start-verdict").click();
  await Promise.all(all.filter((p) => p.name !== "Pepe").map((p) => p.page.getByTestId("verdict-culpable").click()));
  await Promise.all(all.map((p) => expect(p.page.getByTestId("verdict")).toHaveText("CULPABLE", { timeout: 15000 })));
  await host.page.getByTestId("host-menu").click();
  await host.page.getByTestId("to-menu").click();

  // ---------- QUIZ (último día de libertad)
  await host.page.getByTestId("game-quiz").click();
  await expect(groom.page.getByText("Respondé la verdad")).toBeVisible();
  // skip choice questions to exercise free text
  for (let i = 0; i < 10 && (await groom.page.getByTestId("quiz-input").count()) === 0; i++) {
    await groom.page.getByTestId("quiz-skip").click();
    await groom.page.waitForTimeout(300);
  }
  await groom.page.getByTestId("quiz-input").fill("En la facu");
  await groom.page.getByTestId("quiz-send").click();
  await expect(groom.page.getByTestId("my-answer")).toContainText("En la facu");
  const friends = all.filter((p) => p !== groom);
  // groom's answer is not visible to friends before reveal
  expect((await phase(byName("Pepe").page)).phase.groomAnswer).toBeNull();
  await Promise.all(
    friends.map(async (p, i) => {
      await p.page.getByTestId("quiz-input").fill(i % 3 === 0 ? "en la facu" : i % 3 === 1 ? "En un boliche de Córdoba" : "Por Tinder");
      await p.page.getByTestId("quiz-send").click();
    }),
  );
  await expect(groom.page.getByTestId("groom-answer")).toHaveText("En la facu", { timeout: 15000 });
  // groom approves a semantically close answer
  await groom.page.getByTestId("judge-Pepe").click();
  await groom.page.getByTestId("quiz-confirm").click();
  await expect(host.page.getByTestId("next")).toBeVisible();
  const q = await phase(host.page);
  const pepeQuiz = q.leaderboard.find((x: any) => x.name === "Pepe").quiz;
  expect(pepeQuiz).toBe(200);
  await host.page.getByTestId("host-menu").click();
  await host.page.getByTestId("to-menu").click();

  // ---------- DILEMA
  await host.page.getByTestId("game-dilema").click();
  await Promise.all(all.map((p, i) => p.page.getByTestId(i % 2 ? "dilema-a" : "dilema-b").click()));
  await Promise.all(all.map((p) => expect(p.page.getByTestId("groom-pick")).toBeVisible({ timeout: 15000 })));
  await host.page.getByTestId("host-menu").click();
  await host.page.getByTestId("to-menu").click();

  // ---------- PRONTUARIO: anonymous confessions
  await host.page.getByTestId("game-prontuario").click();
  await Promise.all(
    all.map(async (p) => {
      await p.page.getByTestId("another-prompt").click();
      await p.page.getByTestId("confession-input").fill(`Una vez ${p.name} se quedó dormido en el bondi y terminó en Cosquín`);
      await p.page.getByTestId("confess").click();
      await expect(p.page.getByText("Tus confesiones (1/5)")).toBeVisible();
    }),
  );
  await expect(host.page.getByTestId("confession-count")).toHaveText("11");
  // leak check: capture every payload a non-author sees during guessing
  const payloads: string[] = [];
  byName("Rama").page.on("response", async (r) => {
    if (r.url().includes("/state") || r.url().includes("/action")) payloads.push(await r.text().catch(() => ""));
  });
  await host.page.getByTestId("start-guessing").click();
  await Promise.all(all.map((p) => expect(p.page.getByTestId("confession")).toBeVisible()));
  const states = await Promise.all(all.map((p) => phase(p.page)));
  expect(states.filter((s) => s.phase.isMine)).toHaveLength(1);
  for (const s of states) {
    expect(JSON.stringify(s)).not.toContain("authorId");
    expect(s.phase.author).toBeNull();
  }
  const authorName = all[states.findIndex((s) => s.phase.isMine)].name;
  expect(states[0].phase.text).toContain(authorName);
  await Promise.all(
    all.map((p) => p.page.getByTestId(`guess-${p.name === authorName ? (authorName === "Pepe" ? "Tincho" : "Pepe") : authorName}`).click()),
  );
  await Promise.all(all.map((p) => expect(p.page.getByTestId("author")).toHaveText(authorName, { timeout: 15000 })));
  for (const raw of payloads) {
    const j = raw ? JSON.parse(raw) : null;
    if (j?.phase?.kind === "prontuario" && j.phase.step === "guess") expect(j.phase.author).toBeNull();
  }
  await host.page.getByTestId("host-menu").click();
  await host.page.getByTestId("to-menu").click();

  // ---------- MISIONES: night mode, claim, peer validation
  const tincho = byName("Tincho");
  await tincho.page.getByTestId("tab-missions").click();
  await expect(tincho.page.getByTestId("mission")).toHaveCount(3);
  await tincho.page.getByTestId("night-toggle").click();
  await tincho.page.getByTestId("claim").first().click();
  await tincho.page.getByTestId("claim-confirm").click();
  await expect(tincho.page.getByTestId("mission")).toHaveCount(3);
  const facu = byName("Facu");
  await facu.page.getByTestId("tab-missions").click();
  await expect(facu.page.getByTestId("review")).toHaveCount(1);
  await facu.page.getByTestId("review-ok").click();
  await expect(facu.page.getByTestId("review")).toHaveCount(0);
  const m = await phase(tincho.page);
  expect(m.leaderboard.find((x: any) => x.name === "Tincho").misiones).toBeGreaterThanOrEqual(100);
  // groom gets his own pool (never chamuyo)
  const gs = await phase(groom.page);
  expect(gs.missions.active.every((x: any) => x.type !== "Chamuyo")).toBe(true);
  // missions are private
  const tinchoTexts = m.missions.active.map((x: any) => x.text);
  const facuRaw = JSON.stringify(await phase(facu.page));
  for (const tx of tinchoTexts) expect(facuRaw).not.toContain(tx);

  // ---------- intermittent network: offline phone recovers
  await byName("Lucho").ctx.setOffline(true);
  await expect(byName("Lucho").page.getByTestId("offline")).toBeVisible({ timeout: 15000 });
  await byName("Lucho").ctx.setOffline(false);
  await expect(byName("Lucho").page.getByTestId("offline")).toHaveCount(0, { timeout: 15000 });

  // ---------- host disconnects -> someone else takes over
  await host.ctx.close();
  await expect
    .poll(async () => (await phase(byName("Pepe").page)).players.find((x: any) => x.isHost)?.name, { timeout: 40000 })
    .not.toBe("Mati");
  const newHostName = (await phase(byName("Pepe").page)).players.find((x: any) => x.isHost).name;
  const newHost = byName(newHostName);
  expect(newHost.name).not.toBe("Juan");
  await newHost.page.getByTestId("tab-game").click();
  await expect(newHost.page.getByTestId("end-party")).toBeVisible({ timeout: 15000 });

  // ---------- end of the night
  await newHost.page.getByTestId("end-party").click();
  await expect(byName("Pepe").page.getByTestId("award")).toHaveCount(8, { timeout: 15000 });
  await expect(byName("Pepe").page.getByText("El más acusado")).toBeVisible();
  const end = await phase(byName("Pepe").page);
  const acusado = end.phase.awards.find((a: any) => a.key === "acusado");
  expect(end.players.find((x: any) => x.id === acusado.playerId).name).toBe("Pepe");
  await byName("Pepe").page.screenshot({ path: "test-results/recap.png", fullPage: true });

  for (const p of all) await p.ctx.close().catch(() => {});
});
