/**
 * _reduccion-inventario.ts — LO QUE MIDE CADA DEFECTO de la ficha del bloque.
 *
 * SOLO LECTURA. Ni un INSERT, ni un UPDATE, ni un DELETE en todo el fichero.
 *
 * Tres preguntas, contra los 502 bloques y sus ~3.400 peldaños:
 *
 *   1. TÍTULO — ¿cuántos bloques enseñan hoy «Bloque #N»? ¿A cuántos les
 *      podemos componer un título con lo que el bloque ES (disciplina, zona,
 *      objetivo en castellano, rasgo de su serie principal)?
 *   2. COLUMNAS CONSTANTES — en cuántas escaleras la columna `Volumen`,
 *      `Duración` o `Zonas` vale LO MISMO en todas sus filas. Ahí no informa:
 *      el dato va una vez a la cabecera y la columna desaparece.
 *   3. ICONOS — dos por fila × N filas: cuántos botones hay hoy en la tabla.
 *
 * OJO CON POSTGREST: `db_max_rows` corta en 1.000 filas y `.limit(20000)` NO lo
 * levanta — hay que paginar con `.range()` en bucle. Esto nos dio cifras falsas
 * el 2026-08-17, así que aquí se pagina siempre (`traerTodo`).
 *
 * Uso:
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_reduccion-inventario.ts
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  nombreParaMostrar,
  rasgoDeLaEscalera,
  tituloDeCoordenada,
} from "../../lib/library/nombre-de-celda";
import { sessionZoneSplit } from "../../lib/workouts/session-zone-split";
import { isValidStructure, type Step, type WorkoutStructure } from "../../lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Cliente + paginación                                                        */
/* -------------------------------------------------------------------------- */

function cliente(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL y/o SUPABASE_SERVICE_ROLE_KEY en el entorno.",
    );
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

/** PostgREST corta en 1.000 filas. Se pagina con `.range()` hasta agotar. */
async function traerTodo<T>(
  hacerConsulta: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  paso = 1000,
): Promise<T[]> {
  const todo: T[] = [];
  for (let desde = 0; ; desde += paso) {
    const { data, error } = await hacerConsulta(desde, desde + paso - 1);
    if (error) throw new Error(error.message);
    const lote = data ?? [];
    todo.push(...lote);
    if (lote.length < paso) break;
  }
  return todo;
}

/* -------------------------------------------------------------------------- */
/* Las cuentas de la escalera — MISMA regla que `block-ladder-view.tsx`         */
/* -------------------------------------------------------------------------- */

function recorrer(steps: Step[], mult: number, fn: (s: Step, m: number) => void): void {
  for (const step of steps) {
    if (step.type === "repeat") {
      if (step.children) recorrer(step.children, mult * (step.reps ?? 1), fn);
      continue;
    }
    fn(step, mult);
  }
}

function duracionEntera(structure: unknown): number | null {
  if (!isValidStructure(structure)) return null;
  let total = 0;
  let hueco = false;
  recorrer((structure as WorkoutStructure).steps, 1, (s, m) => {
    if (s.duration_s !== undefined) total += s.duration_s * m;
    else hueco = true;
  });
  return hueco || total <= 0 ? null : total;
}

function distanciaEntera(structure: unknown): number | null {
  if (!isValidStructure(structure)) return null;
  let total = 0;
  let esfuerzos = 0;
  let hueco = false;
  recorrer((structure as WorkoutStructure).steps, 1, (s, m) => {
    if (s.distance_m !== undefined) {
      total += s.distance_m * m;
      if (s.type === "interval") esfuerzos++;
    } else if (s.type !== "rest") hueco = true;
  });
  return esfuerzos === 0 || hueco || total <= 0 ? null : total;
}

/**
 * La firma de la columna `Zonas` de una fila: sus zonas de TRABAJO, en orden de
 * dosis. Misma regla que `zonasDeTrabajo` en `block-ladder-view.tsx` (Z1 se
 * pinta pero no se nombra) — se replica aquí en vez de importarla porque el
 * runner de estos scripts solo carga `.ts`.
 */
function firmaDeZonas(structure: unknown): string {
  if (!isValidStructure(structure)) return "";
  const split = sessionZoneSplit(structure as WorkoutStructure);
  if (split.total <= 0) return "";
  const trabajo: Array<{ zone: string; amount: number }> = [];
  for (const [code, amount] of split.byZone) {
    if (amount > 0 && code !== "Z1") trabajo.push({ zone: code, amount });
  }
  trabajo.sort((a, b) => b.amount - a.amount || b.zone.localeCompare(a.zone));
  return trabajo.map((t) => t.zone).join("+");
}

/* -------------------------------------------------------------------------- */
/* Tipos de fila                                                               */
/* -------------------------------------------------------------------------- */

interface FilaBloque {
  id: number;
  name: string | null;
  structure: unknown;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
}
interface FilaPeldano {
  block_id: number;
  variation_index: number;
  structure: unknown;
}

/* -------------------------------------------------------------------------- */

async function main() {
  const db = cliente();

  const [disciplinas, zonas, objetivos] = await Promise.all([
    db.from("disciplines").select("id, code, name"),
    db.from("zones").select("id, code"),
    db.from("objectives").select("id, code, name"),
  ]);
  for (const [que, res] of [
    ["disciplines", disciplinas],
    ["zones", zonas],
    ["objectives", objetivos],
  ] as const) {
    if (res.error) throw new Error(`No se ha podido leer ${que}: ${res.error.message}`);
  }
  const disc = new Map((disciplinas.data ?? []).map((d) => [d.id, d]));
  const zona = new Map((zonas.data ?? []).map((z) => [z.id, z]));
  const obj = new Map((objetivos.data ?? []).map((o) => [o.id, o]));

  console.log("\n=== OBJETIVOS: ¿el `name` está en castellano? ===");
  for (const o of objetivos.data ?? []) console.log(`  ${o.code}  →  ${o.name}`);

  const bloques = await traerTodo<FilaBloque>((d, h) =>
    db
      .from("workout_blocks")
      .select("id, name, structure, discipline_id, zone_id, objective_id")
      .order("id")
      .range(d, h),
  );

  const peldanos = await traerTodo<FilaPeldano>((d, h) =>
    db
      .from("workouts")
      .select("block_id, variation_index, structure")
      .not("variation_index", "is", null)
      .not("block_id", "is", null)
      .order("block_id")
      .order("variation_index")
      .range(d, h),
  );

  console.log(`\nBloques leídos: ${bloques.length} · peldaños leídos: ${peldanos.length}`);

  /* ── 1. TÍTULO ───────────────────────────────────────────────────────────── */
  let conNombreReal = 0;
  let hoyBloqueN = 0;
  let componible = 0;
  const muestra: string[] = [];

  for (const b of bloques) {
    const z = zona.get(b.zone_id)?.code ?? "";
    const o = obj.get(b.objective_id);
    const d = disc.get(b.discipline_id);
    const { texto, esReal } = nombreParaMostrar(b.name, z, o?.code ?? "");
    if (esReal && texto) {
      conNombreReal++;
      continue;
    }
    hoyBloqueN++;
    // El rasgo lo da la ESCALERA ENTERA, no un peldaño suelto: si los diez no
    // coinciden, no hay rasgo que titular.
    const susPeldanos = peldanos.filter((p) => p.block_id === b.id);
    const rasgo = rasgoDeLaEscalera(
      susPeldanos.length > 0
        ? susPeldanos.map((p) => p.structure)
        : [b.structure ?? null],
    );
    const titulo = tituloDeCoordenada({
      disciplinaNombre: d?.name ?? null,
      zona: z || null,
      objetivoNombre: o?.name ?? null,
      rasgo,
    });
    if (titulo) componible++;
    if (muestra.length < 30) muestra.push(`  #${b.id}  ${titulo ?? "(NO COMPONIBLE)"}`);
  }

  console.log("\n=== 1. TÍTULO ===");
  console.log(`  Con nombre real suyo (manda ése):        ${conNombreReal}`);
  console.log(`  Hoy enseñan «Bloque #N»:                 ${hoyBloqueN}`);
  console.log(`  …de esos, con título componible:         ${componible}`);
  console.log(`  …sin nada que componer (queda el hueco): ${hoyBloqueN - componible}`);
  console.log("\n  Muestra de títulos compuestos:");
  console.log(muestra.join("\n"));

  /* ── 2. COLUMNAS CONSTANTES ──────────────────────────────────────────────── */
  const porBloque = new Map<number, FilaPeldano[]>();
  for (const p of peldanos) {
    const lista = porBloque.get(p.block_id);
    if (lista) lista.push(p);
    else porBloque.set(p.block_id, [p]);
  }

  let escaleras = 0;
  let volPintada = 0;
  let volConstante = 0;
  let durPintada = 0;
  let durConstante = 0;
  let zonasConstante = 0;
  /** Las que además son de UNA sola zona — la condición extra de la vista. */
  let zonasConstanteUnaSola = 0;
  let algunaConstante = 0;
  const ejemplos: string[] = [];

  for (const [blockId, filas] of porBloque) {
    if (filas.length < 2) continue; // con una sola fila «constante» no significa nada
    escaleras++;
    const vols = filas.map((f) => distanciaEntera(f.structure));
    const durs = filas.map((f) => duracionEntera(f.structure));
    const zs = filas.map((f) => firmaDeZonas(f.structure));

    const hayVol = vols.some((v) => v != null);
    const hayDur = durs.some((v) => v != null);
    const constante = (xs: Array<string | number | null>) =>
      xs.every((x) => x === xs[0]);

    let cuantas = 0;
    if (hayVol) {
      volPintada++;
      if (constante(vols)) {
        volConstante++;
        cuantas++;
      }
    }
    if (hayDur) {
      durPintada++;
      if (constante(durs)) {
        durConstante++;
        cuantas++;
      }
    }
    if (constante(zs) && zs[0] !== "") {
      zonasConstante++;
      if (!zs[0].includes("+")) {
        zonasConstanteUnaSola++;
        cuantas++;
      }
    }
    if (cuantas > 0) algunaConstante++;
    if (cuantas >= 2 && ejemplos.length < 12) {
      ejemplos.push(
        `  #${blockId} (${filas.length} filas): vol=${constante(vols) && hayVol ? vols[0] : "varía"} · dur=${constante(durs) && hayDur ? durs[0] : "varía"} · zonas=${constante(zs) ? zs[0] : "varía"}`,
      );
    }
  }

  console.log("\n=== 2. COLUMNAS CONSTANTES POR CONSTRUCCIÓN ===");
  console.log(`  Escaleras con 2+ peldaños:                 ${escaleras}`);
  console.log(
    `  `+`Volumen se pinta hoy en:                   ${volPintada}  →  CONSTANTE en ${volConstante} (${pct(volConstante, volPintada)})`,
  );
  console.log(
    `  Duración se pinta hoy en:                  ${durPintada}  →  CONSTANTE en ${durConstante} (${pct(durConstante, durPintada)})`,
  );
  console.log(
    `  Zonas se pinta SIEMPRE en:                 ${escaleras}  →  CONSTANTE en ${zonasConstante} (${pct(zonasConstante, escaleras)})`,
  );
  console.log(
    `    …y de UNA sola zona (lo que la vista colapsa): ${zonasConstanteUnaSola} (${pct(zonasConstanteUnaSola, escaleras)})`,
  );
  console.log(
    `  Escaleras con AL MENOS una columna constante: ${algunaConstante} (${pct(algunaConstante, escaleras)})`,
  );
  console.log("\n  Ejemplos con dos o más columnas constantes:");
  console.log(ejemplos.join("\n"));

  /* ── 3. ICONOS DE FILA ───────────────────────────────────────────────────── */
  const totalFilas = [...porBloque.values()].reduce((t, f) => t + f.length, 0);
  console.log("\n=== 3. ICONOS EN LA TABLA ===");
  console.log(`  Filas de escalera en toda la biblioteca: ${totalFilas}`);
  console.log(`  Botones de copiar SIEMPRE visibles hoy:  ${totalFilas * 2} (2 por fila)`);
  console.log(
    `  Media por ficha:                         ${(totalFilas / porBloque.size).toFixed(1)} filas → ${((totalFilas / porBloque.size) * 2).toFixed(0)} botones`,
  );
}

function pct(n: number, total: number): string {
  return total === 0 ? "—" : `${((n / total) * 100).toFixed(1)}%`;
}

main().catch((err) => {
  console.error("\nFALLO:", err instanceof Error ? err.message : err);
  process.exit(1);
});
