/**
 * build-default-macro.ts — Constructor DETERMINISTA del macrociclo por defecto:
 * mesociclos base → específico → pico → DESCARGA (taper) para una ventana de
 * semanas y un evento objetivo. Sin LLM: la estructura por defecto de un plan
 * es doctrina, no creatividad.
 *
 * P1 del veredicto it01: ningún camino determinista creaba el meso de descarga
 * — la maquinaria de taper (taperWeekPlan, PHASE_VOLUME_FACTOR.taper, mapeo
 * descarga→race en zonas) existía pero era inalcanzable, y la semana más
 * grande del plan quedaba a 2 semanas de un Ironman.
 *
 * TAPER POR TIER (doctrina TrainingPeaks-ATP, memoria del proyecto): la
 * decisión NO vive aquí — vive en `taperWeeksForEvent` (lib/planning/
 * event-windows.ts), fuente única compartida con el wizard «Plan IA — fases»
 * y con el juez de calidad. Este módulo solo la consume.
 * [evidencia] recorte de volumen 41-60% manteniendo intensidad (Bosquet 2007,
 * Mujika) — el recorte lo ejecutan PHASE_VOLUME_FACTOR.taper y taperWeekPlan;
 * aquí solo se coloca el bloque.
 *
 * Pura (sin DB): el harness de la batería y cualquier flujo de producto
 * (wizard/acciones) construyen los specs aquí y los persisten ellos.
 */

import { taperWeeksForEvent } from "@/lib/planning/event-windows";

import { esCicloUsable } from "./ciclo-de-recuperacion";
import { daysBetween, parseDate, shiftIso } from "./utils";
import { distanceToBand } from "./zone-emphasis";

export type EventTier = "A" | "B" | "C";

/** training_phases.id canónicos (ver migraciones): base/especifico/pico/descarga. */
const PHASE_ID = { base: 1, build: 2, peak: 3, taper: 4 } as const;

export interface MacroMesoSpec {
  phase_id: number;
  start_date: string;
  end_date: string;
  order_index: number;
  /**
   * Etiqueta HONESTA del patrón real del bloque: los mesos de carga de n
   * semanas son rampa→IMPACTO→REC (mesocycleWeekPlan) = "(n-1)+1"; el taper no
   * tiene patrón de carga (null). (P2 it01: la etiqueta ciclaba 2+1/3+1/4+1
   * por índice y nunca coincidía con la realidad.)
   */
  loading_pattern: string | null;
}

/**
 * Días entre dos ISO, ambos incluidos. Delgado sobre los helpers canónicos de
 * utils.ts (cirugía de duplicación 2026-08-21): este fichero llevaba su propio
 * `addDays`/`utcMs` con `split("-")` que ante una fecha malformada producía
 * NaN o un RangeError críptico; ahora `parseDate` valida y lanza con mensaje.
 * Para toda fecha bien formada el resultado es idéntico al de siempre.
 */
function daysInclusive(startIso: string, endIso: string): number {
  return daysBetween(parseDate(startIso), parseDate(endIso));
}

/**
 * Semanas de taper para un tier + distancia + ventana. Alias posicional de
 * `taperWeeksForEvent` — la doctrina (prioridad → distancia → ventana → suelo
 * de 4 semanas de carga) vive allí y es la MISMA que usan el wizard «Plan IA —
 * fases» y el juez de calidad. Se conserva el nombre y la firma porque es la
 * forma cómoda de llamarla desde el constructor del macro.
 */
export function taperWeeksFor(
  tier: EventTier,
  distance: string | null | undefined,
  weeks: number,
  /** Días de afinamiento fijados por el entrenador (null = la doctrina). */
  taperDays: number | null = null,
): number {
  return taperWeeksForEvent({
    priority: tier,
    distance,
    plan_weeks: weeks,
    taper_days: taperDays,
  });
}

export interface BuildDefaultMacroInput {
  /** Lunes de inicio del plan (ISO yyyy-mm-dd). */
  startMonday: string;
  /** Nº total de semanas del plan (microciclos). */
  weeks: number;
  /** Distancia del evento objetivo (EventDistance) o null sin evento. */
  distance?: string | null;
  /** Prioridad del evento (default A). */
  tier?: EventTier;
  /**
   * Días de afinamiento fijados por el entrenador para la carrera objetivo
   * (lib/carreras/ventana-de-carrera.ts). null/ausente = por prioridad y distancia.
   */
  taperDays?: number | null;
  /**
   * Ciclo de recuperación del atleta (N semanas de CARGA por descarga; cascada
   * plan→atleta resuelta por `ciclo-de-recuperacion.ts`). Con él, el TROCEADO
   * tiende a bloques donde los ciclos N+1 caben ENTEROS (ver
   * `idealBlockWeeks`). `null`/ausente = troceado de hoy (~4 sem/bloque), bit
   * a bit.
   */
  recoveryCycleWeeks?: number | null;
}

/**
 * Tamaño IDEAL de bloque para el troceado del macro. Sin ciclo del atleta: 4
 * (la doctrina de siempre, ≈4 semanas por bloque). Con ciclo N: el múltiplo de
 * (N+1) más cercano a 4 — así cada bloque contiene ciclos COMPLETOS y la
 * descarga cae donde el atleta la necesita, no donde el redondeo la deja
 * (advertencia de la ontología: el ciclo muerde en el TROCEADO, no solo en la
 * ondulación). Ejemplos: N=3 → 4 (idéntico a hoy); N=2 → 3; N=1 → 4 (dos
 * ciclos 1+1... por bloque); N≥4 → N+1 (un ciclo por bloque, bloques de 5-9).
 *
 * La regla de resolución aguas abajo no cambia: si el reparto real deja un
 * bloque no múltiplo (el clamp 2-5 de nMesos manda — un plan siempre tiene
 * base y pico), cede el CICLO dentro del bloque (`cicloBlockSlots`), nunca el
 * troceado entero.
 */
function idealBlockWeeks(recoveryCycleWeeks: number | null | undefined): number {
  if (!esCicloUsable(recoveryCycleWeeks)) return 4;
  const cycleLen = recoveryCycleWeeks + 1;
  if (cycleLen >= 4) return cycleLen;
  return cycleLen * Math.max(1, Math.round(4 / cycleLen));
}

/**
 * Etiqueta HONESTA de `loading_pattern` para un bloque troceado CON ciclo del
 * atleta (el camino sin ciclo conserva su etiqueta de siempre). Solo emite
 * valores del vocabulario (`4+1|3+1|2+1|1+1|custom|null`):
 *   - bloque de un solo ciclo (chunk ≤ N+1) → "(chunk−1)+1" si cabe en el
 *     vocabulario;
 *   - bloque de ciclos exactos (chunk % (N+1) = 0) → "N+1" si N ≤ 4;
 *   - resto (ciclos mixtos por estiramiento/cierre corto, o N > 4) → "custom".
 */
function cicloLoadingPatternLabel(chunk: number, cargas: number): string | null {
  const cycleLen = cargas + 1;
  if (chunk <= cycleLen) {
    const loads = chunk - 1;
    return loads >= 1 && loads <= 4 ? `${loads}+1` : loads < 1 ? null : "custom";
  }
  if (chunk % cycleLen === 0) return cargas <= 4 ? `${cargas}+1` : "custom";
  return "custom";
}

/**
 * Construye los specs de mesociclo del macro por defecto. Reparte las semanas
 * de CARGA en 2-5 mesos (≈4 semanas por bloque; primero=base, último=pico,
 * intermedios=específico) y añade el meso de DESCARGA (taper) al final según
 * el tier. Fechas contiguas semana a semana. Determinista.
 *
 * DEMOLICIÓN D4 (2026-08-21): la retirada de la batería vieja se llevó a
 * `scripts/eval/build-plans.ts`, que era el único llamante EXTERNO de esta
 * función — y, con él, el último llamante de la RPC destructiva
 * `orchestrate_macro_materialize` en la batería (el último, el arnés
 * `scripts/eval/integration.ts`, salió con la RPC en el lote 5 de BD).
 * La función NO se retiró porque no está huérfana: es el motor interno de
 * `buildAnchoredDefaultMacro` (más abajo), que es la Capa 1 REAL viva vía
 * `lib/methodologies/propose-structure.ts`.
 */
export function buildDefaultMacro(input: BuildDefaultMacroInput): MacroMesoSpec[] {
  const weeks = Math.max(0, Math.floor(input.weeks));
  if (weeks === 0) return [];
  const tier = input.tier ?? "A";
  const taper = taperWeeksFor(tier, input.distance ?? null, weeks, input.taperDays ?? null);
  const loadWeeks = weeks - taper;

  // Con ciclo del atleta, el divisor deja de ser el 4 fijo: es el tamaño de
  // bloque compatible con su ciclo (ver idealBlockWeeks). Sin ciclo: 4, hoy.
  const ciclo = esCicloUsable(input.recoveryCycleWeeks) ? input.recoveryCycleWeeks : null;
  const idealBlock = idealBlockWeeks(ciclo);
  const nMesos = Math.min(5, Math.max(2, Math.round(loadWeeks / idealBlock)));
  const base = Math.floor(loadWeeks / nMesos);
  let remainder = loadWeeks - base * nMesos;

  // Nº de mesos de BASE por distancia: la larga distancia (IM/70.3/maratón)
  // exige una base aeróbica AMPLIA (8-12 sem) antes del trabajo específico; con
  // 1 solo meso base la fase específica se estira demasiado (P2 it03: IM con
  // 5/24 sem de base y 13 de específico a 30% Z3Z4 para un evento aeróbico).
  // Corta → 1 base basta. Requiere ≥4 mesos para no quedarse sin build.
  const band = distanceToBand(input.distance ?? null);
  const nBase = band === "long" && nMesos >= 4 ? 2 : 1;

  const specs: MacroMesoSpec[] = [];
  let cursor = 0;
  for (let i = 0; i < nMesos; i++) {
    const chunk = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
    if (chunk <= 0) continue;
    const isPeak = i === nMesos - 1;
    const phase_id = isPeak ? PHASE_ID.peak : i < nBase ? PHASE_ID.base : PHASE_ID.build;
    // El meso PICO previo a un taper cierra en IMPACTO (endsInImpact), sin REC
    // → NO es un ciclo carga+descarga "n+1" (implicaría una REC que no existe):
    // es una rampa hacia el pico. loading_pattern = null (honesto; el CHECK solo
    // admite 4+1/3+1/2+1/1+1/custom/null). (P2 it03, regresión menor G1.)
    const peakEndsInImpact = isPeak && taper > 0;
    const loading_pattern = peakEndsInImpact
      ? null
      : ciclo != null
        ? cicloLoadingPatternLabel(chunk, ciclo)
        : chunk >= 2
          ? `${chunk - 1}+1`
          : null;
    specs.push({
      phase_id,
      start_date: shiftIso(input.startMonday, cursor * 7),
      end_date: shiftIso(input.startMonday, (cursor + chunk) * 7 - 1),
      order_index: specs.length,
      loading_pattern,
    });
    cursor += chunk;
  }

  if (taper > 0) {
    specs.push({
      phase_id: PHASE_ID.taper,
      start_date: shiftIso(input.startMonday, cursor * 7),
      end_date: shiftIso(input.startMonday, (cursor + taper) * 7 - 1),
      order_index: specs.length,
      loading_pattern: null,
    });
  }

  return specs;
}

// ---------------------------------------------------------------------------
// Macro ANCLADO AL EVENTO (superficies de alta de periodización)
// ---------------------------------------------------------------------------

/**
 * training_phases.code canónicos del proyecto (ver PHASE_CODES en utils.ts).
 * `buildDefaultMacro` habla en phase_id; las superficies de alta hablan en code.
 */
export type MacroPhaseCode =
  | "base"
  | "especifico"
  | "pico"
  | "descarga"
  | "transicion";

const PHASE_CODE_BY_ID: Record<number, MacroPhaseCode> = {
  [PHASE_ID.base]: "base",
  [PHASE_ID.build]: "especifico",
  [PHASE_ID.peak]: "pico",
  [PHASE_ID.taper]: "descarga",
};

/**
 * Techo de la transición post-competición: 3-4 semanas (doctrina ATP
 * TrainingPeaks, memoria del proyecto). Lo que sobre después NO es transición
 * — es base otra vez, que es lo que de verdad toca al reconstruir.
 */
const MAX_TRANSITION_WEEKS = 4;

/**
 * EXPORTADO (fusión "Objetivo del bloque", docs/specs pendiente de archivar):
 * este mapa dejó de alimentar `mesocycles.notes` al crear planes (columna
 * retirada el 12-oct, migración 20261012500300; `buildMesocycleStructure` en
 * lib/methodologies/propose-structure.ts ya no lleva texto por bloque) y pasó a ser la SUGERENCIA
 * de arranque que pinta la interfaz — en gris, atenuada — cuando
 * `mesocycles.coach_block_objective` está vacío. La UI (mesocycle-bar.tsx,
 * mesocycle-mode-panel.tsx) la indexa por el `code` REAL de `training_phases`
 * de cada mesociclo, no por la crearon (default macro vs metodología): un
 * mismo phase_code siempre sugiere la MISMA frase, sea cual sea el camino de
 * alta.
 */
export const NOTE_BY_PHASE: Record<MacroPhaseCode, string> = {
  base: "Base aeróbica con volumen progresivo",
  especifico: "Trabajo específico de la prueba",
  pico: "Pico de carga específica",
  descarga: "Afinamiento (taper) hasta el día del evento",
  transicion: "Transición post-competición (fin de temporada)",
};

/** Nota del taper cuando NO hay evento: hay que decir en qué se ha anclado. */
const TAPER_NOTE_NO_EVENT =
  "Afinamiento (taper) al cierre del plan — sin fecha de evento, se ancla en el fin del plan";

export interface AnchoredMacroBlock {
  phase_code: MacroPhaseCode;
  start_date: string;
  end_date: string;
  notes: string;
}

export interface BuildAnchoredMacroInput {
  /** Inicio del plan (ISO). El primer mesociclo arranca EXACTAMENTE aquí. */
  start_date: string;
  /** Fin del plan (ISO). */
  end_date: string;
  /** Fecha de la carrera objetivo. Si falta, se ancla en `end_date`. */
  event_date?: string | null;
  /** Distancia del evento (EventDistance) — calibra las semanas de taper. */
  distance?: string | null;
  /** Prioridad del evento (default A). */
  tier?: EventTier;
  /** Ciclo de recuperación del atleta (N cargas por descarga) — ver
   *  `BuildDefaultMacroInput.recoveryCycleWeeks`. null/ausente = hoy. */
  recovery_cycle_weeks?: number | null;
  /** Días de afinamiento / transición fijados para la carrera (null = lo de siempre). */
  taper_days?: number | null;
  transition_days?: number | null;
}

export interface AnchoredMacroResult {
  mesocycles: AnchoredMacroBlock[];
  /** Día en el que cierra la preparación (evento, o fin de plan si no hay). */
  anchor_date: string;
  /** true cuando NO había fecha de evento utilizable y se ancló en el fin. */
  anchored_on_plan_end: boolean;
}

/**
 * Cola POSTERIOR a la competición: transición (≤4 semanas) y, si aún sobra
 * plan, vuelta a base. Es la ÚNICA transición legítima — la de fin de
 * temporada. Nunca aparece en mitad de una preparación.
 */
export function buildPostEventTail(
  anchorIso: string,
  planEndIso: string,
  /**
   * Días de transición que el entrenador fijó para la carrera
   * (lib/carreras/ventana-de-carrera.ts): redondeados a semanas, con el mismo
   * techo de 4; 0 = sin transición (vuelta a base directa). null/ausente =
   * lo de siempre (hasta 4 semanas).
   */
  transitionDays: number | null = null,
): AnchoredMacroBlock[] {
  if (anchorIso >= planEndIso) return [];
  const tailStart = shiftIso(anchorIso, 1);
  const tailDays = daysInclusive(tailStart, planEndIso);
  const semanasFijadas =
    transitionDays != null && Number.isInteger(transitionDays) && transitionDays >= 0
      ? Math.min(MAX_TRANSITION_WEEKS, Math.ceil(transitionDays / 7))
      : null;
  if (semanasFijadas === 0) {
    return [{ phase_code: "base", start_date: tailStart, end_date: planEndIso, notes: "Vuelta a base tras la carrera (sin transición, decidido en la carrera)" }];
  }
  const techo = (semanasFijadas ?? MAX_TRANSITION_WEEKS) * 7;
  const transitionEnd = tailDays <= techo ? planEndIso : shiftIso(tailStart, techo - 1);

  const blocks: AnchoredMacroBlock[] = [
    {
      phase_code: "transicion",
      start_date: tailStart,
      end_date: transitionEnd,
      notes: NOTE_BY_PHASE.transicion,
    },
  ];
  if (transitionEnd < planEndIso) {
    blocks.push({
      phase_code: "base",
      start_date: shiftIso(transitionEnd, 1),
      end_date: planEndIso,
      notes: "Vuelta a base tras la transición",
    });
  }
  return blocks;
}

/**
 * Macro por defecto ANCLADO AL EVENTO, listo para las superficies de alta de
 * periodización (diálogo clásico y superficie conversacional).
 *
 * Regla de oro: la preparación TERMINA en el taper el día de la carrera. La
 * rejilla semanal se alinea HACIA ATRÁS desde el ancla, de modo que el último
 * bloque cierra exactamente ese día; los días sueltos del principio se absorben
 * en el primer mesociclo (el plan empieza cuando dice el entrenador). Un solo
 * pico: la secuencia base → específico → pico → descarga la impone
 * `buildDefaultMacro` por construcción.
 *
 * Sin `event_date` NO se inventa un segundo ciclo: se ancla en el fin del plan
 * y se DICE en las notas del taper (`anchored_on_plan_end` lo expone para que
 * la UI avise).
 */
export function buildAnchoredDefaultMacro(
  input: BuildAnchoredMacroInput,
): AnchoredMacroResult {
  const { start_date, end_date } = input;
  if (!start_date || !end_date || start_date > end_date) {
    return {
      mesocycles: [],
      anchor_date: end_date,
      anchored_on_plan_end: true,
    };
  }

  const ev = input.event_date || null;
  const hasEvent = ev !== null && ev >= start_date && ev <= end_date;
  const anchor = hasEvent ? ev : end_date;

  // Rejilla semanal alineada hacia atrás desde el ancla.
  const weeks = Math.max(1, Math.floor(daysInclusive(start_date, anchor) / 7));
  const gridStart = shiftIso(anchor, -(weeks * 7 - 1));

  const specs = buildDefaultMacro({
    startMonday: gridStart,
    weeks,
    distance: input.distance ?? null,
    tier: input.tier ?? "A",
    recoveryCycleWeeks: input.recovery_cycle_weeks ?? null,
    taperDays: input.taper_days ?? null,
  });

  const mesocycles: AnchoredMacroBlock[] = specs.map((s, i) => {
    const phase_code = PHASE_CODE_BY_ID[s.phase_id] ?? "base";
    return {
      phase_code,
      // Los días previos a la rejilla se absorben en el primer bloque.
      start_date: i === 0 ? start_date : s.start_date,
      end_date: s.end_date,
      notes:
        phase_code === "descarga" && !hasEvent
          ? TAPER_NOTE_NO_EVENT
          : NOTE_BY_PHASE[phase_code],
    };
  });

  // Red de seguridad: createPeriodization exige ≥1 mesociclo.
  if (mesocycles.length === 0) {
    mesocycles.push({
      phase_code: "base",
      start_date,
      end_date: anchor,
      notes: NOTE_BY_PHASE.base,
    });
  }

  mesocycles.push(...buildPostEventTail(anchor, end_date, input.transition_days ?? null));

  return {
    mesocycles,
    anchor_date: anchor,
    anchored_on_plan_end: !hasEvent,
  };
}
