/**
 * ¿MUEVE EL ARREGLO LA ELECCIÓN DEL PLAN?
 *
 * El motor de periodización elige el peldaño de la semana ORDENANDO los
 * peldaños de la celda POR DUREZA y persiguiendo un objetivo dentro de
 * `hardness_span` (`lib/periodization/select-rung-by-hardness.ts`). Así que lo
 * que le afecta no es el valor absoluto de la dureza sino DOS cosas:
 *
 *   1. el ORDEN de los peldaños dentro de la celda,
 *   2. el `hardness_span` (último − primero por `variation_index`) y la
 *      `progression_mechanic` de la celda.
 *
 * Esto mide las dos, con la vara vieja y la nueva. Y de paso recuenta las
 * "planas" (`pieces=1, continuity=1, hardness=1`) con las dos varas.
 *
 * SOLO LECTURA.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import { measureHardness, ZONA_AJENA_MINIMA_DE_TRABAJO } from "@/lib/workouts/hardness";
import { computeLadderMechanic } from "@/lib/workouts/hardness-metrics";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGINA = 1000;

interface Row {
  id: number;
  block_id: number;
  variation_index: number;
  structure: unknown;
  description: string | null;
}

async function main() {
  const filas: Row[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select("id, block_id, variation_index, structure, description")
      .not("variation_index", "is", null)
      .not("block_id", "is", null)
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    filas.push(...((data ?? []) as unknown as Row[]));
    if (!data || data.length < PAGINA) break;
  }

  const bloques = new Map<number, { zona: string; coord: string; span: number | null; mech: string | null }>();
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workout_blocks")
      .select(
        "id, hardness_span, progression_mechanic, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)",
      )
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    for (const r of (data ?? []) as unknown as Array<Record<string, never>>) {
      const g = (k: string, f: string) => String((r[k] as never as Record<string, unknown>)[f]);
      bloques.set(r["id"] as never as number, {
        zona: g("zones", "code"),
        coord: `${g("disciplines", "code")}·${g("zones", "code")}·${g("objectives", "code")}·N${g("athlete_levels", "n")}`,
        span: r["hardness_span"] as never as number | null,
        mech: r["progression_mechanic"] as never as string | null,
      });
    }
    if (!data || data.length < PAGINA) break;
  }

  const porBloque = new Map<number, Row[]>();
  for (const f of filas) {
    if (!porBloque.has(f.block_id)) porBloque.set(f.block_id, []);
    porBloque.get(f.block_id)!.push(f);
  }

  console.log(`umbral = ${ZONA_AJENA_MINIMA_DE_TRABAJO}\n`);

  let tocados = 0;
  let ordenCambia = 0;
  let spanCambia = 0;
  let mecanicaCambia = 0;
  const detalle: string[] = [];

  for (const [block, rows0] of porBloque) {
    const rows = [...rows0].sort((a, b) => a.variation_index - b.variation_index);
    const b = bloques.get(block);
    const base = b ? { cellZone: b.zona } : {};
    const mA = rows.map((r) =>
      measureHardness(r.structure as WorkoutStructure | null, { ...base, zonaAjenaMinimaDeTrabajo: Infinity }),
    );
    const mB = rows.map((r) => measureHardness(r.structure as WorkoutStructure | null, base));
    if (!mA.some((m, i) => Math.abs(m.hardness - mB[i]!.hardness) > 1e-9)) continue;
    tocados++;

    // 1. ¿cambia el ORDEN de los peldaños por dureza? (empates incluidos: el
    //    motor los desempata por la dirección de la semana, así que un empate
    //    nuevo TAMBIÉN es un cambio de comportamiento)
    const clave = (ms: typeof mA) =>
      ms
        .map((m, i) => ({ i, h: m.measurable ? m.hardness : -1 }))
        .sort((x, y) => x.h - y.h || x.i - y.i)
        .map((x) => `${x.i}:${x.h.toFixed(6)}`)
        .join(" ");
    const kA = clave(mA);
    const kB = clave(mB);
    const rankA = clave(mA).replace(/:[0-9.]+/g, "");
    const rankB = clave(mB).replace(/:[0-9.]+/g, "");
    const empatesA = new Set(mA.filter((m) => m.measurable).map((m) => m.hardness.toFixed(9))).size;
    const empatesB = new Set(mB.filter((m) => m.measurable).map((m) => m.hardness.toFixed(9))).size;

    const lA = computeLadderMechanic(mA);
    const lB = computeLadderMechanic(mB);
    const dSpan = (lB?.hardnessSpan ?? 0) - (lA?.hardnessSpan ?? 0);
    const cambiaOrden = rankA !== rankB || empatesA !== empatesB;
    if (cambiaOrden) ordenCambia++;
    if (Math.abs(dSpan) > 1e-9) spanCambia++;
    if ((lA?.mechanic ?? null) !== (lB?.mechanic ?? null)) mecanicaCambia++;

    detalle.push(
      `  ${cambiaOrden ? "ORDEN" : "     "} b${String(block).padStart(4)} ${(b?.coord ?? "?").padEnd(38)} ` +
        `span ${(lA?.hardnessSpan ?? NaN).toFixed(4)} → ${(lB?.hardnessSpan ?? NaN).toFixed(4)} (BD ${b?.span ?? "—"})  ` +
        `mecánica ${lA?.mechanic ?? "—"} → ${lB?.mechanic ?? "—"}  ` +
        `durezas distintas ${empatesA} → ${empatesB}`,
    );
    // El ORDEN que ve el motor: peldaños ordenados por dureza (su `variation_index`)
    const orden = (ms: typeof mA) =>
      ms
        .map((m, i) => ({ vi: rows[i]!.variation_index, h: m.measurable ? m.hardness : -1 }))
        .sort((x, y) => x.h - y.h || x.vi - y.vi)
        .map((x) => `#${x.vi}(${x.h.toFixed(3)})`)
        .join(" ");
    detalle.push(`        viejo: ${orden(mA)}`);
    detalle.push(`        nuevo: ${orden(mB)}`);
    void kA;
    void kB;
  }

  console.log(`celdas con alguna dureza tocada: ${tocados}`);
  console.log(`  · cambia el ORDEN (o los empates) de sus peldaños: ${ordenCambia}`);
  console.log(`  · cambia el hardness_span:                        ${spanCambia}`);
  console.log(`  · cambia la progression_mechanic:                 ${mecanicaCambia}\n`);
  for (const d of detalle) console.log(d);

  // Las "planas" con las dos varas
  let planasA = 0;
  let planasB = 0;
  const nuevasPlanas: string[] = [];
  for (const [block, rows0] of porBloque) {
    const b = bloques.get(block);
    const base = b ? { cellZone: b.zona } : {};
    for (const r of rows0) {
      const st = r.structure as WorkoutStructure | null;
      if (!st?.steps?.length) continue;
      const A = measureHardness(st, { ...base, zonaAjenaMinimaDeTrabajo: Infinity });
      const B = measureHardness(st, base);
      const es = (m: typeof A) => m.measurable && m.pieces === 1 && Math.abs(m.continuity - 1) < 1e-9 && Math.abs(m.hardness - 1) < 1e-9;
      if (es(A)) planasA++;
      if (es(B)) planasB++;
      if (!es(A) && es(B)) nuevasPlanas.push(`    ${r.id} ${b?.coord ?? "?"}  «${(r.description ?? "").trim().slice(0, 60)}»`);
    }
  }
  console.log(`\n── "PLANAS" (pieces=1, continuity=1, hardness=1) recalculadas ──`);
  console.log(`  vara vieja ${planasA}   vara nueva ${planasB}   (+${planasB - planasA})`);
  for (const l of nuevasPlanas) console.log(l);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
