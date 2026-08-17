/**
 * LAS CELDAS QUE NO SE DEJAN MEDIR — cuáles son y por qué, una a una.
 *
 * El barrido del 2026-08-18 (`_no-caben-panorama.ts`) contó 28 entrenos suyos
 * repartidos en **5 celdas-nivel donde el motor no llega a construir nada**:
 * `construirMatrizCelda` devuelve `medible: false` y ahí se acaba la pantalla.
 * Ese cubo no dice cuáles son ni por qué, y sin eso no se puede separar lo que
 * es agujero del motor de lo que es un dato que falta.
 *
 * Esto lo dice: por cada celda muda imprime el `motivo` literal, sus peldaños
 * con texto y estructura, y qué contesta cada pieza del lector por separado
 * (estructura, dureza, composición) para poder señalar el eslabón que se rompe.
 *
 * Cero llamadas al modelo, cero escrituras. Solo lectura.
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import {
  construirMatrizCelda,
  estructuraDePeldano,
  vocabularioDeCelda,
  type PeldanoDeCelda,
} from "@/lib/library/matriz-celda";
import { readComposition } from "@/lib/workouts/composition";
import { measureHardness } from "@/lib/workouts/hardness";
import type { Database } from "@/lib/database.types";
import type { DisciplineCode } from "@/lib/workouts/parser";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

interface Fila {
  bloque: number;
  disciplina: string;
  zona: string;
  objetivo: string;
  nivel: number;
  workout: number;
  texto: string;
  structure: unknown;
  indice: number | null;
}

/** Toda la espina, en paginas de 1.000: PostgREST corta en 1.000 y no avisa. */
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

  const filas: Fila[] = (data ?? []).map((r) => {
    const wb = (r as never as { workout_blocks: Record<string, never> }).workout_blocks;
    const g = (k: string, f: string) => (wb[k] as never as Record<string, string>)[f];
    return {
      bloque: Number((wb as never as { id: number }).id),
      disciplina: g("disciplines", "code"),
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

  let mudas = 0;
  for (const [clave, grupo] of porCelda) {
    const [disciplinaStr, zona, , nivelStr] = clave.split("|");
    const disciplina = disciplinaStr as DisciplineCode;
    const peldanos: PeldanoDeCelda[] = grupo.map((f) => ({
      id: f.workout,
      texto: f.texto,
      structure: f.structure,
      indice: f.indice,
    }));
    const m = construirMatrizCelda({
      disciplina,
      zona: zona!,
      nivel: Number(nivelStr),
      semilla: peldanos[0]!,
      peldanos,
    });
    if (m.medible) continue;

    mudas += 1;
    console.log(`\n${"=".repeat(78)}`);
    console.log(`CELDA MUDA ${mudas}: ${clave}   (bloque ${grupo[0]!.bloque}, ${grupo.length} peldaños)`);
    console.log("=".repeat(78));
    console.log(`MOTIVO DEL MOTOR:\n  ${m.motivo}\n`);

    // ¿Qué contesta cada eslabón del lector, peldaño a peldaño?
    for (const p of peldanos) {
      const st = estructuraDePeldano(p, disciplina);
      const guardada = p.structure !== null && p.structure !== undefined;
      let dureza = "—";
      if (st) {
        const h = measureHardness(st, { targetZone: zona! });
        dureza = h.measurable
          ? `medible unidad=${h.unit} zoneSeconds=${Math.round(h.zoneSeconds)} piezas=${h.pieces} cont=${h.shapeContinuity.toFixed(3)}`
          : `NO medible`;
      }
      let comp = "—";
      if (st) {
        const h = measureHardness(st, { targetZone: zona! });
        const unidad = h.measurable && h.unit ? h.unit : "m";
        const c = readComposition(st, zona!, unidad);
        comp = c
          ? `vol=${c.volume} partes=[${c.parts.map((x) => `${x.reps}x${x.piece}`).join(" + ")}]`
          : `NULA (unidad probada: ${unidad})`;
      }
      console.log(`  w${p.id} idx=${p.indice}  «${p.texto}»`);
      console.log(`      structure guardada: ${guardada ? "sí" : "NO"} · leída: ${st ? "sí" : "NO"}`);
      console.log(`      dureza:      ${dureza}`);
      console.log(`      composición: ${comp}`);
      if (st) {
        console.log(`      steps: ${JSON.stringify((st as { steps?: unknown }).steps ?? st)}`);
      }
    }

    // Vocabulario con las dos unidades, para saber si el problema es la unidad.
    for (const u of ["m", "s"] as const) {
      const v = vocabularioDeCelda(peldanos, disciplina, zona!, u);
      console.log(
        `\n  VOCABULARIO en ${u}: piezas=[${v.piezas.join(", ")}] leídos=${v.peldanosLeidos}/${v.peldanosTotales}`,
      );
    }
  }

  console.log(`\n\nTOTAL de celdas mudas: ${mudas}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
