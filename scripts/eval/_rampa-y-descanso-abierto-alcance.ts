/**
 * ALCANCE, medido ANTES de tocar: ¿a cuántos entrenos del catálogo afectan las
 * tres correcciones de `measureHardness` del 2026-08-24?
 *
 *   1. la RAMPA se reparte entre las zonas que atraviesa (hoy cuenta entera
 *      como zona objetivo cuando hereda, o entera como recuperación cuando no)
 *   2. un DESCANSO SIN MEDIDA rompe la continuidad (hoy se descarta y las
 *      repeticiones se funden en una sola tirada)
 *   3. las PIEZAS DE TRABAJO de una secuencia de zonas distintas (su pirámide)
 *
 * SOLO LECTURA, paginado con `.range()` (PostgREST corta en 1.000 filas).
 * No escribe nada, ni en la base ni en disco.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { measureHardness } from "@/lib/workouts/hardness";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGINA = 1000;

interface Fila {
  id: number;
  block_id: number;
  description: string;
  structure: unknown;
  variation_index: number | null;
  pieces: number | null;
  continuity: number | null;
  density: number | null;
  hardness: number | null;
  zone_amount: number | null;
  recovery_amount: number | null;
}

async function todasLasFilas(): Promise<Fila[]> {
  const out: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "id, block_id, description, structure, variation_index, pieces, continuity, density, hardness, zone_amount, recovery_amount",
      )
      .order("id")
      .range(desde, desde + PAGINA - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    out.push(...(data as unknown as Fila[]));
    if (data.length < PAGINA) break;
  }
  return out;
}

/** Recorre el árbol aplicando repeticiones y llama a `f` en cada hoja. */
function hojas(steps: readonly Step[], f: (s: Step, mult: number) => void, mult = 1): void {
  for (const s of steps) {
    if (s.type === "repeat" && s.children) {
      hojas(s.children, f, mult * Math.max(1, s.reps ?? 1));
      continue;
    }
    if (s.children && s.children.length > 0) {
      hojas(s.children, f, mult);
      continue;
    }
    f(s, mult);
  }
}

const zn = (z: string | undefined): number | null => {
  if (typeof z !== "string") return null;
  const m = /^Z(\d+)$/i.exec(z.trim());
  return m ? Number(m[1]) : null;
};

async function main() {
  const filas = await todasLasFilas();
  const { data: bloques, error: e2 } = await db
    .from("workout_blocks")
    .select("id, zone_id, discipline_id, objective_id, level_id, target_duration_seconds")
    .range(0, 4999);
  if (e2) throw new Error(e2.message);
  const { data: zonas } = await db.from("zones").select("id, code");
  const codigoZona = new Map((zonas ?? []).map((z) => [z.id, z.code as string]));
  const bloquePorId = new Map((bloques ?? []).map((b) => [b.id, b]));

  let conRampa = 0;
  let rampasTotales = 0;
  let rampaMismaZona = 0;
  let rampaSinZona = 0;
  const zonasCruzadas = new Map<number, number>();
  let conDescansoAbierto = 0;
  let descansosAbiertosTotales = 0;
  let conRampaYDescansoAbierto = 0;
  let secuenciaDePiezasDistintas = 0;
  let conDuracionDeBloque = 0;
  const ejemplos: string[] = [];
  const idsRampa: number[] = [];
  const idsDescansoAbierto: number[] = [];
  const coordenadas = new Map<string, number>();

  for (const f of filas) {
    const st = f.structure as WorkoutStructure | null;
    if (!st || !Array.isArray(st.steps)) continue;
    let rampas = 0;
    let abiertos = 0;
    let mismaZona = 0;
    const cruces: number[] = [];
    const zonasDeTrabajo = new Set<number>();
    hojas(st.steps, (s, mult) => {
      if (s.type === "ramp") {
        rampas += mult;
        const a = zn(s.ramp_from?.zone);
        const b = zn(s.ramp_to?.zone);
        if (a === null || b === null) {
          rampaSinZona += mult;
          return;
        }
        if (a === b) mismaZona += mult;
        else cruces.push(Math.abs(b - a) + 1);
        for (let z = Math.min(a, b); z <= Math.max(a, b); z++) zonasDeTrabajo.add(z);
      } else if (s.type === "rest") {
        if ((s.duration_s ?? 0) <= 0 && (s.distance_m ?? 0) <= 0) abiertos += mult;
      } else {
        const z = zn(s.target?.zone);
        if (z !== null) zonasDeTrabajo.add(z);
      }
    });
    if (rampas > 0) {
      conRampa++;
      rampasTotales += rampas;
      rampaMismaZona += mismaZona;
      idsRampa.push(f.id);
      for (const c of cruces) zonasCruzadas.set(c, (zonasCruzadas.get(c) ?? 0) + 1);
    }
    if (abiertos > 0) {
      conDescansoAbierto++;
      descansosAbiertosTotales += abiertos;
      idsDescansoAbierto.push(f.id);
      if (bloquePorId.get(f.block_id)?.target_duration_seconds) conDuracionDeBloque++;
    }
    if (rampas > 0 && abiertos > 0) conRampaYDescansoAbierto++;
    if (zonasDeTrabajo.size >= 3) secuenciaDePiezasDistintas++;
    if ((rampas > 0 || abiertos > 0) && ejemplos.length < 14) {
      ejemplos.push(
        `  #${f.id} b${f.block_id} v${f.variation_index}  ${JSON.stringify(f.description).slice(0, 110)}`,
      );
    }
    if (rampas > 0 || abiertos > 0) {
      const b = bloquePorId.get(f.block_id);
      const k = b ? `d${b.discipline_id} ${codigoZona.get(b.zone_id)} o${b.objective_id}` : "?";
      coordenadas.set(k, (coordenadas.get(k) ?? 0) + 1);
    }
  }

  const conStructure = filas.filter((f) => f.structure).length;
  const pct = (n: number) => ((n / conStructure) * 100).toFixed(2);
  console.log(`FILAS: ${filas.length} workouts - ${conStructure} con structure\n`);
  console.log(`RAMPAS`);
  console.log(`  entrenos con al menos una rampa ....... ${conRampa}  (${pct(conRampa)}%)`);
  console.log(`  rampas totales (con repeticiones) ..... ${rampasTotales}`);
  console.log(`  rampas que NO cruzan zona (from=to) ... ${rampaMismaZona}`);
  console.log(`  rampas sin zona reconocible ........... ${rampaSinZona}`);
  console.log(
    `  reparto por nº de zonas cruzadas ...... ${[...zonasCruzadas.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([k, v]) => `${k} zonas: ${v}`)
      .join(" - ")}`,
  );
  console.log(`\nDESCANSOS SIN MEDIDA`);
  console.log(`  entrenos con al menos uno ............. ${conDescansoAbierto}  (${pct(conDescansoAbierto)}%)`);
  console.log(`  descansos abiertos totales ............ ${descansosAbiertosTotales}`);
  console.log(`  de ésos, con target_duration del bloque ${conDuracionDeBloque}`);
  console.log(`\nAMBAS COSAS A LA VEZ ................... ${conRampaYDescansoAbierto}`);
  console.log(`SECUENCIAS DE 3+ ZONAS DE TRABAJO ...... ${secuenciaDePiezasDistintas}`);

  // ¿En cuántos entrenos `piezasDeTrabajo` dice algo distinto de `pieces`?
  let piezasDistintas = 0;
  let medibles = 0;
  for (const f of filas) {
    const st = f.structure as WorkoutStructure | null;
    if (!st) continue;
    const b = bloquePorId.get(f.block_id);
    const cellZone = b ? codigoZona.get(b.zone_id) : undefined;
    const m = measureHardness(st, cellZone ? { cellZone } : undefined);
    if (!m.measurable) continue;
    medibles++;
    if (m.piezasDeTrabajo !== m.pieces) piezasDistintas++;
  }
  console.log(
    `PIEZAS DE TRABAJO ≠ PIEZAS EN ZONA ..... ${piezasDistintas} de ${medibles} medibles` +
      ` (${((piezasDistintas / medibles) * 100).toFixed(2)}%)`,
  );
  console.log(`\nCOORDENADAS TOCADAS (${coordenadas.size}):`);
  for (const [k, v] of [...coordenadas.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${k}: ${v}`);
  }
  console.log(`\nEJEMPLOS:`);
  for (const e of ejemplos) console.log(e);
  console.log(`\nIDs con rampa (${idsRampa.length}): ${idsRampa.join(",")}`);
  console.log(`IDs con descanso abierto (${idsDescansoAbierto.length}): ${idsDescansoAbierto.join(",")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
