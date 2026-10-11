/**
 * Núcleo PURO de escritura del catálogo (sin "use server", sin auth, sin
 * revalidate de Next). Recibe un cliente Supabase (server con cookies o
 * service-role) y el userId. Lo usan las server actions
 * (app/(app)/library/catalog-cell-actions.ts) y el harness de integración
 * (scripts/eval/catalog-actions-integration.ts), para medir/blindar EXACTO la
 * ruta de escritura sin duplicar lógica.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import {
  mismaEstructura,
  perdidaAlGuardar,
  type PerdidaEstructura,
} from "@/lib/workouts/structure-loss";
import { computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics";
import { syncBlockLadderMechanic } from "@/lib/library/block-hardness-sync";
import type { WorkoutSource } from "@/lib/library/version-lineage";
import type { Database } from "@/lib/database.types";

type Db = SupabaseClient<Database>;

export type CoreResult<T = void> =
  | {
      ok: true;
      data: T;
      /**
       * Aviso legible cuando el guardado ha salido bien PERO no ha hecho
       * exactamente lo que parecía. Hoy solo uno: se ha CONSERVADO la
       * estructura guardada porque el texto no cambió y el re-parseo daba algo
       * distinto (ver `writeBaseVariation`). Opcional a propósito: quien no lo
       * mire sigue guardando bien, solo que sin enterarse.
       */
      aviso?: string;
    }
  | {
      ok: false;
      error: string;
      /**
       * Presente SOLO cuando el guardado se ha parado porque destruiría
       * contenido ya guardado (ver "Guardar no destruye" más abajo). El
       * llamante puede reintentar con `confirmarPerdida: true`. Los que no lo
       * miren siguen viendo un `error` legible con el número dentro: nadie se
       * queda sin enterarse por no haber actualizado su código.
       */
      perdida?: PerdidaEstructura;
    };

/** Opciones comunes de los caminos de escritura del catálogo. */
export interface OpcionesEscritura {
  /**
   * El entrenador ya ha visto CUÁNTO se perdería y ha dicho que sí. Sin esto,
   * un guardado que reduzca la estructura guardada se para.
   */
  confirmarPerdida?: boolean;
}

export interface CellCoord {
  discipline_code: DisciplineCode;
  zone_code: string;
  objective_code: string;
  level_n: number;
}

export interface PeldanoInput {
  peldano: number;
  text: string;
}

/* -------------------------------------------------------------------------- */
/* Helpers compartidos                                                         */
/* -------------------------------------------------------------------------- */

export function readableSupabaseError(message: string | undefined): string {
  if (!message) return "Error al guardar. Inténtalo de nuevo en unos minutos.";
  const lower = message.toLowerCase();
  if (lower.includes("duplicate") || lower.includes("unique"))
    return "Ya existe un registro con esos datos.";
  if (lower.includes("foreign key") || lower.includes("violates"))
    return "Alguno de los valores seleccionados no es válido.";
  if (lower.includes("permission") || lower.includes("rls"))
    return "No tienes permisos para editar el catálogo.";
  return "Error al guardar. Inténtalo de nuevo en unos minutos.";
}

function deriveTargets(summary: { total_distance_m: number; total_duration_s: number }) {
  return {
    targetVolumeMeters: summary.total_distance_m > 0 ? Math.round(summary.total_distance_m) : null,
    targetDurationSeconds:
      summary.total_distance_m === 0 && summary.total_duration_s > 0
        ? Math.round(summary.total_duration_s)
        : null,
  };
}

interface ParsedCell {
  structure: WorkoutStructure | null;
  status: "parsed" | "partial" | "unparsed";
  targetDurationSeconds: number | null;
  targetVolumeMeters: number | null;
  /**
   * La OTRA capa (ver `ParseResult.executionNotes`): lo que el entrenador
   * escribió para el ATLETA y no para el reloj — "subiendo puerto",
   * "95%RZ6", "remadas/técnica/nado". Va a `workouts.execution_notes`.
   * El texto original nunca se pierde: `description` lo guarda entero.
   *
   * Los tres valores significan tres cosas distintas y `writeBaseVariation`
   * las distingue: una cadena ESCRIBE, `null` LIMPIA la columna, y `undefined`
   * la DEJA COMO ESTÉ. Ver `parseCell` para cuándo se usa cada uno.
   */
  executionNotes: string | null | undefined;
}

function parseCell(text: string, disc: DisciplineCode): ParsedCell {
  const out: ParsedCell = {
    structure: null,
    status: "unparsed",
    targetDurationSeconds: null,
    targetVolumeMeters: null,
    // `undefined` y no `null`: sin estructura no se toca la columna. Ver abajo.
    executionNotes: undefined,
  };
  const pr = parseWorkoutDescription(text.trim(), disc);
  if ((pr.status === "parsed" || pr.status === "partial") && pr.structure) {
    // EL CANDADO DEL `unparsed`, TAMBIÉN AL ESCRIBIR. Solo se guarda contexto
    // cuando el parser SACÓ ESTRUCTURA. Es la misma regla que
    // `contextoDeEjecucion` aplica al LEER, y estaba solo en ese lado: aquí la
    // copia se hacía ANTES de mirar el estado, así que un texto que el parser
    // no supo medir metía en `execution_notes` el TEXTO ENTERO —el parser
    // devuelve por `executionNotes` todo lo que no pudo descomponer— y de ahí
    // no había vuelta atrás: `contextoDeEjecucion` PREFIERE lo persistido
    // sobre lo derivado, así que el candado de la lectura quedaba puenteado
    // por la puerta de atrás y la descripción entera se repetía dentro de los
    // laps del atleta. Que es exactamente lo que el candado existe para evitar
    // (se vio en pantalla el 2026-08-17).
    //
    // Medido sobre su histórico crudo (`scripts/eval/_dos-partes-fuga.ts`,
    // 2026-08-28): de sus 602 sesiones de nado/bici/carrera, **111 (18,4%)**
    // se guardarían así, y en **83** las notas son el texto entero, literal.
    // Hoy no hay daño hecho —`execution_notes` está a 0 en las 3.416 filas del
    // catálogo— así que esto es puramente preventivo: cierra la puerta antes
    // de que la primera importación grande la cruce.
    //
    // Y sin estructura se deja en `undefined`, NO en `null`: `null` limpiaría
    // la columna, y lo que hay ahí puede ser contexto CURADO A MANO —el que
    // `contextoDeEjecucion` prefiere sobre cualquier deducción—. No poder
    // deducirlo no es motivo para borrar lo que alguien escribió.
    out.executionNotes = pr.executionNotes ?? null;
    out.structure = pr.structure;
    out.status = pr.status;
    const t = deriveTargets(summarizeWorkload(pr.structure));
    out.targetVolumeMeters = t.targetVolumeMeters;
    out.targetDurationSeconds = t.targetDurationSeconds;
  }
  return out;
}

interface CellIds {
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  level_id: number;
}

export async function resolveCellIds(
  supabase: Db,
  coord: CellCoord,
): Promise<{ ok: true; ids: CellIds } | { ok: false; error: string }> {
  const { data: discRow, error: discErr } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", coord.discipline_code)
    .single();
  if (discErr || !discRow) return { ok: false, error: "Disciplina no válida." };

  const { data: zoneRow, error: zoneErr } = await supabase
    .from("zones")
    .select("id")
    .eq("code", coord.zone_code)
    .eq("discipline_id", discRow.id)
    .maybeSingle();
  if (zoneErr || !zoneRow) return { ok: false, error: `Zona ${coord.zone_code} no válida.` };

  const { data: objRow, error: objErr } = await supabase
    .from("objectives")
    .select("id")
    .eq("code", coord.objective_code)
    .maybeSingle();
  if (objErr || !objRow) return { ok: false, error: "Objetivo no válido." };

  const { data: levelRow, error: levelErr } = await supabase
    .from("athlete_levels")
    .select("id")
    .eq("n", coord.level_n)
    .maybeSingle();
  if (levelErr || !levelRow) return { ok: false, error: "Nivel no válido." };

  return {
    ok: true,
    ids: {
      discipline_id: discRow.id,
      zone_id: zoneRow.id,
      objective_id: objRow.id,
      level_id: levelRow.id,
    },
  };
}

/**
 * Código de zona de la CELDA de un block ya existente ("Z7"). Para los caminos
 * que solo conocen el workout/block (aplicar variación referenciada) y aun así
 * deben medir con herencia de zona de celda (P0-5 — ver
 * lib/workouts/hardness.ts, canInheritZone). Best-effort: si no se puede leer,
 * se mide sin celda (sin herencia) y el guard/backfill lo pondrá al día.
 */
async function fetchCellZoneOfBlock(supabase: Db, blockId: number): Promise<string | null> {
  const { data } = await supabase
    .from("workout_blocks")
    .select("zones(code)")
    .eq("id", blockId)
    .maybeSingle();
  const zones = (data as { zones?: { code?: string | null } | null } | null)?.zones;
  return zones?.code ?? null;
}

/* -------------------------------------------------------------------------- */
/* GUARDAR NO DESTRUYE: la comprobación, en el camino común                     */
/* -------------------------------------------------------------------------- */

/**
 * LA REGLA: guardar no puede reducir lo que hay guardado sin decirlo.
 *
 * Todo lo que escribe una `structure` encima de otra pasa por aquí. Está en el
 * camino común —`writeBaseVariation` y los pre-chequeos de cada core— y NO en
 * cada llamante, a propósito: si se puede olvidar, se olvidará.
 *
 * Contexto (2026-08-14): siete filas de nado tenían la estructura guardada
 * entera —10.950 m— y el parser solo leía 4.350. Abrir cualquiera de las siete
 * y pulsar Guardar habría borrado 6.600 metros sin un aviso. El parser se
 * arregló ese día, pero la mina no vivía en el parser: vive en el camino de
 * escritura, que da por hecho que re-parsear nunca empeora. Con el 53,1% de
 * cobertura del parser sobre su nado, esa asunción es falsa por construcción.
 * La medición del 2026-08-14 sobre las 3.416 filas encontró 19 todavía
 * armadas: 16.200 m y 19 pasos que un guardado se llevaría por delante.
 *
 * El guardarraíl anterior (`reparseoDestruyeMedida`) solo miraba `zone_amount`
 * y SOLO cuando el texto era idéntico; de esas 19 atrapaba 2. La condición del
 * texto idéntico era el agujero: lo que colapsa no es la edición del
 * entrenador, es lo que el parser sabe leer — así que tocar una coma bastaba
 * para desarmar el guardarraíl y perder el entreno igual. Ahora se compara
 * SIEMPRE. Y además no se decide en silencio: se para y se devuelve el número.
 */
async function perdidaSiSeEscribe(
  supabase: Db,
  blockId: number,
  variationIndex: number,
  nueva: WorkoutStructure | null,
): Promise<PerdidaEstructura | null> {
  const { data } = await supabase
    .from("workouts")
    .select("structure")
    .eq("block_id", blockId)
    .eq("variation_index", variationIndex)
    .maybeSingle();
  if (!data) return null; // fila nueva: no hay nada que perder
  return perdidaAlGuardar(data.structure as WorkoutStructure | null, nueva);
}

/** El block que ya ocupa esta coordenada, o `null` si la celda está vacía. */
async function findBlockIdByCoord(supabase: Db, ids: CellIds): Promise<number | null> {
  const { data } = await supabase
    .from("workout_blocks")
    .select("id")
    .eq("discipline_id", ids.discipline_id)
    .eq("zone_id", ids.zone_id)
    .eq("objective_id", ids.objective_id)
    .eq("level_id", ids.level_id)
    .maybeSingle();
  return data?.id ?? null;
}

/** Una celda de un lote que se ha omitido porque escribirla habría destruido. */
export interface PerdidaCelda {
  zone_code: string;
  objective_code: string;
  level_n: number;
  perdida: PerdidaEstructura;
}

/** "Z6 · MANT · N4, Z8 · ACT · N2" — para nombrar las celdas omitidas. */
export function etiquetarCeldasOmitidas(omitidas: readonly PerdidaCelda[]): string {
  return omitidas
    .map((o) => `${o.zone_code} · ${o.objective_code} · N${o.level_n}`)
    .join(", ");
}

/**
 * El `{ ok:false }` que se devuelve cuando el guardado se para por pérdida.
 *
 * El mensaje LLEVA EL NÚMERO ("Se perderían 6.600 m de entreno"), porque "puede
 * perderse información" no le sirve a nadie: no se puede decidir sobre eso.
 */
function bloqueoPorPerdida(perdida: PerdidaEstructura, donde?: string): CoreResult<never> {
  const lugar = donde ? ` en ${donde}` : "";
  return {
    ok: false,
    error: `${perdida.resumen} No se ha guardado${lugar}: revisa el texto, o vuelve a guardar confirmando que quieres perderlo.`,
    perdida,
  };
}

/**
 * Upsert de la variación base (variation_index=1) por block.
 *
 * `source` es OBLIGATORIO y no tiene valor por defecto A PROPÓSITO. Hasta
 * 2026-08-13 esta función no escribía la columna, así que TODA la cuadrícula
 * del catálogo —la pantalla donde el entrenador teclea— dejaba `source` en
 * NULL. La procedencia se marcaba en pantalla y se perdía al guardar. Al no
 * haber valor por defecto, TypeScript obliga a cada llamante a declarar de
 * dónde viene el texto: si se puede olvidar, se olvida.
 */
async function writeBaseVariation(
  supabase: Db,
  blockId: number,
  variationIndex: number,
  description: string,
  status: string,
  structure: WorkoutStructure | null,
  cellZone: string | null,
  source: WorkoutSource,
  executionNotes?: string | null,
  opts?: OpcionesEscritura,
): Promise<{
  error: string | null;
  perdida?: PerdidaEstructura;
  /**
   * La estructura que ESTA función ha decidido escribir. Puede no ser la que le
   * pasaron: cuando el texto no cambia, manda la guardada (ver abajo). Los
   * llamantes que además escriben la cabecera del block la necesitan, o el
   * block se queda con la re-parseada y el peldaño con la conservada.
   */
  structureEscrita?: WorkoutStructure | null;
  /** Aviso legible cuando se ha CONSERVADO la guardada en vez de pisarla. */
  conservada?: string;
}> {
  const { data: existing } = await supabase
    .from("workouts")
    .select("id, description, zone_amount, structure, structure_status")
    .eq("block_id", blockId)
    .eq("variation_index", variationIndex)
    .maybeSingle();

  // ── SI EL TEXTO NO HA CAMBIADO, MANDA LA ESTRUCTURA GUARDADA ──────────────
  //
  // Guardar RE-PARSEA. Eso es lo correcto cuando el entrenador EDITA el texto:
  // el texto es la fuente y la estructura, su derivada. Pero cuando se guarda
  // EL MISMO TEXTO —abrir una celda y pulsar Guardar, un fill-down que arrastra
  // celdas que nadie ha tocado, la escalera entera al mover un peldaño— no hay
  // ninguna razón para volver a derivarla: lo único que puede pasar es que el
  // parser de hoy lea ese texto distinto de como lo leyó el día que se guardó,
  // y entonces se cambia el entreno de alguien sin decírselo.
  //
  // Medido sobre las 3.416 filas del catálogo (`scripts/eval/_reparseo-exposicion.ts` (archivo 2026-10-11-scripts-versionados),
  // 2026-08-28): **361 filas (10,6%) se re-parsean a una estructura DISTINTA de
  // la guardada**. De ésas:
  //
  //     19  las para `perdidaAlGuardar` — el re-parseo ENCOGE. Ya cubierto.
  //    342  pasaban EN SILENCIO: distinta pero no menor.
  //           · 155 con la MEDIDA cambiada
  //           · 187 solo riqueza/forma
  //
  // `perdidaAlGuardar` no las tapa porque es UNIDIRECCIONAL —solo salta si la
  // estructura encoge, y mide el esfuerzo TOTAL, no el de la zona— y porque la
  // riqueza (estilo, material, nota, salida) se reporta pero no bloquea a
  // propósito. Ejemplo real de lo que se colaba: el peldaño 1 de nado Z5 b71,
  // `4x50/15" + 6x200 Z5/100Z1 + 12x75/25 Z1` — 2.300 m de Z5 guardados contra
  // 1.200 m re-parseados, y 22 piezas contra 6. Metros totales iguales, así que
  // ni un aviso.
  //
  // La regla es la que el propio repo ya tenía escrita en LECTURA
  // (`estructuraDePeldano`, lib/library/matriz-celda.ts: «manda la guardada; el
  // texto solo gana de nada a algo») y que faltaba en ESCRITURA. Aquí, además,
  // solo se aplica cuando el texto es IDÉNTICO: si él lo edita, el re-parseo
  // manda como siempre y la protección sigue siendo `perdidaAlGuardar`.
  //
  // «De nada a algo» se respeta: si lo guardado no tiene estructura y el
  // re-parseo sí, gana el re-parseo — ahí no hay nada que conservar.
  //
  // `confirmarPerdida` también levanta esto: es la vía de escape explícita, la
  // misma que ya existía para la pérdida cuantitativa.
  //
  // ORDEN, y es lo que hace que esto no rompa nada: `perdidaAlGuardar` MANDA.
  // Si el re-parseo ENCOGE la estructura, el guardado se sigue PARANDO con su
  // número delante, exactamente como desde el 2026-08-14 — conservar en
  // silencio le quitaría al entrenador la ocasión de mirar por qué su texto ya
  // no se lee entero. Esta regla solo entra en el hueco que aquél dejaba
  // abierto a propósito: la estructura DISTINTA pero NO menor (otro reparto de
  // piezas, otra zona heredada, la riqueza que se reporta pero no bloquea).
  const textoIgual = ((existing?.description ?? "") as string).trim() === description.trim();
  const guardada = (existing?.structure ?? null) as WorkoutStructure | null;
  const perdidaDelReparseo =
    existing && !opts?.confirmarPerdida ? perdidaAlGuardar(guardada, structure) : null;
  const conservarGuardada =
    !!existing &&
    !opts?.confirmarPerdida &&
    perdidaDelReparseo === null &&
    textoIgual &&
    guardada !== null &&
    !mismaEstructura(guardada, structure);
  const structureFinal = conservarGuardada ? guardada : structure;
  // El `structure_status` viaja con la estructura: dejar el del re-parseo sobre
  // una estructura conservada degradaría a `partial`/`unparsed` una fila cuyo
  // `manual` es justo lo que la hacía valiosa.
  const statusFinal = conservarGuardada ? (existing?.structure_status ?? status) : status;

  const hardness = computeWorkoutHardnessPatch(structureFinal, {
    cellZone: cellZone ?? undefined,
  });
  const payload = {
    description,
    structure_status: statusFinal,
    structure: structureFinal as never,
    // PROCEDENCIA: viaja con el texto, también en el UPDATE. Si el entrenador
    // reescribe una celda que había puesto la máquina, la celda pasa a ser
    // suya — y al revés. Dejarla fuera del UPDATE congelaría la etiqueta
    // original y volvería a mentir en cuanto alguien tocase la celda.
    source,
    // Segunda capa: la prosa para el atleta, separada de lo que ejecuta el
    // reloj. `undefined` deja la columna como esté; `null` la limpia.
    ...(executionNotes !== undefined ? { execution_notes: executionNotes } : {}),
    // D4.3: métricas de dureza DERIVADAS de `structure` — se recalculan en
    // cada escritura para que nunca se desincronicen en silencio (ver
    // lib/workouts/hardness-metrics.ts y la migración de estas columnas).
    // La zona de la CELDA viaja con la medida (herencia P0-5).
    ...hardness,
  };
  if (existing) {
    // GUARDAR NO DESTRUYE — el sitio donde se comprueba, para todos los
    // caminos que pasan por aquí (celda, lote, escalera). Ver
    // `perdidaSiSeEscribe` para el porqué.
    // Ya calculada arriba (y por eso `conservarGuardada` nunca puede ser true
    // cuando hay pérdida): si el re-parseo encoge, se para y se devuelve el
    // número, como siempre.
    if (perdidaDelReparseo) return { error: perdidaDelReparseo.resumen, perdida: perdidaDelReparseo };
    const { error } = await supabase.from("workouts").update(payload).eq("id", existing.id);
    return {
      error: error ? readableSupabaseError(error.message) : null,
      structureEscrita: structureFinal,
      ...(conservarGuardada
        ? {
            conservada:
              "El texto no ha cambiado y al releerlo salía una estructura distinta de la guardada: " +
              "se ha conservado la que ya tenías. Si quieres que mande la lectura nueva, edita el texto o guarda confirmando.",
          }
        : {}),
    };
  }
  const { error } = await supabase
    .from("workouts")
    .insert({ block_id: blockId, variation_index: variationIndex, ...payload });
  return {
    error: error ? readableSupabaseError(error.message) : null,
    structureEscrita: structureFinal,
  };
}

/**
 * La CABECERA del block guarda su propia copia de `structure` (la leen la
 * propagación de familia, la caché de variaciones y la propuesta de progresión)
 * y sus cuatro upserts van ANTES de `writeBaseVariation`, así que la decisión
 * de conservar no les llega. Cuando `writeBaseVariation` conserva, esto la
 * alcanza: sin él, el peldaño se quedaría con la estructura buena y la cabecera
 * con la re-parseada, que es una divergencia peor que el problema original.
 *
 * Best-effort a propósito: el entreno ya está guardado bien: fallar aquí no
 * debe tumbar el guardado entero.
 */
async function alinearCabeceraDeBlock(
  supabase: Db,
  blockId: number,
  structure: WorkoutStructure | null,
): Promise<void> {
  const t = deriveTargets(summarizeWorkload(structure ?? { version: 1, steps: [] }));
  await supabase
    .from("workout_blocks")
    .update({
      structure: structure as never,
      target_duration_seconds: t.targetDurationSeconds,
      target_volume_meters: t.targetVolumeMeters,
    })
    .eq("id", blockId);
}

/**
 * Linaje de una variación insertada: enlaza la nueva fila con el entreno de
 * origen (`parent_workout_id`) cuando deriva de otro.
 *
 * OJO — antes esta interfaz llevaba también `source?: string | null`, y ese
 * `?` era el agujero: `insertNextVariation` solo escribía la procedencia «si
 * el llamante pasa linaje», así que la ruta del dictado por voz
 * (`saveDictatedWorkoutToCatalog`), que no pasaba ninguno, guardaba NULL —
 * pese a que el CHECK de la BD llevaba un valor `'voice'` reservado desde la
 * migración 20260627190100 que NADIE escribió nunca. Ahora `source` es un
 * parámetro propio y obligatorio, fuera de esta interfaz opcional.
 */
export interface VariationLineage {
  parent_workout_id?: number | null;
}

/**
 * Inserta una VARIACIÓN NUEVA (variation_index = max+1) para un block,
 * escribiendo la `structure` DADA tal cual (sin re-parsear). No pisa ninguna
 * variación existente (en particular, no toca el canónico variation_index=1).
 * Devuelve el variation_index (y el id de la fila) insertado o un mensaje de
 * error. Acepta un `lineage` opcional (parent_workout_id/source) para ligar la
 * variación a su entreno de origen sin romper las llamadas que no lo pasan.
 */
async function insertNextVariation(
  supabase: Db,
  blockId: number,
  description: string,
  status: string,
  structure: WorkoutStructure | null,
  cellZone: string | null,
  source: WorkoutSource,
  lineage?: VariationLineage,
): Promise<
  { ok: true; variation_index: number; workout_id: number } | { ok: false; error: string }
> {
  // Siguiente variation_index libre (max+1; 1 si el block aún no tiene ninguna).
  // Solo la ESPINA: con alternativas colgadas (variation_index NULL, migración
  // 20260804193000) en el block, el ORDER BY ... DESC de Postgres pone los
  // NULL PRIMERO — sin este filtro el "max" saldría NULL → nextIndex=1 →
  // choque con el UNIQUE(block_id, variation_index).
  const { data: existing, error: maxErr } = await supabase
    .from("workouts")
    .select("variation_index")
    .eq("block_id", blockId)
    .not("variation_index", "is", null)
    .order("variation_index", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (maxErr) return { ok: false, error: readableSupabaseError(maxErr.message) };

  const nextIndex = (existing?.variation_index ?? 0) + 1;
  const { data: inserted, error } = await supabase
    .from("workouts")
    .insert({
      block_id: blockId,
      variation_index: nextIndex,
      description,
      structure_status: status,
      structure: structure as never,
      // D4.3: métricas de dureza DERIVADAS — ver writeBaseVariation más arriba.
      ...computeWorkoutHardnessPatch(structure, { cellZone: cellZone ?? undefined }),
      // PROCEDENCIA: siempre, sin condicional. Es lo que la separa del
      // `parent_workout_id`, que sí es opcional porque no toda variación
      // deriva de otra.
      source,
      ...(lineage?.parent_workout_id != null
        ? { parent_workout_id: lineage.parent_workout_id }
        : {}),
    })
    .select("id")
    .single();
  if (error || !inserted) return { ok: false, error: readableSupabaseError(error?.message) };
  return { ok: true, variation_index: nextIndex, workout_id: inserted.id };
}

/* -------------------------------------------------------------------------- */
/* upsert celda (1)                                                            */
/* -------------------------------------------------------------------------- */

export async function upsertCellCore(
  supabase: Db,
  userId: string,
  coord: CellCoord,
  text: string,
  source: WorkoutSource,
  name?: string,
  opts?: OpcionesEscritura,
): Promise<CoreResult<{ block_id: number }>> {
  const resolved = await resolveCellIds(supabase, coord);
  if (!resolved.ok) return resolved;
  const { ids } = resolved;

  const description = text.trim();
  const p = parseCell(description, coord.discipline_code);
  const blockName =
    name?.trim() || `${coord.zone_code} · ${coord.objective_code} · N${coord.level_n}`;

  // GUARDAR NO DESTRUYE — ANTES de tocar nada. El upsert de `workout_blocks`
  // de aquí abajo también pisa `structure` y los `target_*` de la celda, así
  // que dejar la comprobación solo en `writeBaseVariation` llegaría tarde: el
  // block ya habría perdido su medida aunque el peldaño se salvara.
  if (!opts?.confirmarPerdida) {
    const existingBlockId = await findBlockIdByCoord(supabase, ids);
    if (existingBlockId != null) {
      const perdida = await perdidaSiSeEscribe(supabase, existingBlockId, 1, p.structure);
      if (perdida) return bloqueoPorPerdida(perdida);
    }
  }

  const { data: blockRow, error: blockErr } = await supabase
    .from("workout_blocks")
    .upsert(
      {
        ...ids,
        name: blockName,
        target_duration_seconds: p.targetDurationSeconds,
        target_volume_meters: p.targetVolumeMeters,
        structure: p.structure as never,
        owner_user_id: userId,
      },
      { onConflict: "discipline_id,zone_id,objective_id,level_id" },
    )
    .select("id")
    .single();
  if (blockErr || !blockRow) return { ok: false, error: readableSupabaseError(blockErr?.message) };

  const w = await writeBaseVariation(supabase, blockRow.id, 1, description, p.status, p.structure, coord.zone_code, source, p.executionNotes, opts);
  if (w.perdida) return bloqueoPorPerdida(w.perdida);
  if (w.error) return { ok: false, error: w.error };
  if (w.conservada) await alinearCabeceraDeBlock(supabase, blockRow.id, w.structureEscrita ?? null);

  // D4.3: recalcula la mecánica dominante del block (puede tener más peldaños
  // ya sembrados por setLadderCore/propagateFamily; este peldaño-1 pudo
  // acabar de cambiar su dureza). Best-effort, ver block-hardness-sync.ts.
  await syncBlockLadderMechanic(supabase, blockRow.id);

  return { ok: true, data: { block_id: blockRow.id }, aviso: w.conservada };
}

/* -------------------------------------------------------------------------- */
/* upsert celda con ESTRUCTURA dada (guardar pieza generada por el copiloto)   */
/* -------------------------------------------------------------------------- */

/**
 * Guarda una PIEZA reutilizable (bloque o variación) cuya estructura ya viene
 * ensamblada por el copiloto (con stroke/mode/equipment), SIN re-parsear el
 * texto (que perdería esos metadatos).
 *
 * A diferencia de `upsertCellCore`:
 * - Reusa `resolveCellIds` + el upsert de `workout_blocks` (onConflict de la
 *   coordenada), pero ESCRIBE la `structure` dada en el block.
 * - En vez de pisar `variation_index=1` (el canónico), INSERTA una VARIACIÓN
 *   NUEVA (`variation_index = max+1`) con la description + structure dadas.
 * - Deriva `target_*` del `summarizeWorkload` de la estructura dada.
 *
 * Así el coach acumula variaciones de catálogo a partir de lo que genera el
 * copiloto, sin sobrescribir el peldaño base de la celda.
 */
export async function upsertCellWithStructureCore(
  supabase: Db,
  userId: string,
  coord: CellCoord,
  description: string,
  structure: WorkoutStructure,
  status: string,
  source: WorkoutSource,
  name?: string,
): Promise<CoreResult<{ block_id: number; variation_index: number }>> {
  const resolved = await resolveCellIds(supabase, coord);
  if (!resolved.ok) return resolved;
  const { ids } = resolved;

  const desc = description.trim();
  const { targetVolumeMeters, targetDurationSeconds } = deriveTargets(
    summarizeWorkload(structure),
  );

  // GUARDAR NO DESTRUYE — aquí NO se comprueba, y es una decisión, no un
  // olvido. Esta ruta INSERTA una variación nueva (`variation_index = max+1`):
  // el peldaño 1 y todos los demás siguen intactos, así que no hay entreno que
  // se pierda. Lo único que encoge si la pieza del copiloto mide menos es la
  // cabecera del block (`structure` + `target_*`), que es un resumen derivado y
  // recalculable, no la fuente. Poner el freno en un INSERT enseñaría al
  // entrenador a pasar por encima del aviso — y entonces tampoco lo leería el
  // día que sí destruye. El freno está donde se PISA: `writeBaseVariation`,
  // `upsertCellCore`, `setLadderCore` y el modo "replace" de
  // `applySwimVariationCore`. Por eso esta función NO acepta
  // `OpcionesEscritura`: un parámetro que no hace nada haría creer al que lo
  // pase que aquí hay una protección que levantar.
  const blockName =
    name?.trim() || `${coord.zone_code} · ${coord.objective_code} · N${coord.level_n}`;

  const { data: blockRow, error: blockErr } = await supabase
    .from("workout_blocks")
    .upsert(
      {
        ...ids,
        name: blockName,
        target_duration_seconds: targetDurationSeconds,
        target_volume_meters: targetVolumeMeters,
        structure: structure as never,
        owner_user_id: userId,
      },
      { onConflict: "discipline_id,zone_id,objective_id,level_id" },
    )
    .select("id")
    .single();
  if (blockErr || !blockRow) return { ok: false, error: readableSupabaseError(blockErr?.message) };

  const inserted = await insertNextVariation(supabase, blockRow.id, desc, status, structure, coord.zone_code, source);
  if (!inserted.ok) return inserted;

  // D4.3: la nueva variación puede alargar (o crear) la escalera del block.
  await syncBlockLadderMechanic(supabase, blockRow.id);

  return {
    ok: true,
    data: { block_id: blockRow.id, variation_index: inserted.variation_index },
  };
}

/* -------------------------------------------------------------------------- */
/* aplicar variación referenciada (REFERENCIA→MODIFICACIÓN)                    */
/* -------------------------------------------------------------------------- */

/** Modos de aplicación de una variación propuesta sobre un entreno de origen. */
export type ApplyVariationMode = "variation" | "replace";

/**
 * APLICA una variación generada por el copiloto sobre el entreno REFERENCIADO
 * (`targetWorkoutId`), preservando la estructura DADA tal cual (sin re-parsear).
 *
 * - mode="variation": resuelve el `block_id` del entreno de origen e INSERTA una
 *   variación NUEVA (variation_index = max+1) en ese mismo block, ligada al
 *   original (`parent_workout_id = targetWorkoutId`, `source = 'llm_variation'`).
 *   NO pisa el original.
 * - mode="replace": UPDATE del propio `targetWorkoutId` (structure + description
 *   + structure_status='manual'). NO toca variation_index ni block_id.
 *
 * Devuelve el `workout_id` resultante (la variación nueva, o el mismo target).
 */
export async function applySwimVariationCore(
  supabase: Db,
  targetWorkoutId: number,
  mode: ApplyVariationMode,
  description: string,
  structure: WorkoutStructure,
  opts?: OpcionesEscritura,
): Promise<CoreResult<{ workout_id: number; block_id: number; mode: ApplyVariationMode }>> {
  const desc = description.trim();

  // Localiza el entreno de origen (y su block para el modo variación).
  const { data: target, error: targetErr } = await supabase
    .from("workouts")
    .select("id, block_id, structure")
    .eq("id", targetWorkoutId)
    .maybeSingle();
  if (targetErr) return { ok: false, error: readableSupabaseError(targetErr.message) };
  if (!target) return { ok: false, error: "El entreno de origen no existe." };

  // Zona de la CELDA del block de origen — la medida hereda con ella (P0-5).
  const cellZone = await fetchCellZoneOfBlock(supabase, target.block_id);

  if (mode === "replace") {
    // GUARDAR NO DESTRUYE. El modo "variación" INSERTA y no puede destruir
    // nada; "replace" PISA el entreno original. Que la estructura venga
    // ensamblada por el copiloto (y no de un re-parseo) no la hace inocua: una
    // propuesta que se deja media sesión por el camino borra la otra media.
    if (!opts?.confirmarPerdida) {
      const perdida = perdidaAlGuardar(
        target.structure as WorkoutStructure | null,
        structure,
      );
      if (perdida) return bloqueoPorPerdida(perdida);
    }
    const { error } = await supabase
      .from("workouts")
      .update({
        description: desc,
        structure: structure as never,
        structure_status: "manual",
        // D4.3: la estructura cambió → sus métricas de dureza también.
        ...computeWorkoutHardnessPatch(structure, { cellZone: cellZone ?? undefined }),
      })
      .eq("id", target.id);
    if (error) return { ok: false, error: readableSupabaseError(error.message) };
    await syncBlockLadderMechanic(supabase, target.block_id);
    return { ok: true, data: { workout_id: target.id, block_id: target.block_id, mode } };
  }

  // mode === "variation": inserta una variación nueva ligada al original.
  //
  // PROCEDENCIA `coach_approved`, no `machine_generated`: aquí el copiloto ya
  // propuso y el entrenador PULSÓ APLICAR. El contenido es de la máquina, pero
  // ha pasado por sus ojos — y esa es exactamente la distinción que el
  // vocabulario nuevo existe para no perder. Lo que el copiloto genera y nadie
  // acepta se cuelga por otra vía (`hangProposal`) y sí es `machine_generated`.
  const inserted = await insertNextVariation(
    supabase,
    target.block_id,
    desc,
    "manual",
    structure,
    cellZone,
    "coach_approved",
    { parent_workout_id: target.id },
  );
  if (!inserted.ok) return inserted;
  await syncBlockLadderMechanic(supabase, target.block_id);
  return {
    ok: true,
    data: { workout_id: inserted.workout_id, block_id: target.block_id, mode },
  };
}

/* -------------------------------------------------------------------------- */
/* upsert lote (fill-down / paste / columna)                                  */
/* -------------------------------------------------------------------------- */

export interface BatchCell {
  zone_code: string;
  objective_code: string;
  level_n: number;
  text: string;
}

async function resolveIdMaps(supabase: Db, disciplineCode: string) {
  const { data: discRow, error } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", disciplineCode)
    .single();
  if (error || !discRow) return null;
  const [{ data: zoneRows }, { data: objRows }, { data: levelRows }] = await Promise.all([
    supabase.from("zones").select("id, code").eq("discipline_id", discRow.id),
    supabase.from("objectives").select("id, code"),
    supabase.from("athlete_levels").select("id, n"),
  ]);
  return {
    discId: discRow.id,
    zoneId: new Map((zoneRows ?? []).map((z) => [z.code, z.id])),
    objId: new Map((objRows ?? []).map((o) => [o.code, o.id])),
    levelId: new Map((levelRows ?? []).map((l) => [l.n, l.id])),
  };
}

/**
 * D4.3: cada celda escrita SÍ lleva sus métricas de dureza propias (vía
 * `writeBaseVariation`, compartido con el resto del fichero) — lo que este
 * batch NO hace, a propósito, es llamar a `syncBlockLadderMechanic` por cada
 * celda: un fill-down/paste puede tocar hasta 400 celdas y cada una es
 * típicamente peldaño único de su block (`computeLadderMechanic` da `null`
 * con <2 medibles de todas formas), así que el coste de 400 lecturas extra no
 * compraría nada. Si una celda de un batch resulta ser el 2º+ peldaño de un
 * block ya existente, su mecánica se pondrá al día en el próximo guardado por
 * `upsertCellCore`/`setLadderCore`, o en el backfill/guard periódicos
 * (scripts/backfill-hardness-metrics.ts, scripts/verify-hardness-metrics.ts).
 */
export async function upsertCellsBatchCore(
  supabase: Db,
  userId: string,
  disciplineCode: DisciplineCode,
  cells: BatchCell[],
  source: WorkoutSource,
  opts?: OpcionesEscritura,
): Promise<CoreResult<{ count: number; omitidas?: PerdidaCelda[] }>> {
  const maps = await resolveIdMaps(supabase, disciplineCode);
  if (!maps) return { ok: false, error: "Disciplina no válida." };

  let count = 0;
  let firstError: string | null = null;
  /**
   * GUARDAR NO DESTRUYE, en lote. Aquí NO se aborta el pegado entero por una
   * celda: un fill-down puede tocar 400 y parar las 399 buenas por la que
   * pierde sería peor que el problema. Se OMITE la que perdería, se sigue, y
   * al final se dicen cuáles y cuánto. Lo que no se hace nunca es escribirla
   * callando.
   */
  const omitidas: PerdidaCelda[] = [];
  /** Celdas en las que se ha CONSERVADO la estructura guardada (texto sin cambiar). */
  let conservadas = 0;
  for (const cell of cells) {
    const zid = maps.zoneId.get(cell.zone_code);
    const oid = maps.objId.get(cell.objective_code);
    const lid = maps.levelId.get(cell.level_n);
    if (zid == null || oid == null || lid == null) {
      firstError ??= "Coordenada de celda no válida.";
      continue;
    }
    const description = cell.text.trim();
    const p = parseCell(description, disciplineCode);
    if (!opts?.confirmarPerdida) {
      const existingBlockId = await findBlockIdByCoord(supabase, {
        discipline_id: maps.discId,
        zone_id: zid,
        objective_id: oid,
        level_id: lid,
      });
      if (existingBlockId != null) {
        const perdida = await perdidaSiSeEscribe(supabase, existingBlockId, 1, p.structure);
        if (perdida) {
          omitidas.push({
            zone_code: cell.zone_code,
            objective_code: cell.objective_code,
            level_n: cell.level_n,
            perdida,
          });
          continue;
        }
      }
    }
    const { data: blockRow, error: blockErr } = await supabase
      .from("workout_blocks")
      .upsert(
        {
          discipline_id: maps.discId,
          zone_id: zid,
          objective_id: oid,
          level_id: lid,
          name: `${cell.zone_code} · ${cell.objective_code} · N${cell.level_n}`,
          target_duration_seconds: p.targetDurationSeconds,
          target_volume_meters: p.targetVolumeMeters,
          structure: p.structure as never,
          owner_user_id: userId,
        },
        { onConflict: "discipline_id,zone_id,objective_id,level_id" },
      )
      .select("id")
      .single();
    if (blockErr || !blockRow) {
      firstError ??= readableSupabaseError(blockErr?.message);
      continue;
    }
    const w = await writeBaseVariation(supabase, blockRow.id, 1, description, p.status, p.structure, cell.zone_code, source, p.executionNotes, opts);
    if (w.perdida) {
      omitidas.push({
        zone_code: cell.zone_code,
        objective_code: cell.objective_code,
        level_n: cell.level_n,
        perdida: w.perdida,
      });
      continue;
    }
    if (w.error) {
      firstError ??= w.error;
      continue;
    }
    if (w.conservada) {
      await alinearCabeceraDeBlock(supabase, blockRow.id, w.structureEscrita ?? null);
      conservadas += 1;
    }
    count++;
  }
  if (count === 0 && omitidas.length > 0) {
    // Todo lo que se pedía habría destruido: eso no es un guardado, es un aviso.
    return {
      ok: false,
      error: `No se ha guardado nada: ${omitidas.length === 1 ? "la celda" : `las ${omitidas.length} celdas`} ${etiquetarCeldasOmitidas(omitidas)} ${omitidas.length === 1 ? "perdería" : "perderían"} contenido. ${omitidas[0]!.perdida.resumen}`,
      perdida: omitidas[0]!.perdida,
    };
  }
  if (count === 0) return { ok: false, error: firstError ?? "No se pudo guardar ninguna celda." };
  return {
    ok: true,
    data: { count, omitidas: omitidas.length > 0 ? omitidas : undefined },
    ...(conservadas > 0
      ? {
          aviso:
            conservadas === 1
              ? "En una celda el texto no habia cambiado y al releerlo salia una estructura distinta de la guardada: se ha conservado la que ya tenias."
              : `En ${conservadas} celdas el texto no habia cambiado y al releerlo salia una estructura distinta de la guardada: se ha conservado la que ya tenias.`,
        }
      : {}),
  };
}

/* -------------------------------------------------------------------------- */
/* clear (1 / lote)                                                            */
/* -------------------------------------------------------------------------- */

export async function clearCellCore(supabase: Db, coord: CellCoord): Promise<CoreResult> {
  const resolved = await resolveCellIds(supabase, coord);
  if (!resolved.ok) return resolved;
  const { ids } = resolved;
  const { error } = await supabase
    .from("workout_blocks")
    .delete()
    .eq("discipline_id", ids.discipline_id)
    .eq("zone_id", ids.zone_id)
    .eq("objective_id", ids.objective_id)
    .eq("level_id", ids.level_id);
  if (error) return { ok: false, error: readableSupabaseError(error.message) };
  return { ok: true, data: undefined };
}

export async function clearCellsBatchCore(
  supabase: Db,
  disciplineCode: DisciplineCode,
  cells: Array<{ zone_code: string; objective_code: string; level_n: number }>,
): Promise<CoreResult<{ count: number }>> {
  const maps = await resolveIdMaps(supabase, disciplineCode);
  if (!maps) return { ok: false, error: "Disciplina no válida." };
  let count = 0;
  let firstError: string | null = null;
  for (const cell of cells) {
    const zid = maps.zoneId.get(cell.zone_code);
    const oid = maps.objId.get(cell.objective_code);
    const lid = maps.levelId.get(cell.level_n);
    if (zid == null || oid == null || lid == null) continue;
    const { error } = await supabase
      .from("workout_blocks")
      .delete()
      .eq("discipline_id", maps.discId)
      .eq("zone_id", zid)
      .eq("objective_id", oid)
      .eq("level_id", lid);
    if (error) firstError ??= readableSupabaseError(error.message);
    else count++;
  }
  if (count === 0 && firstError) return { ok: false, error: firstError };
  return { ok: true, data: { count } };
}

/* -------------------------------------------------------------------------- */
/* Helpers de lock (F3)                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Marca un block-nivel derivado (N1–N9) como `level_locked = true`.
 * Se llama cuando el coach edita directamente un nivel derivado, convirtiendo
 * la celda en un override manual (spec §2.1, §4.4).
 */
export async function markBlockLevelLocked(
  supabase: Db,
  blockId: number,
): Promise<CoreResult> {
  const { error } = await supabase
    .from("workout_blocks")
    .update({ level_locked: true })
    .eq("id", blockId)
  if (error) return { ok: false, error: readableSupabaseError(error.message) }
  return { ok: true, data: undefined }
}

/**
 * Marca un peldaño concreto (workouts.id) como `peldano_locked = true`.
 * Se llama cuando el coach edita directamente un peldaño de un nivel derivado
 * (spec §2.1, §4.4).
 */
export async function markPeldanoLocked(
  supabase: Db,
  workoutId: number,
): Promise<CoreResult> {
  const { error } = await supabase
    .from("workouts")
    .update({ peldano_locked: true })
    .eq("id", workoutId)
  if (error) return { ok: false, error: readableSupabaseError(error.message) }
  return { ok: true, data: undefined }
}

/**
 * Desbloquea un block-nivel derivado (`level_locked = false`) para que vuelva
 * a seguir al N10 en la próxima propagación (spec §6, override toggle).
 */
export async function unlockBlockLevel(
  supabase: Db,
  blockId: number,
): Promise<CoreResult> {
  const { error } = await supabase
    .from("workout_blocks")
    .update({ level_locked: false })
    .eq("id", blockId)
  if (error) return { ok: false, error: readableSupabaseError(error.message) }
  return { ok: true, data: undefined }
}

/**
 * Desbloquea un peldaño concreto (`peldano_locked = false`) para que vuelva a
 * ser derivado del canónico en la próxima propagación (spec §6).
 */
export async function unlockPeldano(
  supabase: Db,
  workoutId: number,
): Promise<CoreResult> {
  const { error } = await supabase
    .from("workouts")
    .update({ peldano_locked: false })
    .eq("id", workoutId)
  if (error) return { ok: false, error: readableSupabaseError(error.message) }
  return { ok: true, data: undefined }
}

/* -------------------------------------------------------------------------- */
/* setLadder                                                                   */
/* -------------------------------------------------------------------------- */

export async function setLadderCore(
  supabase: Db,
  userId: string,
  coord: CellCoord,
  peldanos: PeldanoInput[],
  source: WorkoutSource,
  opts?: OpcionesEscritura,
): Promise<CoreResult<{ block_id: number; count: number }>> {
  const resolved = await resolveCellIds(supabase, coord);
  if (!resolved.ok) return resolved;
  const { ids } = resolved;

  const base = peldanos.find((p) => p.peldano === 1) ?? peldanos[0];
  const baseParsed = parseCell(base.text, coord.discipline_code);

  // GUARDAR NO DESTRUYE — la escalera ENTERA, antes de escribir el primer
  // peldaño. A diferencia del lote (celdas independientes), una escalera es una
  // sola cosa: dejarla escrita a medias porque el peldaño 6 perdía contenido la
  // rompería como escalera. O entra entera o no entra, y se dice por cuál.
  if (!opts?.confirmarPerdida) {
    const existingBlockId = await findBlockIdByCoord(supabase, ids);
    if (existingBlockId != null) {
      for (const p of peldanos) {
        const pp = parseCell(p.text, coord.discipline_code);
        const perdida = await perdidaSiSeEscribe(
          supabase,
          existingBlockId,
          p.peldano,
          pp.structure,
        );
        if (perdida) return bloqueoPorPerdida(perdida, `el peldaño ${p.peldano}`);
      }
    }
  }

  const { data: blockRow, error: blockErr } = await supabase
    .from("workout_blocks")
    .upsert(
      {
        ...ids,
        name: `${coord.zone_code} · ${coord.objective_code} · N${coord.level_n}`,
        target_duration_seconds: baseParsed.targetDurationSeconds,
        target_volume_meters: baseParsed.targetVolumeMeters,
        structure: baseParsed.structure as never,
        owner_user_id: userId,
      },
      { onConflict: "discipline_id,zone_id,objective_id,level_id" },
    )
    .select("id")
    .single();
  if (blockErr || !blockRow) return { ok: false, error: readableSupabaseError(blockErr?.message) };

  let count = 0;
  let firstError: string | null = null;
  /** Peldaños en los que se ha CONSERVADO la estructura guardada. */
  const conservados: number[] = [];
  for (const p of peldanos) {
    const pp = parseCell(p.text, coord.discipline_code);
    const w = await writeBaseVariation(
      supabase,
      blockRow.id,
      p.peldano,
      p.text.trim(),
      pp.status,
      pp.structure,
      coord.zone_code,
      source,
      pp.executionNotes,
      opts,
    );
    // El pre-chequeo de arriba ya ha cortado la escalera entera si algún
    // peldaño perdía; esto solo puede saltar en una carrera contra otra
    // escritura simultánea, y entonces también hay que decirlo.
    if (w.perdida) return bloqueoPorPerdida(w.perdida, `el peldaño ${p.peldano}`);
    if (w.error) firstError ??= w.error;
    else {
      if (w.conservada) {
        conservados.push(p.peldano);
        // La cabecera del block copia la estructura del peldano 1.
        if (p.peldano === 1) await alinearCabeceraDeBlock(supabase, blockRow.id, w.structureEscrita ?? null);
      }
      count++;
    }
  }
  if (count === 0) return { ok: false, error: firstError ?? "No se pudo guardar la escalera." };

  // D4.3: mecánica dominante de la escalera recién escrita. UNA vez para toda
  // la escalera (no por peldaño) — evita N lecturas redundantes del mismo block.
  await syncBlockLadderMechanic(supabase, blockRow.id);

  return {
    ok: true,
    data: { block_id: blockRow.id, count },
    ...(conservados.length > 0
      ? {
          aviso:
            `El texto no habia cambiado en ${conservados.length === 1 ? "el peldano" : "los peldanos"} ${conservados.join(", ")} ` +
            "y al releerlo salia una estructura distinta de la guardada: se ha conservado la que ya tenias.",
        }
      : {}),
  };
}
