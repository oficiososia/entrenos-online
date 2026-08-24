/**
 * SOLO LECTURA. Vuelca la REJILLA REAL de una casilla-nivel llamando al mismo
 * `construirMatrizCelda` que usa la pantalla, para poder dibujar el diseño
 * encima de las casillas de verdad y no de casillas inventadas.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_prog-rejilla-dump.ts
 */
import { createClient } from "@supabase/supabase-js";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { notacionDeCasilla } from "@/lib/workouts/cell-matrix";
import type { DisciplineCode } from "@/lib/workouts/parser";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

/** 124 = natación·Z6·desarrollo_habilidad·N10 (el de SU ejemplo del VOCABULARIO).
 *  144 = natación·Z6·mantenimiento·N10 (el que se ha fotografiado en pantalla). */
const BLOQUES = [124, 144];

async function main() {
  for (const id of BLOQUES) {
    const { data: b, error: eB } = await db.from("workout_blocks").select("*").eq("id", id).single();
    if (eB) { console.log(`bloque ${id}: ERROR ${eB.message}`); continue; }
    const { data: ws, error: eW } = await db
      .from("workouts").select("id,description,structure,variation_index,zone_amount,recovery_amount")
      .eq("block_id", id).order("variation_index");
    if (eW) { console.log(`bloque ${id}: ERROR ${eW.message}`); continue; }

    const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
    const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));

    const peldanos: PeldanoDeCelda[] = (ws ?? []).map((w) => ({
      id: w.id as number,
      texto: String(w.description),
      structure: w.structure,
      indice: w.variation_index as number | null,
    }));

    const m = construirMatrizCelda({
      disciplina: D[b.discipline_id as number] as DisciplineCode,
      zona: Z[b.zone_id as number],
      nivel: b.level_id as number,
      // La semilla es `peldanos[0]`, igual que en la pantalla (ver VOCABULARIO).
      semilla: peldanos[0]!,
      peldanos,
    });

    console.log(`\n${"=".repeat(78)}\nBLOQUE ${id} · ${D[b.discipline_id as number]} ${Z[b.zone_id as number]} obj${b.objective_id} N${b.level_id}`);
    if (!m.medible) { console.log(`  NO MEDIBLE: ${m.motivo}`); continue; }
    console.log(`  unidad ${m.semilla.unidad} · columnas ${m.pasos.length} · filas ${m.esqueleto.rows.length}`);
    console.log(`  COLUMNAS: ${m.pasos.map((p) => p.volumen).join(" | ")}`);
    console.log(`  avisos: ${m.avisos.join(" // ") || "(ninguno)"}`);

    const ubic = new Map<string, string>();
    for (const p of m.peldanosUbicados) {
      if (p.casilla) ubic.set(`${p.casilla.fila}:${p.casilla.col}`, `peldaño ${p.indice}`);
    }
    const huecos = new Map<string, string>();
    for (const h of m.huecos) huecos.set(`${h.fila}:${h.col}`, h.texto);

    for (let i = 0; i < m.esqueleto.rows.length; i++) {
      const fila = m.esqueleto.rows[i]!;
      console.log(`  --- fila ${i + 1} ---`);
      for (let j = 0; j < fila.cells.length; j++) {
        const c = fila.cells[j];
        const k = `${i + 1}:${j + 1}`;
        if (!c) { console.log(`    [${k}] HUECO — ${huecos.get(k) ?? ""}`); continue; }
        const not = notacionDeCasilla(c, Z[b.zone_id as number], m.semilla.unidad);
        console.log(`    [${k}] ${not}   ${ubic.get(k) ? `<< ${ubic.get(k)}` : ""}`);
      }
    }
  }
}
main().catch((e) => { console.error("FALLO:", e); process.exit(1); });
