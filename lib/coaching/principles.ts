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
 * Las cuatro reglas del orquestador `analyzeMicrocycle` (una por microciclo):
 *   1. Polarización 80/20         (Seiler & Kjerland 2006; Seiler 2010)
 *   2. Sobrecarga progresiva 10%  (Bompa & Haff, "Periodization"; ACSM)
 *   3. Especificidad / SAID       (principio SAID; Bompa & Haff)
 *   4. Recuperación / descarga    (Bompa & Haff; ACSM)
 *
 * Más un guardarraíl adicional que opera sobre SESIONES individuales de todo
 * el plan (no un único microciclo), `analyzeSessionSpikes` — señal
 * `pico_sesion_individual` del backlog Review 2.0 #3 (ver su JSDoc más abajo).
 */

import { disciplineLabel } from "@/lib/format";
import { addDays, formatDate, formatShortDate, parseDate } from "@/lib/periodization/utils";

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                             */
/* -------------------------------------------------------------------------- */

export type SuggestionSeverity = "info" | "warn" | "alert";

export type CoachingPrinciple =
  | "polarization"
  | "progressive_overload"
  | "specificity"
  | "recovery"
  | "session_spike";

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

/**
 * Carga PLANEADA de UNA sesión/asignación, ya reducida a un único número
 * comparable — mismo criterio que `loadMetric` usa para las cargas semanales:
 * duración (segundos) si existe, si no volumen (metros). Entrada de
 * `analyzeSessionSpikes` (guardarraíl de pico de sesión individual).
 */
export interface PlannedSessionLoad {
  /** Id de la asignación (para el id estable de la sugerencia). */
  assignmentId: string;
  /** Microciclo al que pertenece (para agrupar la sugerencia en el panel semanal existente). */
  microcycleId: string;
  /** Fecha planificada `YYYY-MM-DD`. */
  date: string;
  /** Código de disciplina (`natacion`|`ciclismo`|`carrera`, ya normalizado por el caller). */
  disciplineCode: string;
  /** Carga comparable de la sesión, o `null`/`<=0` si no es estimable (se excluye por completo). */
  load: number | null;
  /**
   * Unidad en la que está medido `load`: segundos de duración o metros de
   * volumen. El caller la resuelve junto con la carga (duración si la hay,
   * volumen si no), y `analyzeSessionSpikes` SOLO compara sesiones que
   * comparten unidad: 3.600 s frente a 2.500 m no es un porcentaje, es un
   * número sin significado. `undefined` (fixtures/tests que no la declaran)
   * forma su propio grupo comparable.
   */
  loadUnit?: "duration_s" | "volume_m";
}

/**
 * Resultado de `analyzeSessionSpikes`: la sugerencia junto al microciclo de la
 * sesión que la disparó, para que el caller (`analysis-queries.ts`) la agrupe
 * en el panel semanal existente junto a las de `analyzeMicrocycle`.
 */
export interface SessionSpikeResult {
  microcycleId: string;
  suggestion: CoachingSuggestion;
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
 * Pico de SESIÓN individual vs. historial reciente (señal `pico_sesion_individual`,
 * backlog Review 2.0 #3 — docs/metodologias/monitorizacion-carga-dia-a-dia.md
 * §2.2/§5.1/§8). Frandsen et al. (2025, Br J Sports Med, n=5.205, 588.071
 * sesiones) encontró que el riesgo de lesión se concentra en el PICO de una
 * sesión individual frente al historial reciente de esa disciplina (HR
 * 1.52-2.28, significativos y crecientes con la magnitud del exceso), mientras
 * que en la MISMA cohorte el ACWR semanal resultó protector/nulo — evidencia
 * directa (no solo teórica) de que la resolución semanal puede estar mirando
 * la señal equivocada. Es la recomendación con mejor evidencia de ese brief.
 *
 * Umbral: > 30% por encima de la sesión MÁS EXIGENTE de la MISMA disciplina en
 * los 30 días anteriores (dentro del plan). Certeza ALTA para la dirección,
 * BAJA para el corte exacto (el propio brief: "no hay un corte único... usar
 * el propio historial del atleta como referencia móvil, no un % universal") —
 * por eso un único umbral y severidad `warn` fija, sin segundo escalón a
 * `alert` como en `ruleProgressiveOverload` (no hay evidencia para graduarlo).
 */
const SESSION_SPIKE_LOOKBACK_DAYS = 30;
const SESSION_SPIKE_THRESHOLD = 0.3; // +30%
const SESSION_SPIKE_SOURCE =
  "Frandsen et al. (2025), Br J Sports Med 59(17):e109380 — pico de sesión individual vs. historial de 30 días (n=5.205)";

/**
 * SUFICIENCIA DEL HISTORIAL: por debajo de esto el guardarraíl SE ABSTIENE.
 *
 * El problema que resuelven estas dos constantes (visto en un plan real: 45
 * avisos de "Pico de sesión", con "+124%" y "+215%"): la referencia de este
 * guardarraíl es `max()` de las sesiones previas de la misma disciplina dentro
 * de la ventana de 30 días. Con la ventana casi vacía, ese `max` no es el techo
 * habitual del atleta — es una anécdota, y CUALQUIER sesión normal sale como
 * pico. Comparar contra la nada no produce un aviso débil: produce uno FALSO,
 * y 45 falsos hacen que el entrenador deje de leer también los verdaderos.
 *
 * Antes la única guarda era "al menos 1 sesión previa", que es exactamente el
 * caso degenerado: un rodaje suave de 45' como única referencia convierte la
 * primera salida larga de 2h20 en un "+211%".
 *
 * `MIN_PRIOR_SESSIONS = 3` [heuristica de ingenieria, NO clinica]: un `max`
 * sobre 1-2 observaciones no describe un techo, describe un dato suelto. Tres
 * sesiones son, aproximadamente, una semana de esa disciplina a la frecuencia
 * típica de un triatleta (2-4/semana) — el mínimo para que el máximo represente
 * "lo más exigente que este atleta viene haciendo" y no "la única sesión que
 * había".
 *
 * `MIN_PRIOR_SPAN_DAYS = 14` [heuristica de ingenieria, NO clinica]: la mitad
 * de la ventana. Tres sesiones apelotonadas en los últimos 4 días describen un
 * microciclo, no un techo de 30 días. Además cubre el caso estructural que
 * disparaba los 45 avisos: este motor SOLO ve el plan (no hay datos reales; el
 * atleta llevaba 50 días sin sincronizar), así que al principio de un plan la
 * ventana de 30 días está truncada por su fecha de inicio — antes de ese inicio
 * no hay historial, hay ausencia de datos. Durante las ~2 primeras semanas de
 * un plan el guardarraíl calla a propósito.
 *
 * La abstención es SILENCIOSA (ni aviso ni "no puedo evaluarlo" por sesión):
 * emitir un mensaje por cada sesión no evaluable reproduciría exactamente la
 * fatiga de alertas que estas guardas eliminan. Que falten datos del atleta se
 * comunica UNA vez a nivel de plan (aviso `ctl_desconocido`,
 * lib/periodization/plan-warnings.ts), no 45 veces a nivel de sesión.
 */
const SESSION_SPIKE_MIN_PRIOR_SESSIONS = 3;
const SESSION_SPIKE_MIN_PRIOR_SPAN_DAYS = 14;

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

/**
 * Guardarraíl de PICO DE SESIÓN INDIVIDUAL (señal `pico_sesion_individual`,
 * ver constantes/cita arriba). A diferencia de las cuatro reglas anteriores,
 * NO opera sobre un único microciclo: recibe TODAS las sesiones con carga
 * estimable de todo el plan (la ventana de 30 días puede cruzar la frontera
 * de microciclo/mesociclo) y, para cada una, la compara contra el MÁXIMO de
 * la MISMA disciplina estrictamente anterior dentro de esos 30 días.
 *
 * Casos borde (decisión documentada, brief §5.1/§7):
 *  - Historial INSUFICIENTE en la ventana (menos de
 *    `SESSION_SPIKE_MIN_PRIOR_SESSIONS` sesiones previas de la misma
 *    disciplina, o menos de `SESSION_SPIKE_MIN_PRIOR_SPAN_DAYS` de recorrido
 *    entre la más antigua de ellas y la evaluada) → NO avisa. Ver el porqué y
 *    los números en las constantes. El brief desaconseja explícitamente
 *    sustituir la referencia móvil del propio atleta por un corte absoluto
 *    universal ("no hay un corte único... usar el propio historial como
 *    referencia móvil"); sin referencia suficiente no se inventa un número de
 *    reemplazo ni se avisa "por si acaso".
 *  - Sesión sin carga estimable (`load` `null`/`<=0`) → se excluye por
 *    completo: ni se evalúa como posible pico, ni cuenta como referencia
 *    histórica para otras sesiones de su disciplina (skip silencioso).
 *  - Compara SIEMPRE dentro de la MISMA disciplina (natación vs. natación,
 *    ciclismo vs. ciclismo, carrera vs. carrera) — nunca mezcla disciplinas.
 *  - Compara SIEMPRE en la MISMA unidad (`loadUnit`): la carga de una sesión
 *    es duración (s) si la hay y volumen (m) si no, así que dos sesiones de la
 *    misma disciplina pueden llegar medidas en escalas distintas. Dividir
 *    3.600 s entre 2.500 m da un porcentaje sin significado — otra forma de
 *    afirmar algo que no se sabe. Las unidades no comparables se ignoran como
 *    referencia.
 *
 * Solo usa datos PLANEADOS del propio plan (no datos reales/Strava): mantiene
 * el guardarraíl autocontenido y consistente con el resto de este motor, que
 * ya trabaja enteramente sobre lo planificado.
 *
 * Pura y determinista — testeada en `principles.test.ts`.
 */
export function analyzeSessionSpikes(
  sessions: PlannedSessionLoad[],
): SessionSpikeResult[] {
  const withLoad = sessions
    .filter((s) => s.load != null && s.load > 0)
    .map((s) => ({ ...s, load: s.load as number }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const out: SessionSpikeResult[] = [];

  for (const session of withLoad) {
    const windowStart = formatDate(
      addDays(parseDate(session.date), -SESSION_SPIKE_LOOKBACK_DAYS),
    );
    const priorLoads = withLoad.filter(
      (s) =>
        s.disciplineCode === session.disciplineCode &&
        // Misma unidad de carga: comparar segundos con metros no significa nada.
        s.loadUnit === session.loadUnit &&
        s.date < session.date &&
        s.date >= windowStart,
    );
    // HISTORIAL INSUFICIENTE -> no hay referencia móvil del propio atleta con la
    // que comparar, y comparar contra casi-nada fabrica picos del +200% con
    // sesiones perfectamente normales (ver constantes y casos borde del JSDoc).
    if (priorLoads.length < SESSION_SPIKE_MIN_PRIOR_SESSIONS) continue;
    const oldestPriorDate = priorLoads.reduce(
      (min, s) => (s.date < min ? s.date : min),
      priorLoads[0].date,
    );
    // Recorrido real cubierto por la referencia (días naturales entre la
    // sesión previa más antigua y la evaluada). Diferencia simple, NO
    // `daysBetween` de utils.ts, que cuenta ambos extremos (+1).
    const spanDays = Math.round(
      (parseDate(session.date).getTime() - parseDate(oldestPriorDate).getTime()) /
        86_400_000,
    );
    if (spanDays < SESSION_SPIKE_MIN_PRIOR_SPAN_DAYS) continue;

    const maxPriorLoad = Math.max(...priorLoads.map((s) => s.load));
    if (maxPriorLoad <= 0) continue;

    const excessRatio = session.load / maxPriorLoad - 1;
    if (excessRatio <= SESSION_SPIKE_THRESHOLD) continue;

    const label = disciplineLabel(session.disciplineCode);
    const labelLower = label.toLowerCase();
    out.push({
      microcycleId: session.microcycleId,
      suggestion: {
        id: `${session.microcycleId}:session_spike:${session.assignmentId}`,
        principle: "session_spike",
        severity: "warn",
        title: `Pico de sesión — ${label} ${formatShortDate(session.date)} (+${pct(excessRatio)})`,
        detail: `Esta sesión de ${labelLower} del ${formatShortDate(
          session.date,
        )} supera en ${pct(
          excessRatio,
        )} la sesión de ${labelLower} más exigente de los últimos 30 días — el riesgo de lesión se concentra en picos de SESIÓN individual, más que en la progresión semanal (Frandsen et al. 2025). Modera esta sesión o añade recuperación alrededor.`,
        source: SESSION_SPIKE_SOURCE,
      },
    });
  }

  return out;
}

/* -------------------------------------------------------------------------- */
/* Orquestador público                                                        */
/* -------------------------------------------------------------------------- */

const SEVERITY_RANK: Record<SuggestionSeverity, number> = {
  alert: 0,
  warn: 1,
  info: 2,
};

/**
 * Ordena sugerencias por severidad descendente (`alert` → `warn` → `info`) y,
 * dentro de cada severidad, por principio para una salida estable. Extraída
 * de `analyzeMicrocycle` (mismo comportamiento, sin cambios) y EXPORTADA para
 * que `analysis-queries.ts` pueda re-ordenar tras fusionar, por microciclo,
 * las sugerencias de `analyzeSessionSpikes` (otro nivel de agregación: todo
 * el plan, no un único microciclo) con las de `analyzeMicrocycle`.
 */
export function sortSuggestionsBySeverity(
  suggestions: CoachingSuggestion[],
): CoachingSuggestion[] {
  return [...suggestions].sort((a, b) => {
    const bySeverity = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (bySeverity !== 0) return bySeverity;
    return a.principle.localeCompare(b.principle);
  });
}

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

  return sortSuggestionsBySeverity(suggestions);
}
