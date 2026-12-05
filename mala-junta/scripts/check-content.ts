// Content QA: counts, unique ids, lengths, placeholders, banned AI-isms.
import { DILEMAS, MISIONES, PRONTUARIO, QUIZ, TRIBUNAL } from "../lib/content";

let errors = 0;
const fail = (m: string) => { errors++; console.log("✗", m); };
const BANNED = [/épic/i, /inolvidable/i, /en una escala/i, /aventura única/i, /\bvosotros\b/i, /\btú\b/i, /\bpuedes\b/i, /\btienes\b/i, /\bCruz\b/, /ligar/i, /\bcoger\b/i];
function check(name: string, items: { id: string }[], texts: (x: any) => string[], max: number, min: number) {
  if (items.length < min) fail(`${name}: ${items.length} < ${min}`);
  const ids = new Set<string>();
  const seen = new Set<string>();
  for (const it of items) {
    if (ids.has(it.id)) fail(`${name}: id duplicado ${it.id}`);
    ids.add(it.id);
    for (const [i, t] of texts(it).entries()) {
      if (t.length > max) fail(`${name} ${it.id}: muy largo (${t.length})`);
      const k = t.toLowerCase().replace(/[^a-záéíóúñ ]/g, "");
      if (name === "quiz" && i > 0) continue; // options repeat on purpose ("{novio}", "Sí")
      if (seen.has(k)) fail(`${name} ${it.id}: repetido`);
      seen.add(k);
      for (const b of BANNED) if (b.test(t)) fail(`${name} ${it.id}: "${t}" contiene ${b}`);
      if (/\{(?!novio\}|novia\})/.test(t)) fail(`${name} ${it.id}: placeholder raro`);
    }
  }
  console.log(`✓ ${name}: ${items.length}`);
  return items.length;
}
let total = 0;
total += check("tribunal", TRIBUNAL, (x) => [x.text], 130, 120);
total += check("dilemas", DILEMAS, (x) => [x.a, x.b], 140, 80);
total += check("prontuario", PRONTUARIO.prompts, (x) => [x.text], 160, 100);
total += check("quiz", QUIZ.questions, (x) => [x.text, ...(x.options ?? [])], 120, 70);
total += check("misiones", MISIONES.filter((m) => !m.groom), (x) => [x.text], 140, 120);
total += check("misiones novio", MISIONES.filter((m) => m.groom), (x) => [x.text], 140, 20);
for (const m of MISIONES) if (m.groom && m.type === "chamuyo") fail(`misión del novio con chamuyo: ${m.id}`);
for (const p of PRONTUARIO.prompts) if (!PRONTUARIO.categories.some((c) => c.id === p.category)) fail(`categoría inexistente ${p.id}`);
for (const q of QUIZ.questions) if (!QUIZ.chapters.some((c) => c.id === q.chapter)) fail(`capítulo inexistente ${q.id}`);
console.log(`Total: ${total} ítems curados`);
if (errors) { console.log(`${errors} problemas`); process.exit(1); }
