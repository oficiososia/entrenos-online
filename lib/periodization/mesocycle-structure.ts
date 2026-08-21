/**
 * mesocycle-structure.ts — Lógica PURA de edición ESTRUCTURAL de mesociclos de
 * un plan YA CREADO: añadir (al final o insertado tras uno existente), eliminar
 * y reordenar (intercambio de adyacentes). Hueco #3 de
 * docs/specs/autoria-directa-entrenador/review-3-en-vivo-y-mcp.md §3 — hasta
 * ahora "Añadir mesociclo" solo existía en las superficies de CREACIÓN y
 * updateMesocycle solo edita fase/fechas/notas/horas de un meso suelto.
 *
 * Este módulo NO toca la base de datos: recibe la estructura actual y devuelve
 * un PLAN de cambios (fechas nuevas, order_index nuevos, desplazamientos) que
 * las server actions (app/(app)/periodization/mesocycle-structure-actions.ts)
 * ejecutan. Así el re-fechado es testeable de forma exhaustiva sin Supabase.
 *
 * INVARIANTES DEL MODELO (descubiertos leyendo migraciones + código, no
 * asumidos — ver 20260524190000_periodization_schema.sql):
 *
 *  1. `mesocycles.order_index` NO es único en BD (índice normal, no unique) y
 *     la UI NO ordena por él: `fetchPeriodizationById` ordena los mesos por
 *     `start_date` (lib/periodization/queries.ts:762). El orden VISIBLE es el
 *     de fechas. Este módulo usa por eso las FECHAS como orden canónico y
 *     reescribe `order_index` a la posición resultante (auto-sanea índices con
 *     huecos o desordenados respecto a las fechas).
 *
 *  2. `check (end_date > start_date)` en `mesocycles` Y en `periodizations`
 *     (estricto: un meso dura ≥2 días; 1 semana lunes→domingo cumple).
 *
 *  3. Microciclos: UNO por semana ISO (lunes) que INTERSECTA la ventana del
 *     meso (`enumerateWeekStarts` arranca en el lunes ISO del start, que puede
 *     caer ANTES del start si el meso empieza a mitad de semana), con
 *     `unique (mesocycle_id, week_start)`. `week_start` es SIEMPRE lunes.
 *     Corolario clave: `enumerateWeekStarts(start+k·7, end+k·7)` ==
 *     `enumerateWeekStarts(start, end)` desplazado k·7 — desplazar una ventana
 *     un múltiplo de 7 días deja el conjunto de microciclos EXACTAMENTE como
 *     lo generaría la creación para la ventana nueva. Por eso TODO
 *     desplazamiento que emite este módulo es múltiplo de 7: cualquier otro
 *     delta sacaría los `week_start` del lunes.
 *
 *  4. Cascadas al borrar un meso (todas `on delete cascade`, leídas de
 *     migraciones): mesocycles → microcycles → workout_assignments;
 *     microcycles → microcycle_zone_targets / microcycle_plan_volume (foto);
 *     mesocycles → mesocycle_discipline_intent. Borrar un meso se lleva TODO
 *     eso — la confirmación debe decirlo con cuentas reales (filosofía
 *     fail-closed del commit 2ccf70d).
 *
 *  5. Contigüidad: los planes GENERADOS son contiguos (`next.start =
 *     prev.end + 1`, ver buildAnchoredDefaultMacro/buildPostEventTail), pero
 *     la rejilla MANUAL de creación produce frontera COMPARTIDA (`next.start =
 *     prev.end`, new-periodization-dialog.tsx:addMeso) y `updateMesocycle`
 *     admite fechas arbitrarias. NO se puede asumir contigüidad: donde hace
 *     falta (reordenar) se comprueba y se degrada con un error honesto; donde
 *     no (insertar), el nuevo meso ancla en `anterior.end + 1` y el hueco/
 *     solape preexistente del resto se conserva tal cual.
 *
 * DEGRADACIONES HONESTAS (por diseño, no por pereza):
 *  - Eliminar un meso cuya duración NO es de semanas completas NO re-fecha los
 *    posteriores (queda hueco): cerrar el hueco exigiría un delta no múltiplo
 *    de 7 y rompería la rejilla de lunes de los microciclos (invariante 3).
 *  - Reordenar exige que AMBOS mesos duren semanas completas Y sean contiguos;
 *    si no, se rechaza con mensaje claro — antes que un reorder que corrompa.
 *  - Las asignaciones PLANIFICADAS se desplazan con su bloque (delta múltiplo
 *    de 7 ⇒ conservan día de la semana y siguen dentro de la semana de su
 *    microciclo). Las COMPLETADAS/SALTADAS son historial real: moverlas
 *    reescribiría la realidad, así que su presencia VETA el desplazamiento
 *    (la action lo comprueba en BD, fail-closed; este módulo solo planifica).
 */

import { z } from "zod";

import { daysBetween, parseDate, shiftIso } from "./utils";

/**
 * `shiftIso` nació aquí y ahora vive en utils.ts como EL helper de
 * desplazamiento ISO del dominio (cirugía de duplicación 2026-08-21). Se
 * reexporta para no tocar a sus importadores históricos
 * (mesocycle-structure-actions.ts, plan-templates.ts y tests).
 */
export { shiftIso };

/* -------------------------------------------------------------------------- */
/* Tipos                                                                      */
/* -------------------------------------------------------------------------- */

/** Proyección mínima de una fila de `mesocycles` que necesita este módulo. */
export interface MesoStructureRow {
  id: string;
  /** `YYYY-MM-DD` */
  start_date: string;
  /** `YYYY-MM-DD` */
  end_date: string;
  order_index: number;
}

/**
 * Cambio a aplicar sobre un meso EXISTENTE. `deltaDays` es SIEMPRE múltiplo de
 * 7 (invariante 3): la action lo aplica también a los `week_start` de sus
 * microciclos y al `scheduled_date` de sus asignaciones. `deltaDays === 0`
 * significa "solo cambia el order_index".
 */
export interface MesoStructureUpdate {
  id: string;
  deltaDays: number;
  newStart: string;
  newEnd: string;
  newOrderIndex: number;
}

export type StructureFailureReason =
  | "invalid_weeks"
  | "after_not_found"
  | "not_found"
  | "boundary_first"
  | "boundary_last"
  | "not_whole_weeks"
  | "not_contiguous";

export interface StructureFailure {
  ok: false;
  reason: StructureFailureReason;
  /** Mensaje honesto en castellano, listo para el toast. */
  message: string;
}

const FAILURE_MESSAGES: Record<StructureFailureReason, string> = {
  invalid_weeks: "Número de semanas no válido (1-26).",
  after_not_found: "El bloque de referencia ya no existe en este plan.",
  not_found: "Mesociclo no encontrado en este plan.",
  boundary_first: "Este bloque ya es el primero del plan.",
  boundary_last: "Este bloque ya es el último del plan.",
  not_whole_weeks:
    "Solo se pueden reordenar bloques que duran semanas completas — desplazar otro tipo de bloque rompería la rejilla de lunes de los microciclos.",
  not_contiguous:
    "Los dos bloques no son contiguos (hay un hueco o un solape entre ellos): ajusta sus fechas antes de reordenar.",
};

function failure(reason: StructureFailureReason): StructureFailure {
  return { ok: false, reason, message: FAILURE_MESSAGES[reason] };
}

/** Duración inclusiva en días de la ventana de un meso. */
function durationDays(m: Pick<MesoStructureRow, "start_date" | "end_date">): number {
  return daysBetween(parseDate(m.start_date), parseDate(m.end_date));
}

/**
 * Orden canónico = el que VE el coach: por fecha de inicio (queries.ts ordena
 * así), con `order_index` como desempate estable para fechas idénticas.
 */
function sortByVisualOrder(mesos: MesoStructureRow[]): MesoStructureRow[] {
  return [...mesos].sort(
    (a, b) => a.start_date.localeCompare(b.start_date) || a.order_index - b.order_index,
  );
}

/* -------------------------------------------------------------------------- */
/* Validación (zod) — la consumen las server actions                          */
/* -------------------------------------------------------------------------- */

/** Techo de semanas de un bloque nuevo (medio año: más es otro plan). */
export const MAX_INSERT_WEEKS = 26;

/** Copia local de los modos de bloque para el enum zod (fuente: block-modes.ts). */
const STRUCTURE_BLOCK_MODES = ["base", "calidad", "descarga", "afinamiento"] as const;

export const insertMesocycleInputSchema = z.object({
  periodization_id: z.string().uuid("Periodización no válida."),
  /** `null` = añadir al FINAL del plan. */
  after_mesocycle_id: z.string().uuid().nullable(),
  phase_id: z.number().int().positive("Fase no válida."),
  weeks: z
    .number()
    .int("Las semanas deben ser un número entero.")
    .min(1, "El bloque debe durar al menos 1 semana.")
    .max(MAX_INSERT_WEEKS, `Máximo ${MAX_INSERT_WEEKS} semanas por bloque.`),
  /** Modo de bloque opcional (mesocycles.coach_block_mode); null = sin modo. */
  coach_block_mode: z
    .enum(STRUCTURE_BLOCK_MODES)
    .nullable()
    .optional()
    .transform((v) => v ?? null),
});

export type InsertMesocycleInput = z.infer<typeof insertMesocycleInputSchema>;

export const swapMesocycleInputSchema = z.object({
  mesocycle_id: z.string().uuid("Mesociclo no válido."),
  direction: z.enum(["up", "down"]),
});

export type SwapMesocycleInput = z.infer<typeof swapMesocycleInputSchema>;

export const deleteMesocycleInputSchema = z.object({
  mesocycle_id: z.string().uuid("Mesociclo no válido."),
});

/* -------------------------------------------------------------------------- */
/* AÑADIR                                                                     */
/* -------------------------------------------------------------------------- */

export interface InsertStructurePlan {
  ok: true;
  /** Ventana y posición del meso NUEVO (la action añade fase/modo y lo inserta). */
  newMeso: { start_date: string; end_date: string; order_index: number };
  /**
   * Cambios sobre mesos existentes: los posteriores al ancla se desplazan
   * `weeks·7` días hacia delante (conservan duración y día de la semana) y
   * suben una posición. Solo incluye filas que cambian algo.
   */
  updates: MesoStructureUpdate[];
  /**
   * Nuevo `periodizations.end_date` cuando la estructura crece más allá del
   * fin actual del plan (si no se extendiera, los mesos quedarían fuera de la
   * ventana del plan y el timeline desbordaría). `null` = sin cambio.
   */
  planEndUpdate: string | null;
}

/**
 * Planifica añadir un mesociclo de `weeks` semanas tras `afterMesocycleId`
 * (o al final con `null`; en un plan sin mesos, ancla en `planStart`). El
 * nuevo meso ocupa `[ancla.end + 1, ancla.end + weeks·7]` y todos los mesos
 * posteriores se desplazan exactamente `weeks·7` días — múltiplo de 7 por
 * construcción, así que sus microciclos/asignaciones se desplazan con ellos
 * sin romper la rejilla (invariante 3).
 */
export function planInsertMesocycle(input: {
  mesos: MesoStructureRow[];
  afterMesocycleId: string | null;
  weeks: number;
  planStart: string;
  planEnd: string;
}): InsertStructurePlan | StructureFailure {
  const { weeks } = input;
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > MAX_INSERT_WEEKS) {
    return failure("invalid_weeks");
  }

  const sorted = sortByVisualOrder(input.mesos);
  let anchorPos: number;
  if (input.afterMesocycleId === null) {
    anchorPos = sorted.length - 1; // al final (−1 en un plan vacío → ancla en planStart)
  } else {
    anchorPos = sorted.findIndex((m) => m.id === input.afterMesocycleId);
    if (anchorPos === -1) return failure("after_not_found");
  }

  const deltaDays = weeks * 7;
  const anchor = anchorPos >= 0 ? sorted[anchorPos] : null;
  const newStart = anchor ? shiftIso(anchor.end_date, 1) : input.planStart;
  const newEnd = shiftIso(newStart, deltaDays - 1);

  const updates: MesoStructureUpdate[] = [];
  let structureEnd = newEnd;
  sorted.forEach((m, pos) => {
    const shifted = pos > anchorPos;
    const nStart = shifted ? shiftIso(m.start_date, deltaDays) : m.start_date;
    const nEnd = shifted ? shiftIso(m.end_date, deltaDays) : m.end_date;
    const nOrder = shifted ? pos + 1 : pos;
    if (nEnd > structureEnd) structureEnd = nEnd;
    if (shifted || nOrder !== m.order_index) {
      updates.push({
        id: m.id,
        deltaDays: shifted ? deltaDays : 0,
        newStart: nStart,
        newEnd: nEnd,
        newOrderIndex: nOrder,
      });
    }
  });

  return {
    ok: true,
    newMeso: { start_date: newStart, end_date: newEnd, order_index: anchorPos + 1 },
    updates,
    planEndUpdate: structureEnd > input.planEnd ? structureEnd : null,
  };
}

/* -------------------------------------------------------------------------- */
/* ELIMINAR                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Parte ESTRUCTURAL de "¿se puede cerrar el hueco al borrar este meso?".
 * Los vetos que dependen de BD (historial completado/saltado en los bloques
 * posteriores, conteo no verificable) los añade la action — fail-closed.
 */
export interface DeleteGapCloseEligibility {
  found: boolean;
  /** ¿Hay bloques después del que se borra? Sin cola no hay hueco que cerrar. */
  hasTail: boolean;
  /** Duración inclusiva del bloque a borrar, en días. */
  durationDays: number;
  /** `durationDays % 7 === 0` — única forma de cerrar el hueco sin romper lunes. */
  wholeWeeks: boolean;
  /** Semanas que se adelantaría la cola si el cierre aplica. */
  gapWeeks: number;
  /** `hasTail && wholeWeeks`. */
  eligible: boolean;
}

/**
 * Ids de los mesos POSTERIORES (por orden visual/fechas) a `mesocycleId` —
 * la "cola" que un borrado con cierre de hueco desplazaría. `[]` si el meso
 * no existe o es el último.
 */
export function tailMesoIds(mesos: MesoStructureRow[], mesocycleId: string): string[] {
  const sorted = sortByVisualOrder(mesos);
  const pos = sorted.findIndex((m) => m.id === mesocycleId);
  if (pos === -1) return [];
  return sorted.slice(pos + 1).map((m) => m.id);
}

export function deleteGapCloseEligibility(
  mesos: MesoStructureRow[],
  mesocycleId: string,
): DeleteGapCloseEligibility {
  const sorted = sortByVisualOrder(mesos);
  const pos = sorted.findIndex((m) => m.id === mesocycleId);
  if (pos === -1) {
    return { found: false, hasTail: false, durationDays: 0, wholeWeeks: false, gapWeeks: 0, eligible: false };
  }
  const d = durationDays(sorted[pos]);
  const hasTail = pos < sorted.length - 1;
  const wholeWeeks = d % 7 === 0;
  return {
    found: true,
    hasTail,
    durationDays: d,
    wholeWeeks,
    gapWeeks: wholeWeeks ? d / 7 : 0,
    eligible: hasTail && wholeWeeks,
  };
}

export interface DeleteStructurePlan {
  ok: true;
  deletedId: string;
  /** Días que ocupaba el bloque borrado (para el mensaje de la UI). */
  durationDays: number;
  /**
   * Cambios sobre los mesos QUE QUEDAN: con `closeGap`, la cola retrocede
   * `durationDays` (múltiplo de 7 garantizado); siempre se compacta el
   * `order_index`. Solo filas que cambian algo.
   */
  updates: MesoStructureUpdate[];
  /**
   * Encoge `periodizations.end_date` SOLO cuando el fin del plan coincidía
   * exactamente con el fin de la estructura anterior (plan "a medida") y la
   * estructura nueva termina antes. Si el plan ya tenía cola sin estructurar,
   * se respeta su end_date. `null` = sin cambio.
   */
  planEndUpdate: string | null;
}

/**
 * Planifica el borrado de un meso. El DELETE en sí lo hace la action (la
 * cascada de BD arrastra microciclos/asignaciones/foto/intención — invariante
 * 4); aquí se planifica el re-fechado de la cola y la compactación de índices.
 * `closeGap` lo decide la action tras sus comprobaciones fail-closed; incluso
 * con `closeGap=true` este módulo lo ignora si la duración no es de semanas
 * completas (defensa del invariante 3 — nunca emitir deltas no múltiplos de 7).
 */
export function planDeleteMesocycle(input: {
  mesos: MesoStructureRow[];
  mesocycleId: string;
  planStart: string;
  planEnd: string;
  closeGap: boolean;
}): DeleteStructurePlan | StructureFailure {
  const sorted = sortByVisualOrder(input.mesos);
  const pos = sorted.findIndex((m) => m.id === input.mesocycleId);
  if (pos === -1) return failure("not_found");

  const target = sorted[pos];
  const d = durationDays(target);
  const closing = input.closeGap && d % 7 === 0;

  const oldStructureEnd = sorted.reduce(
    (mx, m) => (m.end_date > mx ? m.end_date : mx),
    sorted[0].end_date,
  );

  const updates: MesoStructureUpdate[] = [];
  let newStructureEnd: string | null = null;
  let newPos = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (i === pos) continue;
    const m = sorted[i];
    const shifted = closing && i > pos;
    const nStart = shifted ? shiftIso(m.start_date, -d) : m.start_date;
    const nEnd = shifted ? shiftIso(m.end_date, -d) : m.end_date;
    if (newStructureEnd === null || nEnd > newStructureEnd) newStructureEnd = nEnd;
    if (shifted || newPos !== m.order_index) {
      updates.push({
        id: m.id,
        deltaDays: shifted ? -d : 0,
        newStart: nStart,
        newEnd: nEnd,
        newOrderIndex: newPos,
      });
    }
    newPos++;
  }

  let planEndUpdate: string | null = null;
  if (
    newStructureEnd !== null &&
    input.planEnd === oldStructureEnd &&
    newStructureEnd < input.planEnd &&
    newStructureEnd > input.planStart // check(end_date > start_date) de periodizations
  ) {
    planEndUpdate = newStructureEnd;
  }

  return { ok: true, deletedId: target.id, durationDays: d, updates, planEndUpdate };
}

/* -------------------------------------------------------------------------- */
/* REORDENAR (intercambio de adyacentes)                                      */
/* -------------------------------------------------------------------------- */

export interface SwapStructurePlan {
  ok: true;
  /**
   * Cambios: el bloque anterior (A) avanza `durB` días y el posterior (B)
   * retrocede `durA` — ambos múltiplos de 7 (precondición). La ventana
   * conjunta `[A.start, B.end]` se conserva EXACTA, así que el resto del plan
   * y el `end_date` del plan no se tocan. Incluye compactación de índices de
   * otros mesos solo si estaban des-canonizados.
   */
  updates: MesoStructureUpdate[];
  /** [id del que queda primero, id del que queda después] tras el intercambio. */
  movedIds: [string, string];
}

/**
 * Planifica subir/bajar un meso intercambiándolo con su adyacente. Se degrada
 * honesto (spec §reordenar): exige semanas completas en AMBOS y contigüidad
 * exacta (`B.start = A.end + 1`); cualquier otra cosa produciría deltas no
 * múltiplos de 7 o movería la frontera con el resto del plan.
 */
export function planSwapMesocycles(input: {
  mesos: MesoStructureRow[];
  mesocycleId: string;
  direction: "up" | "down";
}): SwapStructurePlan | StructureFailure {
  const sorted = sortByVisualOrder(input.mesos);
  const pos = sorted.findIndex((m) => m.id === input.mesocycleId);
  if (pos === -1) return failure("not_found");

  const otherPos = input.direction === "up" ? pos - 1 : pos + 1;
  if (otherPos < 0) return failure("boundary_first");
  if (otherPos >= sorted.length) return failure("boundary_last");

  const aPos = Math.min(pos, otherPos);
  const bPos = aPos + 1;
  const a = sorted[aPos];
  const b = sorted[bPos];
  const durA = durationDays(a);
  const durB = durationDays(b);

  if (durA % 7 !== 0 || durB % 7 !== 0) return failure("not_whole_weeks");
  if (b.start_date !== shiftIso(a.end_date, 1)) return failure("not_contiguous");

  const updates: MesoStructureUpdate[] = [];
  sorted.forEach((m, i) => {
    let deltaDays = 0;
    let nOrder = i;
    if (i === aPos) {
      deltaDays = durB; // A pasa a ocupar el hueco posterior
      nOrder = bPos;
    } else if (i === bPos) {
      deltaDays = -durA; // B arranca donde arrancaba A
      nOrder = aPos;
    }
    if (deltaDays !== 0 || nOrder !== m.order_index) {
      updates.push({
        id: m.id,
        deltaDays,
        newStart: shiftIso(m.start_date, deltaDays),
        newEnd: shiftIso(m.end_date, deltaDays),
        newOrderIndex: nOrder,
      });
    }
  });

  return { ok: true, updates, movedIds: [b.id, a.id] };
}

/* -------------------------------------------------------------------------- */
/* Impacto del borrado (forma que consume el AlertDialog)                     */
/* -------------------------------------------------------------------------- */

/**
 * Lo que el diálogo de confirmación de borrado debe DECIR (filosofía 2ccf70d:
 * la confirmación cuenta la verdad, con cuentas reales, y "no lo sé" se dice
 * — nunca se afirma "0" sin haberlo verificado).
 */
export interface MesocycleDeleteImpact {
  /** Semanas (microciclos) que se lleva la cascada. */
  microcycleCount: number;
  /** Asignaciones totales que se lleva la cascada. */
  assignmentCount: number;
  /** De ellas, completadas o saltadas (historial REAL del atleta). */
  historyCount: number;
  /** true = algún conteo falló; los números son un suelo, no la verdad. */
  countsUncertain: boolean;
  tail: {
    /** Bloques posteriores al que se borra. */
    count: number;
    /** ¿Se adelantará la cola para cerrar el hueco? */
    willCloseGap: boolean;
    /** Semanas que se adelanta la cola si cierra. */
    weeksMoved: number;
    /** Por qué NO se cierra el hueco (null si cierra o no hay cola). */
    note: string | null;
  };
}
