// Builds the flat content.json used by the content review page.
const r = (f) => require("../content/" + f + ".json");
const T = r("tribunal"), D = r("dilemas"), P = r("prontuario"), Q = r("ultimo-dia"), M = r("misiones");
const lines = [];
for (const x of T) lines.push({ g: "tribunal", id: x.id, text: x.text, level: x.level, group: x.tag });
for (const x of D) lines.push({ g: "dilema", id: x.id, text: "A. " + x.a + "\nB. " + x.b, level: x.level });
const cat = Object.fromEntries(P.categories.map((c) => [c.id, c.name]));
for (const x of P.prompts) lines.push({ g: "prontuario", id: x.id, text: x.text, level: x.level, group: cat[x.category] });
P.starters.forEach((s, i) => lines.push({ g: "prontuario", id: "s" + String(i + 1).padStart(2, "0"), text: s, level: 1, group: "Frases para arrancar" }));
const ch = Object.fromEntries(Q.chapters.map((c) => [c.id, c.name]));
for (const x of Q.questions) lines.push({ g: "quiz", id: x.id, text: x.text, level: x.level, group: ch[x.chapter], options: x.options || null });
const dl = { facil: "Fácil · 100", intermedia: "Intermedia · 250", dificil: "Difícil · 500", legendaria: "Legendaria · 1000" };
const ty = { chamuyo: "Chamuyo", coincidencias: "Coincidencias", social: "Habilidades sociales", boliche: "Boliche", aventura: "Aventura", networking: "Networking absurdo", grupal: "Desafío grupal", observacion: "Observación" };
for (const x of M) lines.push({ g: x.groom ? "novio" : "misiones", id: x.id, text: x.text, level: x.level, group: dl[x.difficulty], tags: [ty[x.type] || x.type, x.mode === "duo" ? "Dúo" : x.mode === "grupo" ? "Grupal" : "Solo"] });
require("fs").writeFileSync(process.argv[2], JSON.stringify(lines));
console.log(lines.length);
