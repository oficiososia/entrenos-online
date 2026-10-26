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
 *
 * ---------------------------------------------------------------------------
 * CRITERIO DE ESTE MOTOR: un aviso que siempre salta no informa.
 *
 * Cada regla se evalúa CONTRA SU CONTEXTO (la fase que el propio motor de
 * periodización acaba de construir, y las semanas de alrededor), no contra una
 * constante universal. Un plan real de 28 semanas producía 45 avisos, casi
 * todos falsos por ignorar ese contexto:
 *
 *   - "0% en Z4+" en TODAS las semanas de Base — pero en base el trabajo ES
 *     aeróbico: el aviso contradecía la periodización que el motor acababa de
 *     generar (`rulePolarization`, suelo por fase).
 *   - "Sin semana de descarga en 4 semanas" con la descarga programada la
 *     semana SIGUIENTE (`ruleRecovery`, ventana hacia adelante).
 *   - "Salto de carga brusco (+60%)" midiendo desde una semana de descarga,
 *     que es justo cuando la carga DEBE volver a subir
 *     (`ruleProgressiveOverload`, referencia = última semana de carga real).
 *
 * Cuarenta y cinco alarmas casi todas falsas hacen que el entrenador deje de
 * leerlas, y entre ellas se pierde la única que sí importaría. Ante la duda,
 * este motor CALLA: pocos avisos ciertos antes que muchos "por si acaso".
 *
 * SEGUNDA VUELTA (plan "Olímpico QA", 26 sem, patrón 3:1 correcto). Los dos
 * últimos avisos de esa lista volvieron, y por la misma razón de fondo: el
 * contexto que miraban era el EQUIVOCADO. La descarga de este proyecto no es
 * una fase de mesociclo ni una caída del 40-50% — es un TIPO de microciclo
 * (`REC`, la fila TIPO de la foto) con factor ×0,67 (-33%), justo por dentro
 * del umbral. Sus propios detectores no podían verla:
 *
 *   - "Sin semana de descarga en 4 semanas" en cascada, afirmando además que
 *     "tampoco hay ninguna programada" cuando NUNCA había leído la
 *     programación (`ruleRecovery`, ahora consulta `microcycle_type`).
 *   - "Salto de carga brusco (+39%)" en el rebote post-descarga, midiendo
 *     desde el valle que el propio plan programó (`referenceLoadForOverload`,
 *     ahora salta las descargas por TIPO y por valle, no solo por fase).
 *
 * La lección se repite: antes de afirmar algo sobre el plan, mirar lo que el
 * plan dice. Ver `WeeklyLoad.microcycle_type`.
 */

import { disciplineLabel } from "@/lib/format";
import { addDays, formatDate, formatShortDate, parseDate } from "@/lib/periodization/utils";
import { isDeloadMicrocycleType } from "@/lib/periodization/microcycle-type-factors";
import { TRAINING_PHASE_LABELS } from "@/lib/periodization/phase-map";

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

/** Tipo de evento objetivo de la periodización (los mismos códigos que traduce `eventTypeLabel` de lib/format.ts). */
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
  /**
   * TIPO DE SEMANA PROGRAMADO (`CARGA|IMPACTO|AJUSTE|REC|RECU` — la fila TIPO
   * de la foto, `microcycles.microcycle_type`). Es la INTENCIÓN declarada del
   * entrenador/motor para esa semana, y va aquí —pegado a la carga— para que
   * TODAS las ventanas de este motor (`currentLoad`, `previousLoad`,
   * `recentLoads`, `upcomingWeeks[].load`) la lleven sin arrastrar arrays
   * paralelos que puedan desalinearse.
   *
   * EL FALLO QUE CORRIGE (plan real "Olímpico QA", 26 sem, patrón 3:1 correcto
   * CARGA·CARGA·CARGA·IMPACTO·DESCARGA): las dos reglas que dependen de "¿hubo
   * descarga?" solo miraban (a) la fase del MESOCICLO y (b) una caída de
   * volumen >= 40% respecto al pico de la ventana. Pero en este proyecto la
   * descarga NO es una fase: es un TIPO de microciclo dentro de un mesociclo de
   * base/específico, y su factor de volumen medido es 0,67
   * (`MICROCYCLE_TYPE_FACTORS`, dato del entrenador destinatario), es decir
   * -33%: por debajo del umbral del -40%. Las descargas del propio motor eran
   * literalmente invisibles para sus propios detectores, así que el plan
   * mejor construido era el que más falsos positivos generaba:
   *   - "Sin semana de descarga en 4 semanas" en cascada, afirmando que
   *     "tampoco hay ninguna programada" sin haber mirado NUNCA la programación.
   *   - "Salto de carga brusco (+39%)" en el rebote post-descarga, midiendo
   *     desde el valle que el propio plan había programado.
   *
   * `undefined`/`null` = no se conoce el tipo (planes viejos, fixtures): las
   * reglas caen a los criterios por volumen/fase de antes.
   */
  microcycle_type?: string | null;
}

/**
 * Una semana POSTERIOR a la analizada, con su fase. `ruleRecovery` la necesita
 * para no pedir una descarga que YA está programada (el aviso miraba solo hacia
 * atrás y saltaba la semana justo anterior a la descarga).
 *
 * El TIPO de esa semana futura (REC/RECU/AJUSTE) viaja dentro de
 * `load.microcycle_type` — es lo que permite decir "ya hay una descarga
 * programada" con la programación delante.
 */
export interface UpcomingWeek {
  load: WeeklyLoad;
  /** Código de fase del mesociclo de ESA semana (no de la analizada). */
  phaseCode: string | null;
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
   * Fase del mesociclo de la semana ANTERIOR (`previousLoad`). `null` si no hay
   * semana previa o no se conoce. Si es `descarga`/`transicion`, esa semana es
   * una descarga DECLARADA por el entrenador y no sirve como base del delta de
   * sobrecarga (ver `ruleProgressiveOverload`).
   *
   * Es el camino ANTIGUO de declarar una descarga —un mesociclo entero de
   * bajada— y sigue valiendo, pero el habitual es el TIPO de microciclo
   * (`WeeklyLoad.microcycle_type`), que además se conoce de todas las semanas
   * de la ventana y no solo de la inmediatamente anterior.
   */
  previousPhaseCode: string | null;
  /**
   * Cargas de las últimas N semanas hasta (e incluyendo) la actual, ordenadas
   * de más antigua a más reciente. Se usa para detectar ausencia de descarga.
   * Incluye al menos `currentLoad` como último elemento.
   *
   * Cada elemento lleva su `microcycle_type` (fila TIPO): las descargas se
   * reconocen por lo PROGRAMADO, no solo por la caída de volumen.
   */
  recentLoads: WeeklyLoad[];
  /**
   * Semanas POSTERIORES a la analizada, en orden cronológico. El caller debe
   * pasar al menos `RECOVERY_LOOKAHEAD_WEEKS` (las reglas recortan por su
   * cuenta); `[]` al final del plan. Sin esto, `ruleRecovery` solo mira hacia
   * atrás y pide programar una descarga que ya está programada.
   */
  upcomingWeeks: UpcomingWeek[];
  /**
   * Código de fase del mesociclo
   * (`base|especifico|pico|descarga|transicion|mantenimiento`).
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
 * Avisamos cuando hay DEMASIADA alta intensidad:
 *   - > 35% en Z4+  → `warn`  (demasiada intensidad; riesgo de sobrecarga)
 *   - > 50% en Z4+  → `alert` (claramente no polarizado)
 * Estos dos techos NO dependen de la fase: ninguna fase de un plan de
 * resistencia justifica pasar un tercio del TIEMPO por encima del umbral.
 *
 * El suelo ("poca alta intensidad") sí depende de la fase — ver
 * `POLARIZATION_HIGH_MIN_BY_PHASE`.
 */
const POLARIZATION_HIGH_WARN = 0.35;
const POLARIZATION_HIGH_ALERT = 0.5;
const POLARIZATION_SOURCE =
  "Seiler & Kjerland (2006); Seiler (2010) — distribución polarizada ~80/20";

/**
 * SUELO DE ALTA INTENSIDAD POR FASE. Antes había UN suelo global del 10% que
 * saltaba en casi todas las semanas de un plan real ("Poco trabajo de alta
 * intensidad (0% en Z4+)"), incluidas 20+ semanas de fase BASE. Dos errores
 * distintos, ambos corregidos aquí:
 *
 * 1) UNIDAD EQUIVOCADA. Este motor mide TIEMPO-EN-ZONA (suma
 *    `target_duration_seconds` de los segmentos con `zone_code`), pero el "~20%"
 *    de Seiler está medido sobre todo por SESIÓN-OBJETIVO (contando sesiones).
 *    No son la misma escala: una sesión de calidad pasa la mayor parte de su
 *    TIEMPO calentando y soltando en Z1/Z2, así que la misma temporada que es
 *    ~75/25 por sesiones es ~91/9 por tiempo-en-zona (Seiler & Kjerland 2006,
 *    Scand J Med Sci Sports 16(1):49-56). El equivalente en tiempo del "20%" es
 *    ~8-9%, NO 20% — el proyecto ya lo tiene escrito en
 *    `lib/periodization/foto-fill.ts` ("repartir sesiones por % de tiempo
 *    redondea la calidad a cero"). Un suelo del 10% en tiempo-en-zona estaba,
 *    literalmente, por ENCIMA de lo que el propio motor genera (el plan real:
 *    8,9% de Z4 en todo el plan) — no podía no saltar.
 *
 * 2) FASE IGNORADA. En BASE el trabajo es aeróbico por diseño y la calidad vive
 *    en Z3 (pirámide), no en Z4+ (Filipas et al. 2022, DOI 10.1111/sms.14101:
 *    pirámide en base → polarizado cerca de la competición; doctrina Cejuela del
 *    proyecto, `lib/periodization/zone-emphasis.ts`). Pedir un 20% de Z4+ en
 *    base contradice la periodización que el motor acaba de construir.
 *
 * Los suelos NO son objetivos: el objetivo lo fija el motor de zonas
 * (`zone-emphasis.ts` / plantillas de metodología). Son detectores de AUSENCIA
 * de calidad en una fase cuyo propósito ES la calidad, calibrados en "sesiones
 * de calidad que faltan": una sesión de umbral aporta ~25-35 min de Z4+, ≈3% de
 * una semana de 13-15 h. Así:
 *
 *   - `base` / `descarga` / `transicion` / `mantenimiento` → 0 = NUNCA avisa.
 *     Poca o ninguna Z4+ es lo correcto ahí.
 *   - `especifico` → 3% ≈ "ni una sola sesión de umbral en toda la semana".
 *   - `pico` → 5% ≈ "menos de dos sesiones de calidad", el techo práctico de
 *     HIT semanal en bien entrenados (Seiler 2010, IJSPP 5(3):276-291).
 *   - fase desconocida (`null` o código no listado) → 0 = se abstiene. Sin saber
 *     qué espera la fase no se afirma que falte intensidad.
 *
 * [evidencia] la DIRECCIÓN (base aeróbica → calidad en específico/pico) y la
 * distinción sesión-objetivo vs tiempo-en-zona. [heuristica] los cortes exactos
 * 3%/5%, deliberadamente conservadores: este aviso solo debe hablar cuando la
 * calidad está prácticamente ausente.
 */
const POLARIZATION_HIGH_MIN_BY_PHASE: Record<string, number> = {
  base: 0,
  especifico: 0.03,
  pico: 0.05,
  descarga: 0,
  transicion: 0,
  mantenimiento: 0,
};
const POLARIZATION_HIGH_MIN_DEFAULT = 0;

/** Suelo de Z4+ esperado para una fase. 0 = esa fase no genera el aviso. */
function highIntensityFloor(phaseCode: string | null): number {
  const code = (phaseCode ?? "").trim().toLowerCase();
  return POLARIZATION_HIGH_MIN_BY_PHASE[code] ?? POLARIZATION_HIGH_MIN_DEFAULT;
}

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
 *
 * La REFERENCIA no es siempre la semana previa: si esa semana fue de descarga,
 * la referencia es la última semana de CARGA REAL (ver
 * `referenceLoadForOverload`). Los umbrales NO cambian al saltarse una
 * descarga: una semana fácil no progresa el estímulo, así que volver a la carga
 * pre-descarga +5-10% sigue siendo el paso normal de bloque a bloque.
 */
const OVERLOAD_STEP_WARN = 0.1;
const OVERLOAD_STEP_ALERT = 0.25;
const OVERLOAD_SOURCE =
  'Bompa & Haff, "Periodization" — regla del 10% de incremento semanal';

/**
 * Recuperación / semana de descarga. Tras 3-4 semanas de carga creciente
 * conviene una semana de descarga para asimilar adaptaciones. Avisamos si
 * llevamos >= 4 semanas sin una descarga clara.
 *
 * `RECOVERY_DELOAD_DROP = 0.3` (antes 0,4, el «~40-50 %» atribuido a Bompa &
 * Haff que no se pudo verificar, docs/investigacion/descarga-volumen-evidencia.md
 * §2.2): una semana cuenta como descarga si cae >= 30 % por debajo del PICO de
 * la ventana. Desde el 17-oct-2026 la descarga del motor sale de
 * `factor-de-descarga.ts` (3+1 → 0,70 de la media de carga, 4+1 → 0,65,
 * 2+1 → 0,75). Cuando se eligió el 30 % el pico de la rampa era IMPACTO ≈
 * 1,18 de la media (41 % · 45 % · 36 % por debajo del pico). Con la rampa
 * casi plana (rampa-del-ciclo.ts: +4 % por semana de carga con la suya desde
 * el 26-oct-2026) el pico queda en ≈ 1,04 (3+1), 1,06 (4+1) y 1,02 (2+1), y
 * la descarga un 33 %, un 38 % y un 26 % por debajo: la del 2+1 YA NO llega
 * al corte (tampoco con la rampa del 22-oct, +7 % por ciclo: 27 %). Pendiente
 * de decidir con él; el corte no se ha tocado.
 * [heuristica de ingenieria] sobre esos factores.
 */
const RECOVERY_BLOCK_WEEKS = 4;
const RECOVERY_DELOAD_DROP = 0.3; // -30% frente al pico de la ventana cuenta como descarga
const RECOVERY_SOURCE =
  "Sandbakk et al. 2025 (entrenadores noruegos de élite: descarga cada 3-4 semanas, −25-35 % de volumen) y la descarga medida del propio entrenador (×0,67)";

/**
 * VALLE respecto a la SEMANA ANTERIOR: una caída >= 20% de una semana a la
 * siguiente es una bajada deliberada, no una progresión.
 *
 * Es el criterio de reserva de `referenceLoadForOverload` para los planes cuyo
 * `microcycle_type` no llega (planes viejos, o el batch de UPDATEs que se queda
 * a medias — se han visto planes con 19 de 28 semanas a NULL). El corte
 * frente al PICO de la ventana (`RECOVERY_DELOAD_DROP`) no basta para esto:
 * una descarga suave (2+1 a 0,75-0,80 de la media, o la que el entrenador
 * ajuste hasta 0,95 en el bloque, `factor-de-descarga.ts`) queda por dentro
 * de ese corte frente a una CARGA. Medir la rampa desde ese valle es
 * exactamente el falso "+39%" del rebote post-descarga.
 *
 * `= 0.2` [heuristica de ingenieria]: por debajo del recorte más suave que este
 * motor programa (AJUSTE = ×0,8, el taper) para no dejarse ninguno fuera, y
 * holgadamente por encima del ruido de una semana con una sesión menos. Se
 * compara SIEMPRE contra la semana ANTERIOR al valle, nunca contra la semana
 * que se está evaluando: usar la actual sería circular (cualquier subida
 * grande "demostraría" que la previa era un valle y se silenciaría a sí misma).
 */
const DELOAD_DROP_VS_PREVIOUS = 0.2;

/**
 * Semanas que la regla de recuperación mira HACIA ADELANTE antes de pedir una
 * descarga.
 *
 * El fallo que corrige (plan real): el aviso saltaba la semana del 10 ago con la
 * descarga programada la semana SIGUIENTE (17 ago: 9:26 h y 9 sesiones, frente a
 * 18:52 h y 13 sesiones — una descarga de manual). Le decía al entrenador que
 * programase algo que ya estaba programado.
 *
 * `= 2` [heuristica de ingenieria]: con la ventana hacia atrás de
 * `RECOVERY_BLOCK_WEEKS` semanas, avisar exige que NO haya descarga en
 * `4 + 2 = 6` semanas consecutivas. Seis es holgadamente más que el máximo de
 * 3-4 de Bompa & Haff, así que un bloque 4:1 o 5:1 —práctica normal de
 * entrenador— no genera ruido, y solo hablamos cuando el atleta encara de
 * verdad seis semanas seguidas sin respiro. Un `1` dejaría avisando a los
 * bloques 5:1; un `3` o más silenciaría la regla casi por completo.
 *
 * EXPORTADA para que el caller (`analysis-queries.ts`) recorte exactamente las
 * semanas que la regla va a mirar, en vez de adivinar cuántas pasar.
 */
export const RECOVERY_LOOKAHEAD_WEEKS = 2;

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

/** ¿Es `phaseCode` una fase de recuperación/descarga? (normaliza el código). */
function isRecoveryPhase(phaseCode: string | null): boolean {
  return RECOVERY_PHASES.has((phaseCode ?? "").trim().toLowerCase());
}

/**
 * ¿Es `microcycleType` un tipo de semana de descarga PROGRAMADA?
 *
 * Delega en `isDeloadMicrocycleType` (lib/periodization/microcycle-type-factors.ts,
 * FUENTE ÚNICA desde el audit motores-duplicados 2026-08-11). Antes este
 * módulo mantenía su PROPIA copia (`DELOAD_WEEK_TYPES`, 7 sinónimos en
 * minúscula incl. las etiquetas "descarga"/"recupera"/"recuperacion" que la
 * UI nunca escribe como `microcycle_type` — verificado muerto, ver el
 * comentario de `isDeloadMicrocycleType`) porque este módulo es PURO y
 * `assign-catalog-workouts.ts` (el otro dueño histórico del criterio)
 * arrastra Supabase. `microcycle-type-factors.ts` también es puro (sin DB,
 * sin "server-only"), así que puede importarse aquí sin ese problema.
 */
function isDeloadWeekType(microcycleType: string | null | undefined): boolean {
  return isDeloadMicrocycleType(microcycleType);
}

/**
 * ¿Esta semana es una DESCARGA DECLARADA? Une las dos formas en que un plan
 * puede declararla: el TIPO del microciclo (la fila TIPO de la foto — lo normal
 * en este proyecto: la descarga es una semana dentro de un mesociclo de
 * base/específico) y la FASE del mesociclo (`descarga`/`transicion`, un
 * mesociclo entero de bajada). Solo mira lo DECLARADO; el criterio por VOLUMEN
 * lo aplica cada regla con su propia ventana.
 */
function isDeclaredDeloadWeek(
  load: WeeklyLoad | null | undefined,
  phaseCode: string | null,
): boolean {
  return isDeloadWeekType(load?.microcycle_type) || isRecoveryPhase(phaseCode);
}

/**
 * Etiqueta legible de fase, SOLO para redactar los avisos ("en fase
 * Específico…"). La fuente de verdad del nombre es `training_phases.name` en BD;
 * aquí no llega (este módulo es puro y recibe el código), así que se mapea lo
 * mínimo y se cae al propio código si no está listado.
 */
const PHASE_LABEL: Record<string, string> = TRAINING_PHASE_LABELS;

function phaseLabel(phaseCode: string | null): string {
  const code = (phaseCode ?? "").trim().toLowerCase();
  return PHASE_LABEL[code] ?? code;
}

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
      )} del TIEMPO a Z4+, más de la mitad de la semana por encima del umbral. Eso no es polarizado en ninguna fase: reequilibra hacia Z1-Z2 para sostener el volumen sin acumular fatiga.`,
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
      )} del TIEMPO en Z4+ — más de un tercio de la semana por encima del umbral, muy lejos del reparto 80/20 en cualquier fase. Considera añadir rodajes/series suaves en Z1-Z2.`,
      source: POLARIZATION_SOURCE,
    });
  } else {
    // SUELO POR FASE: en base/descarga/transición/mantenimiento (suelo 0) y en
    // fases desconocidas no se avisa nunca — poca o ninguna Z4+ es lo correcto
    // ahí, y avisar contradiría la periodización que el motor acaba de
    // construir. Ver `POLARIZATION_HIGH_MIN_BY_PHASE`.
    const floor = highIntensityFloor(phaseCode);
    if (floor > 0 && highRatio < floor) {
      out.push({
        id: `${microcycleId}:polarization:low-info`,
        principle: "polarization",
        severity: "info",
        title: `Poco trabajo de alta intensidad (${pct(highRatio)} en Z4+)`,
        detail: `En fase ${phaseLabel(phaseCode)} solo ${pct(
          highRatio,
        )} del tiempo está en Z4+, por debajo del ~${pct(
          floor,
        )} que esperaríamos en esta fase (medido en TIEMPO en zona, no en nº de sesiones). Es prácticamente una semana sin estímulo de umbral/VO2 justo cuando toca construirlo: añade una sesión de calidad.`,
        source: POLARIZATION_SOURCE,
      });
    }
  }

  return out;
}

/**
 * REFERENCIA del delta de sobrecarga: la última semana de CARGA REAL anterior a
 * la analizada.
 *
 * El fallo que corrige (visto en el plan real: "+60%", "+135%", "+70%"): todos
 * esos saltos caían JUSTO DESPUÉS de una semana de descarga, que es exactamente
 * cuando la carga debe volver a subir. Medir desde una semana deliberadamente
 * suave y llamarlo "salto peligroso" es un falso positivo por construcción — el
 * plan estaba bien; la referencia estaba mal.
 *
 * Una semana anterior cuenta como descarga si (por orden de fiabilidad):
 *   1. su TIPO de microciclo es de descarga (`REC`/`RECU`/`AJUSTE` — la fila
 *      TIPO de la foto). Es la declaración más directa que existe y ahora se
 *      conoce de TODAS las semanas de la ventana, no solo de la anterior;
 *   2. su fase es `descarga`/`transicion` (mesociclo entero de bajada) — solo
 *      se conoce de la semana inmediatamente anterior (`previousPhaseCode`);
 *   3. su carga está >= `RECOVERY_DELOAD_DROP` por debajo del pico de la
 *      ventana previa — el corte de Bompa & Haff, MISMO criterio que
 *      `ruleRecovery`;
 *   4. su carga cae >= `DELOAD_DROP_VS_PREVIOUS` respecto a la semana ANTERIOR
 *      a ella: el VALLE del patrón 3:1. Sin esto, una descarga suave se cuela
 *      por debajo del corte del pico y el rebote normal post-descarga se
 *      publica como "+39% brusco".
 *
 * Retrocede saltándose descargas hasta la primera semana de carga real. Si
 * TODAS las semanas de la ventana son descarga, devuelve `null` y la regla SE
 * ABSTIENE: sin una referencia de carga real no hay porcentaje que afirmar.
 */
function referenceLoadForOverload(
  input: MicrocycleAnalysisInput,
): { value: number; afterDeload: boolean } | null {
  const { previousLoad, previousPhaseCode, recentLoads } = input;
  if (!previousLoad) return null;

  // `recentLoads` incluye la semana actual como último elemento: las anteriores
  // son todas menos esa. Si el caller no dio ventana, la única referencia
  // disponible es `previousLoad`.
  const priorWeeks = recentLoads.slice(0, -1);
  const prior = priorWeeks.length > 0 ? priorWeeks : [previousLoad];

  const metrics = prior.map(loadMetric);
  const peak = Math.max(...metrics);
  if (peak <= 0) return null;
  const deloadCeiling = peak * (1 - RECOVERY_DELOAD_DROP);

  // La fase declarada solo se conoce de la semana INMEDIATAMENTE anterior; el
  // TIPO de microciclo, en cambio, viaja con cada semana de la ventana.
  const lastIdx = prior.length - 1;

  for (let i = lastIdx; i >= 0; i -= 1) {
    const metric = metrics[i];
    if (metric <= 0) continue; // semana sin carga estimable: no es referencia
    const declaredDeload = isDeclaredDeloadWeek(
      prior[i],
      i === lastIdx ? previousPhaseCode : null,
    );
    // VALLE del patrón 3:1 — comparado con la semana ANTERIOR a ella (nunca con
    // la que se está evaluando: eso sería circular). Ver `DELOAD_DROP_VS_PREVIOUS`.
    const previousMetric = i > 0 ? metrics[i - 1] : 0;
    const isValley =
      previousMetric > 0 &&
      metric <= previousMetric * (1 - DELOAD_DROP_VS_PREVIOUS);
    if (declaredDeload || metric <= deloadCeiling || isValley) continue;
    return { value: metric, afterDeload: i !== lastIdx };
  }

  return null;
}

/** Regla 2 — Sobrecarga progresiva (regla del 10%). */
function ruleProgressiveOverload(
  input: MicrocycleAnalysisInput,
): CoachingSuggestion[] {
  const { currentLoad, microcycleId, phaseCode } = input;

  // En una semana de descarga —declarada por TIPO de microciclo (REC/RECU/
  // AJUSTE) o por fase— el descenso de carga es lo deseable: no avisamos de
  // saltos al alza porque rara vez ocurren; la regla de recuperación cubre el
  // resto.
  if (isDeclaredDeloadWeek(currentLoad, phaseCode)) return [];

  const reference = referenceLoadForOverload(input);
  if (!reference) return [];

  const curr = loadMetric(currentLoad);
  const delta = (curr - reference.value) / reference.value; // +0.25 = +25%

  // Cuando la semana previa era descarga, el porcentaje NO se mide contra ella:
  // hay que decir contra qué se mide, o el entrenador leerá un número que no
  // cuadra con lo que ve en el calendario.
  const against = reference.afterDeload
    ? "la última semana de carga real (la semana previa era de descarga)"
    : "la semana previa";

  const out: CoachingSuggestion[] = [];

  if (delta > OVERLOAD_STEP_ALERT) {
    out.push({
      id: `${microcycleId}:overload:alert`,
      principle: "progressive_overload",
      severity: "alert",
      title: `Salto de carga brusco (+${pct(delta)})`,
      detail: `La carga sube un +${pct(
        delta,
      )} respecto a ${against}, muy por encima del ~10% recomendado. Un incremento tan grande dispara el riesgo de lesión por sobreuso; reparte la subida en 2-3 semanas.`,
      source: OVERLOAD_SOURCE,
    });
  } else if (delta > OVERLOAD_STEP_WARN) {
    out.push({
      id: `${microcycleId}:overload:warn`,
      principle: "progressive_overload",
      severity: "warn",
      title: `Incremento de carga agresivo (+${pct(delta)})`,
      detail: `El volumen crece un +${pct(
        delta,
      )} sobre ${against}, por encima de la regla del 10%. Vigila la fatiga del atleta o suaviza el salto.`,
      source: OVERLOAD_SOURCE,
    });
  }

  return out;
}

/**
 * Regla 4 — Recuperación / descarga cada 3-4 semanas.
 *
 * Mira hacia ATRÁS (`RECOVERY_BLOCK_WEEKS`) **y hacia ADELANTE**
 * (`RECOVERY_LOOKAHEAD_WEEKS`), y en ambas direcciones consulta primero la
 * PROGRAMACIÓN (`microcycle_type`: REC/RECU/AJUSTE, la fila TIPO de la foto) y
 * solo después el volumen. Ver `RECOVERY_LOOKAHEAD_WEEKS`.
 *
 * El aviso afirmaba "tampoco hay ninguna programada" sin haber mirado nunca la
 * programación: solo conocía la fase del MESOCICLO, y en este proyecto la
 * descarga es una SEMANA (tipo REC) dentro de un mesociclo de base/específico.
 * Con el detector por volumen tampoco la veía, porque la descarga real vale
 * ×0,67 (-33%) y el corte estaba en -40%. Resultado en un plan 3:1 impecable:
 * el aviso en cascada semana tras semana. Una afirmación sobre lo PROGRAMADO
 * exige haber leído lo programado — ver `WeeklyLoad.microcycle_type`.
 */
function ruleRecovery(input: MicrocycleAnalysisInput): CoachingSuggestion[] {
  const { currentLoad, recentLoads, upcomingWeeks, microcycleId, phaseCode } =
    input;

  // Si el microciclo actual ya es de descarga —por TIPO o por fase—, no hay
  // nada que avisar.
  if (isDeclaredDeloadWeek(currentLoad, phaseCode)) return [];

  // Necesitamos al menos RECOVERY_BLOCK_WEEKS semanas para juzgar la ausencia
  // de descarga (incluida la actual).
  if (recentLoads.length < RECOVERY_BLOCK_WEEKS) return [];

  // Tomamos la ventana de las últimas RECOVERY_BLOCK_WEEKS semanas.
  const window = recentLoads.slice(-RECOVERY_BLOCK_WEEKS);
  const metrics = window.map(loadMetric);

  // ¿Alguna semana de la ventana está PROGRAMADA como descarga? Esto se mira
  // ANTES que el volumen: es la intención declarada del plan, y ninguna cuenta
  // de horas puede contradecirla.
  if (window.some((w) => isDeloadWeekType(w.microcycle_type))) return [];

  // Pico de carga de la ventana (referencia para medir una caída de descarga).
  const peak = Math.max(...metrics);
  if (peak <= 0) return [];
  const deloadCeiling = peak * (1 - RECOVERY_DELOAD_DROP);

  // ¿Alguna semana de la ventana es claramente de descarga (>= 30% por debajo
  // del pico)? Si la hay, no avisamos.
  if (metrics.some((m) => m <= deloadCeiling)) return [];

  // ¿Y está ya PROGRAMADA en las próximas semanas? Cuenta como descarga si el
  // TIPO del microciclo la declara (REC/RECU/AJUSTE), si la fase la declara
  // (`descarga`/`transicion`) —en ambos casos aunque aún no tenga sesiones
  // asignadas: el entrenador ya la decidió— o si su carga cae por debajo del
  // mismo techo. Una semana futura VACÍA y SIN TIPO (carga 0) NO cuenta: eso es
  // "sin planificar todavía", no una descarga programada — si contase, la regla
  // callaría en todo plan a medio construir.
  const ahead = upcomingWeeks.slice(0, RECOVERY_LOOKAHEAD_WEEKS);
  const deloadAhead = ahead.some((w) => {
    if (isDeclaredDeloadWeek(w.load, w.phaseCode)) return true;
    const m = loadMetric(w.load);
    return m > 0 && m <= deloadCeiling;
  });
  if (deloadAhead) return [];

  // La frase sobre lo que viene solo se dice si de verdad hay semanas
  // siguientes que mirar: al final del plan no existe "las 2 semanas
  // siguientes", y afirmar que no hay descarga programada en ellas sería otra
  // forma de hablar de lo que no se ha visto.
  const aheadClause =
    ahead.length > 0
      ? ` y en las ${ahead.length} ${ahead.length === 1 ? "semana siguiente" : "semanas siguientes"} tampoco hay ninguna programada (ningún microciclo REC/RECU/AJUSTE ni caída de volumen)`
      : " y el plan no continúa más allá de esta semana";

  return [
    {
      id: `${microcycleId}:recovery:info`,
      principle: "recovery",
      severity: "info",
      title: `Sin semana de descarga en ${window.length} semanas`,
      detail: `Llevas ${window.length} semanas sin una descarga clara —ninguna marcada como REC/RECU/AJUSTE en la fila TIPO ni con una bajada de un 30 % o más del volumen—${aheadClause}. Programa una semana fácil para asimilar las adaptaciones y reducir el riesgo de sobreentrenamiento.`,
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
