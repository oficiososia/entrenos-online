/**
 * INSERTAR PELDAÑOS NUEVOS EN UNA CELDA. La escritura de «crecer la rejilla».
 *
 * ── Qué escribe, y qué NO ───────────────────────────────────────────────────
 * Solo INSERTA filas en `workouts` con `variation_index = max+1, max+2, …`. No
 * toca ninguna existente, no toca `workout_blocks` y no propaga a otros
 * niveles. Es la propiedad que hace que «crecer la rejilla» sea seguro: lo que
 * él escribió no se pisa jamás porque aquí no hay ni un UPDATE.
 *
 * Por eso tampoco lleva el freno de `guardar-aunque-pierda`: ese freno existe
 * donde se PISA algo, y aquí no se pisa nada. Es el mismo razonamiento que ya
 * dejó escrito `upsertCellWithStructureCore` («poner el freno en un INSERT
 * enseñaría al entrenador a pasar por encima del aviso — y entonces tampoco lo
 * leería el día que sí destruye»).
 *
 * Y NO reusa `upsertCellWithStructureCore`, que sería lo cómodo: esa función
 * hace un `upsert` de `workout_blocks` con la estructura de la pieza, así que
 * escribir nueve casillas dejaría la cabecera del bloque valiendo la novena.
 * Aquí la cabecera del bloque no se toca: sigue siendo la del peldaño 1.
 *
 * ── CERO FILAS AFECTADAS ES UN FALLO, NO UN ÉXITO ───────────────────────────
 * PostgREST devuelve 200 con cero filas cuando una policy no deja pasar la
 * escritura —le pasó a los nombres de las piezas esta misma semana con
 * `workout_sessions_owner_update`, que no tiene rama para `owner_user_id is
 * null`—, y un guardado ingenuo diría «guardado» sin haber guardado nada. Aquí
 * cada INSERT lleva su `.select("id")` y se cuenta lo devuelto: si vuelven
 * menos filas de las pedidas, es un error y se dice cuántas entraron.
 *
 * ── EL TOPE DE LA ESPINA ────────────────────────────────────────────────────
 * `workouts_variation_index_check` capa el índice en 1..10 (ver
 * `TOPE_ESPINA`). Se comprueba ANTES de escribir para no dejar media columna
 * puesta, y el error de Postgres se traduce igualmente por si el candado
 * cambiara sin que este código se entere.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { syncBlockLadderMechanic } from "@/lib/library/block-hardness-sync";
import { TOPE_ESPINA, PROCEDENCIA_TOPE_ESPINA } from "@/lib/library/crecer-rejilla";
import type { WorkoutSource } from "@/lib/library/version-lineage";
import { computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";

type Db = SupabaseClient<Database>;

export type ResultadoInsercion =
  | { ok: true; escritos: Array<{ workout_id: number; variation_index: number; texto: string }> }
  | { ok: false; error: string; escritos: number };

/**
 * Escribe `textos` como peldaños nuevos de `blockId`, en orden.
 *
 * `zona` es la de la CELDA y viaja a la medida de dureza (herencia P0-5): sin
 * ella un entreno de bici escrito en minutos se mide contra la zona equivocada.
 */
export async function insertarPeldanos(
  supabase: Db,
  params: {
    blockId: number;
    disciplina: DisciplineCode;
    zona: string;
    textos: readonly string[];
    source: WorkoutSource;
  },
): Promise<ResultadoInsercion> {
  const textos = params.textos.map((t) => t.trim()).filter((t) => t.length > 0);
  if (textos.length === 0) return { ok: false, error: "No hay nada que escribir.", escritos: 0 };

  // El siguiente índice libre de la ESPINA. El filtro de NULL no es cosmético:
  // con alternativas colgadas en el bloque, el ORDER BY … DESC de Postgres pone
  // los NULL PRIMERO y el «máximo» saldría NULL → índice 1 → choque con el
  // UNIQUE. Es el mismo cuidado que ya tiene `insertNextVariation`.
  const { data: ultimo, error: errMax } = await supabase
    .from("workouts")
    .select("variation_index")
    .eq("block_id", params.blockId)
    .not("variation_index", "is", null)
    .order("variation_index", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (errMax) {
    console.error("[insertarPeldanos] fallo leyendo el último peldaño:", errMax);
    return { ok: false, error: "No se ha podido leer la escalera de la celda. La consulta falló.", escritos: 0 };
  }

  const desde = (ultimo?.variation_index ?? 0) + 1;
  const hasta = desde + textos.length - 1;
  if (hasta > TOPE_ESPINA) {
    return {
      ok: false,
      error:
        `No caben: esta celda tiene ${desde - 1} peldaños y escribir ${textos.length} llegaría al ` +
        `${hasta}. ${PROCEDENCIA_TOPE_ESPINA}.`,
      escritos: 0,
    };
  }

  const escritos: Array<{ workout_id: number; variation_index: number; texto: string }> = [];
  for (let i = 0; i < textos.length; i++) {
    const texto = textos[i]!;
    const variation_index = desde + i;
    const parseado = parseWorkoutDescription(texto, params.disciplina);
    const structure =
      (parseado.status === "parsed" || parseado.status === "partial") && parseado.structure
        ? parseado.structure
        : null;

    const { data, error } = await supabase
      .from("workouts")
      .insert({
        block_id: params.blockId,
        variation_index,
        description: texto,
        structure_status: structure ? parseado.status : "unparsed",
        structure: structure as never,
        // La OTRA capa: lo que él escribe para el atleta y no para el reloj.
        // SOLO si el parser sacó estructura — el candado del `unparsed`, el
        // mismo que aplica `contextoDeEjecucion` al leer. Sin él, un texto que
        // no se pudo medir mete aquí el TEXTO ENTERO (es lo que el parser
        // devuelve por `executionNotes` cuando no descompone nada) y la
        // descripción acaba repetida dentro de los laps del atleta. Ver
        // `parseCell` en lib/library/catalog-cell-core.ts para la medición.
        ...(structure && parseado.executionNotes
          ? { execution_notes: parseado.executionNotes }
          : {}),
        // Métricas de dureza DERIVADAS, con la zona de la CELDA (herencia P0-5).
        ...computeWorkoutHardnessPatch(structure, { cellZone: params.zona }),
        source: params.source,
      })
      .select("id");

    if (error) {
      console.error("[insertarPeldanos] fallo insertando el peldaño:", error);
      return {
        ok: false,
        error:
          `Se han escrito ${escritos.length} de ${textos.length} y el siguiente ha fallado: ${error.message}`,
        escritos: escritos.length,
      };
    }
    // CERO FILAS ES UN FALLO. Ver la cabecera: 200 con cero filas es lo que
    // devuelve PostgREST cuando la policy no deja pasar la escritura.
    const fila = (data ?? [])[0];
    if (!fila) {
      return {
        ok: false,
        error:
          `La escritura del peldaño ${variation_index} no ha afectado a ninguna fila. Se han escrito ` +
          `${escritos.length} de ${textos.length}. Sin filas afectadas no es «guardado»: es que no se guardó.`,
        escritos: escritos.length,
      };
    }
    escritos.push({ workout_id: fila.id, variation_index, texto });
  }

  // La mecánica dominante de la escalera cambia al alargarla. UNA vez para todo
  // el lote, como ya hace `setLadderCore` — no una por peldaño.
  await syncBlockLadderMechanic(supabase, params.blockId);

  return { ok: true, escritos };
}
