import "server-only";

import { createClient } from "@/lib/supabase/server";
import { isCoachEditedCopy } from "@/lib/periodization/assignment-structure-edit";
import type {
  EscaleraDeCelda,
  EscalerasPorCelda,
} from "@/lib/periodization/trayectoria-escalera";

/**
 * fetch-escaleras.ts — LAS ESCALERAS DEL PLAN, en una consulta.
 *
 * La escalera de una celda son todos los `workouts` de ese `block_id`
 * ordenados por `variation_index` (NUCLEO-PERIODIZACION.md §1.3: la coordenada
 * tiene UNIQUE en `workout_blocks`, y familia × nivel ↔ bloque es 1:1, así que
 * es el mismo conjunto que `collectFamilyRungs` recorre en el motor).
 *
 * REGLA DURA: una consulta POR PLAN, nunca una por sesión. Se piden de golpe
 * los peldaños de TODAS las celdas que el plan referencia (`celdasDelPlan`).
 *
 * Por qué va troceado en lotes y no en un único `.in()`: PostgREST corta en
 * 1.000 filas y `.limit()` NO levanta ese tope ni avisa — un plan que
 * referenciara muchas celdas profundas se quedaría con la escalera cortada por
 * la mitad y la vista diría "3 peldaños" donde hay 10, en silencio. Con lotes
 * de `CELDAS_POR_LOTE` celdas el tope no se puede alcanzar salvo que una celda
 * pase de 25 peldaños (el suelo declarado son 10), y aun así se avisa por
 * consola. Los lotes van en paralelo: es UNA ida y vuelta, no N.
 */

/** Tope de PostgREST por respuesta. No se puede subir desde el cliente. */
const TOPE_POSTGREST = 1000;

/** 40 celdas × ≤25 peldaños = 1.000. Ver el docblock de arriba. */
const CELDAS_POR_LOTE = 40;

interface FilaDePeldano {
  id: number;
  block_id: number;
  variation_index: number | null;
  hardness: number | null;
  description: string | null;
  source: string | null;
  parent_workout_id: number | null;
}

/**
 * Reparte las filas crudas en escaleras por celda, separando las COPIAS PROPIAS
 * del coach (que viven en el mismo bloque con `variation_index = max+1`) de los
 * peldaños de catálogo. Puro y exportado para poder testearlo sin BD.
 */
export function agruparEscaleras(
  filas: readonly FilaDePeldano[],
): Map<number, EscaleraDeCelda> {
  const mapa = new Map<number, EscaleraDeCelda>();
  for (const f of filas) {
    if (f.variation_index == null) continue;
    let celda = mapa.get(f.block_id);
    if (!celda) {
      celda = { blockId: f.block_id, peldanos: [], copias: [] };
      mapa.set(f.block_id, celda);
    }
    if (
      isCoachEditedCopy({
        source: f.source,
        parent_workout_id: f.parent_workout_id,
      })
    ) {
      celda.copias.push({
        workoutId: f.id,
        parentWorkoutId: f.parent_workout_id,
      });
      continue;
    }
    celda.peldanos.push({
      workoutId: f.id,
      variationIndex: f.variation_index,
      hardness: f.hardness,
      description: f.description ?? "",
    });
  }
  for (const celda of mapa.values()) {
    celda.peldanos.sort((a, b) => a.variationIndex - b.variationIndex);
  }
  return mapa;
}

/**
 * Escaleras de las celdas indicadas. Degrada con gracia: un fallo de lectura
 * devuelve el mapa vacío (la vista dice "no he podido leer la escalera", que es
 * distinto de "no hay escalera") en vez de tumbar la página del plan — mismo
 * criterio que las consultas secundarias de `fetchPeriodizationById`.
 */
export async function fetchEscalerasDeCeldas(
  blockIds: readonly number[],
): Promise<EscalerasPorCelda> {
  if (blockIds.length === 0) return new Map();
  const supabase = await createClient();

  const lotes: number[][] = [];
  for (let i = 0; i < blockIds.length; i += CELDAS_POR_LOTE) {
    lotes.push([...blockIds.slice(i, i + CELDAS_POR_LOTE)]);
  }

  const resultados = await Promise.all(
    lotes.map((lote) =>
      supabase
        .from("workouts")
        .select("id, block_id, variation_index, hardness, description, source, parent_workout_id")
        .in("block_id", lote)
        .order("block_id", { ascending: true })
        .order("variation_index", { ascending: true }),
    ),
  );

  const filas: FilaDePeldano[] = [];
  for (const r of resultados) {
    if (r.error) {
      console.error("[fetchEscalerasDeCeldas]", r.error);
      continue;
    }
    const datos = (r.data ?? []) as unknown as FilaDePeldano[];
    if (datos.length >= TOPE_POSTGREST) {
      console.error(
        `[fetchEscalerasDeCeldas] un lote devolvió ${datos.length} filas: PostgREST corta en ${TOPE_POSTGREST} y la escalera puede venir truncada — baja CELDAS_POR_LOTE`,
      );
    }
    filas.push(...datos);
  }

  return agruparEscaleras(filas);
}
