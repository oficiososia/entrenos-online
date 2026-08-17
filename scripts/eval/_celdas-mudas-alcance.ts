/**
 * LAS CELDAS MUDAS, MEDIDAS DE VERDAD — y qué pasaría si la lectura no se
 * conformara con la estructura guardada.
 *
 * Dos preguntas que el barrido general no contesta:
 *
 *   1. ¿La celda es muda SIEMPRE, o solo cuando se parte de ese peldaño? La
 *      pantalla parte del entreno que él PULSA (`proponerMatrizCelda` recibe un
 *      `workout_id`), y `_no-caben-panorama.ts` parte del primero que devuelve
 *      la consulta. No es lo mismo «esta celda no se puede medir» que «desde
 *      este entreno no se puede medir».
 *   2. Si la estructura GUARDADA no deja medir la zona pero el texto suyo
 *      reparseado HOY sí, ¿a cuántos entrenos del catálogo entero les cambia la
 *      medida, y para bien o para mal? Antes de tocar la regla de lectura hay
 *      que saber a qué le apunta.
 *
 * Solo lectura, cero modelo.
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";
import type { Database } from "@/lib/database.types";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

interface Fila {
  bloque: number;
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  nivel: number;
  workout: number;
  texto: string;
  structure: unknown;
  indice: number | null;
}

function delTexto(texto: string, disciplina: DisciplineCode): WorkoutStructure | null {
  const t = (texto ?? "").trim();
  if (!t) return null;
  const p = parseWorkoutDescription(t, disciplina);
  return p.structure && isValidStructure(p.structure) ? p.structure : null;
}

function mide(st: WorkoutStructure | null, zona: string) {
  if (!st) return null;
  const m = measureHardness(st, { targetZone: zona });
  return m.measurable && m.zoneSeconds > 0 ? { vol: Math.round(m.zoneSeconds), unidad: m.unit } : null;
}

/**
 * TODA la espina, en páginas de 1.000.
 *
 * `.limit(20000)` no sirve: PostgREST corta en 1.000 filas (`db_max_rows`) y
 * devuelve las 1.000 primeras sin decir nada. Medido el 2026-08-18: la espina
 * son **3.416 peldaños** y el barrido veía 1.000 — el 29%. Todo lo que se
 * contó sobre esa consulta (celdas mudas incluidas) es una muestra, no la foto.
 */
async function leerTodo(): Promise<
  Array<Record<string, never>>
> {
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
  const data = await leerTodo();
  console.log(`(leídos ${data.length} peldaños de la espina)\n`);

  const filas: Fila[] = (data ?? []).map((r) => {
    const wb = (r as never as { workout_blocks: Record<string, never> }).workout_blocks;
    const g = (k: string, f: string) => (wb[k] as never as Record<string, string>)[f];
    return {
      bloque: Number((wb as never as { id: number }).id),
      disciplina: g("disciplines", "code") as DisciplineCode,
      zona: g("zones", "code"),
      objetivo: g("objectives", "code"),
      nivel: Number((wb as never as { athlete_levels: { n: number } }).athlete_levels.n),
      workout: (r as never as { id: number }).id,
      texto: ((r as never as { description: string | null }).description ?? "").trim(),
      structure: (r as never as { structure: unknown }).structure,
      indice: (r as never as { variation_index: number | null }).variation_index,
    };
  });

  const porCelda = new Map<string, Fila[]>();
  for (const f of filas) {
    const k = `${f.disciplina}|${f.zona}|${f.objetivo}|${f.nivel}`;
    porCelda.set(k, [...(porCelda.get(k) ?? []), f]);
  }

  /* ── 1. MUDA DESDE CUÁNTAS SEMILLAS ────────────────────────────────────── */
  console.log("=".repeat(78));
  console.log("¿MUDA SIEMPRE, O SOLO DESDE ESE ENTRENO? (y qué diría el texto reparseado)");
  console.log("=".repeat(78));

  for (const [clave, grupo] of porCelda) {
    const [disciplinaStr, zona, , nivelStr] = clave.split("|");
    const disciplina = disciplinaStr as DisciplineCode;
    const peldanos: PeldanoDeCelda[] = grupo.map((f) => ({
      id: f.workout,
      texto: f.texto,
      structure: f.structure,
      indice: f.indice,
    }));

    // ¿Desde cuántas semillas sale muda?
    let mudasDesde = 0;
    for (const s of peldanos) {
      const m = construirMatrizCelda({
        disciplina,
        zona: zona!,
        nivel: Number(nivelStr),
        semilla: s,
        peldanos,
      });
      if (!m.medible) mudasDesde += 1;
    }
    if (mudasDesde === 0) continue;

    console.log(`\n${clave}  (bloque ${grupo[0]!.bloque})`);
    console.log(`  muda desde ${mudasDesde} de ${peldanos.length} peldaños`);
    for (const f of grupo.sort((a, b) => (a.indice ?? 0) - (b.indice ?? 0))) {
      const guardada = isValidStructure(f.structure) ? (f.structure as WorkoutStructure) : null;
      const g = mide(guardada, zona!);
      const t = mide(delTexto(f.texto, disciplina), zona!);
      const marca = g === null && t !== null ? "  ⟵ EL TEXTO SÍ" : g === null ? "  ⟵ NI TEXTO NI GUARDADA" : "";
      console.log(
        `    w${f.workout} idx=${f.indice}  guardada=${g ? `${g.vol}${g.unidad}` : "muda"}  texto=${t ? `${t.vol}${t.unidad}` : "mudo"}${marca}`,
      );
      if (g === null) console.log(`        «${f.texto}»`);
    }
  }

  /* ── 2. ALCANCE de la regla «si la guardada no mide y el texto sí, manda el
         texto» sobre TODO el catálogo ────────────────────────────────────── */
  console.log(`\n\n${"=".repeat(78)}`);
  console.log("ALCANCE: a cuántos entrenos del catálogo entero les cambiaría la lectura");
  console.log("=".repeat(78));

  let mismos = 0;
  let rescatados = 0;
  let sinNadie = 0;
  const porBloque = new Map<string, number>();
  for (const f of filas) {
    const guardada = isValidStructure(f.structure) ? (f.structure as WorkoutStructure) : null;
    const g = mide(guardada, f.zona);
    if (g !== null) {
      mismos += 1;
      continue;
    }
    const t = mide(delTexto(f.texto, f.disciplina), f.zona);
    if (t === null) {
      sinNadie += 1;
      continue;
    }
    rescatados += 1;
    const k = `${f.disciplina}|${f.zona}|${f.objetivo}`;
    porBloque.set(k, (porBloque.get(k) ?? 0) + 1);
  }

  console.log(`  entrenos que YA miden con la guardada: ${mismos}`);
  console.log(`  entrenos que NO miden con la guardada y SÍ con su texto: ${rescatados}`);
  console.log(`  entrenos que no miden ni de una forma ni de otra: ${sinNadie}`);
  console.log(`\n  RESCATADOS por celda (disciplina|zona|objetivo):`);
  for (const [k, v] of [...porBloque.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${String(v).padStart(4)}  ${k}`);
  }

  // ¿Y en los que la guardada YA mide, el texto diría otra cosa? Eso NO se
  // toca (la guardada manda), pero conviene saber el tamaño del desacuerdo.
  let discrepan = 0;
  for (const f of filas) {
    const guardada = isValidStructure(f.structure) ? (f.structure as WorkoutStructure) : null;
    const g = mide(guardada, f.zona);
    if (g === null) continue;
    const t = mide(delTexto(f.texto, f.disciplina), f.zona);
    if (t !== null && (t.vol !== g.vol || t.unidad !== g.unidad)) discrepan += 1;
  }
  console.log(
    `\n  (contexto, NO se toca: en ${discrepan} entrenos la guardada mide y el texto mediría otra cosa)`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
