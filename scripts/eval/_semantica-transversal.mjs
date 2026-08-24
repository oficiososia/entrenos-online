/** TEMPORAL/SOLO LECTURA — ¿los mismos papeles aparecen en bici y carrera? */
import { loadAll, TYPE_TO_DISC } from "../../../historico-tp/extraccion/_script/csvlib.mjs";
import { classifySession, maxZone } from "../../../historico-tp/extraccion/_script/segmenta.mjs";

const RE_TEC = /t[eé]cnic|drill|cadencia|\bcad\b|rpm|skipping|talones|zancada|multisalto|educativ|movilidad|core/i;
const RE_PROG = /prog(?:resiv|resion)?/i;
const RE_TOQUE = /\bprog\w*\s*\.?\s*\d\s*-\s*\d|\btope\b|all\s*out|al\s*100\s*%|\bsprint/i;

for (const DISC of ["ciclismo", "carrera"]) {
  const filas = loadAll().filter((r) => TYPE_TO_DISC[r.workoutType] === DISC && r.description);
  let n = 0, conCal = 0, nTramos = 0;
  const papeles = { entrada: 0, tecnica: 0, aproximacion: 0, activacion: 0 };
  const secs = new Map();
  const ejemplos = [];
  for (const r of filas) {
    const res = classifySession(r.description, DISC);
    if (!(res.forma === "completa" || res.forma === "ritual_activacion")) continue;
    n++;
    const cal = res.islands.filter((_, i) => res.roles[i] === "preparation" || res.roles[i] === "activation").map((x) => x.text);
    if (!cal.length) continue;
    conCal++;
    const seq = cal.map((t) => {
      const z = maxZone(t) ?? 0;
      let p;
      if (RE_TOQUE.test(t)) p = "activacion";
      else if (RE_TEC.test(t)) p = "tecnica";
      else if (z >= 2 || RE_PROG.test(t)) p = "aproximacion";
      else p = "entrada";
      papeles[p]++; nTramos++;
      return { p, t };
    });
    const s = seq.map((x) => ({ entrada: "E", tecnica: "T", aproximacion: "A", activacion: "X" })[x.p]).join("");
    secs.set(s, (secs.get(s) ?? 0) + 1);
    if (ejemplos.length < 6 && cal.length > 1) ejemplos.push(`${s}  ::  ${cal.join("  |  ")}`);
  }
  console.log(`\n=== ${DISC.toUpperCase()} ===`);
  console.log(`  sesiones emitibles=${n}  con calentamiento=${conCal}  tramos=${nTramos}`);
  console.log(`  tramos por papel: ` + Object.entries(papeles).map(([k, v]) => `${k}=${v} (${nTramos ? ((100 * v) / nTramos).toFixed(0) : 0}%)`).join("  "));
  console.log(`  secuencias: ` + [...secs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `${k}:${v}`).join("  "));
  console.log(`  tramos por calentamiento (media): ${conCal ? (nTramos / conCal).toFixed(2) : "—"}`);
  console.log("  ejemplos:");
  for (const e of ejemplos) console.log(`    ${e.slice(0, 150)}`);
}
