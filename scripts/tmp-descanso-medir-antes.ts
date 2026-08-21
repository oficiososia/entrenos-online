/**
 * ¿POR QUÉ NO LLEGA EL DESCANSO A LA CASILLA PROPUESTA? Medido, no supuesto.
 *
 * Reproduce EXACTAMENTE lo que hace `app/(app)/library/cell-matrix-actions.ts`
 * (leer el peldaño, leer la espina, derivar el ritmo del nivel, construir la
 * matriz) sobre la celda del caso —natación · Z8 · N5— y sobre un barrido del
 * catálogo, y contrasta la medida CON y SIN el ritmo de la zona.
 *
 * SOLO LEE. No escribe ni una fila. Pagina con `.range()`.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/tmp-descanso-medir-antes.ts
 *
 * Env:
 *   MODO   `caso` (def.) | `barrido`
 *   DISC   disciplina del caso (def. natacion)
 *   ZONA   zona del caso (def. Z8)
 *   NIVEL  nivel del caso (def. 5)
 */

import * as dotenv from "dotenv";
import * as path from "node:path";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { zonePaceSecondsPer100 } from "@/lib/ai/swim/session-validity";
import { construirMatrizCelda, medirPeldanos, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

const MODO = process.env.MODO ?? "caso";
const DISC = (process.env.DISC ?? "natacion") as DisciplineCode;
const ZONA = process.env.ZONA ?? "Z8";
const NIVEL = Number(process.env.NIVEL ?? 5);

function sb(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

/** Lee TODO paginando: PostgREST corta en 1.000 filas sin avisar. */
async function todo<T>(
  q: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  const paso = 1000;
  for (let desde = 0; ; desde += paso) {
    const { data, error } = await q(desde, desde + paso - 1);
    if (error) throw error;
    const lote = data ?? [];
    out.push(...lote);
    if (lote.length < paso) break;
  }
  return out;
}

/** El ritmo de la zona para el nivel, igual que `ritmoDeZonaParaCelda`. */
async function ritmo(
  supabase: SupabaseClient<Database>,
  discipline_id: number,
  level_id: number,
  zona: string,
  disc: string,
): Promise<number | null> {
  const [umbral, banda] = await Promise.all([
    supabase
      .from("level_thresholds")
      .select("z4_pace_seconds")
      .eq("discipline_id", discipline_id)
      .eq("level_id", level_id)
      .maybeSingle(),
    supabase
      .from("zone_definitions")
      .select("pct_low, pct_high")
      .eq("discipline_id", discipline_id)
      .eq("zone_code", zona)
      .maybeSingle(),
  ]);
  if (umbral.error || banda.error) return null;
  // EL MISMO CANDADO QUE LA APP. `ritmoDeZonaParaCelda` devuelve `null` fuera
  // del agua porque `z4_pace_seconds` no está en la misma unidad en las tres
  // disciplinas (carrera va por KILÓMETRO). Sin este guardia el arnés medía
  // carrera con un ritmo de nado y se contestaba a sí mismo que todo estaba
  // completo. Es el fallo que hizo falta cometer para verlo.
  if (disc !== "natacion") return null;
  return zonePaceSecondsPer100({
    thresholdPaceSeconds: umbral.data?.z4_pace_seconds ?? null,
    pctLow: banda.data?.pct_low ?? null,
    pctHigh: banda.data?.pct_high ?? null,
  });
}

async function caso() {
  const supabase = sb();

  const { data: bloques, error } = await supabase
    .from("workout_blocks")
    .select(
      "id, discipline_id, zone_id, objective_id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code,name), athlete_levels!inner(n)",
    )
    .eq("disciplines.code", DISC)
    .eq("zones.code", ZONA)
    .eq("athlete_levels.n", NIVEL);
  if (error) throw error;

  console.log(`\n=== ${DISC} · ${ZONA} · N${NIVEL}: ${(bloques ?? []).length} bloque(s) ===`);

  for (const b of bloques ?? []) {
    const obj = (b as { objectives: { code: string; name: string } }).objectives;
    const r = await ritmo(supabase, b.discipline_id, b.level_id, ZONA, DISC);
    console.log(`\n--- bloque ${b.id} · ${obj.code} (${obj.name}) · ritmo ${ZONA}/N${NIVEL} = ${r ?? "NULL"} s/100m`);

    const filas = await todo<{ id: number; description: string | null; structure: unknown; variation_index: number | null }>(
      (d, h) =>
        supabase
          .from("workouts")
          .select("id, description, structure, variation_index")
          .eq("block_id", b.id)
          .not("variation_index", "is", null)
          .order("variation_index", { ascending: true })
          .range(d, h),
    );

    const peldanos: PeldanoDeCelda[] = filas.map((f) => ({
      id: f.id,
      texto: (f.description ?? "").trim(),
      structure: f.structure,
      indice: f.variation_index,
    }));
    if (peldanos.length === 0) {
      console.log("   (sin peldaños)");
      continue;
    }

    // La medida cruda, con y sin ritmo — el corazón del asunto.
    for (const p of peldanos) {
      const parsed =
        p.structure && isValidStructure(p.structure)
          ? (p.structure as WorkoutStructure)
          : (parseWorkoutDescription(p.texto, DISC).structure as WorkoutStructure | null);
      if (!parsed) {
        console.log(`   «${p.texto}» → no parsea`);
        continue;
      }
      const sin = measureHardness(parsed, { targetZone: ZONA });
      const con = measureHardness(parsed, { targetZone: ZONA, swimPaceSecondsPer100: r ?? undefined });
      console.log(
        `   «${p.texto}»\n` +
          `      SIN ritmo: fiable=${sin.densityReliable} rec=${sin.recoverySeconds.toFixed(0)} ` +
          `zona=${sin.zoneSeconds} cont=${sin.shapeContinuity.toFixed(3)} R/V=${(sin.recoverySeconds / (sin.zoneSeconds || 1)).toFixed(3)}\n` +
          `      CON ritmo: fiable=${con.densityReliable} rec=${con.recoverySeconds.toFixed(0)} ` +
          `zona=${con.zoneSeconds} cont=${con.shapeContinuity.toFixed(3)} R/V=${(con.recoverySeconds / (con.zoneSeconds || 1)).toFixed(3)}`,
      );
    }

    // Y lo que la rejilla ve HOY.
    const medidos = medirPeldanos(peldanos, DISC, ZONA);
    console.log(
      `   → medirPeldanos (HOY, sin ritmo): ${medidos.length} medibles, ` +
        `${medidos.filter((m) => !m.rasgos.descansoCompleto).length} con descansoCompleto=false, ` +
        `${medidos.filter((m) => m.rasgos.descansoRelativo > 0).length} con descansoRelativo>0`,
    );

    const matriz = construirMatrizCelda({
      disciplina: DISC,
      zona: ZONA,
      nivel: NIVEL,
      semilla: peldanos[0]!,
      peldanos,
      columnas: 3,
      ritmoZona: r !== null ? { valor: r, procedencia: "probe" } : null,
    });
    if (!matriz.medible) {
      console.log(`   → matriz NO medible: ${matriz.motivo}`);
      continue;
    }
    const rows = matriz.esqueleto.rows;
    const conDescanso = rows.filter((f) => f.cells.some((c) => c !== null && (c.descanso ?? 0) > 0)).length;
    console.log(
      `   → matriz: ${rows.length} filas · ${rows.filter((f) => !f.rasgos.descansoCompleto).length} incompletas · ` +
        `${conDescanso} con alguna casilla con descanso pintado`,
    );
    for (const [i, f] of rows.entries()) {
      const muestra = f.cells
        .filter((c): c is NonNullable<typeof c> => c !== null)
        .slice(0, 3)
        .map((c) => `${c.reps}x${c.piece}${c.segunda ? `+${c.segunda.reps}x${c.segunda.piece}` : ""}${c.descanso ? ` r=${c.descanso}` : " (sin r)"}`)
        .join(" | ");
      console.log(
        `      fila ${i + 1}: cont=${f.rasgos.continuidad.toFixed(3)} relR=${f.rasgos.descansoRelativo.toFixed(3)} ` +
          `completo=${f.rasgos.descansoCompleto} → ${muestra}`,
      );
    }
  }
}

async function barrido() {
  const supabase = sb();

  const bloques = await todo<{
    id: number;
    discipline_id: number;
    level_id: number;
    disciplines: { code: string };
    zones: { code: string };
    athlete_levels: { n: number };
  }>((d, h) =>
    supabase
      .from("workout_blocks")
      .select("id, discipline_id, level_id, disciplines!inner(code), zones!inner(code), athlete_levels!inner(n)")
      .range(d, h),
  );

  const peldanosTodos = await todo<{
    id: number;
    block_id: number;
    description: string | null;
    structure: unknown;
    variation_index: number | null;
  }>((d, h) =>
    supabase
      .from("workouts")
      .select("id, block_id, description, structure, variation_index")
      .not("variation_index", "is", null)
      .range(d, h),
  );

  const porBloque = new Map<number, PeldanoDeCelda[]>();
  for (const p of peldanosTodos) {
    const arr = porBloque.get(p.block_id) ?? [];
    arr.push({ id: p.id, texto: (p.description ?? "").trim(), structure: p.structure, indice: p.variation_index });
    porBloque.set(p.block_id, arr);
  }

  // Cache del ritmo: (discipline_id, level_id, zona).
  const cacheRitmo = new Map<string, number | null>();
  async function ritmoDe(discipline_id: number, level_id: number, zona: string, disc: string) {
    const k = `${discipline_id}|${level_id}|${zona}`;
    if (cacheRitmo.has(k)) return cacheRitmo.get(k)!;
    const v = await ritmo(supabase, discipline_id, level_id, zona, disc);
    cacheRitmo.set(k, v);
    return v;
  }

  console.log(`
bloques=${bloques.length} peldaños=${peldanosTodos.length}`);

  // A/B EXACTO SOBRE LA MISMA EJECUCIÓN: la rejilla construida CON el ritmo de
  // la celda y SIN él. No es una estimación de lo que pasaría: son las dos
  // rejillas, contadas fila a fila.
  const st = {
    celdas: 0,
    antesFilas: 0,
    antesInc: 0,
    despuesFilas: 0,
    despuesInc: 0,
    despuesDeriv: 0,
    porDisc: new Map<string, { filas: number; antesInc: number; despuesInc: number }>(),
    incPorMotivo: new Map<string, number>(),
  };

  for (const b of bloques) {
    const disc = b.disciplines.code as DisciplineCode;
    const zona = b.zones.code;
    const nivel = b.athlete_levels.n;
    const peldanos = porBloque.get(b.id) ?? [];
    if (peldanos.length === 0) continue;
    if (disc !== "natacion" && disc !== "ciclismo" && disc !== "carrera") continue;

    const r = await ritmoDe(b.discipline_id, b.level_id, zona, disc);

    const hacer = (ritmoZona: number | null) =>
      construirMatrizCelda({
        disciplina: disc,
        zona,
        nivel,
        semilla: peldanos[0]!,
        peldanos,
        columnas: 3,
        ritmoZona: ritmoZona !== null ? { valor: ritmoZona, procedencia: "probe" } : null,
      });

    const antes = hacer(null);
    const despues = hacer(r);
    if (!antes.medible || !despues.medible) continue;
    st.celdas += 1;

    const fa = antes.esqueleto.rows;
    const fd = despues.esqueleto.rows;
    const incA = fa.filter((f) => !f.rasgos.descansoCompleto).length;
    const incD = fd.filter((f) => !f.rasgos.descansoCompleto).length;
    st.antesFilas += fa.length;
    st.antesInc += incA;
    st.despuesFilas += fd.length;
    st.despuesInc += incD;
    st.despuesDeriv += fd.filter((f) => f.rasgos.descansoDerivado === true).length;

    const acc = st.porDisc.get(disc) ?? { filas: 0, antesInc: 0, despuesInc: 0 };
    acc.filas += fa.length;
    acc.antesInc += incA;
    acc.despuesInc += incD;
    st.porDisc.set(disc, acc);

    if (incD > 0) {
      const motivo =
        disc !== "natacion"
          ? `${disc}: no hay ritmo en s/100 m (z4_pace_seconds va por km)`
          : r === null
            ? `natacion: no se pudo derivar el ritmo de la zona`
            : `natacion: con ritmo y aun asi sin cerrar (salida sin descanso positivo)`;
      st.incPorMotivo.set(motivo, (st.incPorMotivo.get(motivo) ?? 0) + incD);
    }
  }

  const pct = (a: number, b: number) => `${((a / (b || 1)) * 100).toFixed(1)}%`;
  console.log(`
celdas medibles (en las dos rejillas): ${st.celdas}`);
  console.log(`ANTES   : ${st.antesFilas} filas · ${st.antesInc} incompletas (${pct(st.antesInc, st.antesFilas)})`);
  console.log(
    `DESPUES : ${st.despuesFilas} filas · ${st.despuesInc} incompletas (${pct(st.despuesInc, st.despuesFilas)}) · ` +
      `${st.despuesDeriv} con descanso DEDUCIDO del ritmo`,
  );
  console.log(
    `CERRADAS: ${st.antesInc - st.despuesInc} de las ${st.antesInc} filas incompletas ` +
      `(${pct(st.antesInc - st.despuesInc, st.antesInc)} del problema)`,
  );
  console.log(`
por disciplina (filas · incompletas antes → incompletas despues):`);
  for (const [d, v] of st.porDisc) {
    console.log(`   ${d}: ${v.filas} filas · ${v.antesInc} (${pct(v.antesInc, v.filas)}) -> ${v.despuesInc} (${pct(v.despuesInc, v.filas)})`);
  }
  console.log(`
lo que SIGUE incompleto, por motivo:`);
  for (const [m, n] of [...st.incPorMotivo].sort((a, b) => b[1] - a[1])) console.log(`   ${n} filas — ${m}`);
}


(MODO === "barrido" ? barrido() : caso()).catch((e) => {
  console.error(e);
  process.exit(1);
});
