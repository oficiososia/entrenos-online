/**
 * clone-level-adaptation.ts — "equivalente de este workout en el nivel N de
 * su disciplina", la pieza que le faltaba a "Clonar a otro atleta" (F1
 * plantilla→asignar). Ver la investigación completa: engram
 * project=entrenos-online, topic_key=research/clonar-plan-adaptar-nivel.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EL PROBLEMA QUE ESTO CIERRA
 * ─────────────────────────────────────────────────────────────────────────────
 * `clonePeriodizationToAthlete` (clone-periodization-actions.ts) ya reescala
 * HORAS y % DE ZONA al nivel del atleta destino (seedPlanVolumeCore +
 * seedMicrocycleZoneTargets), pero copia el `workout_id` de cada asignación
 * LITERAL — el mismo entreno de catálogo que tenía el atleta origen, al nivel
 * de ESE atleta. Un atleta con natación N4 que reciba un plan clonado de otro
 * con N8 hereda entrenos 4 niveles por encima, el doble del `LEVEL_GAP_MIN`
 * que el propio motor usa para decidir que una brecha importa
 * (plan-warnings.ts). Y no se autorrepara: las filas clonadas nunca reciben
 * `planned_tss`, así que `isEngineSeededAssignment` (assign-catalog-
 * workouts.ts) las protege de "Rellenar foto" para siempre (se clasifican
 * como escritas a mano por el coach).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ESTRATEGIA: IN-PLACE, no re-correr el pipeline
 * ─────────────────────────────────────────────────────────────────────────────
 * Este módulo NO vuelve a colocar qué día cae cada sesión (eso es
 * `assignCatalogWorkouts` entero, con su propio scheduler y su propio reparto
 * de `microcycle_zone_distribution`, que el clonado no toca). Solo sustituye,
 * asignación por asignación YA INSERTADA, el `workout_id` por su equivalente
 * — MISMA familia, MISMA coordenada (disciplina×zona), nivel del atleta
 * DESTINO — sin tocar fecha ni día. Quinto paso NO FATAL del clonado: si una
 * coordenada no tiene equivalente, la asignación se queda con el entreno
 * ORIGINAL (nunca se inventa contenido) y se agrega a `plan_warnings` vía
 * `levelGapWarning` (plan-warnings.ts) — el MISMO canal que ya usa el
 * generador normal para brechas de nivel, así que el coach ve un aviso con el
 * vocabulario que ya conoce, no uno nuevo.
 *
 * PIEZAS REUTILIZADAS (no reinventadas):
 *   - `resolve-catalog-workout.ts` → `CatalogBlockRow` (el índice del
 *     catálogo, workout×bloque×familia×peldaño) y su carga real,
 *     `loadCatalogIndex` (assign-catalog-workouts.ts, exportada para esto).
 *   - `assign-catalog-workouts.ts` → `collectFamilyRungs` ("todos los
 *     peldaños de la MISMA escalera que este bloque": aquí se parametriza el
 *     NIVEL DESTINO en vez de tomarlo del bloque origen, pasándole un `block`
 *     sintético `{ ...sourceBlock, levelId: targetLevelId }` — la función
 *     solo lee `.familyId`/`.levelId` de ese argumento, así que no hace falta
 *     tocarla).
 *   - `plan-warnings.ts` → `LevelGapCoord`/`levelGapWarning`: el aviso de
 *     "brecha de nivel" YA sabe agregar por (disciplina,zona), decidir si la
 *     acción sugerida es "propaga la familia" o "genera los niveles", y
 *     filtrar brechas por debajo de `LEVEL_GAP_MIN` (ruido normal). Se le
 *     alimenta con la MISMA forma que usa `assignCatalogWorkouts` para su
 *     propia brecha de nivel (peticiones que el catálogo no pudo dar al pie
 *     de la letra), así el mensaje que ve el coach es indistinguible del que
 *     ya conoce de "Rellenar foto".
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * "VENTANA DESLIZANTE" (progression_semantics.flags) — CUIDADO, no todas las
 * familias funcionan igual
 * ─────────────────────────────────────────────────────────────────────────────
 * ~7 de 502 bloques (natación en zona alta, verificado en BD: familia única
 * `e5054769-…`, niveles N4-N10) llevan el flag `ventana_deslizante`: no son
 * "un bloque por nivel escalado independientemente", sino UNA escalera larga
 * de ~14 peldaños donde cada nivel ve una VENTANA de 10 desplazada (docs/
 * specs/autoria-directa-entrenador/semantica-progresiones-piloto.md:153-156).
 *
 * El modelo de datos NO cambia por eso — `(family_id, level_id)` sigue siendo
 * 1:1 a un `workout_blocks`, y cada nivel sigue enumerando su PROPIO
 * `variation_index` 1..~10 — así que `collectFamilyRungs` + "mismo índice de
 * peldaño, clamped al rango del nivel destino" (`pickClosestRung`, abajo)
 * sigue devolviendo un bloque real y válido del nivel pedido sin caerse ni
 * inventar nada. Lo que NO se garantiza para estas ~7 celdas es que "el
 * peldaño 3 de N4" y "el peldaño 3 de N7" representen la MISMA posición
 * relativa en la ventana (el desplazamiento hace que N7 ya arranque más
 * arriba en la escalera larga incluso en su propio peldaño 1) — no hay en
 * ningún sitio del código o de la spec una fórmula de "desplazamiento exacto"
 * para corregir eso, así que este módulo NO la inventa: usa el mismo criterio
 * posicional que para el resto del catálogo (que sigue siendo la mejor
 * aproximación disponible) y lo dice aquí en vez de fingir precisión que no
 * tiene. Ver el test "ventana_deslizante" más abajo.
 */

import { collectFamilyRungs, loadCatalogIndex, type SupabaseLike } from "./assign-catalog-workouts";
import type { CatalogBlockRow } from "./resolve-catalog-workout";
import type { LevelGapCoord } from "./plan-warnings";

export { loadCatalogIndex, type SupabaseLike };

/* -------------------------------------------------------------------------- */
/* 1. Equivalente de UN workout en un nivel destino                          */
/* -------------------------------------------------------------------------- */

/** Por qué NO se pudo adaptar (se conserva el workout ORIGINAL). */
export type WorkoutLevelEquivalentMissReason =
  /** `sourceBlock.levelId` no resuelve a ningún `athlete_levels.n` (catálogo inconsistente — defensivo). */
  | "nivel_origen_desconocido"
  /** El bloque origen no pertenece a ninguna familia: no hay escalera que recorrer. */
  | "sin_familia"
  /** `targetLevelN` no resuelve a ningún `athlete_levels.id` (defensivo — 1..10 siempre debería). */
  | "nivel_destino_desconocido"
  /** La familia existe pero nunca se propagó (o no se le tocó) el nivel destino: sin bloque ahí. */
  | "sin_peldano_en_nivel_destino";

export interface WorkoutLevelEquivalentHit {
  ok: true;
  /** El workout a usar — puede ser el MISMO que el origen si ya estaba en el nivel destino. */
  workoutId: number;
  /** false = ya estaba en el nivel destino (no hubo nada que sustituir). */
  changed: boolean;
  sourceLevelN: number;
  targetLevelN: number;
}

export interface WorkoutLevelEquivalentMiss {
  ok: false;
  reason: WorkoutLevelEquivalentMissReason;
  /** null solo cuando ni siquiera el nivel ORIGEN se pudo resolver (nivel_origen_desconocido). */
  sourceLevelN: number | null;
  /** ¿El bloque origen pertenecía a una familia? Alimenta `LevelGapCoord.hasFamily` (levelGapWarning). */
  hasFamily: boolean;
}

export type WorkoutLevelEquivalentResult = WorkoutLevelEquivalentHit | WorkoutLevelEquivalentMiss;

/**
 * Elige, dentro de los peldaños YA FILTRADOS al nivel destino (`rungs`, salida
 * de `collectFamilyRungs`), el más cercano al `variation_index` del origen —
 * "la misma posición relativa en SU propia escalera de ese nivel" (ver el §
 * "ventana deslizante" del docblock del módulo para las salvedades). Empate ⇒
 * gana el índice MÁS BAJO — mismo criterio conservador que
 * `degradeToNeighbor` (resolve-catalog-workout.ts): un stand-in no verificado
 * por el coach debe errar hacia MENOS intensidad, no hacia más.
 *
 * `sourceVariationIndex == null` (defensivo: no debería pasar — el índice del
 * catálogo solo trae workouts con `variation_index` no nulo) ⇒ el peldaño más
 * bajo disponible (el estreno de una familia a índice de siempre; el motor
 * hoy usa `peldanoDePartida`, siguiente-peldano.ts).
 *
 * Pura. `rungs` NUNCA vacío (el caller ya comprobó `.length > 0`).
 */
function pickClosestRung(
  rungs: readonly CatalogBlockRow[],
  sourceVariationIndex: number | null,
): CatalogBlockRow {
  const sorted = [...rungs].sort(
    (a, b) => (a.variationIndex ?? 0) - (b.variationIndex ?? 0) || a.workoutId - b.workoutId,
  );
  if (sourceVariationIndex == null) return sorted[0]!;
  let best = sorted[0]!;
  let bestDist = Math.abs((best.variationIndex ?? 0) - sourceVariationIndex);
  for (const r of sorted.slice(1)) {
    const dist = Math.abs((r.variationIndex ?? 0) - sourceVariationIndex);
    if (dist < bestDist) {
      best = r;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Resuelve el equivalente de `sourceBlock` en `targetLevelN`, dentro de la
 * MISMA familia. Pura y determinista.
 *
 * Camino feliz (mismo nivel): si el atleta destino YA tiene el mismo nivel en
 * esta disciplina que el origen, se devuelve el MISMO workout sin tocar la
 * familia — la mayoría de las sesiones de un clonado caen aquí (solo la
 * disciplina limitante del atleta destino suele diferir).
 *
 * `index` se necesita completo (no solo `sourceBlock`) porque
 * `collectFamilyRungs` filtra sobre TODO el catálogo — es el mismo contrato
 * que ya usa `assign-catalog-workouts.ts`.
 */
export function resolveWorkoutLevelEquivalent(args: {
  index: readonly CatalogBlockRow[];
  sourceBlock: CatalogBlockRow;
  targetLevelN: number;
  /** `athlete_levels.n` → `.id`, tal cual lo carga la action (misma tabla que assignCatalogWorkouts). */
  levelIdByN: ReadonlyMap<number, number>;
  /** `athlete_levels.id` → `.n`, inverso del anterior. */
  nByLevelId: ReadonlyMap<number, number>;
}): WorkoutLevelEquivalentResult {
  const { index, sourceBlock, targetLevelN, levelIdByN, nByLevelId } = args;

  const sourceLevelN = nByLevelId.get(sourceBlock.levelId) ?? null;
  if (sourceLevelN == null) {
    return {
      ok: false,
      reason: "nivel_origen_desconocido",
      sourceLevelN: null,
      hasFamily: sourceBlock.familyId != null,
    };
  }

  if (sourceLevelN === targetLevelN) {
    return { ok: true, workoutId: sourceBlock.workoutId, changed: false, sourceLevelN, targetLevelN };
  }

  if (sourceBlock.familyId == null) {
    return { ok: false, reason: "sin_familia", sourceLevelN, hasFamily: false };
  }

  const targetLevelId = levelIdByN.get(targetLevelN);
  if (targetLevelId == null) {
    return { ok: false, reason: "nivel_destino_desconocido", sourceLevelN, hasFamily: true };
  }

  // Parametriza el NIVEL en vez de tomarlo del bloque origen (recomendación de
  // la investigación): `collectFamilyRungs` solo lee `.familyId`/`.levelId`
  // del segundo argumento, así que un objeto sintético con el levelId DESTINO
  // basta — no hace falta tocar esa función.
  const targetRungs = collectFamilyRungs(index, { ...sourceBlock, levelId: targetLevelId });
  if (targetRungs.length === 0) {
    return { ok: false, reason: "sin_peldano_en_nivel_destino", sourceLevelN, hasFamily: true };
  }

  const chosen = pickClosestRung(targetRungs, sourceBlock.variationIndex ?? null);
  return {
    ok: true,
    workoutId: chosen.workoutId,
    changed: chosen.workoutId !== sourceBlock.workoutId,
    sourceLevelN,
    targetLevelN,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Nivel representativo (fallback) — mismo criterio que assignCatalogWorkouts */
/* -------------------------------------------------------------------------- */

/**
 * Nivel representativo del atleta cuando una disciplina no tiene nivel
 * declarado: media redondeada de los niveles SÍ declarados, o `fallback` (6,
 * igual que `assignCatalogWorkouts`) si no hay ninguno. Mismo cálculo que
 * `repLevelN` en assign-catalog-workouts.ts, extraído aquí para poder
 * testearlo sin duplicar la fórmula a ciegas en la action.
 */
export function representativeLevelN(
  disciplineLevels: Readonly<Partial<Record<string, number>>>,
  fallback = 6,
): number {
  const ns = Object.values(disciplineLevels).filter(
    (n): n is number => typeof n === "number" && Number.isFinite(n),
  );
  if (ns.length === 0) return fallback;
  return Math.round(ns.reduce((a, b) => a + b, 0) / ns.length);
}

/* -------------------------------------------------------------------------- */
/* 3. Agregación de brechas → LevelGapCoord (mismo shape que levelGapWarning) */
/* -------------------------------------------------------------------------- */

/**
 * Acumula UNA asignación sin equivalente en el mapa por (disciplina, zona,
 * nivel ENTREGADO — el original, ya que no se pudo cambiar). Mismo criterio
 * de agregación que el bucle de `assignCatalogWorkouts` (assign-catalog-
 * workouts.ts, `levelGapByKey`): agrupar por nivel entregado ANTES de pasarlo
 * a `levelGapWarning`, que ya sabe fundir varias filas de la misma
 * (disciplina,zona) en un único mensaje con el conjunto de niveles.
 */
export function accumulateLevelGap(
  acc: Map<string, LevelGapCoord>,
  entry: { discipline: string; zone: string; requestedLevelN: number; assignedLevelN: number; hasFamily: boolean },
): void {
  const key = `${entry.discipline}|${entry.zone}|${entry.assignedLevelN}`;
  const prev = acc.get(key);
  if (prev) {
    prev.count += 1;
    // Conservador, mismo criterio que assign-catalog-workouts.ts: basta que
    // UNA asignación de esta clave no tuviera familia para que la acción
    // sugerida sea "crea la familia" en vez de "propágala".
    prev.hasFamily = prev.hasFamily && entry.hasFamily;
  } else {
    acc.set(key, {
      discipline: entry.discipline,
      zone: entry.zone,
      requestedLevelN: entry.requestedLevelN,
      assignedLevelN: entry.assignedLevelN,
      count: 1,
      hasFamily: entry.hasFamily,
    });
  }
}

/* -------------------------------------------------------------------------- */
/* 4. Orquestación PURA: todas las asignaciones clonadas → updates + gaps    */
/* -------------------------------------------------------------------------- */

/** Lo mínimo que esta función necesita saber de cada asignación YA INSERTADA del plan clonado. */
export interface ClonedAssignmentForLevelAdaptation {
  assignmentId: string;
  workoutId: number;
}

export interface LevelAdaptationUpdate {
  assignmentId: string;
  newWorkoutId: number;
}

export interface LevelAdaptationResult {
  /** Asignaciones cuyo workout_id hay que ACTUALIZAR (ya excluye las que no cambian). */
  updates: LevelAdaptationUpdate[];
  /** Brechas agregadas → alimenta `levelGapWarning` (plan-warnings.ts). */
  gaps: LevelGapCoord[];
  /** Asignaciones sustituidas por su equivalente en el nivel destino. */
  adaptedCount: number;
  /** Asignaciones que se quedaron con su workout original (ya estaban en nivel, o sin equivalente). */
  keptCount: number;
  /**
   * Asignaciones cuyo `workout_id` no aparece en `index` en absoluto (no
   * debería pasar — el índice solo excluye workouts sin `variation_index`,
   * "alternativas colgadas" que ningún flujo normal asigna) o cuya disciplina
   * no se pudo traducir a código. Ni se tocan ni entran en `gaps` (no hay
   * disciplina/zona fiable con la que agregarlas) — el caller debe LOGUEARLAS
   * (no es un error tragable en silencio, solo no tiene un hueco honesto en
   * `plan_warnings` sin inventar una coordenada).
   */
  unresolvedCount: number;
}

/**
 * Adapta TODAS las asignaciones clonadas con `workout_id` al nivel del
 * atleta destino, disciplina por disciplina. Pura: no toca Supabase, no
 * decide fechas ni días — solo qué `workout_id` le corresponde a cada fila.
 *
 * Memoiza por (workoutId, targetLevelN): un plan real repite el mismo
 * workout decenas de veces (p.ej. el mismo rodaje Z1 toda la base), así que
 * cachear evita recorrer la familia una y otra vez para la MISMA pregunta.
 */
export function adaptClonedAssignmentLevels(args: {
  assignments: readonly ClonedAssignmentForLevelAdaptation[];
  index: readonly CatalogBlockRow[];
  /** `disciplines.id` → `.code` ("natacion"|"ciclismo"|"carrera"|"gimnasio"). */
  discCodeById: ReadonlyMap<number, string>;
  /** Nivel REAL por disciplina del atleta destino (resolveDisciplineLevels). */
  levelByDiscipline: Readonly<Partial<Record<string, number>>>;
  /** Nivel representativo (representativeLevelN) para una disciplina sin dato. */
  fallbackLevelN: number;
  levelIdByN: ReadonlyMap<number, number>;
  nByLevelId: ReadonlyMap<number, number>;
}): LevelAdaptationResult {
  const { assignments, index, discCodeById, levelByDiscipline, fallbackLevelN, levelIdByN, nByLevelId } = args;

  // Índice workoutId → su bloque, para no recorrer `index` entero por cada
  // asignación (puede haber cientos). `collectFamilyRungs` sigue necesitando
  // el array completo (filtra por familia+nivel), así que ambas formas conviven.
  const blockByWorkoutId = new Map<number, CatalogBlockRow>();
  for (const r of index) if (!blockByWorkoutId.has(r.workoutId)) blockByWorkoutId.set(r.workoutId, r);

  const updates: LevelAdaptationUpdate[] = [];
  const gapsAcc = new Map<string, LevelGapCoord>();
  const cache = new Map<string, WorkoutLevelEquivalentResult>();
  let adaptedCount = 0;
  let keptCount = 0;
  let unresolvedCount = 0;

  for (const a of assignments) {
    const sourceBlock = blockByWorkoutId.get(a.workoutId);
    if (!sourceBlock) {
      unresolvedCount += 1;
      continue;
    }
    const disciplineCode = discCodeById.get(sourceBlock.disciplineId);
    if (!disciplineCode) {
      unresolvedCount += 1;
      continue;
    }

    const targetLevelN = levelByDiscipline[disciplineCode] ?? fallbackLevelN;
    const cacheKey = `${a.workoutId}|${targetLevelN}`;
    let res = cache.get(cacheKey);
    if (!res) {
      res = resolveWorkoutLevelEquivalent({ index, sourceBlock, targetLevelN, levelIdByN, nByLevelId });
      cache.set(cacheKey, res);
    }

    if (res.ok) {
      if (res.changed) {
        updates.push({ assignmentId: a.assignmentId, newWorkoutId: res.workoutId });
        adaptedCount += 1;
      } else {
        keptCount += 1;
      }
      continue;
    }

    keptCount += 1;
    if (res.sourceLevelN != null) {
      accumulateLevelGap(gapsAcc, {
        discipline: disciplineCode,
        zone: sourceBlock.zoneCode,
        requestedLevelN: targetLevelN,
        assignedLevelN: res.sourceLevelN,
        hasFamily: res.hasFamily,
      });
    } else {
      // nivel_origen_desconocido: ni siquiera se puede rotular la brecha con
      // un nivel entregado fiable — se cuenta como no resuelto en vez de
      // fabricar un LevelGapCoord con un dato inventado.
      unresolvedCount += 1;
    }
  }

  return { updates, gaps: [...gapsAcc.values()], adaptedCount, keptCount, unresolvedCount };
}

/* -------------------------------------------------------------------------- */
/* 5. Agrupar updates por workout destino → menos round-trips al aplicarlos  */
/* -------------------------------------------------------------------------- */

/**
 * Agrupa `updates` por `newWorkoutId` para que el caller pueda escribirlos con
 * un `UPDATE … WHERE id IN (…)` por grupo en vez de una fila a la vez — un
 * plan real reutiliza pocos workouts para muchas sesiones (p.ej. un único
 * rodaje Z1 sirve 35 asignaciones), así que esto suele colapsar cientos de
 * updates en una decena de llamadas. Pura; orden determinista (por
 * `newWorkoutId` ascendente) para que un test pueda comparar sin `sort`.
 */
export function groupLevelAdaptationUpdates(
  updates: readonly LevelAdaptationUpdate[],
): Array<{ newWorkoutId: number; assignmentIds: string[] }> {
  const byWorkout = new Map<number, string[]>();
  for (const u of updates) {
    const arr = byWorkout.get(u.newWorkoutId);
    if (arr) arr.push(u.assignmentId);
    else byWorkout.set(u.newWorkoutId, [u.assignmentId]);
  }
  return [...byWorkout.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([newWorkoutId, assignmentIds]) => ({ newWorkoutId, assignmentIds }));
}
