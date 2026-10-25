/**
 * resolve-catalog-workout.ts — Puente COORDENADA → ENTRENO REAL del catálogo.
 *
 * El motor de periodización produce, por sesión, una COORDENADA
 * (disciplina × zona × objetivo × nivel) vía session-objective.ts. Hasta ahora
 * esa coordenada era solo una ETIQUETA: no se enlazaba con un entreno real del
 * catálogo (`workout_blocks`/`workouts`), así que la foto no tenía contenido
 * entrenable y `tss_real`/`eco_real` no eran medibles (D4 del bucle de mejora
 * continua puntuaba etiquetas, no entrenos).
 *
 * Este módulo resuelve, EN MEMORIA (el índice del catálogo se carga una vez),
 * el mejor workout para una coordenada. Puro y determinista → testeable.
 *
 * GOTCHA de cobertura (verificado en BD 2026-07): el catálogo tiene bloques en
 * TODAS las zonas Z1-Z8, pero los objetivos de BASE (recuperacion/base_aerobica/
 * salida_larga/tecnica que produce session-objective para Z1/Z2) NO existen como
 * `objectives` — los bloques Z1/Z2 están tagueados con códigos de calidad. Por
 * eso el match es JERÁRQUICO: intenta objetivo exacto, y si no cae a
 * (disciplina, zona, nivel) — que basta para un entreno REAL de la intensidad
 * correcta. Nunca inventa: si no hay bloque para (disciplina, zona), devuelve null.
 *
 * FALLBACK DE NIVEL (J5, veredicto-juez): cuando la celda del NIVEL del atleta
 * no existe (o la exclusión semanal la agota), los antiguos tiers 3-4 no
 * filtraban por nivel y `pickRotating` servía el nivel QUE HUBIERA — medido:
 * 121 asignaciones ≥3 niveles por encima del atleta, un `6x8' PZ4 subiendo
 * puerto` de N10 a un N3 (ciclismo Z4/Z5 SOLO tienen celdas N10, verificado en
 * BD 2026-08-21). La regla del entrenador que lo sustituye:
 *   1. el nivel MÁS CERCANO POR DEBAJO, da igual la distancia (un entreno más
 *      suave nunca lesiona); solo sin ninguno por debajo, el más cercano por
 *      encima;
 *   2. hacia ARRIBA hay un tope (`DEFAULT_LEVEL_MAX_UP`, parámetro de
 *      doctrina): más allá el contenido SE SIRVE pero MARCADO `generated`
 *      (+ `levelExceededUp`), así sale por el mecanismo de contenido ADAPTADO
 *      que ya existe (nota `⚙ GENERADO:` + `generated_status:'pending'` → cola
 *      «Por validar» del coach) — NUNCA un N10 a un N3 en silencio como normal.
 *
 * PATH B (eje 2, on-demand): `resolveOrGenerateAsync` añade un HOOK opcional que,
 * ante un hueco de Z4+ (p.ej. nado de umbral, del que el catálogo tiene 0 bloques),
 * GENERA la coordenada en la zona CORRECTA en vez de degradar a la adyacente. El
 * hook se INYECTA (este módulo sigue PURO, sin LLM ni DB); sin él, el comportamiento
 * es idéntico al degradado de siempre. Ver `swim-generate-hook.ts`.
 *
 * EXCLUSIÓN SEMANAL (P0 "dos días el mismo entreno"): `resolveCatalogWorkout` /
 * `degradeToNeighbor` / `resolveOrGenerate` aceptan un `excludeWorkoutIds`
 * opcional al FINAL de su firma (backward-compatible: ausente ⇒ idéntico a
 * antes). El caller (`assign-catalog-workouts.ts`) lo rellena con los
 * `workoutId` YA entregados esa MISMA semana, para que `pickRotating` rote
 * hasta el primer candidato libre en vez de poder repetir el de otra celda —
 * el bug real era que, con `variationSeed` colisionando entre celdas (o con un
 * tier de un único candidato), una zona SIN catálogo que degrada a su vecina
 * podía resolver EXACTAMENTE el mismo workout que la celda real de esa
 * vecina. Si la exclusión agota TODOS los tiers (incluida la degradación),
 * `resolveOrGenerate` reintenta SIN exclusión (mejor repetir un entreno real
 * que dejar un hueco) y lo marca `repeated:true` para que el caller pueda
 * avisar al coach.
 */

import { zoneNumber as zoneCodeNumber } from "@/lib/zones";
import type { BaseFunction } from "./session-objective";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import type { ProgressionSemantics } from "./progression-semantics";
import type { SemillaDelPeldano } from "./progresion-por-orden";

export interface CatalogBlockRow {
  /** workouts.id (variación concreta, la que se asigna). */
  workoutId: number;
  disciplineId: number;
  zoneId: number;
  /** Código de zona "Z1".."Z8" (para adaptar desde la zona adyacente en huecos). */
  zoneCode: string;
  objectiveId: number;
  levelId: number;
  /** workout_blocks.estimated_tss (carga PLANEADA real, no estimada). */
  estimatedTss: number | null;
  /**
   * `workout_blocks.target_duration_seconds` — la dosis EN TIEMPO de la pieza
   * a su nivel (un bloque declara duración O metros, nunca las dos). Opcional:
   * este módulo no la usa; la consume el reparto del presupuesto de la semana
   * (`duracion-al-presupuesto.ts`) para saber cuánto ocupa cada sesión.
   * null/ausente = no se mide en tiempo (todo el nado, algunas series).
   */
  targetDurationS?: number | null;
  /**
   * `workouts.variation_index` — el PELDAÑO de este entreno dentro de la
   * escalera de su familia (1..10). OPCIONAL porque este módulo no lo necesita
   * para resolver una coordenada: lo consume la ESCALERA (el orden de sus
   * peldaños, progresion-por-orden.ts y siguiente-peldano.ts). Ausente ⇒ ese
   * entreno no puede participar en una escalera y
   * cae a la rotación de siempre.
   */
  variationIndex?: number | null;
  /**
   * `workout_blocks.family_id` — la ESCALERA a la que pertenece este peldaño.
   * VERIFICADO en BD (2026-07): `(family_id, level_id)` ↔ `workout_blocks` es
   * 1:1 (338 bloques con familia = 338 pares), así que "la familia a MI nivel"
   * identifica exactamente un bloque y sus ≤10 peldaños. Opcional por el mismo
   * motivo que `variationIndex`.
   */
  familyId?: string | null;
  /**
   * `workouts.hardness` ∈ [0,1] — lo que CUESTA este peldaño a volumen-en-zona
   * constante (medida de `lib/workouts/hardness.ts`). Este módulo no la usa
   * para resolver la coordenada; la consume el criterio único
   * (siguiente-peldano.ts) para recorrer sus escaleras de DENSIDAD.
   * null/ausente = no medible.
   */
  hardness?: number | null;
  /**
   * `workouts.zone_amount` — el VOLUMEN EN ZONA del peldaño, en `measureUnit`
   * (misma migración que `hardness`). Es el eje con el que sube la sesión de
   * una semana a la siguiente (`siguientePeldano`, siguiente-peldano.ts).
   * null/ausente = no medido: se avanza por su orden.
   */
  zoneAmount?: number | null;
  /** `workouts.measure_unit` («s» o «m»): la unidad de `zoneAmount`. */
  measureUnit?: string | null;
  /**
   * `workout_blocks.hardness_span` — recorrido de dureza del peldaño 1 al último
   * de ESTA escalera. Solo informativo: ningún selector lo usa desde el
   * 23-oct-2026.
   */
  hardnessSpan?: number | null;
  /**
   * `workout_blocks.progression_semantics` (jsonb) ya parseada — QUÉ ES esta
   * celda: una RAMPA hacia el continuo o una ROTACIÓN de formas a volumen fijo.
   * Este módulo no la usa; la consume `esCeldaDeRotacion` (siguiente-peldano.ts).
   * null/ausente = celda sin semántica: sube por volumen y densidad.
   */
  progressionSemantics?: ProgressionSemantics | null;
  /**
   * `workouts.block_id` — el NIVEL al que pertenece este peldaño. Este módulo
   * no lo usa; lo consume «Duplicar y progresar» para recorrer SUS peldaños de
   * ese nivel en su orden (`escaleraDelNivel`, progresion-por-orden.ts), también
   * en los bloques sin familia. Opcional: un índice sin él cae a familia × nivel.
   */
  blockId?: number | null;
  /**
   * `workouts.source` — de quién es el peldaño. Este módulo no lo usa; lo
   * consume la progresión, que solo avanza sola por lo que
   * `cuentaParaProgresar` (siguiente-peldano.ts) deja pasar.
   * Ausente o null = no consta quién lo escribió = de máquina.
   */
  source?: string | null;
  /** `athlete_levels.n` del bloque (1..10). Lo lee `cuentaParaProgresar`. */
  nivel?: number | null;
  /** `workouts.parent_workout_id`. Este módulo no lo usa (ver `semilla`). */
  parentWorkoutId?: number | null;
  /**
   * La semilla de OTRO nivel de la que deriva (la cadena de los diez niveles),
   * resuelta por `conSusSemillas` al cargar el índice. Este módulo no la usa;
   * con ella la progresión recorre en N1–N9 lo derivado de SU escalera.
   */
  semilla?: SemillaDelPeldano | null;
}

export interface ResolvedWorkout {
  block: CatalogBlockRow;
  /**
   * true = GENERADO (adaptado de una zona adyacente porque no había bloque
   * para la coordenada exacta). Es provisional hasta que el coach lo valide;
   * la foto lo marca ≈. false = entreno real del catálogo para la coordenada.
   */
  generated: boolean;
  /**
   * true = TODOS los candidatos de la coordenada exacta Y de su degradación a
   * zona vecina estaban en `excludeWorkoutIds` (ya usados esta semana), así
   * que `resolveOrGenerate` reintentó SIN exclusión y este `block` es un
   * REPITE forzado (mejor repetir un entreno real que dejar la sesión sin
   * resolver). Ausente/false en cualquier otro caso — en particular, siempre
   * que no se pase `excludeWorkoutIds`, para no cambiar el contrato de los
   * callers que no lo usan.
   */
  repeated?: boolean;
  /**
   * true = el nivel del `block` servido queda POR ENCIMA del nivel pedido en
   * más de `maxLevelUp` peldaños (J5): no había celda al nivel del atleta NI
   * ninguna por debajo NI dentro del tope hacia arriba. Cuando esto es true,
   * `generated` TAMBIÉN es true — es lo que mete la asignación en la cola
   * «Por validar» del coach por el camino ya existente. Ausente en el resto de
   * casos (incluido el fallback hacia ABAJO, que es asignación normal: la
   * brecha la agrega el caller vía `LevelGapCoord`/`brecha_nivel`). Existe
   * como campo propio para que el caller pueda redactar una nota honesta
   * («nivel N10 servido a un N3») en vez del genérico «adaptado de Zx para
   * Zx» — el nivel servido va en `block.levelId`.
   */
  levelExceededUp?: boolean;
}

/**
 * Procedencia fina de un workout resuelto por el resolve ASÍNCRONO. Telemetría
 * honesta para el coach y para decidir cómo materializar:
 *  - `catalog`   entreno REAL del catálogo para la coordenada exacta.
 *  - `adapted`   adaptado de la zona ADYACENTE (degradado) — provisional.
 *  - `generated` GENERADO on-demand para la zona CORRECTA — provisional.
 */
export type ResolveSource = "catalog" | "adapted" | "generated";

/**
 * Sesión GENERADA on-demand para una coordenada que el catálogo no cubre (p.ej.
 * nado Z4 de umbral, del que hay 0 bloques — ver docs/metodologias/
 * umbral-natacion-z4.md). NO está en el catálogo: NO tiene `workoutId`. Es
 * PROVISIONAL, pendiente de validación del coach antes de materializarse como un
 * `workouts` real. Lleva la zona CORRECTA pedida, nunca una degradada.
 */
export interface GeneratedSession {
  /** Estructura entrenable (lo que iría a `workouts.structure` al materializar). */
  structure: WorkoutStructure;
  /** Zona CORRECTA pedida (Z4…), NO la degradada. */
  zoneCode: string;
  /** Eco de la coordenada (para la cola de validación / materialización). */
  objectiveId: number | null;
  levelId: number | null;
  /**
   * Carga estimada best-effort; null si no se pudo estimar. Aguas abajo la carga
   * por sesión se pondera por la zona ENTREGADA (que aquí es la CORRECTA), así
   * que null es honesto: el número de carga no depende de un TSS inventado.
   */
  estimatedTss: number | null;
  /** Telemetría opcional del generador (rationale, avisos, volúmenes). */
  meta?: Record<string, unknown>;
}

/**
 * Coordenada del HUECO que se pasa al hook de generación. En espacio de IDs (lo
 * que el resolver ya conoce) + el código de zona. La traducción id→código
 * (disciplina/objetivo/nivel) y la llamada al generador REAL viven en el hook
 * (swim-generate-hook.ts), NO aquí: así este módulo sigue PURO (sin LLM ni DB).
 */
export interface GenerateOnMissCoord {
  disciplineId: number;
  zoneId: number;
  zoneCode: string;
  levelId: number | null;
  objectiveId: number | null;
  variationSeed: number;
  /**
   * LA FUNCIÓN DE LA BASE (Z1/Z2) del encargo — `null`/ausente en calidad.
   *
   * Va SEPARADA de `objectiveId` porque las cuatro funciones NO son objetivos:
   * no existen en la tabla `objectives` (los cinco objetivos son cabeceras
   * literales del Excel del entrenador y no se tocan). Antes de esto, un
   * encargo de Z1 llegaba aquí con `objectiveId: null` y el generador no tenía
   * forma de saber si le estaban pidiendo un regenerativo o una salida larga
   * — que es justo lo que él dice que son entrenos distintos.
   *
   * Quien la consume hoy: el tope de continuidad (`doctrina-z1.ts`), que
   * depende de la función y no de la zona sola.
   */
  baseFunction?: BaseFunction | null;
}

/**
 * Hook de generación on-demand: recibe la coordenada del hueco y devuelve una
 * sesión PROVISIONAL, o `null` para DECLINAR (→ el resolver degrada a la zona
 * adyacente, comportamiento actual). ASÍNCRONO (el generador llama al LLM).
 * Inyectado por dependencia: en producción envuelve a `generateSwimSession`; en
 * test es un mock sin LLM.
 */
export type GenerateOnMissHook = (coord: GenerateOnMissCoord) => Promise<GeneratedSession | null>;

/**
 * PARÁMETRO DE DOCTRINA — zona mínima para GENERAR en vez de degradar.
 * Valor inicial 4 (Z4+: umbral y arriba). **A CALIBRAR POR EL COACH**: por
 * debajo de Z4 el degradado a la zona vecina es contenido casi equivalente
 * (un Z1 servido para un Z2 apenas cambia el estímulo), así que gastar una
 * llamada de LLM ahí no compensa; de Z4 hacia arriba el vecino SÍ cambia el
 * estímulo (un Z3 servido para un Z4 no es umbral). No es una constante
 * elegida por nosotros: es el punto de corte que él debe mover si su lectura
 * del catálogo dice otra cosa.
 */
export const DEFAULT_GENERATE_MIN_ZONE = 4;

/**
 * PARÁMETRO DE DOCTRINA — peldaños de NIVEL por ENCIMA del atleta que el
 * fallback puede servir SIN marcar (J5). Valor inicial +1: un nivel por encima
 * entra dentro del ruido normal del catálogo (y de la propia estimación del
 * nivel del atleta — mismo criterio que `LEVEL_GAP_MIN` en plan-warnings.ts,
 * que solo avisa a partir de 2). **A CALIBRAR POR EL COACH**: más allá de este
 * tope el entreno NO se cuela como asignación normal — se sirve marcado
 * `generated` + `levelExceededUp` y entra en la cola «Por validar». Hacia
 * ABAJO no hay tope: un entreno más suave nunca lesiona (la brecha grande la
 * avisa `brecha_nivel`).
 *
 * ORDEN DE NIVELES — por qué basta comparar `levelId` a pelo: VERIFICADO en BD
 * (2026-08-21) `athlete_levels` es id==n (identity sembrada 1..10), así que
 * orden y distancia en ids SON orden y distancia en niveles N; y el fixture de
 * assign-catalog-workouts.test.ts usa id=100+n, también monótono con paso 1.
 * Si esa tabla se re-sembrara con ids NO consecutivos, la preferencia «por
 * debajo primero» seguiría siendo correcta (cualquier mapeo monótono la
 * conserva) pero este tope dejaría de medir peldaños exactos: entonces habría
 * que pasar el mapa id→n (como hace clone-level-adaptation.ts).
 */
export const DEFAULT_LEVEL_MAX_UP = 1;

/** Opciones del resolve asíncrono. Sin `generateOnMiss` ⇒ idéntico al degradado. */
export interface ResolveOnMissOptions {
  /** Hook de generación (EL "flag"): ausente ⇒ degrada como siempre (default OFF). */
  generateOnMiss?: GenerateOnMissHook;
  /**
   * Zona mínima (número) para intentar GENERAR en vez de degradar. Default 4:
   * solo Z4+ (umbral y arriba) se generan on-demand; Z1-Z3 siguen degradando.
   * PARÁMETRO DE DOCTRINA — el valor vive en `path-b-config.ts`, a calibrar por
   * el coach; aquí solo queda el default histórico para no cambiar el contrato.
   */
  minZone?: number;
  /**
   * EXCLUSIÓN SEMANAL (P0 "dos días el mismo entreno"): se pasa TAL CUAL a
   * `resolveOrGenerate`. Ausente ⇒ comportamiento de siempre. Existe aquí
   * porque el pipeline vivo (assign-catalog-workouts) la usa SIEMPRE y
   * cablear el PATH B sin ella habría sido una REGRESIÓN silenciosa: dos
   * celdas distintas podrían volver a resolver el mismo workout.
   */
  excludeWorkoutIds?: ReadonlySet<number>;
  /**
   * F1 · LESIÓN (`tope_zona`): mismo contrato que en `resolveOrGenerate`.
   * Además veta la GENERACIÓN: si la zona pedida excede el tope, NO se genera
   * en ella (sería colar por la puerta de atrás la zona que la ficha prohíbe);
   * se cae al degradado, que ya respeta el tope.
   */
  maxZoneNumber?: number;
  /**
   * J5 · Tope de NIVEL hacia arriba del fallback (ver `DEFAULT_LEVEL_MAX_UP`,
   * que es el default). Mismo contrato que en `resolveOrGenerate`: por encima
   * el contenido sale marcado provisional, nunca como asignación normal.
   */
  maxLevelUp?: number;
  /**
   * La FUNCIÓN de la base (Z1/Z2) del encargo, que se pasa TAL CUAL al hook de
   * generación (`GenerateOnMissCoord.baseFunction`). Ausente ⇒ el hook la
   * recibe ausente: comportamiento idéntico al de siempre.
   */
  baseFunction?: BaseFunction | null;
}

/**
 * ¿Tiene el catálogo ALGÚN bloque para esta (disciplina, zona)? Es la
 * condición EXACTA del "hueco de coordenada" que dispara el PATH B: cuando es
 * false, `resolveCatalogWorkout` devuelve null hagas lo que hagas con nivel y
 * objetivo, y degradar a la zona vecina es la única salida que había.
 * Exportada para que el caller pueda contar huecos sin repetir el filtro.
 */
export function hasCatalogForCoord(
  index: CatalogBlockRow[],
  disciplineId: number,
  zoneId: number,
): boolean {
  return index.some((r) => r.disciplineId === disciplineId && r.zoneId === zoneId);
}

/**
 * Resultado del resolve ASÍNCRONO: superset de `ResolvedWorkout` con procedencia
 * fina. Para 'catalog'/'adapted' trae el `block` del catálogo (con workoutId);
 * para 'generated' trae `generatedSession` y `block` = null (no hay workoutId).
 * `generated` se mantiene por compatibilidad: true para 'adapted' Y 'generated'
 * (ambos provisionales), false solo para 'catalog'.
 */
export interface ResolvedWorkoutAsync {
  block: CatalogBlockRow | null;
  generated: boolean;
  source: ResolveSource;
  generatedSession?: GeneratedSession;
  /**
   * Mismo significado que en `ResolvedWorkout.repeated`: la exclusión semanal
   * agotó todos los tiers y se reintentó sin ella. Viaja hasta aquí porque el
   * caller vivo (assign-catalog-workouts) lo cuenta para el aviso
   * "entreno repetido"; sin este campo, cablear el PATH B habría apagado ese
   * aviso en silencio.
   */
  repeated?: boolean;
  /** Mismo significado que en `ResolvedWorkout.levelExceededUp` (J5). */
  levelExceededUp?: boolean;
}

/**
 * Elige un workout de la lista por `variationSeed` (rotación determinista):
 * ordena por workoutId y toma el índice `seed % n`. Con seed variando por
 * semana/sesión, la MISMA coordenada NO clona el mismo entreno (P1 it05:
 * "bloques clavados", el mismo rodaje ×36). null si la lista está vacía.
 *
 * `excludeWorkoutIds` (P0 "dos días el mismo entreno"): si el candidato en
 * `seed % n` ya está excluido (usado esta semana por otra celda), ROTA hacia
 * delante hasta el primero libre — sigue siendo determinista (mismo seed +
 * mismo conjunto excluido ⇒ mismo resultado) y sigue empezando en el mismo
 * punto que sin exclusión, así que no introduce sesgo nuevo. null si TODOS los
 * candidatos de esta lista están excluidos (el caller decide: siguiente tier,
 * degradar, o repetir).
 */
function pickRotating(
  rows: CatalogBlockRow[],
  variationSeed: number,
  excludeWorkoutIds?: ReadonlySet<number>,
): CatalogBlockRow | null {
  if (rows.length === 0) return null;
  const sorted = [...rows].sort((a, b) => a.workoutId - b.workoutId);
  const idx = ((Math.trunc(variationSeed) % sorted.length) + sorted.length) % sorted.length;
  if (!excludeWorkoutIds || excludeWorkoutIds.size === 0) return sorted[idx]!;
  for (let k = 0; k < sorted.length; k++) {
    const candidate = sorted[(idx + k) % sorted.length]!;
    if (!excludeWorkoutIds.has(candidate.workoutId)) return candidate;
  }
  return null; // todos los candidatos de este tier están excluidos
}

/**
 * Resultado interno del selector con PREFERENCIA DE NIVEL: el bloque elegido y
 * si su nivel quedó por encima del tope hacia arriba (J5). El flag NO sale por
 * la API pública de `resolveCatalogWorkout` (que conserva su contrato
 * `CatalogBlockRow | null`); lo consume `resolveOrGenerate`, que es quien
 * traduce «excedido» a `generated:true` + `levelExceededUp`.
 */
interface LevelAwarePick {
  block: CatalogBlockRow;
  levelExceededUp: boolean;
}

/**
 * El selector REAL (J5). Prioridad:
 *   1. (disciplina, zona, nivel, objetivo)  — match exacto
 *   2. (disciplina, zona, nivel)            — misma intensidad y nivel
 *   3. la celda del nivel del atleta NO existe (o la exclusión semanal la
 *      agotó): niveles POR DEBAJO del pedido, del más cercano al más lejano
 *      (sin tope: más suave no lesiona), y luego por ENCIMA dentro de
 *      `maxLevelUp`, del más cercano al más lejano. Dentro de cada nivel
 *      candidato, primero el objetivo pedido y luego cualquiera.
 *   4. solo quedan niveles por encima del tope → se elige el MÁS CERCANO
 *      (el menos malo) pero `levelExceededUp:true`: el caller lo saca por el
 *      mecanismo de contenido adaptado, nunca como asignación normal.
 * Antes los tiers 3-4 eran (objetivo) y (todo) SIN filtro de nivel — así un
 * `ciclismo Z4`, que solo tiene celdas N10, servía la sesión de umbral de un
 * N10 a un principiante N3 como si nada (121 asignaciones medidas por el juez).
 *
 * `levelId == null` (caller sin nivel): no hay cercanía que aplicar — se
 * conserva el comportamiento de siempre (objetivo, luego todo), sin marcar.
 *
 * Dentro de cada tier ROTA por `variationSeed` (`pickRotating`): la variedad
 * entre semanas se conserva, solo que ahora rota DENTRO del nivel correcto en
 * vez de pasearse por los 10 niveles. Determinista para un seed dado.
 */
function resolveWithLevelPreference(
  index: CatalogBlockRow[],
  disciplineId: number,
  zoneId: number,
  levelId: number | null,
  objectiveId: number | null,
  variationSeed: number,
  excludeWorkoutIds?: ReadonlySet<number>,
  maxLevelUp?: number,
): LevelAwarePick | null {
  const inDiscZone = index.filter((r) => r.disciplineId === disciplineId && r.zoneId === zoneId);
  if (inDiscZone.length === 0) return null;
  // Doctrina defensiva: un tope ilegible cae al default; uno negativo se lee
  // como 0 (nada por encima sin marcar) — nunca un NaN que apague el tope.
  const cap =
    maxLevelUp != null && Number.isFinite(maxLevelUp)
      ? Math.max(0, maxLevelUp)
      : DEFAULT_LEVEL_MAX_UP;

  /** (objetivo pedido, luego cualquiera) dentro de un subconjunto de bloques. */
  const pickWithin = (rows: CatalogBlockRow[]): CatalogBlockRow | null => {
    const tiers: CatalogBlockRow[][] = [
      objectiveId != null ? rows.filter((r) => r.objectiveId === objectiveId) : [],
      rows,
    ];
    for (const tier of tiers) {
      const picked = pickRotating(tier, variationSeed, excludeWorkoutIds);
      if (picked) return picked;
    }
    return null;
  };

  if (levelId == null) {
    const picked = pickWithin(inDiscZone);
    return picked ? { block: picked, levelExceededUp: false } : null;
  }

  // 1-2. La celda EXACTA del nivel del atleta — idéntico a siempre.
  const exact = pickWithin(inDiscZone.filter((r) => r.levelId === levelId));
  if (exact) return { block: exact, levelExceededUp: false };

  // 3-4. FALLBACK DE NIVEL (la regla del entrenador). La iteración por niveles
  // presentes es EXHAUSTIVA sobre (disciplina, zona): `level_id` es NOT NULL
  // en `workout_blocks`, así que ningún bloque queda fuera de estos dos tramos.
  const otherLevels = [...new Set(inDiscZone.map((r) => r.levelId))].filter((l) => l !== levelId);
  const below = otherLevels.filter((l) => l < levelId).sort((a, b) => b - a);
  const aboveNear = otherLevels
    .filter((l) => l > levelId && l - levelId <= cap)
    .sort((a, b) => a - b);
  const aboveFar = otherLevels.filter((l) => l - levelId > cap).sort((a, b) => a - b);

  for (const l of [...below, ...aboveNear]) {
    const picked = pickWithin(inDiscZone.filter((r) => r.levelId === l));
    if (picked) return { block: picked, levelExceededUp: false };
  }
  for (const l of aboveFar) {
    const picked = pickWithin(inDiscZone.filter((r) => r.levelId === l));
    if (picked) return { block: picked, levelExceededUp: true };
  }
  return null;
}

/**
 * Resuelve un workout del catálogo para una coordenada, con VARIEDAD y con la
 * regla de NIVEL del entrenador (J5) — la prioridad completa está en el
 * docblock de `resolveWithLevelPreference`, de la que esta función es la cara
 * pública: devuelve solo el bloque (contrato de siempre) y deja el dato de
 * «nivel por encima del tope» para `resolveOrGenerate`, que es quien marca.
 * Determinista para un seed dado. null si no hay bloque para (disciplina,
 * zona) — el motor no inventa contenido.
 *
 * `excludeWorkoutIds` (opcional, P0 "dos días el mismo entreno"): se pasa TAL
 * CUAL a `pickRotating` en cada tier. Si la exclusión vacía un tier entero,
 * cae al siguiente — nunca al revés, así que solo puede ESTRECHAR el
 * resultado, jamás inventar un candidato nuevo. Con la regla de nivel esto
 * ganó una propiedad nueva: una celda de un solo entreno ya usado esta semana
 * (natación Z2, un workout por nivel) cae al nivel VECINO POR DEBAJO en vez de
 * pasearse por los 10 niveles — el `natacion Z2 N10 a un N4` del juez salía
 * exactamente de ahí.
 *
 * `maxLevelUp` (opcional, J5): tope de niveles hacia arriba sin marcar.
 * Default `DEFAULT_LEVEL_MAX_UP` (+1), a calibrar por el coach.
 */
export function resolveCatalogWorkout(
  index: CatalogBlockRow[],
  disciplineId: number,
  zoneId: number,
  levelId: number | null,
  objectiveId: number | null,
  variationSeed = 0,
  excludeWorkoutIds?: ReadonlySet<number>,
  maxLevelUp?: number,
): CatalogBlockRow | null {
  return (
    resolveWithLevelPreference(
      index,
      disciplineId,
      zoneId,
      levelId,
      objectiveId,
      variationSeed,
      excludeWorkoutIds,
      maxLevelUp,
    )?.block ?? null
  );
}

/**
 * Nº de zona de un código: `"Z3"` → 3, y de un RANGO su extremo alto
 * (`"Z3-Z5"` → 5). `NaN` si el código no lleva ningún dígito. Exportada: la
 * consume `assign-catalog-workouts.ts` para saber si la zona PEDIDA de una
 * sesión excede el `tope_zona` de la ficha del atleta (F1 · lesión) antes de
 * llamar a `resolveOrGenerate` con `maxZoneNumber`.
 *
 * LEE POR `@/lib/zones` (FUENTE ÚNICA). Era el ÚLTIMO `replace(/\D/g, "")` del
 * dominio, y arrastraba DOS defectos:
 *   - un rango `"Z3-Z5"` salía **35** (dígitos concatenados), así que
 *     `35 > maxZoneNumber` era siempre cierto: cualquier rango se tomaba por
 *     encima del tope de la lesión, y en `degradeToNeighbor` ninguna zona
 *     vecina en rango pasaba nunca el filtro;
 *   - un código sin dígitos daba **0**, no `NaN` como decía este comentario
 *     (`Number("")` es 0). Con 0, el filtro `zoneNum(zc) <= maxZoneNumber` de
 *     `degradeToNeighbor` dejaba pasar esa zona bajo CUALQUIER tope — el cap
 *     por lesión se saltaba en silencio, que es exactamente el modo de fallo
 *     que este barrido persigue. Con `NaN` la comparación es false y la zona
 *     ilegible queda FUERA: ante la duda, no se sirve.
 */
export function zoneNum(zoneCode: string): number {
  return zoneCodeNumber(zoneCode) ?? NaN;
}

/**
 * Degrada a la ZONA ADYACENTE de la misma disciplina (la más cercana por
 * distancia de zona) cuando no hay bloque para la coordenada exacta. Lógica de
 * huecos determinista COMPARTIDA por resolveOrGenerate (síncrono) y
 * resolveOrGenerateAsync (cuando NO genera). Devuelve el bloque adaptado o null
 * si la disciplina no tiene NINGÚN workout.
 *
 * DESEMPATE CONSERVADOR (decisión it11, P1): cuando dos zonas están a la misma
 * distancia de la prescrita (p.ej. Z3 y Z5 para un Z4 sin contenido), gana la
 * MÁS FÁCIL (número menor). Es intencional: un stand-in GENERADO no vetado debe
 * errar hacia MENOS intensidad (menos riesgo de lesión con una sesión dura sin
 * revisar), va marcado provisional, y el coach lo reemplaza por contenido real
 * desde el copiloto de biblioteca. La honestidad la da assign-catalog-workouts:
 * el planned_tss se pondera por la zona ENTREGADA (Z3), no la prescrita (Z4),
 * así el número de carga no miente. No es "hacia arriba" a propósito.
 */
function degradeToNeighbor(
  index: CatalogBlockRow[],
  disciplineId: number,
  zoneCode: string,
  levelId: number | null,
  objectiveId: number | null,
  variationSeed: number,
  excludeWorkoutIds?: ReadonlySet<number>,
  /**
   * F1 · LESIÓN (`tope_zona`, ver injuries.ts): ninguna zona vecina por
   * ENCIMA de este número puede entrar en la degradación — "nada por
   * encima de Z2" significa que ni el match exacto NI su vecina pueden ser
   * Z3+. `undefined` = sin tope, el comportamiento de siempre. Con esto la
   * zona MÁS ALTA que queda por debajo del tope es la más cercana al target
   * original, así que el criterio de desempate (más cercana, luego más
   * fácil) sigue siendo el mismo, solo que dentro del subconjunto permitido.
   */
  maxZoneNumber?: number,
  /** J5: tope de nivel hacia arriba — viaja a cada zona vecina candidata. */
  maxLevelUp?: number,
): LevelAwarePick | null {
  const target = zoneNum(zoneCode);
  const inDisc = index.filter((r) => r.disciplineId === disciplineId);
  if (inDisc.length === 0) return null;
  const zonesByDistance = [...new Set(inDisc.map((r) => r.zoneCode))]
    .filter((zc) => zc !== zoneCode)
    .filter((zc) => maxZoneNumber == null || zoneNum(zc) <= maxZoneNumber)
    .sort((a, b) => Math.abs(zoneNum(a) - target) - Math.abs(zoneNum(b) - target) || zoneNum(a) - zoneNum(b));
  for (const zc of zonesByDistance) {
    const zId = inDisc.find((r) => r.zoneCode === zc)?.zoneId;
    if (zId == null) continue;
    // La exclusión VIAJA a cada zona vecina candidata (P0 "dos días el mismo
    // entreno"): sin esto, una celda sin catálogo que degrada a la vecina de
    // otra celda real podía resolver EXACTAMENTE su mismo workout. Si esta
    // zona queda agotada por la exclusión, se prueba la SIGUIENTE más cercana
    // — nunca se inventa contenido nuevo, solo se cambia el orden de intento.
    // Y la regla de NIVEL (J5) también viaja: dentro de la zona vecina se
    // prefiere el nivel por debajo, y un nivel por encima del tope sigue
    // saliendo con `levelExceededUp` (el resultado ya va marcado `generated`
    // por ser adaptación de zona, pero el dato de nivel no se pierde).
    const adapted = resolveWithLevelPreference(index, disciplineId, zId, levelId, objectiveId, variationSeed, excludeWorkoutIds, maxLevelUp);
    if (adapted) return adapted;
  }
  return null;
}

/**
 * Resuelve la coordenada con un entreno REAL del catálogo; si NO existe para esa
 * (disciplina, zona), GENERA uno adaptando el de la ZONA ADYACENTE de la misma
 * disciplina (la más cercana por distancia de zona: Z3 → Z4, Z2, Z5, Z1…). Es
 * el generador de huecos determinista de la Capa 3 (docs/specs/planificacion-
 * 3-capas): la biblioteca no tiene bici Z3 ni natación Z4, así que el plan queda
 * COMPLETO adaptando el vecino más próximo, marcado `generated` (provisional
 * hasta que el coach lo valide). NUNCA inventa de cero — parte de contenido real.
 *
 * SÍNCRONO y determinista: es el contrato que usan la batería y el pipeline
 * (assign-catalog-workouts). NO cambiar su firma (es decir: no volverla async
 * ni cambiar su tipo de retorno — para GENERAR on-demand en el hueco usa la
 * variante asíncrona resolveOrGenerateAsync). El único parámetro que se le ha
 * añadido, `excludeWorkoutIds`, es OPCIONAL y va al final: los callers que no
 * lo pasan (la batería, scripts/eval) obtienen exactamente el mismo
 * comportamiento de siempre.
 *
 * Devuelve null solo si la disciplina no tiene NINGÚN workout (ni siquiera
 * reintentando sin exclusión — ver el párrafo de `excludeWorkoutIds` abajo).
 *
 * `excludeWorkoutIds` (P0 "dos días el mismo entreno", ver la cabecera del
 * módulo): workouts YA entregados esta MISMA semana por OTRA celda. Se prueba
 * primero el exacto y la degradación EXCLUYÉNDOLOS; si eso agota todos los
 * tiers (incluidas todas las zonas vecinas), se reintenta SIN exclusión — es
 * mejor repetir un entreno real que dejar la sesión sin resolver — y el
 * resultado se marca `repeated:true` para que el caller pueda avisar al coach
 * (ver `noLadderBlockWarning`, plan-warnings.ts).
 *
 * `maxZoneNumber` (F1 · LESIÓN, `tope_zona` de la ficha del atleta — ver
 * injuries.ts §6 `EngineConstraints.zoneCapByDiscipline`): tope DURO en el eje
 * de zona. `undefined` ⇒ comportamiento idéntico a siempre (compatibilidad
 * total con los callers que no lo pasan). Cuando la zona PEDIDA (`zoneCode`)
 * excede el tope, el match EXACTO ni se intenta (serviría la zona prohibida) y
 * el resolver va derecho a la degradación — que a su vez descarta cualquier
 * zona vecina por encima del tope — así que el resultado es SIEMPRE la zona
 * más alta disponible que respeta el tope, nunca la pedida. Si ni así hay
 * contenido (ni al tope ni por debajo), devuelve `null`: un hueco, no un
 * entreno que se pasa de zona — el caller debe dejarlo sin asignar y avisar,
 * nunca inventar contenido por encima del tope.
 *
 * `maxLevelUp` (J5 · tope de NIVEL hacia arriba, default
 * `DEFAULT_LEVEL_MAX_UP`): cuando el fallback de nivel solo encuentra celdas
 * por ENCIMA del tope (ciclismo Z4: solo N10), el bloque SÍ se sirve — la
 * zona/intensidad correcta sigue mandando sobre degradar de zona — pero
 * `generated:true` + `levelExceededUp:true`: sale por el mecanismo de
 * contenido adaptado ya existente (nota `⚙ GENERADO:` +
 * `generated_status:'pending'` en assign-catalog-workouts) y entra en la cola
 * «Por validar» del coach. El fallback hacia ABAJO (o dentro del tope) sigue
 * siendo asignación normal (`generated:false`), con su brecha agregada por el
 * caller en `brecha_nivel` como hasta ahora.
 */
export function resolveOrGenerate(
  index: CatalogBlockRow[],
  disciplineId: number,
  zoneId: number,
  zoneCode: string,
  levelId: number | null,
  objectiveId: number | null,
  variationSeed = 0,
  excludeWorkoutIds?: ReadonlySet<number>,
  maxZoneNumber?: number,
  maxLevelUp?: number,
): ResolvedWorkout | null {
  const exceedsCap = maxZoneNumber != null && zoneNum(zoneCode) > maxZoneNumber;
  const exact = exceedsCap
    ? null
    : resolveWithLevelPreference(index, disciplineId, zoneId, levelId, objectiveId, variationSeed, excludeWorkoutIds, maxLevelUp);
  if (exact && !exact.levelExceededUp) return { block: exact.block, generated: false };
  // Nivel por ENCIMA del tope (J5): zona correcta, contenido real, pero JAMÁS
  // como asignación normal — marcado provisional rumbo a la cola «Por validar».
  if (exact) return { block: exact.block, generated: true, levelExceededUp: true };
  const adapted = degradeToNeighbor(
    index,
    disciplineId,
    zoneCode,
    levelId,
    objectiveId,
    variationSeed,
    excludeWorkoutIds,
    maxZoneNumber,
    maxLevelUp,
  );
  if (adapted) {
    return adapted.levelExceededUp
      ? { block: adapted.block, generated: true, levelExceededUp: true }
      : { block: adapted.block, generated: true };
  }
  if (!excludeWorkoutIds || excludeWorkoutIds.size === 0) return null;

  // TODOS los tiers (exacto + toda zona vecina) se agotaron tras excluir lo ya
  // usado esta semana: reintenta SIN exclusión (comportamiento de siempre) y
  // marca `repeated` — mejor repetir un entreno real que dejar un hueco. El
  // tope de zona sigue vigente en el reintento: repetir NUNCA puede colar una
  // zona prohibida por la ficha del atleta. Y el tope de NIVEL también:
  // repetir jamás convierte un nivel excedido en asignación normal.
  const exactRepeat = exceedsCap
    ? null
    : resolveWithLevelPreference(index, disciplineId, zoneId, levelId, objectiveId, variationSeed, undefined, maxLevelUp);
  if (exactRepeat && !exactRepeat.levelExceededUp)
    return { block: exactRepeat.block, generated: false, repeated: true };
  if (exactRepeat)
    return { block: exactRepeat.block, generated: true, repeated: true, levelExceededUp: true };
  const adaptedRepeat = degradeToNeighbor(
    index,
    disciplineId,
    zoneCode,
    levelId,
    objectiveId,
    variationSeed,
    undefined,
    maxZoneNumber,
    maxLevelUp,
  );
  if (!adaptedRepeat) return null;
  return adaptedRepeat.levelExceededUp
    ? { block: adaptedRepeat.block, generated: true, repeated: true, levelExceededUp: true }
    : { block: adaptedRepeat.block, generated: true, repeated: true };
}

/**
 * Variante ASÍNCRONA de resolveOrGenerate con HOOK de GENERACIÓN on-demand
 * (PATH B, eje 2). Prioridad:
 *   1. Match EXACTO del catálogo (síncrono)              → source:'catalog'.
 *   2. HUECO de coordenada Z4+ y hook activo → GENERA    → source:'generated'
 *      (zona CORRECTA, provisional; NO degrada).
 *   3. Resto de huecos (hook ausente, zona < minZone, o hook DECLINA con null)
 *      → DEGRADA a la zona adyacente                     → source:'adapted'.
 *
 * ── EL INTERRUPTOR, Y POR QUÉ "APAGADO" ES BIT A BIT LO DE HOY ──────────────
 * Sin `opts.generateOnMiss` esta función NO tiene lógica propia: DELEGA entera
 * en `resolveOrGenerate` y solo etiqueta la procedencia. No es una promesa de
 * equivalencia que haya que verificar con tests: es la MISMA llamada. Por eso
 * el caller vivo (assign-catalog-workouts) puede pasar por aquí siempre y el
 * plan que sale con el interruptor apagado es, literalmente, el de siempre.
 *
 * DISEÑO (por qué async y separada):
 * - Generar es ASÍNCRONO (LLM) y la batería/pipeline dependen del contrato
 *   SÍNCRONO de resolveOrGenerate; por eso esto es una función SEPARADA que NO
 *   toca aquella.
 * - El generador se INYECTA (`opts.generateOnMiss`). Este módulo sigue PURO: no
 *   importa LLM ni Supabase. El hook (generate-on-miss-hook.ts) traduce
 *   id→código y llama al generador real; en test es un mock sin LLM.
 * - MATERIALIZACIÓN: convertir la `GeneratedSession` en algo que el coach pueda
 *   ver y validar toca BD y queda FUERA de esta función. Lo hace
 *   `assign-catalog-workouts.ts` escribiendo la sesión en la propia asignación
 *   (`workout_id: null` + nota `⚙ GENERADO: sesión nueva…` +
 *   `generated_status:'pending'`), NUNCA en el catálogo compartido — ver el §
 *   "PATH B" de la cabecera de aquel módulo.
 *
 * EL HUECO QUE DISPARA LA GENERACIÓN es el de COORDENADA
 * (`hasCatalogForCoord` false: la disciplina no tiene NADA en esa zona), no el
 * de "esta semana ya usé todos los candidatos": una colisión de exclusión
 * semanal se resuelve rotando o degradando, y llamar al LLM por ella sería
 * quemar dinero por un problema que el catálogo sí sabe resolver.
 */
export async function resolveOrGenerateAsync(
  index: CatalogBlockRow[],
  disciplineId: number,
  zoneId: number,
  zoneCode: string,
  levelId: number | null,
  objectiveId: number | null,
  variationSeed = 0,
  opts: ResolveOnMissOptions = {},
): Promise<ResolvedWorkoutAsync | null> {
  const { generateOnMiss, excludeWorkoutIds, maxZoneNumber, maxLevelUp, baseFunction } = opts;

  /** El camino de SIEMPRE, etiquetado. Idéntico byte a byte a `resolveOrGenerate`. */
  const syncPath = (): ResolvedWorkoutAsync | null => {
    const r = resolveOrGenerate(
      index,
      disciplineId,
      zoneId,
      zoneCode,
      levelId,
      objectiveId,
      variationSeed,
      excludeWorkoutIds,
      maxZoneNumber,
      maxLevelUp,
    );
    if (!r) return null;
    const out: ResolvedWorkoutAsync = {
      block: r.block,
      generated: r.generated,
      source: r.generated ? "adapted" : "catalog",
    };
    if (r.repeated) out.repeated = true;
    if (r.levelExceededUp) out.levelExceededUp = true;
    return out;
  };

  // INTERRUPTOR APAGADO (default): cero llamadas al LLM, cero cambio de plan.
  if (!generateOnMiss) return syncPath();

  const exceedsCap = maxZoneNumber != null && zoneNum(zoneCode) > maxZoneNumber;
  const exact = exceedsCap
    ? null
    : resolveWithLevelPreference(index, disciplineId, zoneId, levelId, objectiveId, variationSeed, excludeWorkoutIds, maxLevelUp);
  // Un nivel por ENCIMA del tope (J5) NO es un match de catálogo limpio: se
  // deja caer a syncPath, que lo devuelve marcado (source 'adapted'). La
  // generación on-demand no entra aquí — su disparador sigue siendo el hueco
  // de COORDENADA (hasCatalogForCoord false), y esta (disciplina, zona) SÍ
  // tiene catálogo, solo que del nivel equivocado.
  if (exact && !exact.levelExceededUp)
    return { block: exact.block, generated: false, source: "catalog" };

  // HUECO. Intenta GENERAR (solo hueco de coordenada, Z>=minZone, y nunca por
  // encima del tope de zona de la ficha) ANTES de degradar.
  const minZone = opts.minZone ?? DEFAULT_GENERATE_MIN_ZONE;
  const zn = zoneNum(zoneCode);
  if (
    !exceedsCap &&
    Number.isFinite(zn) &&
    zn >= minZone &&
    !hasCatalogForCoord(index, disciplineId, zoneId)
  ) {
    const session = await generateOnMiss({
      disciplineId,
      zoneId,
      zoneCode,
      levelId,
      objectiveId,
      variationSeed,
      // La FUNCIÓN del encargo llega entera al generador. Antes se quedaba en
      // el camino: `objectiveId` es null para toda la base (esos códigos no
      // existen en `objectives`), así que el hueco de Z1 llegaba sin decir si
      // era un regenerativo o una salida larga.
      ...(baseFunction != null ? { baseFunction } : {}),
    });
    // El hook DECLINA con null (disciplina sin generador, falló el LLM, sesión
    // vacía…): caemos al degradado — comportamiento seguro y actual.
    if (session) return { block: null, generated: true, source: "generated", generatedSession: session };
  }

  return syncPath();
}
