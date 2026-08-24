/**
 * LA `R=` QUE ÉL ESCRIBE FUERA DEL PARÉNTESIS Y LA ESTRUCTURA GUARDA DENTRO.
 *
 *   3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1
 *
 * Él la escribe UNA vez, detrás del paréntesis. La estructura la mete DENTRO
 * de la repetición, así que se ejecuta TRES veces: 600 m de Z1 donde el texto
 * escribe 200. `recovery_amount` sube, `density` baja y con ella la dureza en
 * los entrenos donde la densidad sí es fiable.
 *
 * NO se afirma aquí que sea un fallo: puede ser que su `R=` de cierre se haga
 * entre vueltas (2 veces), después de cada vuelta (3) o solo al final (1).
 * **Eso es doctrina suya.** Lo que sí se puede medir es CUÁNTOS entrenos
 * dependen de la respuesta, y cuánto se mueve el número según cuál sea.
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

/** ¿El texto cierra un paréntesis y DESPUÉS escribe un descanso? */
function erreFuera(t0: string): string | null {
  const t = t0.replace(APOS, "'").replace(/\s+/g, " ");
  const m = t.match(/\)\s*[rR]?['’]?\s*[=:;]?\s*(\d+\s*(?:m)?\s*Z\d|\d+\s*'[\s\d]*"?|\d+\s*")/);
  return m ? m[0].trim() : null;
}

/** ¿La estructura mete un `rest` como ÚLTIMO hijo de una repetición de >1 vuelta? */
function restoAlFinalDeRepeticion(st: any): { hay: boolean; reps: number; dosis: number; unidad: string } {
  let res = { hay: false, reps: 0, dosis: 0, unidad: "" };
  const anda = (steps: any[]) => {
    for (const s of steps ?? []) {
      if (s.type === "repeat") {
        const hijos = s.children ?? [];
        const ult = hijos[hijos.length - 1];
        if ((s.reps ?? 1) > 1 && ult?.type === "rest" && !res.hay) {
          res = {
            hay: true,
            reps: s.reps,
            dosis: ult.distance_m ?? ult.duration_s ?? 0,
            unidad: ult.distance_m != null ? "m" : "s",
          };
        }
        anda(hijos);
      }
    }
  };
  anda(st?.steps ?? []);
  return res;
}

const afectados: any[] = [];
for (const w of workouts) {
  if (!w.structure) continue;
  const fuera = erreFuera(String(w.description));
  if (!fuera) continue;
  const r = restoAlFinalDeRepeticion(w.structure);
  if (!r.hay || r.dosis === 0) continue;
  const deMas = (r.reps - 1) * r.dosis;
  afectados.push({
    id: w.id,
    coord: co(w),
    texto: String(w.description).replace(/\s+/g, " "),
    escrito: fuera,
    reps: r.reps,
    dosis: r.dosis,
    unidad: r.unidad,
    deMas,
    recPersistido: w.recovery_amount,
    zona: w.zone_amount,
    densidad: w.density,
  });
}

console.log("═══ LA `R=` DE CIERRE: ¿una vez o una por vuelta? ═══");
console.log(`entrenos del catálogo ..................................... ${workouts.length}`);
console.log(`con un descanso escrito TRAS cerrar el paréntesis         `);
console.log(`  y guardado DENTRO de la repetición ...................... ${afectados.length}`);
console.log();

const porDisc = new Map<string, any[]>();
for (const a of afectados) {
  const k = a.coord.split("·")[0];
  if (!porDisc.has(k)) porDisc.set(k, []);
  porDisc.get(k)!.push(a);
}
for (const [k, xs] of [...porDisc].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`  ${k}: ${xs.length}`);
}
console.log();

// cuánto se movería la recuperación si la R= de cierre fuera UNA sola vez
const conRec = afectados.filter((a) => a.recPersistido != null && a.recPersistido > 0);
const deltas = conRec.map((a) => a.deMas / a.recPersistido);
deltas.sort((x, y) => x - y);
const med = deltas.length ? deltas[Math.floor(deltas.length / 2)] : 0;
console.log(`si su R= de cierre fuera UNA sola vez, la recuperación guardada bajaría:`);
console.log(`   mediana ${(100 * med).toFixed(1)}%  ·  máximo ${(100 * Math.max(...deltas)).toFixed(1)}%  (sobre ${conRec.length} filas con recuperación > 0)`);
console.log();

const m = new Map<string, any[]>();
for (const a of afectados) {
  const k = a.coord.split("·").slice(0, 3).join("·");
  if (!m.has(k)) m.set(k, []);
  m.get(k)!.push(a);
}
console.log("── por coordenada ──");
for (const [k, xs] of [...m].sort((a, b) => b[1].length - a[1].length).slice(0, 12)) {
  console.log(`  ${String(xs.length).padStart(3)}×  ${k}`);
  const a = xs[0];
  console.log(`        ej #${a.id} · ${a.texto.slice(0, 78)}`);
  console.log(
    `           escribe «${a.escrito}» una vez · la estructura la hace ${a.reps} veces → ${a.deMas} ${a.unidad} de más · rec guardada = ${a.recPersistido}`,
  );
}
