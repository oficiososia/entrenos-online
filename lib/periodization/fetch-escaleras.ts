/**
 * Carga las escaleras de todas las celdas que usa un plan en pocas consultas, troceadas por lotes
 * (`fetchEscalerasDeCeldas`), y las agrupa de forma pura (`agruparEscaleras`).
 * Lo llama app/(app)/periodization/[id]/page.tsx.
 */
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
  // El bloque de cada fila: una copia tiene el padre en su MISMO bloque; una
  // derivada de la cadena de los diez niveles que él reescribió, en otro
  // (`isCoachEditedCopy` con `parent_block_id`): esa sigue siendo un peldaño.
  const bloqueDe = new Map(filas.map((f) => [f.id, f.block_id]));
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
        block_id: f.block_id,
        parent_block_id: f.parent_workout_id != null ? (bloqueDe.get(f.parent_workout_id) ?? null) : null,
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
 * Resultado de `fetchEscalerasDeCeldas`.
 *
 * ── POR QUÉ ESTO NO PODÍA SEGUIR SIENDO UN `Map` A SECAS ──────────────────
 *
 * Esta función degradaba «con gracia»: si un lote fallaba, `continue`, y las
 * celdas de ese lote salían del mapa. La cabecera de este fichero decía que la
 * vista entonces diría «no he podido leer la escalera, que es distinto de no
 * hay escalera». **No lo decía.** Medido el 2026-09-22 leyendo el consumidor
 * (`app/(app)/periodization/[id]/page.tsx`): lo que hace con este mapa es
 * contar las celdas sin peldaños y REESCRIBIR con esa cuenta el aviso del
 * motor «N sesiones de carga usan bloques SIN escalera».
 *
 * O sea que aquí el fallo de lectura no se quedaba en un hueco: se convertía
 * en una AFIRMACIÓN sobre su doctrina, dicha con el aplomo de un aviso del
 * motor. Es un grado peor que la avería que persigue
 * audit/errores-tragados-como-vacio — una lista vacía le deja la duda; un
 * aviso que afirma se la quita.
 *
 * `incompleta` existe para que el consumidor pueda hacer lo único honesto:
 * NO recalcular nada y dejar el aviso que el motor escribió con datos
 * completos.
 */
export interface EscalerasResult {
  escaleras: EscalerasPorCelda;
  /**
   * `true` = faltan peldaños por un motivo técnico (un lote falló, o uno tocó
   * el tope de 1.000 filas de PostgREST y pudo venir cortado). No significa
   * «estas celdas no tienen escalera»: significa que no se puede afirmar nada
   * sobre ellas.
   */
  incompleta: boolean;
}

/**
 * Escaleras de las celdas indicadas. Un fallo de lectura no tumba la página
 * del plan —mismo criterio que las consultas secundarias de
 * `fetchPeriodizationById`— pero sí se declara en `incompleta`.
 */
export async function fetchEscalerasDeCeldas(
  blockIds: readonly number[],
): Promise<EscalerasResult> {
  if (blockIds.length === 0) return { escaleras: new Map(), incompleta: false };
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
  let incompleta = false;
  for (const r of resultados) {
    if (r.error) {
      console.error("[fetchEscalerasDeCeldas]", r.error);
      // Las celdas de este lote salen del mapa. Sin marcarlo, el consumidor
      // las contaría como "sin escalera" y lo AFIRMARÍA en un aviso.
      incompleta = true;
      continue;
    }
    const datos = (r.data ?? []) as unknown as FilaDePeldano[];
    if (datos.length >= TOPE_POSTGREST) {
      console.error(
        `[fetchEscalerasDeCeldas] un lote devolvió ${datos.length} filas: PostgREST corta en ${TOPE_POSTGREST} y la escalera puede venir truncada — baja CELDAS_POR_LOTE`,
      );
      // El tope de PostgREST NO da error: devuelve mil filas tan contento. Es
      // el primo silencioso de un lote caído y cuenta igual de incompleto.
      incompleta = true;
    }
    filas.push(...datos);
  }

  return { escaleras: agruparEscaleras(filas), incompleta };
}
