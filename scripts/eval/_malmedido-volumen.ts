/**
 * ¿SUMA LA ESTRUCTURA LO QUE SUMA SU TEXTO?
 *
 * Evaluador MÍNIMO de su notación, escrito a propósito sin usar el parser de
 * la app: si el parser se equivoca, preguntarle al parser no lo descubre. Solo
 * sabe hacer una cosa —multiplicar y sumar— y por eso se puede confiar en él
 * como segunda opinión.
 *
 *   3x(2x100Z6 C/1'50 + 6x25Z6 C/30")R=200Z1
 *     → 3 * (2*100 + 6*25) + 200 = 3*350 + 200 = 1250 m de nado
 *
 * Los descansos escritos en TIEMPO (`r=15"`, `C/1'50`) no suman metros: se
 * ignoran. Los escritos en METROS (`R=200Z1`, `r=100Z1`) SÍ.
 *
 * El SUELO DE RUIDO se declara al final: sobre cuántas filas coinciden los dos
 * números. Sin ese suelo, las que no coinciden no significan nada.
 *
 * SOLO LECTURA.
 */
import { readFileSync } from "node:fs";

const { workouts, blocks } = JSON.parse(
  readFileSync("scripts/eval/_malmedido-catalogo.json", "utf8"),
) as { workouts: any[]; blocks: any[] };

const B = new Map<number, any>(blocks.map((b: any) => [b.id, b]));
const co = (w: any) => {
  const b = B.get(w.block_id);
  return b ? `${b.disciplines.code}·${b.zones.code}·${b.objectives.code}·N${b.athlete_levels.n}` : `bloque ${w.block_id}`;
};
const APOS = /[‘’ʼ´`]/g;

/** Metros totales que declara el texto, o null si aparece algo que no sé leer. */
function metrosDelTexto(t0: string): number | null {
  let t = t0.replace(APOS, "'").replace(/[“”″]/g, '"').replace(/\s+/g, " ").trim();
  // fuera lo que no es dosis
  t = t.replace(/\(\s*\d+\s*%\s*R\s*Z?\d\s*\)/gi, " "); // (95%RZ6)
  t = t.replace(/\d+\s*%\s*R\s*Z?\d/gi, " ");
  t = t.replace(/\d+\s*(?:-\s*\d+\s*)?%/g, " ");
  // los tiempos, fuera: C/1'50  r=15"  R=3'  /30"  c/2
  t = t.replace(/[cCrR]\s*[\/=:]\s*\d+\s*'\s*\d*\s*"?/g, " ");
  t = t.replace(/[cCrR]\s*[\/=:]\s*\d+\s*"/g, " ");
  t = t.replace(/\/\s*\d+\s*"/g, " ");
  t = t.replace(/\d+\s*'\s*\d*\s*"?/g, " ");
  t = t.replace(/\d+\s*"/g, " ");
  t = t.replace(/[cC]\s*\/\s*\d+(?!\d)/g, " "); // c/2 (minutos sin marca)
  // las zonas, fuera (el número de la zona no es una dosis)
  t = t.replace(/P?Z\s?\d/gi, " ");
  if (/[a-z]{4,}/i.test(t.replace(/\b(?:m|km|o|y|r|R|c|C|x|prog|continuo|continuos)\b/gi, " "))) return null;

  // ── evaluador de paréntesis ──
  let i = 0;
  const src = t;
  function grupo(): number {
    let total = 0;
    let pendiente: number | null = null; // multiplicador a la espera
    while (i < src.length) {
      const ch = src[i];
      if (ch === ")") {
        i++;
        break;
      }
      if (ch === "(") {
        i++;
        const dentro = grupo();
        total += (pendiente ?? 1) * dentro;
        pendiente = null;
        continue;
      }
      const m = /^(\d+)/.exec(src.slice(i));
      if (m) {
        const n = Number(m[1]);
        i += m[1].length;
        // ¿le sigue una x? entonces es multiplicador
        const resto = src.slice(i);
        const mx = /^\s*[x×]\s*/i.exec(resto);
        if (mx) {
          i += mx[0].length;
          pendiente = (pendiente ?? 1) * n;
          continue;
        }
        total += (pendiente ?? 1) * n;
        pendiente = null;
        continue;
      }
      i++;
    }
    return total;
  }
  const v = grupo();
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** Metros totales que lleva la estructura. */
function metrosDeEstructura(st: any): { total: number; hayTiempo: boolean } {
  let total = 0;
  let hayTiempo = false;
  const anda = (steps: any[], f: number) => {
    for (const s of steps ?? []) {
      if (s.type === "repeat") {
        anda(s.children ?? [], f * (s.reps ?? 1));
        continue;
      }
      if (s.distance_m != null) total += f * s.distance_m;
      if (s.duration_s != null) hayTiempo = true;
      if (s.children) anda(s.children, f);
    }
  };
  anda(st?.steps ?? [], 1);
  return { total, hayTiempo };
}

const nado = workouts.filter((w: any) => {
  const b = B.get(w.block_id);
  return b?.disciplines.code === "natacion" && w.structure;
});

let leidos = 0;
let coinciden = 0;
const difieren: any[] = [];
for (const w of nado) {
  const decl = metrosDelTexto(String(w.description));
  if (decl == null) continue;
  const { total } = metrosDeEstructura(w.structure);
  if (total === 0) continue;
  leidos++;
  if (Math.abs(decl - total) < 0.5) coinciden++;
  else
    difieren.push({
      id: w.id,
      coord: co(w),
      texto: String(w.description).replace(/\s+/g, " "),
      declarado: decl,
      estructura: total,
      delta: total - decl,
      zona: w.zone_amount,
      rec: w.recovery_amount,
    });
}

console.log("═══ NATACIÓN: metros que declara el texto vs metros que lleva la estructura ═══");
console.log(`entrenos de natación con estructura ..... ${nado.length}`);
console.log(`que este evaluador sabe leer ............ ${leidos}   ← la población de esta medida`);
console.log(`  · coinciden al metro ................. ${coinciden}  (${((100 * coinciden) / leidos).toFixed(1)}% — SUELO DE RUIDO)`);
console.log(`  · difieren ........................... ${difieren.length}  (${((100 * difieren.length) / leidos).toFixed(1)}%)`);
console.log();

const m = new Map<string, any[]>();
for (const d of difieren) {
  const k = d.coord.split("·").slice(0, 3).join("·");
  if (!m.has(k)) m.set(k, []);
  m.get(k)!.push(d);
}
for (const [k, ds] of [...m].sort((a, b) => b[1].length - a[1].length).slice(0, 14)) {
  console.log(`  ${String(ds.length).padStart(3)}×  ${k}`);
  for (const d of ds.slice(0, 4)) {
    console.log(`        #${d.id} texto=${d.declarado}m estructura=${d.estructura}m (Δ ${d.delta > 0 ? "+" : ""}${d.delta})`);
    console.log(`           ${d.texto.slice(0, 88)}`);
  }
  if (ds.length > 4) console.log(`        … y ${ds.length - 4} más`);
}
