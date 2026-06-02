/**
 * Motor de SUGERENCIAS DE ENTRENAMIENTO basadas en fundamentos científicos.
 *
 * Funciones PURAS (sin DB, sin red, sin "server-only"): reciben un resumen del
 * microciclo (distribución de zonas, volúmenes semanales adyacentes, fase,
 * tipo de evento, semanas al evento) y devuelven una lista de
 * `CoachingSuggestion`. Cada regla codifica un UMBRAL tomado de la literatura,
 * documentado en comentario con su cita; el matiz/redacción puede enriquecerse
 * aparte con un LLM (server action propia), pero la DECISIÓN medible vive aquí.
 *
 * Fase E7. Reutilizable por la query server-only (`analysis-queries.ts`), por
 * tests (`principles.test.ts`) y, si se quisiera, por la UI.
 *
 * Las cuatro reglas:
 *   1. Polarización 80/20         (Seiler & Kjerland 2006; Seiler 2010)
 *   2. Sobrecarga progresiva 10%  (Bompa & Haff, "Periodization"; ACSM)
 *   3. Especificidad / SAID       (principio SAID; Bompa & Haff)
 *   4. Recuperación / descarga    (Bompa & Haff; ACSM)
 */

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                             */
/* -------------------------------------------------------------------------- */

export type SuggestionSeverity = "info" | "warn" | "alert";

export type CoachingPrinciple =
  | "polarization"
  | "progressive_overload"
  | "specificity"
  | "recovery";

export interface CoachingSuggestion {
  /** Id estable y único dentro del análisis (para keys de React y dedupe). */
  id: string;
  principle: CoachingPrinciple;
  severity: SuggestionSeverity;
  /** Titular corto y accionable. */
  title: string;
  /** Explicación + qué hacer al respecto. */
  detail: string;
  /** Cita científica de la regla (mostrada en pequeño en la UI). */
  source: string;
}

/** Tipo de evento objetivo de la periodización (alineado con `EventTypeCode`). */
export type EventType = "sprint" | "olimpico" | "medio" | "iron" | "otro" | null;

/**
 * Tiempo (en segundos) acumulado por banda de zona dentro del microciclo.
 * Las bandas siguen la convención del proyecto (Z1-Z8, umbral ≈ frontera Z4):
 *   - low   = Z1-Z2  (recuperación + aeróbico base)
 *   - mid   = Z3     (tempo)
 *   - high  = Z4+    (umbral y por encima)
 *
 * `unknown` recoge el tiempo de asignaciones sin zona identificable; no se
 * usa para juzgar polarización (se excluye del denominador) pero permite avisar
 * de baja cobertura de datos.
 */
export interface ZoneTimeBands {
  low_s: number;
  mid_s: number;
  high_s: number;
  unknown_s: number;
}

/** Carga semanal de un microciclo (para el delta de sobrecarga). */
export interface WeeklyLoad {
  /** Lunes ISO del microciclo (YYYY-MM-DD), solo informativo. */
  week_start: string;
  /** Volumen total en metros (suma de las asignaciones con volumen). */
  total_volume_m: number;
  /** Duración total en segundos (suma de las asignaciones con duración). */
  total_duration_s: number;
  /** Nº de sesiones planificadas esa semana. */
  sessions: number;
}

/**
 * Entrada del análisis de UN microciclo, con su contexto adyacente.
 */
export interface MicrocycleAnalysisInput {
  /** Id del microciclo analizado (para componer ids de sugerencia). */
  microcycleId: string;
  /** Tiempo por banda de zona del microciclo analizado. */
  zoneBands: ZoneTimeBands;
  /** Carga del microciclo analizado. */
  currentLoad: WeeklyLoad;
  /**
   * Carga de la semana ANTERIOR (si existe) — base para la regla del 10%.
   * `null` si es la primera semana del plan.
   */
  previousLoad: WeeklyLoad | null;
  /**
   * Cargas de las últimas N semanas hasta (e incluyendo) la actual, ordenadas
   * de más antigua a más reciente. Se usa para detectar ausencia de descarga.
   * Incluye al menos `currentLoad` como último elemento.
   */
  recentLoads: WeeklyLoad[];
  /**
   * Código de fase del mesociclo (`base|especifico|pico|descarga|transicion`).
   * Las fases `descarga`/`transicion` se consideran de recuperación.
   */
  phaseCode: string | null;
  /** Tipo de evento objetivo de la periodización. */
  eventType: EventType;
  /**
   * Semanas hasta el evento objetivo (>= 0). `null` si no hay fecha de evento.
   * Se usa para la especificidad: cerca del evento conviene más Z4+/específico.
   */
  weeksToEvent: number | null;
}

/* -------------------------------------------------------------------------- */
/* Umbrales documentados (constantes con su cita)                             */
/* -------------------------------------------------------------------------- */

/**
 * Polarización 80/20 (Seiler & Kjerland 2006; Seiler 2010, "What is best
 * practice for training intensity and duration distribution in endurance
 * athletes?"). Los atletas de resistencia de élite acumulan ~80% del tiempo de
 * entrenamiento en baja intensidad (Z1-Z2, por debajo del primer umbral
 * ventilatorio) y ~20% en alta (en/por encima del umbral, Z4+).
 *
 * Avisamos cuando la proporción de tiempo en Z4+ se aleja de ese ~20%:
 *   - > 35% en Z4+  → `warn`  (demasiada intensidad; riesgo de sobrecarga)
 *   - > 50% en Z4+  → `alert` (claramente no polarizado)
 *   - < 10% en Z4+  → `info`  (muy poco estímulo de alta intensidad)
 * En fases `descarga`/`transicion` no aplicamos el aviso de "poca intensidad"
 * (es esperable que sea casi todo Z1-Z2).
 */
const POLARIZATION_HIGH_WARN = 0.35;
const POLARIZATION_HIGH_ALERT = 0.5;
const POLARIZATION_HIGH_MIN = 0.1;
const POLARIZATION_SOURCE =
  "Seiler & Kjerland (2006); Seiler (2010) — distribución polarizada ~80/20";

/**
 * Sobrecarga progresiva / regla del 10% (Bompa & Haff, "Periodization: Theory
 * and Methodology of Training"; recomendaciones ACSM). El incremento de carga
 * de una semana a la siguiente no debería superar ~10% para minimizar el riesgo
 * de lesión por sobreuso; un estancamiento o caída no programada tampoco
 * progresa el estímulo.
 *
 *   - salto  > +10%  → `warn`  (incremento agresivo)
 *   - salto  > +25%  → `alert` (salto brusco; alto riesgo)
 * El descenso de carga NO se avisa aquí salvo que la fase espere progresión
 * (lo gestiona la regla de recuperación, que sí valora las descargas).
 */
const OVERLOAD_STEP_WARN = 0.1;
const OVERLOAD_STEP_ALERT = 0.25;
const OVERLOAD_SOURCE =
  'Bompa & Haff, "Periodization" — regla del 10% de incremento semanal';

/**
 * Recuperación / semana de descarga (Bompa & Haff; ACSM). Tras 3-4 semanas de
 * carga creciente conviene una semana de descarga con ~40-50% de reducción de
 * volumen para asimilar adaptaciones. Avisamos si llevamos >= 4 semanas sin una
 * descarga clara.
 */
const RECOVERY_BLOCK_WEEKS = 4;
const RECOVERY_DELOAD_DROP = 0.4; // -40% de volumen cuenta como descarga
const RECOVERY_SOURCE =
  'Bompa & Haff, "Periodization" — descarga cada 3-4 semanas (~40-50% menos volumen)';

/**
 * Especificidad / principio SAID ("Specific Adaptations to Imposed Demands";
 * Bompa & Haff). A medida que se acerca el evento, el entrenamiento debe
 * parecerse más a las demandas de competición (más trabajo específico de
 * intensidad de carrera/umbral, Z4+). Lejos del evento prima la base aeróbica.
 *
 * Umbral: si faltan <= 4 semanas para el evento y el tiempo en Z4+ es < 15%,
 * sugerimos aumentar el trabajo específico. Si faltan > 12 semanas y el Z4+
 * supera el 40%, sugerimos priorizar base.
 */
const SPECIFICITY_NEAR_WEEKS = 4;
const SPECIFICITY_FAR_WEEKS = 12;
const SPECIFICITY_NEAR_MIN_HIGH = 0.15;
const SPECIFICITY_FAR_MAX_HIGH = 0.4;
const SPECIFICITY_SOURCE =
  "Principio SAID (Specific Adaptations to Imposed Demands); Bompa & Haff";

/** Fases del proyecto que se consideran de recuperación / descarga. */
const RECOVERY_PHASES = new Set(["descarga", "transicion"]);

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/** Porcentaje 0..1 formateado como entero "%" en es-ES. */
function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/**
 * Métrica de carga comparable entre semanas. Preferimos la DURACIÓN total
 * (homogénea entre disciplinas); si una semana no tiene duración registrada
 * caemos al volumen en metros. Devuelve 0 si no hay datos.
 */
function loadMetric(load: WeeklyLoad): number {
  if (load.total_duration_s > 0) return load.total_duration_s;
  return load.total_volume_m;
}

/** Tiempo total con zona conocida (denominador de la polarización). */
function knownZoneTime(bands: ZoneTimeBands): number {
  return bands.low_s + bands.mid_s + bands.high_s;
}

/* -------------------------------------------------------------------------- */
/* Reglas individuales (cada una pura, devuelve 0..N sugerencias)             */
/* -------------------------------------------------------------------------- */

/** Regla 1 — Polarización 80/20. */
function rulePolarization(
  input: MicrocycleAnalysisInput,
): CoachingSuggestion[] {
  const { zoneBands, microcycleId, phaseCode } = input;
  const known = knownZoneTime(zoneBands);
  // Sin tiempo medible con zona no podemos juzgar la distribución.
  if (known <= 0) return [];

  const highRatio = zoneBands.high_s / known;
  const out: CoachingSuggestion[] = [];

  if (highRatio > POLARIZATION_HIGH_ALERT) {
    out.push({
      id: `${microcycleId}:polarization:high-alert`,
      principle: "polarization",
      severity: "alert",
      title: `Demasiada alta intensidad (${pct(highRatio)} en Z4+)`,
      detail: `El microciclo dedica ${pct(
        highRatio,
      )} del tiempo a Z4+, muy por encima del ~20% de un modelo polarizado. Reequilibra hacia Z1-Z2 (objetivo ~80% baja intensidad) para sostener el volumen sin acumular fatiga.`,
      source: POLARIZATION_SOURCE,
    });
  } else if (highRatio > POLARIZATION_HIGH_WARN) {
    out.push({
      id: `${microcycleId}:polarization:high-warn`,
      principle: "polarization",
      severity: "warn",
      title: `Intensidad alta elevada (${pct(highRatio)} en Z4+)`,
      detail: `Hay ${pct(
        highRatio,
      )} del tiempo en Z4+, por encima del ~20% recomendado. Considera añadir rodajes/series suaves en Z1-Z2 para acercarte al reparto 80/20.`,
      source: POLARIZATION_SOURCE,
    });
  } else if (
    highRatio < POLARIZATION_HIGH_MIN &&
    !RECOVERY_PHASES.has((phaseCode ?? "").toLowerCase())
  ) {
    out.push({
      id: `${microcycleId}:polarization:low-info`,
      principle: "polarization",
      severity: "info",
      title: `Poco trabajo de alta intensidad (${pct(highRatio)} en Z4+)`,
      detail: `Solo ${pct(
        highRatio,
      )} del tiempo está en Z4+. Salvo en una semana de descarga, un ~20% de alta intensidad aporta estímulo de umbral/VO2 sin romper la polarización.`,
      source: POLARIZATION_SOURCE,
    });
  }

  return out;
}

/** Regla 2 — Sobrecarga progresiva (regla del 10%). */
function ruleProgressiveOverload(
  input: MicrocycleAnalysisInput,
): CoachingSuggestion[] {
  const { previousLoad, currentLoad, microcycleId, phaseCode } = input;
  if (!previousLoad) return [];

  const prev = loadMetric(previousLoad);
  const curr = loadMetric(currentLoad);
  // Necesitamos una base anterior > 0 para calcular el porcentaje.
  if (prev <= 0) return [];

  const delta = (curr - prev) / prev; // +0.25 = +25%
  const out: CoachingSuggestion[] = [];

  // En fases de descarga un descenso de carga es lo deseable: no avisamos de
  // saltos al alza porque rara vez ocurren; la regla de recuperación cubre el
  // resto.
  const isRecoveryPhase = RECOVERY_PHASES.has((phaseCode ?? "").toLowerCase());

  if (!isRecoveryPhase && delta > OVERLOAD_STEP_ALERT) {
    out.push({
      id: `${microcycleId}:overload:alert`,
      principle: "progressive_overload",
      severity: "alert",
      title: `Salto de carga brusco (+${pct(delta)})`,
      detail: `La carga sube un +${pct(
        delta,
      )} respecto a la semana previa, muy por encima del ~10% recomendado. Un incremento tan grande dispara el riesgo de lesión por sobreuso; reparte la subida en 2-3 semanas.`,
      source: OVERLOAD_SOURCE,
    });
  } else if (!isRecoveryPhase && delta > OVERLOAD_STEP_WARN) {
    out.push({
      id: `${microcycleId}:overload:warn`,
      principle: "progressive_overload",
      severity: "warn",
      title: `Incremento de carga agresivo (+${pct(delta)})`,
      detail: `El volumen crece un +${pct(
        delta,
      )} sobre la semana anterior, por encima de la regla del 10%. Vigila la fatiga del atleta o suaviza el salto.`,
      source: OVERLOAD_SOURCE,
    });
  }

  return out;
}

/** Regla 4 — Recuperación / descarga cada 3-4 semanas. */
function ruleRecovery(input: MicrocycleAnalysisInput): CoachingSuggestion[] {
  const { recentLoads, microcycleId, phaseCode } = input;

  // Si el microciclo actual ya es de descarga/transición, no hay nada que avisar.
  if (RECOVERY_PHASES.has((phaseCode ?? "").toLowerCase())) return [];

  // Necesitamos al menos RECOVERY_BLOCK_WEEKS semanas para juzgar la ausencia
  // de descarga (incluida la actual).
  if (recentLoads.length < RECOVERY_BLOCK_WEEKS) return [];

  // Tomamos la ventana de las últimas RECOVERY_BLOCK_WEEKS semanas.
  const window = recentLoads.slice(-RECOVERY_BLOCK_WEEKS);
  const metrics = window.map(loadMetric);

  // Pico de carga de la ventana (referencia para medir una caída de descarga).
  const peak = Math.max(...metrics);
  if (peak <= 0) return [];

  // ¿Alguna semana de la ventana es claramente de descarga (>= 40% por debajo
  // del pico)? Si la hay, no avisamos.
  const hasDeload = metrics.some((m) => m <= peak * (1 - RECOVERY_DELOAD_DROP));
  if (hasDeload) return [];

  return [
    {
      id: `${microcycleId}:recovery:info`,
      principle: "recovery",
      severity: "info",
      title: `Sin semana de descarga en ${window.length} semanas`,
      detail: `Llevas ${window.length} semanas sin una descarga clara (no se detecta una bajada de ~40-50% del volumen). Programa una semana fácil para asimilar las adaptaciones y reducir el riesgo de sobreentrenamiento.`,
      source: RECOVERY_SOURCE,
    },
  ];
}

/** Regla 3 — Especificidad / SAID según semanas al evento. */
function ruleSpecificity(input: MicrocycleAnalysisInput): CoachingSuggestion[] {
  const { weeksToEvent, zoneBands, microcycleId, eventType } = input;
  if (weeksToEvent === null) return [];

  const known = knownZoneTime(zoneBands);
  if (known <= 0) return [];
  const highRatio = zoneBands.high_s / known;

  const out: CoachingSuggestion[] = [];
  const eventLabel = eventType && eventType !== "otro" ? ` (${eventType})` : "";

  // Cerca del evento: conviene más trabajo específico / a ritmo de competición.
  if (
    weeksToEvent <= SPECIFICITY_NEAR_WEEKS &&
    highRatio < SPECIFICITY_NEAR_MIN_HIGH
  ) {
    out.push({
      id: `${microcycleId}:specificity:near`,
      principle: "specificity",
      severity: "warn",
      title: `Falta especificidad a ${weeksToEvent} sem del evento${eventLabel}`,
      detail: `Quedan ${weeksToEvent} semanas para la competición y solo ${pct(
        highRatio,
      )} del tiempo es Z4+. Cerca del evento el estímulo debe parecerse a la demanda real: añade series a ritmo/umbral de competición (principio SAID).`,
      source: SPECIFICITY_SOURCE,
    });
  }

  // Lejos del evento: demasiada alta intensidad temprano resta base aeróbica.
  if (
    weeksToEvent > SPECIFICITY_FAR_WEEKS &&
    highRatio > SPECIFICITY_FAR_MAX_HIGH
  ) {
    out.push({
      id: `${microcycleId}:specificity:far`,
      principle: "specificity",
      severity: "info",
      title: `Mucha intensidad lejos del evento (${weeksToEvent} sem)`,
      detail: `Faltan ${weeksToEvent} semanas para el evento y ya hay ${pct(
        highRatio,
      )} en Z4+. Tan pronto conviene priorizar la base aeróbica (Z1-Z2) y reservar el trabajo específico para el periodo de afilado.`,
      source: SPECIFICITY_SOURCE,
    });
  }

  return out;
}

/* -------------------------------------------------------------------------- */
/* Orquestador público                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Analiza un microciclo y devuelve las sugerencias de las cuatro reglas,
 * ordenadas por severidad descendente (`alert` → `warn` → `info`) y, dentro de
 * cada severidad, por principio para una salida estable.
 */
export function analyzeMicrocycle(
  input: MicrocycleAnalysisInput,
): CoachingSuggestion[] {
  const suggestions = [
    ...rulePolarization(input),
    ...ruleProgressiveOverload(input),
    ...ruleSpecificity(input),
    ...ruleRecovery(input),
  ];

  const severityRank: Record<SuggestionSeverity, number> = {
    alert: 0,
    warn: 1,
    info: 2,
  };

  return suggestions.sort((a, b) => {
    const bySeverity = severityRank[a.severity] - severityRank[b.severity];
    if (bySeverity !== 0) return bySeverity;
    return a.principle.localeCompare(b.principle);
  });
}
