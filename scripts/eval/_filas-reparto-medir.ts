/**
 * ¿CUÁNTO COSTARÍA EXIGIR QUE LA CASILLA TENGA EL MISMO REPARTO QUE SU ENTRENO?
 *
 * Defecto B del 2026-08-19: *«una forma compuesta no es un tamaño de trozo: es
 * otra forma»*. `1x100 + 6x25` y `10x50` aterrizan hoy en la misma fila porque
 * su trozo EFECTIVO sale parecido (55 m contra 50 m), y el promedio los aplana.
 *
 * La reparación obvia —que una casilla compuesta solo represente a un entreno
 * compuesto— tiene un precio: hoy las casillas compuestas son el RELLENO que
 * subió la cobertura del 69% al 95,4%, y algunas están representando entrenos
 * suyos UNIFORMES. Esas dejarían de valer.
 *
 * Esto lo mide antes de decidir: de los peldaños que hoy SÍ tienen casilla,
 * cuántos están en una casilla del reparto contrario.
 *
 * SOLO LECTURA. Paginado.
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { esCompuesta } from "@/lib/workouts/cell-matrix";
import { estructuraDePeldano } from "@/lib/library/matriz-celda";
import { measureHardness } from "@/lib/workouts/hardness";
import type { Database } from "@/lib/database.types";
import type { DisciplineCode } from "@/lib/workouts/parser";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function leerEspina(): Promise<Array<Record<string, never>>> {
  const PAGINA = 1000;
  const out: Array<Record<string, never>> = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "id, description, structure, variation_index, workout_blocks!inner(id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .not("variation_index", "is", null)
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    out.push(...((data ?? []) as never as Array<Record<string, never>>));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

async function main() {
  const data = await leerEspina();

  const porCelda = new Map<string, Array<{ p: PeldanoDeCelda; disciplina: string; zona: string; nivel: number }>>();
  for (const r of data) {
    const wb = (r as never as { workout_blocks: Record<string, never> }).workout_blocks;
    const g = (k: string, f: string) => (wb[k] as never as Record<string, string>)[f];
    const disciplina = g("disciplines", "code");
    const zona = g("zones", "code");
    const nivel = Number((wb as never as { athlete_levels: { n: number } }).athlete_levels.n);
    const clave = `${disciplina}|${zona}|${g("objectives", "code")}|${nivel}`;
    porCelda.set(clave, [
      ...(porCelda.get(clave) ?? []),
      {
        p: {
          id: (r as never as { id: number }).id,
          texto: ((r as never as { description: string | null }).description ?? "").trim(),
          structure: (r as never as { structure: unknown }).structure,
          indice: (r as never as { variation_index: number | null }).variation_index,
        },
        disciplina,
        zona,
        nivel,
      },
    ]);
  }

  let conCasilla = 0;
  let mismoReparto = 0;
  let suyoUniformeEnCasillaCompuesta = 0;
  let suyoCompuestoEnCasillaUniforme = 0;
  const ejemplos: string[] = [];

  for (const [clave, grupo] of porCelda) {
    const peldanos = grupo.map((x) => x.p);
    const { disciplina, zona, nivel } = grupo[0]!;
    let m;
    try {
      m = construirMatrizCelda({
        disciplina: disciplina as DisciplineCode,
        zona,
        nivel,
        semilla: peldanos[0]!,
        peldanos,
      });
    } catch {
      continue;
    }
    if (!m.medible) continue;

    // El reparto de CADA peldaño suyo: uniforme si `effectivePieces` coincide
    // exactamente con `pieces` (trozos iguales).
    const repartoDe = new Map<number, boolean>();
    for (const { p } of grupo) {
      const st = estructuraDePeldano(p, disciplina as DisciplineCode, zona);
      if (!st) continue;
      const h = measureHardness(st, { targetZone: zona });
      if (!h.measurable || h.zoneSeconds <= 0) continue;
      repartoDe.set(p.id, h.effectivePieces > 0 && h.pieces / h.effectivePieces <= 1 + 1e-6);
    }

    for (const u of m.peldanosUbicados) {
      if (u.casilla === null) continue;
      const cell = m.esqueleto.rows[u.casilla.fila - 1]?.cells[u.casilla.col - 1];
      if (!cell) continue;
      const suyoUniforme = repartoDe.get(u.id);
      if (suyoUniforme === undefined) continue;
      conCasilla++;
      const casillaUniforme = !esCompuesta(cell);
      if (suyoUniforme === casillaUniforme) {
        mismoReparto++;
        continue;
      }
      if (suyoUniforme) suyoUniformeEnCasillaCompuesta++;
      else suyoCompuestoEnCasillaUniforme++;
      if (ejemplos.length < 15) {
        ejemplos.push(
          `${clave}  «${u.texto}» (${suyoUniforme ? "uniforme" : "compuesto"}) → casilla ${cell.reps}x${cell.piece}${cell.segunda ? ` + ${cell.segunda.reps}x${cell.segunda.piece}` : ""}`,
        );
      }
    }
  }

  const pct = (x: number, d: number) => (d === 0 ? "—" : `${((100 * x) / d).toFixed(1)}%`);
  console.log(`\n${"=".repeat(72)}`);
  console.log("¿COINCIDE EL REPARTO DE CADA ENTRENO CON EL DE SU CASILLA?");
  console.log("=".repeat(72));
  console.log(`Peldaños con casilla:            ${conCasilla}`);
  console.log(`  · mismo reparto:               ${mismoReparto}  (${pct(mismoReparto, conCasilla)})`);
  console.log(`  · suyo UNIFORME en compuesta:  ${suyoUniformeEnCasillaCompuesta}  (${pct(suyoUniformeEnCasillaCompuesta, conCasilla)})`);
  console.log(`  · suyo COMPUESTO en uniforme:  ${suyoCompuestoEnCasillaUniforme}  (${pct(suyoCompuestoEnCasillaUniforme, conCasilla)})`);
  console.log(`\nEJEMPLOS`);
  for (const e of ejemplos) console.log(`  ${e}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
