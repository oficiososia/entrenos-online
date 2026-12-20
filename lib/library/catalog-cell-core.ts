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
import { buscarDuplicado, type PeldanoComparable } from "@/lib/library/firma-exacta";
import { TOPE_ESPINA, PROCEDENCIA_TOPE_ESPINA } from "@/lib/library/tope-espina";
import { bloqueNDeLosNiveles, enOrdenDeBloque, nDelBloque, posicionEnElNivel } from "@/lib/library/segundo-bloque";
import { noSeDeshaceEnUso, peldanosEnUso } from "@/lib/library/peldanos-en-uso";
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
      /**
       * Presente SOLO cuando `escribirPeldanoCore` se ha negado porque ese mismo
       * texto (normalizado) ya es otro peldaño del nivel: su decisión del
       * 15-oct, «sin duplicados». Quien encadena escrituras (la cadena de los
       * diez niveles, rehacer) lo salta en vez de fallar entero.
       */
      duplicado?: { workout_id: number; variation_index: number };
    };

/** Opciones comunes de los caminos de escritura del catálogo. */
export interface OpcionesEscritura {
  /**
   * El entrenador ya ha visto CUÁNTO se perdería y ha dicho que sí. Sin esto,
   * un guardado que reduzca la estructura guardada se para.
   */
  confirmarPerdida?: boolean;
  /**
   * EL SEGUNDO BLOQUE de un nivel (`workout_blocks.bloque_n`, migración
   * `20261016180000_segundo_bloque_por_celda.sql`). Sin él, la escritura va al
   * PRIMER bloque del nivel (el de id más bajo), con o sin la migración: es lo
   * de siempre. Con él, solo después de comprobar que la migración está
   * (`lib/library/segundo-bloque.ts`): la columna no existe sin ella.
   */
  bloqueN?: number;
  /**
   * LA SEMILLA de la que deriva lo que se escribe, en OTRO nivel de la celda
   * (`parent_workout_id`): solo la pasa la cadena de los diez niveles
   * (`generarParaDiezNiveles`). Con ella, `cuentaParaProgresar`
   * (siguiente-peldano.ts) sabe que una derivada de máquina sale de SU escalera.
   */
  derivaDe?: number;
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
  /** Su procedencia, si no es la de toda la escalera (la importación de TP mezcla suyos y de máquina). */
  source?: WorkoutSource;
}

/* -------------------------------------------------------------------------- */
/* Helpers compartidos                                                         */
/* -------------------------------------------------------------------------- */

export function readableSupabaseError(message: string | undefined): string {
  if (!message) return "Error al guardar. Inténtalo de nuevo en unos minutos.";
  const lower = message.toLowerCase();
  if (lower.includes("duplicate") || lower.includes("unique"))
    return "Ya existe un registro con esos datos.";
  // Permisos ANTES que «violates»: el error de RLS es «new row violates
  // row-level security policy» y caía en la rama de valores no válidos.
  if (lower.includes("permission") || lower.includes("rls") || lower.includes("row-level security"))
    return "No tienes permisos para editar el catálogo.";
  if (lower.includes("foreign key") || lower.includes("violates"))
    return "Alguno de los valores seleccionados no es válido.";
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

/* -------------------------------------------------------------------------- */
/* LA CABECERA DEL BLOQUE: crearlo con dueño, o tocar SOLO su cabecera          */
/* -------------------------------------------------------------------------- */

/**
 * EL BLOQUE de un nivel cuando puede haber dos (`bloque_n`, el segundo bloque
 * por celda): con `bloqueN`, ése; sin él, el PRIMERO (id más bajo) — así una
 * consulta por la coordenada nunca devuelve «varias filas» y lo de siempre
 * sigue yendo al bloque de siempre, con o sin la migración.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function delBloque<Q extends { eq: (c: any, v: any) => Q; order: (c: any, o: { ascending: boolean }) => Q; limit: (n: number) => Q }>(
  q: Q,
  bloqueN: number | undefined,
): Q {
  if (bloqueN != null) return q.eq("bloque_n", bloqueN);
  return q.order("id", { ascending: true }).limit(1);
}

/** Lo que una escritura pone en la cabecera de un bloque. */
interface CabeceraNueva {
  /** Solo al CREAR el bloque, salvo `renombrar`. */
  name: string;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
  structure: unknown;
}

/**
 * El bloque de esa coordenada, con su cabecera escrita. Si no existe se CREA,
 * y es suyo (`owner_user_id` = quien escribe). Si existe se actualiza SOLO la
 * cabecera (estructura y objetivos) —y el nombre si se pide `renombrar`—:
 * NUNCA su dueño.
 *
 * ── EL FALLO QUE ARREGLA (encontrado el 16-oct) ─────────────────────────────
 * Las cinco puertas hacían `upsert` con `owner_user_id: userId` sobre el UNIQUE
 * `(discipline_id, zone_id, objective_id, level_id)`, que no lleva dueño: al
 * escribir el peldaño 1 de un bloque que ya existía le cambiaban el dueño (y el
 * nombre), y el «Deshacer» no los devolvía. Un bloque sin dueño (130 de 502 el
 * 16-oct) se queda sin dueño: el único reclamo del catálogo es la migración
 * `20260620180000_claim_catalog_blocks_to_coach.sql`, de una vez y con un solo
 * entrenador, no un efecto de guardar.
 */
async function escribirCabeceraDelBloque(
  supabase: Db,
  ids: CellIds,
  userId: string,
  cabecera: CabeceraNueva,
  opciones: { renombrar?: boolean; bloqueN?: number } = {},
): Promise<{ ok: true; id: number; creado: boolean } | { ok: false; error: string }> {
  const { data: existe, error: leerErr } = await delBloque(
    supabase
      .from("workout_blocks")
      .select("id, owner_user_id")
      .eq("discipline_id", ids.discipline_id)
      .eq("zone_id", ids.zone_id)
      .eq("objective_id", ids.objective_id)
      .eq("level_id", ids.level_id),
    opciones.bloqueN,
  ).maybeSingle();
  if (leerErr) return { ok: false, error: readableSupabaseError(leerErr.message) };

  if (existe) {
    const { data: tocadas, error } = await supabase
      .from("workout_blocks")
      .update({
        target_duration_seconds: cabecera.target_duration_seconds,
        target_volume_meters: cabecera.target_volume_meters,
        structure: cabecera.structure as never,
        ...(opciones.renombrar ? { name: cabecera.name } : {}),
      })
      .eq("id", existe.id)
      .select("id");
    if (error) return { ok: false, error: readableSupabaseError(error.message) };
    // CERO filas no es un éxito: la RLS se ha tragado el UPDATE (un nivel sin
    // dueño sin su migración, o uno de otro entrenador) y PostgREST contesta 200.
    if (!tocadas || tocadas.length === 0) {
      return { ok: false, error: porQueNoSeEscribeLaCabecera(existe.owner_user_id ?? null, userId) };
    }
    return { ok: true, id: existe.id, creado: false };
  }

  const { data: creado, error: crearErr } = await supabase
    .from("workout_blocks")
    .insert({
      ...ids,
      name: cabecera.name,
      target_duration_seconds: cabecera.target_duration_seconds,
      target_volume_meters: cabecera.target_volume_meters,
      structure: cabecera.structure as never,
      owner_user_id: userId,
      ...(opciones.bloqueN != null ? ({ bloque_n: opciones.bloqueN } as never) : {}),
    })
    .select("id");
  const fila = (creado as Array<{ id: number }> | null)?.[0];
  if (crearErr || !fila) return { ok: false, error: readableSupabaseError(crearErr?.message) };
  return { ok: true, id: fila.id, creado: true };
}

/** Un nivel del catálogo compartido (sin dueño) que este entrenador no puede escribir. */
export const SIN_PERMISO_NIVEL_COMPARTIDO =
  "No tienes permiso para escribir en este nivel del catálogo compartido.";

/** Por qué la cabecera de un bloque no se ha escrito (la RLS ha cambiado 0 filas). */
function porQueNoSeEscribeLaCabecera(dueno: string | null, userId: string | null): string {
  if (dueno === null) {
    // Antes se suponía «falta la migración 20261016120000»; sin dueño y con 0
    // filas lo más probable es el rol del entrenador. El detalle técnico, solo
    // en el log del servidor.
    console.warn(
      "[porQueNoSeEscribeLaCabecera] nivel sin dueño con 0 filas escritas: rol sin permiso o falta la migración 20261016120000_bloques_sin_dueno_cabecera.sql",
    );
    return SIN_PERMISO_NIVEL_COMPARTIDO;
  }
  if (userId !== null && dueno !== userId) return "Este nivel es de otro entrenador: no se puede escribir su cabecera.";
  return "No se ha podido escribir la cabecera del nivel.";
}

/* -------------------------------------------------------------------------- */
/* «YA ESTÁ EN ESTE NIVEL» — la única comprobación, para todas las puertas      */
/* -------------------------------------------------------------------------- */

/** Los peldaños de la espina de un bloque, para comparar con `buscarDuplicado`. */
async function espinaDelBloque(
  supabase: Db,
  blockId: number,
): Promise<{ ok: true; filas: PeldanoComparable[] } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("workouts")
    .select("id, variation_index, description")
    .eq("block_id", blockId)
    .not("variation_index", "is", null);
  if (error) {
    console.error("[espinaDelBloque] fallo leyendo los peldaños del nivel:", error);
    return { ok: false, error: "No se ha podido leer el nivel de la celda. La consulta falló." };
  }
  return {
    ok: true,
    filas: ((data ?? []) as Array<{ id: number; variation_index: number | null; description: string | null }>)
      .filter((w) => w.variation_index != null)
      .map((w) => ({ workout_id: w.id, variation_index: w.variation_index!, texto: w.description ?? "" })),
  };
}

/**
 * El duplicado en OTRO bloque del mismo nivel (el segundo bloque,
 * segundo-bloque.ts), con su número en el nivel (#11…). `dup: null` si no hay
 * otro bloque o no está. Los bloques del nivel se leen con UNA consulta de ids
 * (sin `bloque_n`, que sin la migración no existe); solo con más de uno se
 * leen sus espinas y sus números.
 */
async function duplicadoEnOtroBloque(
  supabase: Db,
  ids: CellIds,
  esteBloque: number | null,
  description: string,
  coord: CellCoord,
): Promise<{ ok: true; dup: PeldanoComparable | null } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("workout_blocks")
    .select("id")
    .eq("discipline_id", ids.discipline_id)
    .eq("zone_id", ids.zone_id)
    .eq("objective_id", ids.objective_id)
    .eq("level_id", ids.level_id);
  if (error) return { ok: false, error: "No se ha podido leer el nivel de la celda. La consulta falló." };
  const todos = ((data ?? []) as Array<{ id: number }>).map((b) => b.id);
  const otros = todos.filter((id) => id !== esteBloque);
  if (otros.length === 0) return { ok: true, dup: null };
  const bloqueN = await bloqueNDeLosNiveles(supabase, todos.map((id) => ({ id, nivel: "nivel" })));
  for (const id of enOrdenDeBloque(otros.map((x) => ({ id: x })), bloqueN).map((b) => b.id)) {
    const espina = await espinaDelBloque(supabase, id);
    if (!espina.ok) return espina;
    const dup = buscarDuplicado(description, null, espina.filas, coord.discipline_code, coord.zone_code);
    if (dup) return { ok: true, dup: { ...dup, variation_index: posicionEnElNivel(nDelBloque(bloqueN, id), dup.variation_index) } };
  }
  return { ok: true, dup: null };
}

/** «Ya lo tienes en N5 como #2.» */
function mensajeDeDuplicado(nivel: number, d: Pick<PeldanoComparable, "variation_index">): string {
  return `Ya lo tienes en N${nivel} como #${d.variation_index}.`;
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
  const { data } = await delBloque(
    supabase
      .from("workout_blocks")
      .select("id")
      .eq("discipline_id", ids.discipline_id)
      .eq("zone_id", ids.zone_id)
      .eq("objective_id", ids.objective_id)
      .eq("level_id", ids.level_id),
    undefined,
  ).maybeSingle();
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
    // EL LINAJE de la cadena de los diez niveles: viaja con el texto, como la
    // procedencia. Sin `derivaDe`, `parent_workout_id` se queda como esté.
    ...(opts?.derivaDe != null ? { parent_workout_id: opts.derivaDe } : {}),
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
 * el llamante pasa linaje», así que la ruta del dictado por voz de entonces
 * (retirada el 2026-10-14: hoy se dicta en el panel «Escribir un entreno»),
 * que no pasaba ninguno, guardaba NULL —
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
  disciplina: DisciplineCode,
  lineage?: VariationLineage,
): Promise<
  | { ok: true; variation_index: number; workout_id: number }
  | { ok: false; error: string; duplicado?: { workout_id: number; variation_index: number } }
> {
  // Siguiente variation_index libre (max+1; 1 si el block aún no tiene ninguna),
  // de la ESPINA (las alternativas colgadas llevan variation_index NULL,
  // migración 20260804193000), y la misma comprobación de duplicado que el
  // resto de puertas.
  const espina = await espinaDelBloque(supabase, blockId);
  if (!espina.ok) return espina;
  const dup = buscarDuplicado(description, null, espina.filas, disciplina, cellZone ?? "");
  if (dup) return { ok: false, error: `Ya está en este nivel como #${dup.variation_index}.`, duplicado: { workout_id: dup.workout_id, variation_index: dup.variation_index } };

  const nextIndex = Math.max(0, ...espina.filas.map((f) => f.variation_index)) + 1;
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

  const existingBlockId = await findBlockIdByCoord(supabase, ids);
  // SIN DUPLICADOS: el mismo entreno no entra dos veces en un nivel.
  if (existingBlockId != null) {
    const espina = await espinaDelBloque(supabase, existingBlockId);
    if (!espina.ok) return espina;
    const dup = buscarDuplicado(description, 1, espina.filas, coord.discipline_code, coord.zone_code);
    if (dup) return { ok: false, error: mensajeDeDuplicado(coord.level_n, dup), duplicado: { workout_id: dup.workout_id, variation_index: dup.variation_index } };
  }

  // GUARDAR NO DESTRUYE — ANTES de tocar nada. La escritura de la cabecera de
  // aquí abajo también pisa `structure` y los `target_*` de la celda, así que
  // dejar la comprobación solo en `writeBaseVariation` llegaría tarde: el
  // block ya habría perdido su medida aunque el peldaño se salvara.
  if (!opts?.confirmarPerdida && existingBlockId != null) {
    const perdida = await perdidaSiSeEscribe(supabase, existingBlockId, 1, p.structure);
    if (perdida) return bloqueoPorPerdida(perdida);
  }

  const bloque = await escribirCabeceraDelBloque(supabase, ids, userId, {
    name: blockName,
    target_duration_seconds: p.targetDurationSeconds,
    target_volume_meters: p.targetVolumeMeters,
    structure: p.structure,
  });
  if (!bloque.ok) return bloque;
  const blockRow = { id: bloque.id };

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

  const bloque = await escribirCabeceraDelBloque(
    supabase,
    ids,
    userId,
    {
      name: blockName,
      target_duration_seconds: targetDurationSeconds,
      target_volume_meters: targetVolumeMeters,
      structure,
    },
    // Un nombre que él ha dado explícitamente sí se escribe; el de por defecto no.
    { renombrar: Boolean(name?.trim()) },
  );
  if (!bloque.ok) return bloque;
  const blockRow = { id: bloque.id };

  const inserted = await insertNextVariation(supabase, blockRow.id, desc, status, structure, coord.zone_code, source, coord.discipline_code);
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
        // Lo que queda es la variación del copiloto: de máquina, aunque el
        // peldaño fuera suyo (su regla del 15-oct). Sin esto se quedaba el
        // `source` de antes y lo de la IA pasaba por suyo.
        source: "machine_generated",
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
  // PROCEDENCIA `machine_generated`: el copiloto propuso y él pulsó aplicar,
  // pero el contenido es de la máquina. Era `coach_approved`, y desde el 15-oct
  // eso cuenta como SUYO; su regla: «los creados por el entrenador son los 10;
  // el resto son variaciones hechas con IA».
  const inserted = await insertNextVariation(
    supabase,
    target.block_id,
    desc,
    "manual",
    structure,
    cellZone,
    "machine_generated",
    "natacion",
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
): Promise<
  CoreResult<{
    count: number;
    omitidas?: PerdidaCelda[];
    /** Celdas que no se escriben porque ese entreno ya es otro peldaño de su nivel. */
    duplicadas?: Array<{ zone_code: string; objective_code: string; level_n: number; variation_index: number }>;
  }>
> {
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
  const duplicadas: Array<{ zone_code: string; objective_code: string; level_n: number; variation_index: number }> = [];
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
    const existingBlockId = await findBlockIdByCoord(supabase, {
      discipline_id: maps.discId,
      zone_id: zid,
      objective_id: oid,
      level_id: lid,
    });
    // SIN DUPLICADOS: el lote no se para por una; se salta y se cuenta.
    if (existingBlockId != null) {
      const espina = await espinaDelBloque(supabase, existingBlockId);
      if (!espina.ok) {
        firstError ??= espina.error;
        continue;
      }
      const dup = buscarDuplicado(description, 1, espina.filas, disciplineCode, cell.zone_code);
      if (dup) {
        duplicadas.push({
          zone_code: cell.zone_code,
          objective_code: cell.objective_code,
          level_n: cell.level_n,
          variation_index: dup.variation_index,
        });
        continue;
      }
    }
    if (!opts?.confirmarPerdida) {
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
    const bloque = await escribirCabeceraDelBloque(
      supabase,
      { discipline_id: maps.discId, zone_id: zid, objective_id: oid, level_id: lid },
      userId,
      {
        name: `${cell.zone_code} · ${cell.objective_code} · N${cell.level_n}`,
        target_duration_seconds: p.targetDurationSeconds,
        target_volume_meters: p.targetVolumeMeters,
        structure: p.structure,
      },
    );
    if (!bloque.ok) {
      firstError ??= bloque.error;
      continue;
    }
    const blockRow = { id: bloque.id };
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
  if (count === 0 && duplicadas.length === 0) return { ok: false, error: firstError ?? "No se pudo guardar ninguna celda." };
  return {
    ok: true,
    data: {
      count,
      omitidas: omitidas.length > 0 ? omitidas : undefined,
      duplicadas: duplicadas.length > 0 ? duplicadas : undefined,
    },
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
  // Solo el PRIMER bloque del nivel: un segundo bloque (`bloque_n`) no se
  // borra de rebote al vaciar la casilla.
  const id = await findBlockIdByCoord(supabase, ids);
  if (id == null) return { ok: true, data: undefined };
  const { error } = await supabase.from("workout_blocks").delete().eq("id", id);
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
    // Solo el PRIMER bloque del nivel (ver `clearCellCore`).
    const id = await findBlockIdByCoord(supabase, {
      discipline_id: maps.discId,
      zone_id: zid,
      objective_id: oid,
      level_id: lid,
    });
    if (id == null) {
      count++;
      continue;
    }
    const { error } = await supabase.from("workout_blocks").delete().eq("id", id);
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
): Promise<CoreResult<{ block_id: number; count: number; duplicados: number[] }>> {
  const resolved = await resolveCellIds(supabase, coord);
  if (!resolved.ok) return resolved;
  const { ids } = resolved;
  const existingBlockId = await findBlockIdByCoord(supabase, ids);

  // SIN DUPLICADOS: un peldaño cuyo entreno ya es OTRO peldaño del nivel (o
  // otro de esta misma escalera) no se escribe; se salta y se dice cuál. Las
  // importaciones nunca fallan enteras por esto.
  const espina = existingBlockId != null ? await espinaDelBloque(supabase, existingBlockId) : { ok: true as const, filas: [] };
  if (!espina.ok) return espina;
  const indices = new Set(peldanos.map((p) => p.peldano));
  const otros: PeldanoComparable[] = espina.filas.filter((f) => !indices.has(f.variation_index));
  const aceptados: PeldanoInput[] = [];
  const duplicados: number[] = [];
  for (const p of peldanos) {
    if (buscarDuplicado(p.text, p.peldano, otros, coord.discipline_code, coord.zone_code)) {
      duplicados.push(p.peldano);
      continue;
    }
    aceptados.push(p);
    otros.push({ workout_id: 0, variation_index: p.peldano, texto: p.text });
  }
  if (aceptados.length === 0) {
    return { ok: true, data: { block_id: existingBlockId ?? 0, count: 0, duplicados } };
  }

  const base = aceptados.find((p) => p.peldano === 1) ?? aceptados[0]!;
  const baseParsed = parseCell(base.text, coord.discipline_code);

  // GUARDAR NO DESTRUYE — la escalera ENTERA, antes de escribir el primer
  // peldaño. A diferencia del lote (celdas independientes), una escalera es una
  // sola cosa: dejarla escrita a medias porque el peldaño 6 perdía contenido la
  // rompería como escalera. O entra entera o no entra, y se dice por cuál.
  if (!opts?.confirmarPerdida) {
    if (existingBlockId != null) {
      for (const p of aceptados) {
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

  const bloque = await escribirCabeceraDelBloque(supabase, ids, userId, {
    name: `${coord.zone_code} · ${coord.objective_code} · N${coord.level_n}`,
    target_duration_seconds: baseParsed.targetDurationSeconds,
    target_volume_meters: baseParsed.targetVolumeMeters,
    structure: baseParsed.structure,
  });
  if (!bloque.ok) return bloque;
  const blockRow = { id: bloque.id };

  let count = 0;
  let firstError: string | null = null;
  /** Peldaños en los que se ha CONSERVADO la estructura guardada. */
  const conservados: number[] = [];
  for (const p of aceptados) {
    const pp = parseCell(p.text, coord.discipline_code);
    const w = await writeBaseVariation(
      supabase,
      blockRow.id,
      p.peldano,
      p.text.trim(),
      pp.status,
      pp.structure,
      coord.zone_code,
      p.source ?? source,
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
    data: { block_id: blockRow.id, count, duplicados },
    ...(conservados.length > 0
      ? {
          aviso:
            `El texto no habia cambiado en ${conservados.length === 1 ? "el peldano" : "los peldanos"} ${conservados.join(", ")} ` +
            "y al releerlo salia una estructura distinta de la guardada: se ha conservado la que ya tenias.",
        }
      : {}),
  };
}

/* -------------------------------------------------------------------------- */
/* escribir UN peldaño EXACTO (la puerta «Escribir un entreno»)                */
/* -------------------------------------------------------------------------- */

/**
 * Lo que había en un peldaño ANTES de escribirlo. Viaja al cliente dentro del
 * «Deshacer» y vuelve aquí si lo pulsa (`deshacerPeldanoCore`). Solo lleva las
 * columnas que la escritura toca: las de dureza se RECALCULAN de la estructura
 * al restaurar, igual que en cualquier escritura (D4.3).
 */
export interface FotoDePeldano {
  workout_id: number;
  description: string | null;
  structure: unknown;
  structure_status: string | null;
  source: string | null;
  execution_notes: string | null;
  /**
   * La marca de cuándo se escribió por última vez (`metrics_computed_at`, que
   * fija CADA escritura). Deshacer la devuelve tal cual: así el guardado de
   * debajo vuelve a ser «el último» y se puede deshacer (M15). Opcional: los
   * avisos de antes del 21-dic no la llevan.
   */
  metrics_computed_at?: string | null;
}

/** La cabecera del bloque antes de escribir (solo cambia al tocar el peldaño 1). */
export interface FotoDeCabecera {
  structure: unknown;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
}

export interface PeldanoEscrito {
  block_id: number;
  workout_id: number;
  variation_index: number;
  /** El bloque (ese nivel de esa celda) no existía y lo ha creado esta escritura. */
  bloque_creado: boolean;
  /** `null` = el peldaño estaba vacío: deshacer es borrarlo. */
  antes: FotoDePeldano | null;
  /** `null` = la cabecera no se ha tocado. */
  cabecera_antes: FotoDeCabecera | null;
  /**
   * La marca de ESTA escritura (`metrics_computed_at` releído). Deshacer la
   * compara con la de ahora: si no casa, alguien ha guardado encima y se niega
   * (M15: deshacer en desorden resucitaba lo deshecho). Opcional: los avisos
   * de antes del 21-dic no la llevan y se deshacen como siempre.
   */
  escrito_en?: string | null;
}

/**
 * Escribe `text` en EL peldaño que se le dice —o en uno nuevo al final de la
 * espina— y en ningún otro sitio.
 *
 * ── POR QUÉ NO SE REUSA UNA DE LAS TRES QUE HABÍA ───────────────────────────
 * Es la que sustituye a `upsertCellCore` en la rejilla, y cada una de las otras
 * hacía algo que aquí no se puede hacer:
 *   · `upsertCellCore` escribe SIEMPRE el peldaño 1 — el fallo que motivó esto:
 *     tocar la casilla de la fila 3 pisaba el entreno del peldaño 1.
 *   · `setLadderCore` sí escribe el índice exacto, pero reescribe la CABECERA
 *     del bloque con el primer peldaño que le pasen: escribir el 5 suelto
 *     dejaba la cabecera valiendo el 5.
 *   · `insertarPeldanos` solo inserta, y exige que el bloque ya exista.
 * Aquí: índice exacto, la cabecera solo cuando se escribe el peldaño 1 o el
 * bloque nace, y SIN propagar ni candar — bajar a otros niveles es un botón
 * suyo con su vista previa (`BajarElNivel` / `DiezNivelesDelPeldano`, la
 * cadena de la rejilla derivada), nunca un efecto del guardado.
 *
 * Devuelve la FOTO de lo que había para que el «Deshacer» sea exacto.
 */
export async function escribirPeldanoCore(
  supabase: Db,
  userId: string,
  coord: CellCoord,
  destino: number | "nuevo",
  text: string,
  source: WorkoutSource,
  opts?: OpcionesEscritura,
): Promise<CoreResult<PeldanoEscrito>> {
  const resolved = await resolveCellIds(supabase, coord);
  if (!resolved.ok) return resolved;
  const { ids } = resolved;

  const description = text.trim();
  if (!description) return { ok: false, error: "Escribe el entreno antes de guardarlo." };
  const p = parseCell(description, coord.discipline_code);

  const { data: bloque, error: bloqueErr } = await delBloque(
    supabase
      .from("workout_blocks")
      .select("id, structure, target_duration_seconds, target_volume_meters")
      .eq("discipline_id", ids.discipline_id)
      .eq("zone_id", ids.zone_id)
      .eq("objective_id", ids.objective_id)
      .eq("level_id", ids.level_id),
    opts?.bloqueN,
  ).maybeSingle();
  if (bloqueErr) {
    console.error("[escribirPeldanoCore] fallo leyendo el bloque:", bloqueErr);
    return { ok: false, error: "No se ha podido leer el nivel de la celda. La consulta falló." };
  }

  // ── EL ÍNDICE ────────────────────────────────────────────────────────────
  let indice: number;
  if (destino === "nuevo") {
    let ultimo = 0;
    if (bloque) {
      // Solo la ESPINA: con alternativas colgadas (índice NULL) el ORDER BY
      // DESC pone los NULL primero. Mismo cuidado que `insertNextVariation`.
      const { data: max, error: maxErr } = await supabase
        .from("workouts")
        .select("variation_index")
        .eq("block_id", bloque.id)
        .not("variation_index", "is", null)
        .order("variation_index", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (maxErr) return { ok: false, error: readableSupabaseError(maxErr.message) };
      ultimo = max?.variation_index ?? 0;
    }
    indice = ultimo + 1;
  } else {
    indice = destino;
  }

  // ── SIN DUPLICADOS EN EL NIVEL ──────────────────────────────────────────
  // Su decisión del 15-oct: el mismo entreno (su firma exacta, `firmaExacta`)
  // no entra dos veces en los diez de un nivel. Antes, guardar una derivada y
  // volver a guardarla la metía en OTRO de los diez sitios. Reescribir el MISMO
  // peldaño con su texto (aprobar uno de máquina en su sitio) sí vale.
  if (bloque) {
    const espina = await espinaDelBloque(supabase, bloque.id);
    if (!espina.ok) return espina;
    const dup = buscarDuplicado(description, indice, espina.filas, coord.discipline_code, coord.zone_code);
    if (dup) return { ok: false, error: mensajeDeDuplicado(coord.level_n, dup), duplicado: { workout_id: dup.workout_id, variation_index: dup.variation_index } };
  }
  // …y en los OTROS bloques del nivel (el segundo bloque, segundo-bloque.ts):
  // los diez de un nivel son los de todos sus bloques. Sin un segundo bloque
  // no hay ningún otro y no se lee nada más.
  const enOtroBloque = await duplicadoEnOtroBloque(supabase, ids, bloque?.id ?? null, description, coord);
  if (!enOtroBloque.ok) return enOtroBloque;
  if (enOtroBloque.dup) {
    const d = enOtroBloque.dup;
    return { ok: false, error: mensajeDeDuplicado(coord.level_n, d), duplicado: { workout_id: d.workout_id, variation_index: d.variation_index } };
  }

  if (!Number.isInteger(indice) || indice < 1 || indice > TOPE_ESPINA) {
    return { ok: false, error: `No cabe otro entreno en este nivel: ${PROCEDENCIA_TOPE_ESPINA}.` };
  }

  // ── LA FOTO DE LO QUE HABÍA ─────────────────────────────────────────────
  let antes: FotoDePeldano | null = null;
  if (bloque) {
    const { data: fila, error: filaErr } = await supabase
      .from("workouts")
      .select("id, description, structure, structure_status, source, execution_notes, metrics_computed_at")
      .eq("block_id", bloque.id)
      .eq("variation_index", indice)
      .maybeSingle();
    if (filaErr) {
      console.error("[escribirPeldanoCore] fallo leyendo el peldaño:", filaErr);
      return { ok: false, error: "No se ha podido leer lo que hay en esa casilla. La consulta falló." };
    }
    if (fila) {
      antes = {
        workout_id: fila.id,
        description: fila.description,
        structure: fila.structure,
        structure_status: fila.structure_status,
        source: fila.source,
        execution_notes: fila.execution_notes,
        metrics_computed_at: fila.metrics_computed_at ?? null,
      };
      // GUARDAR NO DESTRUYE — el mismo freno que el resto de puertas.
      if (!opts?.confirmarPerdida) {
        const perdida = await perdidaSiSeEscribe(supabase, bloque.id, indice, p.structure);
        if (perdida) return bloqueoPorPerdida(perdida);
      }
    }
  }

  // ── LA CABECERA: solo si el bloque nace o se escribe su peldaño 1 ────────
  let blockId: number;
  let cabeceraAntes: FotoDeCabecera | null = null;
  if (!bloque || indice === 1) {
    if (bloque) {
      cabeceraAntes = {
        structure: bloque.structure,
        target_duration_seconds: bloque.target_duration_seconds,
        target_volume_meters: bloque.target_volume_meters,
      };
    }
    const cab = await escribirCabeceraDelBloque(
      supabase,
      ids,
      userId,
      {
        name: `${coord.zone_code} · ${coord.objective_code} · N${coord.level_n}${opts?.bloqueN != null && opts.bloqueN > 1 ? ` · ${opts.bloqueN}` : ""}`,
        target_duration_seconds: p.targetDurationSeconds,
        target_volume_meters: p.targetVolumeMeters,
        structure: p.structure,
      },
      { bloqueN: opts?.bloqueN },
    );
    if (!cab.ok) return cab;
    blockId = cab.id;
  } else {
    blockId = bloque.id;
  }

  const w = await writeBaseVariation(
    supabase,
    blockId,
    indice,
    description,
    p.status,
    p.structure,
    coord.zone_code,
    source,
    p.executionNotes,
    opts,
  );
  if (w.perdida) return bloqueoPorPerdida(w.perdida);
  if (w.error) return { ok: false, error: w.error };
  if (w.conservada && indice === 1) {
    await alinearCabeceraDeBlock(supabase, blockId, w.structureEscrita ?? null);
  }

  // Cero filas es un fallo, no un éxito: una policy puede tragarse el INSERT
  // y PostgREST contesta 200 igual.
  const { data: escrito, error: escritoErr } = await supabase
    .from("workouts")
    .select("id, metrics_computed_at")
    .eq("block_id", blockId)
    .eq("variation_index", indice)
    .maybeSingle();
  if (escritoErr || !escrito) {
    return { ok: false, error: "No se ha podido comprobar lo guardado. Vuelve a abrir la celda." };
  }

  await syncBlockLadderMechanic(supabase, blockId);

  return {
    ok: true,
    data: {
      block_id: blockId,
      workout_id: escrito.id,
      variation_index: indice,
      bloque_creado: !bloque,
      antes,
      cabecera_antes: cabeceraAntes,
      escrito_en: escrito.metrics_computed_at ?? null,
    },
    aviso: w.conservada,
  };
}

/**
 * ¿Se puede deshacer sin dejar a nadie con el hueco vacío? Solo importa cuando
 * deshacer BORRA el peldaño (no había foto de antes): si ya está en el plan de
 * un atleta o de un grupo (`peldanosEnUso`), se niega. Lo llama
 * `deshacerPeldanoCore` y, ANTES de tocar las piezas, el «Deshacer» de «Meter
 * un entreno» (`escribir-entreno-actions.ts`), para no dejar nada a medias.
 */
export async function peldanoNuevoEnUso(
  supabase: Db,
  escrito: Pick<PeldanoEscrito, "workout_id" | "antes">,
): Promise<CoreResult> {
  if (escrito.antes) return { ok: true, data: undefined };
  const uso = await peldanosEnUso(supabase, [escrito.workout_id]);
  if (!uso.ok) return { ok: false, error: uso.error };
  const veces = uso.veces.get(escrito.workout_id) ?? 0;
  if (veces > 0) return { ok: false, error: noSeDeshaceEnUso(veces) };
  return { ok: true, data: undefined };
}

/** El «no» de deshacer un guardado que tiene otro encima (M15). */
export const HAY_OTRO_GUARDADO_ENCIMA =
  "Después de este guardado hay otro en la misma casilla: deshaz primero ese (en «Últimos cambios»). No he tocado nada.";

/** Dos marcas de tiempo de Postgres son la misma (el formato puede variar; un cliente puede dar `Date`). */
function mismaMarca(a: string | Date | null | undefined, b: string | Date | null | undefined): boolean {
  if (a == null || b == null) return a == b;
  const ta = new Date(a).getTime();
  const tb = new Date(b).getTime();
  return Number.isFinite(ta) && Number.isFinite(tb) ? ta === tb : String(a) === String(b);
}

/**
 * ¿Hay un guardado ENCIMA de éste? (M15) Deshacer devuelve la foto de lo que
 * había ANTES; si después se guardó otra cosa en la misma casilla, aplicarla
 * pisaría lo de encima, y deshacer luego lo de encima resucitaría lo deshecho.
 * La casilla tiene que seguir con la marca de ESTA escritura (`escrito_en`);
 * si no casa (o el peldaño ya no está), se niega sin tocar nada. Sin marca
 * (avisos de antes del 21-dic) no se puede saber y se deja pasar, como antes.
 */
export async function guardadoEncima(
  supabase: Db,
  escrito: Pick<PeldanoEscrito, "workout_id" | "block_id" | "escrito_en">,
): Promise<CoreResult> {
  if (escrito.escrito_en == null) return { ok: true, data: undefined };
  const { data, error } = await supabase
    .from("workouts")
    .select("id, metrics_computed_at")
    .eq("id", escrito.workout_id)
    .eq("block_id", escrito.block_id)
    .maybeSingle();
  if (error) return { ok: false, error: "No se ha podido comprobar la casilla antes de deshacer. La consulta falló." };
  if (!data || !mismaMarca(data.metrics_computed_at, escrito.escrito_en)) {
    return { ok: false, error: HAY_OTRO_GUARDADO_ENCIMA };
  }
  return { ok: true, data: undefined };
}

/**
 * DESHACER `escribirPeldanoCore`: deja el peldaño (y la cabecera, si se tocó)
 * como estaban. Si el peldaño no existía se borra —salvo que ya esté en el
 * plan de alguien (`peldanoNuevoEnUso`): entonces se niega SIN escribir nada—;
 * si el bloque lo creó la escritura y se ha quedado sin peldaños, se borra
 * también — un nivel vacío que nadie pidió no debe quedarse en el mapa. Si
 * después se guardó otra cosa en la casilla, se niega (`guardadoEncima`, M15).
 */
export async function deshacerPeldanoCore(
  supabase: Db,
  escrito: Pick<PeldanoEscrito, "block_id" | "workout_id" | "bloque_creado" | "antes" | "cabecera_antes" | "escrito_en">,
  zonaDeLaCelda: string,
): Promise<CoreResult> {
  // Antes de escribir NADA: lo nuevo que se borraría ya puede estar puesto.
  const libre = await peldanoNuevoEnUso(supabase, escrito);
  if (!libre.ok) return libre;
  // …y encima de este guardado puede haber otro en la misma casilla (M15).
  const encima = await guardadoEncima(supabase, escrito);
  if (!encima.ok) return encima;
  if (escrito.antes) {
    const a = escrito.antes;
    const structure = (a.structure ?? null) as WorkoutStructure | null;
    const { data, error } = await supabase
      .from("workouts")
      .update({
        description: a.description ?? "",
        structure: a.structure as never,
        structure_status: a.structure_status ?? "unparsed",
        source: a.source as never,
        execution_notes: a.execution_notes,
        ...computeWorkoutHardnessPatch(structure, { cellZone: zonaDeLaCelda }),
        // La marca de lo de debajo vuelve con él: así ESE guardado es otra vez
        // el último de la casilla y su «Deshacer» sigue valiendo (M15).
        ...(a.metrics_computed_at !== undefined ? { metrics_computed_at: a.metrics_computed_at } : {}),
      })
      .eq("id", a.workout_id)
      .eq("block_id", escrito.block_id)
      .select("id");
    if (error) return { ok: false, error: readableSupabaseError(error.message) };
    if (!data || data.length === 0) {
      return { ok: false, error: "No se ha podido devolver la casilla a como estaba." };
    }
  } else {
    const { error } = await supabase
      .from("workouts")
      .delete()
      .eq("id", escrito.workout_id)
      .eq("block_id", escrito.block_id);
    if (error) return { ok: false, error: readableSupabaseError(error.message) };
  }

  if (escrito.cabecera_antes) {
    const c = escrito.cabecera_antes;
    const { data: tocadas, error } = await supabase
      .from("workout_blocks")
      .update({
        structure: c.structure as never,
        target_duration_seconds: c.target_duration_seconds,
        target_volume_meters: c.target_volume_meters,
      })
      .eq("id", escrito.block_id)
      .select("id");
    if (error) return { ok: false, error: readableSupabaseError(error.message) };
    if (!tocadas || tocadas.length === 0) {
      const { data: b } = await supabase.from("workout_blocks").select("owner_user_id").eq("id", escrito.block_id).maybeSingle();
      return { ok: false, error: porQueNoSeEscribeLaCabecera(b?.owner_user_id ?? null, null) };
    }
  }

  if (escrito.bloque_creado) {
    const { count, error: countErr } = await supabase
      .from("workouts")
      .select("id", { count: "exact", head: true })
      .eq("block_id", escrito.block_id);
    if (!countErr && (count ?? 0) === 0) {
      const { error } = await supabase.from("workout_blocks").delete().eq("id", escrito.block_id);
      if (error) return { ok: false, error: readableSupabaseError(error.message) };
      return { ok: true, data: undefined };
    }
  }

  await syncBlockLadderMechanic(supabase, escrito.block_id);
  return { ok: true, data: undefined };
}
