/**
 * Copy-on-write PURO para editar la estructura de una asignación del calendario.
 *
 * Contexto (gap crítico #1 del inventario manual-first; review-3 §3 #2): el
 * coach no podía editar la estructura de una sesión YA colocada — el camino
 * real era borrar → biblioteca → re-asignar. Este módulo contiene las
 * DECISIONES puras de esa edición; la I/O vive en la server action
 * (`app/(app)/periodization/edit-assignment-actions.ts`).
 *
 * Principios que codifica (con su anclaje en el repo):
 *
 * 1. COPY-ON-WRITE — un `workouts` del catálogo es COMPARTIDO (otros planes y
 *    otras asignaciones lo referencian). Editarlo jamás lo muta: la primera
 *    edición crea una COPIA propia en el MISMO block (`variation_index =
 *    max+1`, el idioma probado de `insertNextVariation` en
 *    lib/library/catalog-cell-core.ts) ligada al original con el linaje que ya
 *    existe en el repo: `parent_workout_id` + `source='coach'`
 *    (lib/library/version-lineage.ts — badge "Coach" en la biblioteca).
 *
 * 2. PROPONE-NO-PISA, en sus DOS motores:
 *    - Regeneración del calendario (lib/periodization/assign-catalog-workouts.ts,
 *      `isEngineSeededAssignment`): la asignación editada se marca
 *      `generated_status='accepted'` — el marcador EXISTENTE de "el coach ya
 *      decidió" que ese predicado respeta (condición `generated_status != null
 *      && !== 'pending'` → la fila va a `survivors`, nunca se borra).
 *    - Propagación de familia (retirada el 16-oct; hoy la cadena de la rejilla derivada): la copia nacía
 *      con `peldano_locked=true` — "el coach fijó este peldaño a mano; la
 *      propagación de familia no lo regenera" (COMMENT de la migración
 *      20260802140000).
 *
 * 3. MÉTRICAS DERIVADAS NUNCA STALE — toda escritura de `structure` recalcula
 *    las 9 columnas de dureza con `computeWorkoutHardnessPatch` (obligatorio
 *    según el COMMENT de `workouts.structure`; mismo patrón que
 *    catalog-cell-core.ts). La duración planificada de la asignación se deriva
 *    de la estructura editada cuando es derivable (ver
 *    `deriveAssignmentPatchAfterEdit`).
 *
 * Sin imports de supabase ni "use server" — testeable en aislamiento
 * (assignment-structure-edit.test.ts, colocado).
 */

import type { WorkoutStructure } from "@/lib/workouts/structure";
import { stringifyStructure, type DisciplineCode } from "@/lib/workouts/stringify";
import { summarizeWorkload } from "@/lib/workouts/progression";
import {
  computeWorkoutHardnessPatch,
  type WorkoutHardnessPatch,
} from "@/lib/workouts/hardness-metrics";

/* -------------------------------------------------------------------------- */
/* Constantes de contrato                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Valor que protege la asignación editada frente a la regeneración del motor.
 * Es EL marcador existente de "el coach ya pasó por aquí y decidió"
 * (`acceptGeneratedAssignment` escribe exactamente esto):
 * `isEngineSeededAssignment` (assign-catalog-workouts.ts) devuelve `false`
 * para cualquier `generated_status` distinto de null/'pending' → la fila se
 * PRESERVA en cada pasada del motor. Editar la estructura ES decidir su
 * contenido, así que el mismo marcador aplica.
 */
export const ASSIGNMENT_EDIT_PROTECTION_STATUS = "accepted" as const;

/**
 * `workouts.source` de una copia editada por el coach (version-lineage.ts).
 *
 * `coach_authored`: aquí el entrenador ha abierto la estructura de una sesión
 * planificada y la ha reescrito él. Era el ÚNICO camino de la aplicación que
 * escribía el valor viejo `'coach'`, y hoy no hay ni una fila suya en BD: las
 * 37 filas que llevan `'coach'` las puso una migración de siembra (10) y dos
 * scripts de eval (27). Que este camino escriba ya el valor nuevo es lo que
 * permite traducir sin ambigüedad ese `'coach'` heredado a `coach_imported`.
 */
export const COACH_COPY_SOURCE = "coach_authored" as const;

/* -------------------------------------------------------------------------- */
/* Decisión de vehículo                                                       */
/* -------------------------------------------------------------------------- */

/** Lo mínimo de la fila `workouts` para decidir el vehículo de la edición. */
export interface EditableWorkoutFields {
  id: number;
  block_id: number;
  source: string | null;
  parent_workout_id: number | null;
  /**
   * `block_id` de la fila de `parent_workout_id`. La copia de una asignación
   * vive en el MISMO bloque que su original; una derivada de la cadena de los
   * diez niveles tiene la semilla en OTRO nivel y, si él la reescribe, también
   * es `coach_authored` con padre: no es una copia y no se edita en sitio.
   * `undefined` = no se ha leído (la señal de la ficha); `null` = no se pudo
   * leer → no se da por copia (fork, el lado seguro).
   */
  parent_block_id?: number | null;
}

/**
 * ¿Este workout es ya una copia PRIVADA creada por una edición del coach?
 * Idioma del linaje: `source='coach'` + `parent_workout_id` presente. Una
 * variación de biblioteca creada a mano por el coach (new-piece-actions) no
 * lleva `parent_workout_id`, y una variación del copiloto lleva
 * `source='llm_variation'` — ninguna de las dos se confunde con la copia.
 *
 * También lo usa la UI (assignment-detail-sheet.tsx) para la señal discreta
 * "Editada por ti".
 */
/**
 * OJO — acepta el valor HEREDADO `'coach'` además de `coach_authored`.
 *
 * Este reconocedor es lo que decide entre "editar en sitio" y "forkear". Si
 * dejara de reconocer las copias escritas ANTES del cambio de vocabulario
 * (2026-08-13), cada edición de una de ellas crearía OTRA copia: filas
 * duplicadas, silenciosamente, en cada guardado. Mientras el backfill no se
 * aplique hay filas con `'coach'` vivas, y aunque se aplique, esta tolerancia
 * cuesta una comparación y evita una clase entera de corrupción.
 */
const COACH_COPY_SOURCES: readonly string[] = [COACH_COPY_SOURCE, "coach"];

export function isCoachEditedCopy(
  w: Pick<EditableWorkoutFields, "source" | "parent_workout_id"> &
    Partial<Pick<EditableWorkoutFields, "block_id" | "parent_block_id">>,
): boolean {
  if (w.parent_block_id !== undefined && (w.parent_block_id === null || w.parent_block_id !== w.block_id)) {
    return false;
  }
  return (
    w.source != null &&
    COACH_COPY_SOURCES.includes(w.source) &&
    w.parent_workout_id != null
  );
}

export type EditVehicle =
  /** Primera edición (o copia compartida): crear una copia nueva y re-apuntar. */
  | { kind: "fork"; parentWorkoutId: number; blockId: number }
  /** La asignación ya apunta a SU copia exclusiva: editar esa fila en sitio. */
  | { kind: "update-in-place"; workoutId: number };

/**
 * Decide el vehículo de la edición.
 *
 * - Workout de catálogo (o variación de biblioteca, o copia del copiloto) →
 *   SIEMPRE fork: nunca se muta algo que otros pueden referenciar.
 * - Copia de coach (`isCoachEditedCopy`) referenciada SOLO por esta asignación
 *   → update en sitio (segunda edición del mismo entreno; no se encadena una
 *   copia de la copia).
 * - Copia de coach referenciada por MÁS asignaciones (p. ej. "Duplicar
 *   semana" copió el `workout_id`) → fork otra vez: editar el lunes de la
 *   semana 8 no debe mutar el lunes de la semana 4.
 *
 * `otherAssignmentsCount` = nº de asignaciones DISTINTAS de la editada que
 * referencian este mismo workout (lo cuenta la action; `null` = el conteo
 * falló → se asume compartido, que es el lado seguro: fork).
 */
export function decideEditVehicle(
  workout: EditableWorkoutFields,
  otherAssignmentsCount: number | null,
): EditVehicle {
  if (isCoachEditedCopy(workout) && otherAssignmentsCount === 0) {
    return { kind: "update-in-place", workoutId: workout.id };
  }
  return { kind: "fork", parentWorkoutId: workout.id, blockId: workout.block_id };
}

/* -------------------------------------------------------------------------- */
/* Payloads de escritura sobre `workouts`                                     */
/* -------------------------------------------------------------------------- */

/** Fila lista para el INSERT de la copia (sin `id`, lo pone la BD). */
export interface CoachCopyWorkoutInsert extends WorkoutHardnessPatch {
  block_id: number;
  variation_index: number;
  description: string;
  structure: WorkoutStructure;
  structure_status: "manual";
  source: typeof COACH_COPY_SOURCE;
  parent_workout_id: number;
  peldano_locked: true;
}

/**
 * Notación legible del entreno editado. Se regenera de la estructura con el
 * stringify del repo (inverso fiel del parser) para que description y
 * structure no diverjan. Si el stringify no produce nada legible (estructura
 * de solo notas/rampas), cae a la descripción original para no violar el NOT
 * NULL de `workouts.description` ni dejar un texto vacío en el calendario.
 */
export function describeEditedStructure(
  structure: WorkoutStructure,
  disciplineCode: DisciplineCode,
  fallbackDescription: string,
): string {
  const desc = stringifyStructure(structure, disciplineCode).trim();
  if (desc.length > 0) return desc;
  const fallback = fallbackDescription.trim();
  return fallback.length > 0 ? fallback : "Estructura editada por el coach";
}

/**
 * Payload del INSERT de la copia propia. El `variationIndex` lo resuelve la
 * action (max+1 del block, mismo idioma que `insertNextVariation` en
 * catalog-cell-core.ts — ahí está el porqué de no reutilizar índices).
 *
 * Flags de la copia, cada uno atado a su lector:
 * - `source='coach'` + `parent_workout_id` → linaje visible (version-lineage.ts).
 * - `peldano_locked=true` → la propagación de familia lo conserva
 *   (la propagación de familia lo respetaba: "peldano_locked → conservar sin tocar").
 * - `structure_status='manual'` → editor de pasos (structure.ts).
 * - patch de dureza → derivadas nunca stale (hardness-metrics.ts).
 */
export function buildCoachCopyWorkoutInsert(args: {
  blockId: number;
  variationIndex: number;
  parentWorkoutId: number;
  structure: WorkoutStructure;
  disciplineCode: DisciplineCode;
  fallbackDescription: string;
  /** Zona de la CELDA del block ("Z7") — la medida hereda con ella (P0-5). */
  cellZone?: string | null;
}): CoachCopyWorkoutInsert {
  return {
    block_id: args.blockId,
    variation_index: args.variationIndex,
    description: describeEditedStructure(
      args.structure,
      args.disciplineCode,
      args.fallbackDescription,
    ),
    structure: args.structure,
    structure_status: "manual",
    source: COACH_COPY_SOURCE,
    parent_workout_id: args.parentWorkoutId,
    peldano_locked: true,
    ...computeWorkoutHardnessPatch(args.structure, { cellZone: args.cellZone ?? undefined }),
  };
}

/** Patch del UPDATE en sitio (segunda edición de la MISMA copia). */
export interface CoachCopyWorkoutUpdate extends WorkoutHardnessPatch {
  description: string;
  structure: WorkoutStructure;
  structure_status: "manual";
}

/**
 * Payload del UPDATE en sitio. No toca `source`/`parent_workout_id`/
 * `peldano_locked` (ya son los de una copia) ni `variation_index`/`block_id`.
 */
export function buildCoachCopyWorkoutUpdate(args: {
  structure: WorkoutStructure;
  disciplineCode: DisciplineCode;
  fallbackDescription: string;
  /** Zona de la CELDA del block ("Z7") — la medida hereda con ella (P0-5). */
  cellZone?: string | null;
}): CoachCopyWorkoutUpdate {
  return {
    description: describeEditedStructure(
      args.structure,
      args.disciplineCode,
      args.fallbackDescription,
    ),
    structure: args.structure,
    structure_status: "manual",
    ...computeWorkoutHardnessPatch(args.structure, { cellZone: args.cellZone ?? undefined }),
  };
}

/* -------------------------------------------------------------------------- */
/* Patch de la asignación                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Patch del UPDATE sobre `workout_assignments` tras la edición. SOLO estas
 * claves — la preservación de todo lo demás (overrides de calentamiento/
 * vuelta a la calma, feedback/RPE del atleta, status, hora, fecha) es POR
 * CONSTRUCCIÓN: un UPDATE parcial de Supabase no toca columnas ausentes.
 * El test lo fija como contrato (keys exactas).
 */
export interface AssignmentEditPatch {
  /** Presente solo en fork (re-apuntar a la copia). */
  workout_id?: number;
  planned_duration_s: number | null;
  generated_status: typeof ASSIGNMENT_EDIT_PROTECTION_STATUS;
}

/**
 * Duración planificada derivada de la estructura editada.
 *
 * Regla honesta (documentada, no adivinada):
 * - Estructura medida POR TIEMPO (total_duration_s > 0 y sin metros) → esa
 *   suma es la duración real prescrita: se persiste (redondeada) para que la
 *   asignación no muestre/exporte una duración vieja del catálogo o del
 *   override de sesión larga del motor.
 * - Estructura por DISTANCIA (natación/series en metros) o mixta → la
 *   duración NO es derivable sin el ritmo del atleta: `null`, que en todo el
 *   repo significa "manda el target del catálogo" (mismo contrato que el
 *   motor: planned_duration_s null → target_duration_seconds del block).
 */
export function derivePlannedDurationS(structure: WorkoutStructure): number | null {
  const load = summarizeWorkload(structure);
  if (load.total_duration_s > 0 && load.total_distance_m === 0) {
    return Math.round(load.total_duration_s);
  }
  return null;
}

/**
 * Patch completo de la asignación. `newWorkoutId` solo en fork (en update en
 * sitio la asignación ya apunta a la copia).
 *
 * `planned_tss` se deja INTACTO a propósito: es la cuota del presupuesto
 * semanal que el motor repartió (target_tss × peso de zona), no una derivada
 * de la estructura — recalcularlo aquí inventaría un número con otra
 * semántica. Si el coach cambia la dureza del contenido, la señal honesta es
 * la estructura misma (y sus columnas de dureza recalculadas), no un TSS
 * falsificado.
 */
export function buildAssignmentEditPatch(args: {
  structure: WorkoutStructure;
  newWorkoutId?: number;
}): AssignmentEditPatch {
  return {
    ...(args.newWorkoutId !== undefined ? { workout_id: args.newWorkoutId } : {}),
    planned_duration_s: derivePlannedDurationS(args.structure),
    generated_status: ASSIGNMENT_EDIT_PROTECTION_STATUS,
  };
}
