/**
 * foto-fill.ts — Deterministic engine that fills the periodization "foto" grid
 * (sessions per zone × discipline × week) from the methodology's per-zone %
 * targets and a per-discipline weekly session count.
 *
 * Design principles (coach doctrine — see engram feedback-entrenador-directrices):
 *   - DETERMINISTIC. No LLM. Same input → same output.
 *   - The ZONE split is NOT invented here: it comes from the coach's methodology
 *     (microcycle_zone_targets, seeded from methodology_zone_templates). This
 *     engine only does the mechanical distribution + integer rounding.
 *   - The only tunable assumptions are the BASELINE weekly session counts per
 *     discipline and the per-type load factors, exported below as named
 *     constants so they are visible, testable, and easy to replace with the
 *     coach's real numbers (e.g. from the methodology questionnaire). When the
 *     coach has entered real per-week session counts (microcycle_plan_volume),
 *     those ALWAYS take precedence over the baseline.
 *
 * The engine is pure (no DB, no `server-only`) so it is unit-tested directly and
 * reused by the `fillFotoGrid` server action.
 */

import { MICROCYCLE_TYPE_FACTORS } from "./microcycle-type-factors";
import { topeSesionesDurasPorAgenda } from "./discipline-volume";
import { DURACION_TIPICA_SESION_AEROBICA } from "./doctrina-z1";
import { isHighIntensityZone, zoneNumber } from "@/lib/zones";

/** Endurance disciplines that participate in the zone grid (gym is excluded). */
export const ENDURANCE_DISCIPLINES = ["natacion", "ciclismo", "carrera"] as const;

/**
 * `getEnduranceDisciplines(sport)` vivía aquí y traducía código de DEPORTE →
 * disciplinas. Era la gemela de `disciplinesForModality`, que hacía lo mismo
 * desde el vocabulario de MODALIDAD, y sus tres llamantes acabaron todos
 * necesitando la modalidad y no el deporte (la ficha del atleta manda desde
 * 2026-08-29). Retirada al quedarse sin llamantes; la única sigue siendo
 * `disciplinesForModality` en `lib/periodization/modalidad.ts`.
 */

/**
 * BASELINE sessions/week per discipline, used ONLY when the coach has not
 * entered a real session count for that (week, discipline). Tunable — this is a
 * provisional triathlon default, not fixed doctrine.
 */
export const DEFAULT_WEEKLY_SESSIONS_BY_DISCIPLINE: Record<string, number> = {
  natacion: 3,
  ciclismo: 3,
  carrera: 4,
};

/**
 * Load factor applied to the BASELINE weekly sessions per microcycle type.
 * CARGA/IMPACTO are full/overload weeks; recovery weeks carry fewer sessions.
 * Only affects the baseline — never overrides coach-entered session counts.
 *
 * FUENTE ÚNICA: `microcycle-type-factors.ts` (el mismo factor gobierna horas y
 * TSS). Aquí vivía una COPIA con los mismos valores; al recalibrar la descarga
 * (P8: REC 0,5 → 0,67) las dos habrían divergido en silencio y la foto habría
 * mostrado un nº de sesiones incoherente con el TSS/horas de esa misma semana.
 * Se reexporta para no cambiar la superficie pública de este módulo.
 */
export { MICROCYCLE_TYPE_FACTORS };

export interface FotoFillWeekInput {
  microcycle_id: string;
  microcycle_type: string | null;
  /**
   * Fase del plan (PlanPhase: base|build|peak|taper|maintenance|transition).
   * Gobierna CUÁNTAS sesiones de calidad (objetivo Z3+) hay esta semana. Opcional
   * (los tests que no la pasan usan un default moderado).
   */
  phase?: string | null;
  /** Per-zone % targets for this week (the coach's methodology). 0..100. */
  zone_targets: Array<{ zone_code: string; target_pct: number }>;
  /**
   * `methodology_phase_guidance.quality_sessions_per_week` de la FASE de esta
   * semana — el nº de sesiones de calidad que la METODOLOGÍA declara (spec §0.3:
   * sembrado para las 9 metodologías, realmente diferenciado —pirámide build 3,
   * polarizado 2, cejuela base 1— y hasta ahora leído por NADIE).
   *
   * Es un total SEMANAL del atleta: `computeZoneDistribution` lo reparte entre
   * las disciplinas de la rejilla antes de pasarlo al motor. Ausente/null (plan
   * sin metodología, o metodología sin guía para esa fase) → el reparto de la
   * semana lo decide la cuota de calidad del % declarado. Nunca vuelve a ser un
   * booleano.
   */
  methodology_quality_sessions_per_week?: number | null;
  /**
   * Coach-entered planned sessions per discipline for this week, if any
   * (microcycle_plan_volume.planned_sessions_count). When present for a
   * discipline, it overrides the baseline.
   */
  planned_sessions_by_discipline?: Record<string, number>;
}

export interface FotoFillOptions {
  /** Endurance discipline codes to distribute (defaults to ENDURANCE_DISCIPLINES). */
  disciplines?: readonly string[];
  /** Baseline weekly sessions per discipline (defaults to the constant above). */
  baselineWeeklySessions?: Record<string, number>;
  /** Per-type load factors (defaults to the constant above). */
  typeFactors?: Record<string, number>;
  /**
   * Énfasis de zona por disciplina (discipline, zoneCode) → factor. Por defecto
   * `disciplineZoneBiasFactor` (doctrina por disciplina). Pásalo para desactivar
   * (`() => 1`) o para intención explícita del coach.
   *
   * `microcycleId` (3ª posición, OPCIONAL — Fase 2c, spec §2.2) le dice al hook
   * DE QUÉ SEMANA es la pregunta, y por tanto de qué mesociclo: es lo que
   * permite que la intención declarada por bloque
   * (`mesocycle_discipline_intent`) module el reparto sin trocear las semanas.
   * Los defaults de doctrina lo IGNORAN, así que un llamador que no lo pase (o
   * un hook de 2 parámetros) se comporta exactamente igual que antes.
   */
  disciplineZoneBias?: (discipline: string, zoneCode: string, microcycleId?: string) => number;
  /**
   * Frecuencia de calidad por disciplina (discipline) → factor. Por defecto
   * `disciplineQualityFreqFactor`. `() => 1` la desactiva. Mismo contrato de
   * `microcycleId` opcional que `disciplineZoneBias` (Fase 2c, spec §2.2): ESTA
   * es la palanca PRIMARIA de la intención (§2.1 — el sesgo de banda es casi
   * inerte en build/peak con 1-2 duras, por la pasada de cobertura).
   */
  disciplineQualityFreq?: (discipline: string, microcycleId?: string) => number;
  /**
   * Nº de días entrenables del atleta (available_days.length). Capa las
   * sesiones DURAS (Z4+) totales de la semana a `días − reservas de larga`
   * — el scheduler nunca apila 2 duras/día ni pone dura en día de larga, así
   * que prescribir más duras que huecos deja sesiones sin colocar (foto ≠
   * calendario, it01b sprint-novato). El exceso se degrada a Z3/Z2. Default 7.
   */
  availableDaysCount?: number;
  /**
   * Nº de DÍAS que las salidas largas reservan (no admiten dura ese día). En
   * larga distancia = nº de disciplinas con larga real (bici+carrera en días
   * distintos → 2). En corta las "largas" son modestas y no bloquean un día
   * entero → 1, para que la carrera no se quede sin su Z4 con agenda apretada
   * (P2 it02). Default: nº de bici+carrera presentes (comportamiento previo).
   */
  longDayReservations?: number;
  /**
   * Disciplina LIMITADORA del atleta para el evento objetivo (p.ej.
   * `athletes.performance_limiter_*`, mismo concepto que
   * `ZoneEmphasisContext.limiterDiscipline` en zone-emphasis.ts — código de
   * disciplina tal cual, o `"none"`/null/undefined si no hay). Cuando el
   * `hardCap` no alcanza para dar el suelo de calidad DURA (Z4+) a todas las
   * disciplinas que lo piden, esta es la PRIMERA en conservarlo (P2 it15,
   * ver `floorProtected` en `computeZoneDistribution`). Opcional: la mayoría
   * de llamadores aún no lo pasan — sin él, la prioridad cae a
   * frecuencia/volumen semanal.
   */
  limiterDiscipline?: string | null;
  /**
   * Banda de distancia del evento objetivo (distanceToBand: "short" | "long" |
   * "all"). SOLO "short" (sprint/olímpico) activa el SUELO DE VO2 en pico/build
   * (ver `allocateSessionsByZone`): en corta el VO2max/banda alta (Z5+) ES
   * específico de la prueba, pero el modelo session-goal redondea a 0 un % de
   * Z5+ pequeño y el plan se queda sin NADA por encima del 2º umbral. En
   * larga/'all' el pico sin Z5+ es correcto por doctrina (ritmo de competición =
   * umbral) → NO se toca. Ausente/otro valor = comportamiento previo.
   */
  distanceBand?: string | null;
}

export interface FotoFillCell {
  microcycle_id: string;
  zone_code: string;
  discipline_code: string;
  sessions: number;
}

/**
 * Distributes `total` integer units across buckets proportional to `weights`,
 * using the largest-remainder method so the sum of the result is EXACTLY
 * `total` (no rounding drift) and zero-weight buckets get zero.
 */
export function allocateByWeights(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const t = Math.max(0, Math.round(total));
  const sumW = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (t === 0 || sumW <= 0) return new Array(n).fill(0);

  const raw = weights.map((w) => (t * Math.max(0, w)) / sumW);
  const floor = raw.map((r) => Math.floor(r));
  let remainder = t - floor.reduce((a, b) => a + b, 0);

  const byFrac = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac);

  const result = [...floor];
  let k = 0;
  while (remainder > 0 && byFrac.length > 0) {
    result[byFrac[k % byFrac.length]!.i] += 1;
    remainder -= 1;
    k += 1;
  }
  return result;
}

/** Resolves the weekly session count for one discipline in one week. */
function weeklySessionsFor(
  week: FotoFillWeekInput,
  discipline: string,
  baseline: Record<string, number>,
  typeFactors: Record<string, number>,
): number {
  const coachValue = week.planned_sessions_by_discipline?.[discipline];
  if (coachValue != null && Number.isFinite(coachValue) && coachValue >= 0) {
    return Math.round(coachValue);
  }
  const base = baseline[discipline] ?? 0;
  const factor =
    week.microcycle_type != null ? (typeFactors[week.microcycle_type] ?? 1.0) : 1.0;
  return Math.max(0, Math.round(base * factor));
}

/**
 * DIFERENCIACIÓN DE ZONAS POR TIPO DE SEMANA — mata el "2N-3B-3C idéntico cada
 * semana". El % base de zona lo fija la metodología por FASE (Cejuela); aquí,
 * al REPARTIR las sesiones de la semana, desplazamos el peso según el CARÁCTER
 * del microciclo, como hace un entrenador:
 *   - REC (descarga):    el recorte cae en el AERÓBICO; la calidad se conserva
 *                        y por tanto SUBE su peso relativo (ver P8 abajo).
 *   - RECU (desc. TOTAL): casi todo fácil, se retira el HIT — la EXCEPCIÓN.
 *   - IMPACTO (calidad/pico): algo más de zona alta (la sesión dura del bloque).
 *   - CARGA:             distribución base de la fase (sin sesgo).
 *   - AJUSTE (taper):    leve descarga de intensidad.
 *
 * ── P8: en la descarga se recorta VOLUMEN AERÓBICO, nunca calidad ───────────
 * [evidencia] Los factores de REC NO son heurística: salen de medir 2 años del
 * entrenador destinatario (docs/specs/importacion-historico-coach/
 * metodologia-destilada.md, principio P8). En sus 11 semanas de descarga:
 *     volumen total ×0,67 · horas EN sesiones de calidad ×0,84-0,93 ·
 *     horas SIN calidad ×0,55-0,62
 * En 10 de 11 sigue prescribiendo Z4+; en 6 llega hasta Z8. Y el % de tiempo
 * ejecutado en zonas altas SUBE (+2,6pp de media) — porque lo que desaparece
 * es el rodaje, no las series.
 *
 * De ahí salen los números, como IDENTIDAD y no como ajuste a ojo: la magnitud
 * total del recorte la aplica `MICROCYCLE_TYPE_FACTORS.REC` (=0,67), así que
 * este mapa solo tiene que expresar la COMPOSICIÓN, es decir cuánto se desvía
 * cada banda de ese recorte medio:
 *     low  = 0,58 / 0,67 ≈ 0,87   (el aeróbico cae MÁS que la media)
 *     mid  = 0,88 / 0,67 ≈ 1,31   (la calidad cae MENOS → sube su share)
 *     high = 0,88 / 0,67 ≈ 1,31
 * Multiplicado por el factor de volumen, el resultado reproduce las tres
 * proporciones medidas. NOTA (17-oct-2026): `MICROCYCLE_TYPE_FACTORS.REC`
 * vale ahora 0,70 (la descarga por defecto de `factor-de-descarga.ts`); la
 * composición de esta tabla NO se ha recalibrado a propósito —el reparto por
 * zonas de la descarga es doctrina suya y no entraba en la decisión—, así que
 * el aeróbico queda ≈ 0,61 y la calidad ≈ 0,92 del volumen de carga, aún
 * dentro de sus bandas medidas. NOTA: `allocateByWeights`/`modulateZoneTargetsByType`
 * renormalizan a 100, así que la proporción exacta que sale depende un poco de
 * lo aeróbica que sea la mezcla base (barrido: calidad 0,86-0,95, aeróbico
 * 0,57-0,63) — dentro o al borde de las bandas medidas en todos los casos.
 * `mid` cubre Z3-Z4 y la medición del coach era sobre Z4+: Z3 (tempo) queda
 * incluido en el trato de "calidad", una sobre-inclusión menor y consciente.
 *
 * RECU conserva los factores agresivos ANTERIORES a propósito: es la vía de
 * DESCARGA TOTAL (la semana de Navidad del histórico, la única de las 11 que
 * sí bajó la intensidad). Excepción explícita, no comportamiento por defecto.
 * [heuristica] IMPACTO/AJUSTE siguen siendo magnitudes de ingeniería.
 *
 * NO altera el % objetivo almacenado (la metodología manda la fase); solo el
 * reparto semanal concreto.
 *
 * ── QUÉ PARTE DE ESTA TABLA LLEGA A LAS SESIONES (leer antes de tocarla) ────
 * Esta tabla gobierna DOS vistas del mismo dato, y NO por el mismo camino:
 *   · % de TIEMPO (`modulateZoneTargetsByType`): la aplica entera y renormaliza
 *     → aquí sí se ven las tres bandas moverse unas contra otras.
 *   · SESIONES (`allocateSessionsByZone`): reparte en DOS BOLSAS separadas
 *     —calidad (Z3+) y aeróbico (Z1/Z2)— y `allocateByWeights` es INVARIANTE A
 *     ESCALA, así que un factor uniforme DENTRO de una bolsa se cancela. Y la
 *     frontera low|mid de `zoneBandFor` coincide EXACTAMENTE con la frontera
 *     entre bolsas. Consecuencia: de esta tabla, el reparto de sesiones solo
 *     "oye" las diferencias INTERNAS de cada bolsa (mid vs high, y Z1 vs Z2 —
 *     que hoy no existen porque la tabla es por banda). Todo lo que dice sobre
 *     AERÓBICO vs CALIDAD —que para REC es TODO su contenido: low 0,87 contra
 *     mid/high 1,31— se anula aquí.
 * Quien traduce ese sesgo aeróbico↔calidad a SESIONES es
 * `QUALITY_FRACTION_BY_TYPE` (cuántas sesiones caen en cada bolsa). Si tocas los
 * factores de esta tabla, mira si el multiplicador de allí sigue siendo
 * coherente: divergieron una vez en silencio (ver el bloque BUG de allí) y la
 * foto de una REC salía byte-idéntica a la de una CARGA mientras la fila de %
 * sí mostraba la descarga.
 */
const ZONE_TYPE_SHIFT: Record<string, { low: number; mid: number; high: number }> = {
  CARGA: { low: 1.0, mid: 1.0, high: 1.0 },
  AJUSTE: { low: 1.08, mid: 0.95, high: 0.8 },
  IMPACTO: { low: 0.9, mid: 1.1, high: 1.28 },
  REC: { low: 0.87, mid: 1.31, high: 1.31 },
  RECU: { low: 1.42, mid: 0.55, high: 0.28 },
  // ENTRADA (carga suave, la primera semana del ciclo siguiente): reparto de
  // CARGA; lo que la hace suave es su factor de volumen, no la composición.
  ENTRADA: { low: 1.0, mid: 1.0, high: 1.0 },
};

/** Z1-Z2 = baja (fácil); Z3-Z4 = media (tempo/umbral); Z5-Z8 = alta (HIT). */
function zoneBandFor(zone: string): "low" | "mid" | "high" {
  if (zone === "Z1" || zone === "Z2") return "low";
  if (zone === "Z3" || zone === "Z4") return "mid";
  return "high";
}

/**
 * Zona DURA (Z4+): umbral/VO2/anaeróbico — la calidad "de verdad" (el scheduler
 * la limita por días entrenables). OJO: es DISTINTA de la banda "mid" de
 * `zoneBandFor`, que agrupa Z3 (tempo) con Z4 (umbral) solo para los sesgos de
 * % de tiempo. Aquí Z3 NO es dura: una sesión de tempo no es calidad de intensidad.
 */
function isHardZone(zone: string): boolean {
  return isHighIntensityZone(zone);
}

/**
 * Nº de zona para ORDENAR (`"Z6"` → 6; de un rango, su extremo alto). `-1` si
 * el código no lleva dígitos, para que nunca gane un "más alta".
 *
 * Existe porque este módulo comparaba códigos de zona como STRINGS
 * (`zone > topZone.zone`): funciona por accidente mientras todas sean de un
 * dígito y se rompe con `"Z10"` o con un rango — el mismo modo de fallo que el
 * `replace(/\D/g, "")` que el dominio acaba de erradicar.
 */
function zonaN(zone: string): number {
  return zoneNumber(zone) ?? -1;
}

/** Factor de peso de una zona según el tipo de microciclo (1.0 = sin sesgo). */
export function microcycleTypeZoneWeightFactor(
  microcycleType: string | null | undefined,
  zoneCode: string,
): number {
  if (microcycleType == null) return 1;
  const row = ZONE_TYPE_SHIFT[microcycleType];
  return row ? row[zoneBandFor(zoneCode)] : 1;
}

/**
 * Modula un reparto de % de TIEMPO por zona según el TIPO de microciclo y
 * renormaliza a 100 — para que el % MOSTRADO/usado de una semana REC/AJUSTE
 * refleje su intensidad real (fácil) y no el % plano de la fase. Es la MISMA
 * dirección que aplica el reparto de sesiones (`microcycleTypeZoneWeightFactor`),
 * así la fila de zonas de la foto, el ECO/TSS planeado y las sesiones COINCIDEN
 * (P2 it02: el coach veía "43% a ritmo de carrera" en una REC de sesiones Z1/Z2).
 *
 * NO escribe nada: se aplica al VUELO (display en fetch-foto, cómputo de TSS) —
 * el % persistido sigue siendo el de la fase (idempotente, sin drift). Si alguna
 * fila es override del coach, se respeta el reparto tal cual (no se modula).
 * CARGA/null → sin cambio (factor 1.0 en todas las bandas).
 */
export function modulateZoneTargetsByType<T extends { zone_code: string; target_pct: number; is_manual_override?: boolean }>(
  rows: T[],
  microcycleType: string | null | undefined,
): T[] {
  if (!microcycleType || microcycleType === "CARGA" || rows.length === 0) return rows;
  if (rows.some((r) => r.is_manual_override)) return rows;
  const weighted = rows.map((r) => ({
    r,
    w: Math.max(0, r.target_pct) * microcycleTypeZoneWeightFactor(microcycleType, r.zone_code),
  }));
  const sum = weighted.reduce((a, x) => a + x.w, 0);
  if (sum <= 0) return rows;
  return weighted.map(({ r, w }) => ({ ...r, target_pct: Math.round((w / sum) * 1000) / 10 }));
}

/**
 * ÉNFASIS DE ZONA POR DISCIPLINA — mata el "las 3 disciplinas reparten igual".
 * Un entrenador NO da a la natación el mismo mix de zonas que a la carrera: cada
 * deporte tiene un carácter fisiológico y de coste musculo-esquelético distinto,
 * así que dentro del MISMO % de metodología reparte las sesiones a zonas
 * distintas según la disciplina (redistribuye DENTRO de cada banda: aeróbico
 * Z1/Z2 y calidad Z3+; NO cambia cuántas sesiones son de calidad — eso es
 * DISCIPLINE_QUALITY_FREQ — ni el % de tiempo de la metodología):
 *   - CICLISMO: "motor aeróbico" concéntrico y de bajo daño → carga el Z2 LARGO
 *     (endurance) sobre el Z1-recuperación. VO2 NEUTRO (la banda alta la modula
 *     la capa de DISTANCIA, no esta): el ciclismo tolera VO2 y se recupera rápido.
 *   - CARRERA:  impacto/excéntrico → la calidad al UMBRAL (Z3/Z4), se RECORTA la
 *     banda alta (Z5+ VO2/anaeróbico de alto impacto). Base aeróbica neutra.
 *   - NATACIÓN: técnica + bajo coste → piramidal por VOLUMEN (Z1). VO2 neutro
 *     (su límite es técnico/fatiga previa, no metabólico → no sube Z5+).
 *
 * [evidencia limitada] DIRECCIÓN anclada en fisiología (ver
 * docs/metodologias/reparto-intensidad-por-disciplina.md): concéntrico<excéntrico
 * en daño y recuperación (Chan 2021 Phys Ther Sport; Coratella 2024 EJAP: −16%
 * fuerza a 24h en carrera); carrera = 58-72% de las lesiones del triatleta
 * (Andersen 2022); bajo impacto habilita volúmenes altos de LIT (Solli 2017).
 * [heuristica] Las MAGNITUDES son de ingeniería, conservadoras: NINGÚN estudio
 * publica una tabla de % de zona por disciplina (el único dato observacional,
 * Falk Neto 2021, describe recreativos que lo hacían mal). 1.0 = neutro.
 */
const DISCIPLINE_ZONE_BIAS: Record<string, { Z1: number; Z2: number; mid: number; high: number }> = {
  ciclismo: { Z1: 0.9, Z2: 1.15, mid: 1.0, high: 1.0 },
  carrera: { Z1: 1.0, Z2: 1.0, mid: 1.1, high: 0.85 },
  natacion: { Z1: 1.15, Z2: 1.05, mid: 1.0, high: 1.0 },
};

/** Factor de énfasis de una zona para una disciplina (1.0 = sin sesgo / desconocida). */
export function disciplineZoneBiasFactor(discipline: string, zoneCode: string): number {
  const row = DISCIPLINE_ZONE_BIAS[discipline];
  if (!row) return 1;
  if (zoneCode === "Z1") return row.Z1;
  if (zoneCode === "Z2") return row.Z2;
  return zoneBandFor(zoneCode) === "high" ? row.high : row.mid;
}

/**
 * FRECUENCIA DE CALIDAD POR DISCIPLINA — cuántas sesiones "llave" (Z3+) admite
 * cada deporte, multiplicador sobre qualitySessionCount:
 *   - NATACIÓN ↑: bajo coste sistémico/impacto → tolera MÁS frecuencia de calidad
 *     sin el mismo riesgo de sobrecarga (H4).
 *   - CICLISMO ~: concéntrico, recuperación rápida → permisivo (H1/H3).
 *   - CARRERA ↓: impacto/excéntrico + 58-72% de las lesiones → se PROTEGE de
 *     apilar sesiones duras de impacto (H2, Andersen 2022; Coratella 2024).
 * [evidencia limitada] dirección; [heuristica] magnitudes. La regla de NO apilar
 * dos duras el mismo día la impone session-scheduler (interferencia, H5).
 */
const DISCIPLINE_QUALITY_FREQ: Record<string, number> = {
  natacion: 1.2,
  ciclismo: 1.05,
  carrera: 0.8,
};

/** Multiplicador de frecuencia de calidad para una disciplina (1.0 = neutro). */
export function disciplineQualityFreqFactor(discipline: string): number {
  return DISCIPLINE_QUALITY_FREQ[discipline] ?? 1;
}

/**
 * MODELO DE OBJETIVO DE SESIÓN — una sesión tiene UNA zona objetivo (su serie
 * principal), NO un reparto por % de tiempo. Una sesión de calidad (Z3+) pasa la
 * mayoría de su TIEMPO en Z1/Z2 (calentar + soltar), así que repartir sesiones
 * por % de tiempo redondea la calidad a cero. En su lugar: decidimos cuántas
 * sesiones son "clave" (objetivo Z3+) por FASE y tipo de semana, y las colocamos
 * en su zona objetivo. El % de Cejuela (zone_targets) sigue mandando QUÉ zonas
 * están activas y su énfasis relativo; aquí decidimos CUÁNTAS sesiones apuntan a
 * cada una.
 *
 * [evidencia] Este es el "session-goal approach": clasificar cada sesión por su
 * intensidad/objetivo dominante y contar sesiones — un método reconocido en la
 * literatura (Seiler & Kjerland 2006, Scand J Med Sci Sports 16(1):49-56;
 * Stöggl & Sperlich 2015, Front Physiol 6:295), distinto del "time-in-zone"
 * (% de minutos). El techo práctico de sesiones de ALTA intensidad (Z5+) es
 * ~2/semana en bien-entrenados (Seiler 2010, IJSPP 5(3):276-291); 3+ no aporta
 * y añade estrés. [heuristica] El reparto exacto de nº de sesiones por fase de
 * ABAJO no lo publica ninguna fuente (Cejuela reporta % de tiempo, no nº de
 * sesiones) — son magnitudes de entrenador.
 *
 * Fracción de sesiones de CALIDAD por fase. CLAVE (Casado 2022 IJSPP 17(6):820;
 * Sandbakk 2025 Sports Med Open 11:45 [evidencia]): el NÚMERO de sesiones de
 * calidad es ~ESTABLE toda la temporada (~2-3/sem, o ~1-1.5 por disciplina); lo
 * que se periodiza es la DISTRIBUCIÓN (pirámide→polarizado, bajando volumen de
 * Z2), NO la cantidad. Por eso el count apenas sube por fase — la calidad cambia
 * de ZONA (base→Z3 tempo; específico→Z4/Z5; pico→Z5/Z6), no de cantidad, y eso
 * lo gobierna el % de Cejuela por fase, no este count. Ligero repunte pirámide→
 * polarizado (Casado: ~2→~3). Magnitudes exactas [heuristica].
 */
const QUALITY_FRACTION_BY_PHASE: Record<string, number> = {
  base: 0.28,
  build: 0.32,
  peak: 0.34,
  taper: 0.26,
  maintenance: 0.2,
  transition: 0.1,
};

/**
 * Multiplicador de la fracción de calidad por tipo de microciclo.
 *
 * Es la ÚNICA palanca que mueve el reparto AERÓBICO↔CALIDAD de la foto de
 * SESIONES: `ZONE_TYPE_SHIFT` no puede hacerlo (su sesgo entre bandas se cancela
 * al repartir en dos bolsas — ver el bloque "QUÉ PARTE DE ESTA TABLA LLEGA A LAS
 * SESIONES" allí). Este mapa decide cuántas sesiones caen en la bolsa de calidad.
 *
 * REC [evidencia — P8, docs/specs/importacion-historico-coach/
 * metodologia-destilada.md]: en las 11 semanas de descarga del entrenador
 * destinatario el NÚMERO de sesiones de calidad se MANTIENE (×0,94-1,04). No se
 * recorta la calidad para bajar la carga: se recorta el volumen aeróbico.
 *
 *   BUG (corregido 2026-07-31) — aquí ponía REC = 1.0, leyendo literalmente "se
 *   mantiene". Pero este multiplicador NO fija un número de sesiones: escala una
 *   FRACCIÓN de un total que `weeklySessionsFor` YA cortó ×0,67
 *   (`MICROCYCLE_TYPE_FACTORS.REC`). Con 1.0 el nº de sesiones de calidad salía
 *   ×0,67 — justo lo que P8 dice que el entrenador NO hace. Y como CARGA también
 *   vale 1.0, a los recuentos reales (2-3 sesiones/disciplina) el `Math.round`
 *   de `qualitySessionCount` colapsaba ambas al mismo entero: la foto de una REC
 *   salía BYTE-IDÉNTICA a la de una CARGA mientras la fila de % de tiempo sí
 *   mostraba más calidad relativa. Dos vistas del mismo dato contradiciéndose.
 *
 *   El valor NUEVO no es una recalibración a ojo: se DERIVA de la misma fuente
 *   que la vista de % (`ZONE_TYPE_SHIFT.REC`), que es donde vive la composición
 *   medida. El sesgo calidad/aeróbico de esa tabla es mid/low = 1,31/0,87 ≈
 *   1,506 → ese es el multiplicador. Contraste INDEPENDIENTE: para conservar el
 *   count sobre un total ya cortado ×0,67 hace falta 1/0,67 ≈ 1,493. Las dos
 *   rutas coinciden al 1% — no hay número nuevo, hay una identidad que no se
 *   estaba aplicando.
 *
 * Coherencia del resto (mid/low de `ZONE_TYPE_SHIFT` vs este mapa): CARGA
 * 1,00 vs 1,00 (exacto) · IMPACTO 1,22 vs 1,20 · AJUSTE 0,88 vs 0,85 — ya casi
 * idénticos. Se dejan como literales: son [heuristica] (magnitudes de
 * ingeniería, no medidas como P8) y derivarlos solo movería redondeos sin
 * ganar doctrina. RECU = 0.2 es la EXCEPCIÓN deliberada —descarga TOTAL tipo
 * Navidad—, por DEBAJO de su propio mid/low (0,39): la única vía en la que sí
 * baja el número de estímulos de calidad.
 */
const QUALITY_FRACTION_BY_TYPE: Record<string, number> = {
  CARGA: 1.0,
  IMPACTO: 1.2,
  AJUSTE: 0.85,
  // DERIVADO, no literal (≈1,506): si P8 recalibra la composición de la
  // descarga, el reparto de sesiones la sigue solo. Mismo pacto de fuente única
  // que `MICROCYCLE_TYPE_FACTORS` — que existe precisamente porque una COPIA de
  // esos factores ya divergió en silencio una vez (ver su docstring).
  REC: ZONE_TYPE_SHIFT.REC.mid / ZONE_TYPE_SHIFT.REC.low,
  RECU: 0.2,
  ENTRADA: 1.0,
};

/** Tope realista de sesiones de calidad por disciplina/semana + default. [heuristica] */
const MAX_QUALITY_SESSIONS = 3;
const DEFAULT_QUALITY_FRACTION = 0.25;

/**
 * ── PUNTO DE CALIBRACIÓN ────────────────────────────────────────────────────
 * El reparto contra el que están calibradas las DOS constantes de este módulo
 * que traducen % de TIEMPO a nº de SESIONES (`AEROBIC_SESSION_WEIGHT` y
 * `QUALITY_FRACTION_BY_PHASE`).
 *
 * [medido] Es el reparto REAL de la metodología por defecto del entrenador
 * (`cejuela`, `methodology_zone_templates`, `distance_band = 'all'`), leído de la
 * BD el 2026-08-13:
 *
 *     fase   Z1   Z2   calidad (Σ Z3+)   quality_sessions_per_week
 *     base   18   70        12                    1
 *     build  15   68        17                    2
 *     peak   15   63        22                    2
 *     race   15   63        22                    1  (descarga)
 *
 * El `Z1 ~18 / Z2 ~70` que YA citaba el docstring de `AEROBIC_SESSION_WEIGHT` es
 * exactamente la fila `base`: no es un número nuevo, es el que estaba implícito
 * y ahora está escrito.
 *
 * PARA QUÉ SIRVE (docs/specs/intencion-mesociclo/fase3-reparto-por-bloque.md
 * §1.2, "las tres muertes"): las constantes de conversión dejan de **sustituir**
 * al % declarado y pasan a ser un **divisor** suyo. En este reparto de
 * referencia el resultado es IDÉNTICO al de antes (identidad, no recalibración);
 * cualquier otro reparto —otra metodología, o el que declare el coach para un
 * bloque— se separa de él en la MISMA proporción en que su % se separa de esta
 * referencia. Antes, una metodología con 45 % de calidad y otra con 5 %
 * producían el MISMO número de sesiones duras.
 *
 * NO ES DOCTRINA NUEVA, y es recalibrable: si el entrenador cambia su
 * metodología por defecto, esta tabla se vuelve a medir con la misma consulta.
 * Lo que no puede volver a pasar es que el % declarado no entre en el cálculo.
 */
// RE-MEDIDO el 21-oct-2026 tras la migración 20261021130000 (el rodaje pasa a
// Z1): la fila `cejuela` base `all` queda en Z1 70 · Z2 18. Este valor solo lo
// lee `AEROBIC_SESSION_DURATION`, que lo sobrescribe entero con
// `DURACION_TIPICA_SESION_AEROBICA` (doctrina-z1.ts): no mueve ningún reparto.
export const REFERENCE_AEROBIC_PCT: Readonly<Record<string, number>> = { Z1: 70, Z2: 18 };

/** Cuota de calidad (Σ % de Z3+) del reparto de referencia, por fase del PLAN. */
export const REFERENCE_QUALITY_SHARE_PCT: Readonly<Record<string, number>> = {
  base: 12,
  build: 17,
  peak: 22,
  taper: 22,
  race: 22,
  // `mantenimiento`/`transición` no tienen plantilla de zona propia: heredan la
  // referencia de base. Su MENOR cantidad de calidad ya la expresa
  // QUALITY_FRACTION_BY_PHASE — no hace falta contarla dos veces.
  // (`recovery` es la meta-fase que produce `transicion`; `maintenance`/
  // `transition` son las claves que usa QUALITY_FRACTION_BY_PHASE. Se cubren las
  // dos familias porque el vocabulario no está unificado — desajuste
  // preexistente, ver phase-map.ts.)
  recovery: 12,
  maintenance: 12,
  transition: 12,
};
/**
 * Referencia para una semana SIN fase conocida. Media de las cuatro fases del
 * reparto de referencia ((12+17+22+22)/4 ≈ 18) — el punto neutro, igual que
 * `DEFAULT_QUALITY_FRACTION` es el punto neutro de la fracción por fase. Derivada
 * de la tabla de arriba, no un número aparte.
 */
const DEFAULT_REFERENCE_QUALITY_SHARE_PCT = 18;

/**
 * `quality_sessions_per_week` del reparto de referencia, por fase del PLAN
 * (misma fila `cejuela` de arriba). Es el DENOMINADOR que convierte el número
 * declarado por una metodología en un factor relativo, de modo que la
 * metodología de referencia sale ×1 (identidad) y las demás se separan de ella
 * en la proporción en que su doctrina se separa.
 */
export const REFERENCE_QUALITY_SESSIONS_PER_WEEK: Readonly<Record<string, number>> = {
  base: 1,
  build: 2,
  peak: 2,
  taper: 1,
  race: 1,
  recovery: 1,
  maintenance: 1,
  transition: 1,
};
const DEFAULT_REFERENCE_QUALITY_SESSIONS_PER_WEEK = 1;

/**
 * CUOTA DE CALIDAD de una semana — lo que antes entraba como
 * `hasQualityZones: boolean` (muerte 1 de la spec §1.2).
 *
 * Con un booleano, el reparto declarado solo decidía "¿hay alguna zona de
 * calidad activa?": `threshold_sweet_spot` (55 % de calidad en específico) y
 * `polarized_80_20` (17 %) producían EL MISMO número de sesiones duras. Ése es
 * el motivo de que 5 de las 9 metodologías sembradas dieran repartos
 * byte-idénticos.
 */
export interface QualityQuota {
  /**
   * Σ del % de tiempo de las zonas Z3+ de la semana (0..100), tomado del
   * reparto declarado (`microcycle_zone_targets`, ya desplazado por el tipo de
   * microciclo). 0 → la metodología/el coach no abre calidad → 0 duras.
   *
   * Se calcula sobre el % CRUDO, sin el sesgo por disciplina: `DISCIPLINE_ZONE_BIAS`
   * documenta explícitamente que redistribuye DENTRO de cada banda y "NO cambia
   * cuántas sesiones son de calidad — eso es DISCIPLINE_QUALITY_FREQ". Ese
   * contrato se mantiene.
   */
  sharePct: number;
  /**
   * `methodology_phase_guidance.quality_sessions_per_week` de la fase de esta
   * semana, TAL CUAL está en la BD. No hace falta convertirlo a "por
   * disciplina": aquí se usa como RAZÓN contra el mismo número del reparto de
   * referencia, así que las unidades se cancelan. Cuando la metodología lo
   * declara ES el canal principal —doctrina explícita, escrita y diferenciada
   * por el entrenador— y sustituye al canal derivado del %.
   *
   * `null`/ausente (metodología sin guía para esa fase, o plan SIN metodología)
   * → se usa `sharePct` contra la referencia. Uno de los dos canales siempre
   * corre: el reparto declarado NUNCA vuelve a entrar como booleano.
   *
   * DECISIÓN ABIERTA DEL ENTRENADOR (spec §6, paso 0): hoy se aplica como
   * OBJETIVO (ancla relativa). Si decide que es un TOPE, el cambio es acotar
   * `n` con él en vez de anclarlo — una línea, aquí.
   */
  sessionsPerWeek?: number | null;
}

/** Nº de sesiones de calidad (objetivo Z3+) para una disciplina en una semana. */
export function qualitySessionCount(
  totalSessions: number,
  phase: string | null | undefined,
  microcycleType: string | null | undefined,
  quality: QualityQuota,
  disciplineFreqFactor: number = 1,
): number {
  if (!(quality.sharePct > 0) || totalSessions <= 1) return 0;
  const fracPhase =
    (phase != null ? QUALITY_FRACTION_BY_PHASE[phase] : undefined) ?? DEFAULT_QUALITY_FRACTION;
  const mult = (microcycleType != null ? QUALITY_FRACTION_BY_TYPE[microcycleType] : undefined) ?? 1.0;

  // ── EL CANAL DEL REPARTO DECLARADO (la muerte 1) ──────────────────────────
  // `fracPhase` sigue gobernando la FORMA de la temporada (Casado 2022 / Sandbakk
  // 2025: el nº de sesiones de calidad es ~estable; lo que se periodiza es la
  // distribución). Lo que se añade es CUÁNTO se desvía esta metodología/bloque
  // del reparto de referencia — que es justo lo que antes se perdía.
  // Canal 1 — el % declarado (siempre corre). Cuánto TIEMPO de la semana es
  // calidad, contra el mismo dato del reparto de referencia.
  const refShare =
    (phase != null ? REFERENCE_QUALITY_SHARE_PCT[phase] : undefined) ??
    DEFAULT_REFERENCE_QUALITY_SHARE_PCT;
  const shareDrive = refShare > 0 ? quality.sharePct / refShare : 1;

  // Canal 2 — el nº declarado por la metodología para esta fase, si lo hay.
  // Contra el mismo dato de la referencia, así que es una RAZÓN sin unidades:
  // da igual si el entrenador lo lee como total semanal o por disciplina.
  const declared = quality.sessionsPerWeek;
  const refDeclared =
    (phase != null ? REFERENCE_QUALITY_SESSIONS_PER_WEEK[phase] : undefined) ??
    DEFAULT_REFERENCE_QUALITY_SESSIONS_PER_WEEK;
  const declaredDrive =
    declared != null && Number.isFinite(declared) && declared >= 0 && refDeclared > 0
      ? declared / refDeclared
      : 1;

  // Los dos canales COMPONEN. Ambos valen 1 en el reparto de referencia, así que
  // la metodología de referencia sale byte-idéntica a antes y las demás se
  // separan por las dos vías en que su doctrina se separa de ella. Los topes
  // estructurales de abajo (MAX_QUALITY_SESSIONS y `totalSessions − 1`) acotan
  // el producto.
  // DECISIÓN ABIERTA DEL ENTRENADOR: si prefiere que uno de los dos MANDE sobre
  // el otro en vez de componer, es cambiar este `*` por un `??`.
  const drive = shareDrive * declaredDrive;

  // El `drive` escala la fracción de calidad SOBRE SUS ODDS, no linealmente.
  // Motivo: `fracPhase` es una PROPORCIÓN (bolsa de calidad / semana), y una
  // proporción no se puede multiplicar por 3,75 — se saldría de 1. Escalando las
  // odds (`f/(1−f)`), el resultado siempre cae dentro de (0,1) y satura suave en
  // vez de estamparse contra `MAX_QUALITY_SESSIONS`, que es lo que aplanaba de
  // nuevo las diferencias justo entre las metodologías más extremas — es decir,
  // justo donde este trabajo tiene que notarse.
  // Con `drive = 1` (el reparto de referencia) devuelve `fracPhase` EXACTO:
  // identidad, no recalibración.
  const odds = fracPhase / Math.max(1e-9, 1 - fracPhase);
  const driven = odds * drive;
  const fracEffective = driven / (1 + driven);

  const n = Math.round(totalSessions * fracEffective * mult * Math.max(0, disciplineFreqFactor));
  // Siempre ≥1 sesión aeróbica; tope realista de calidad.
  return Math.max(0, Math.min(n, MAX_QUALITY_SESSIONS, totalSessions - 1));
}

/**
 * Peso de SESIONES (no de tiempo) para el reparto del aeróbico Z1/Z2. Doctrina
 * docs/metodologias/z1-base-clasificacion.md: Z1 = RECUPERACIÓN = muchas sesiones
 * CORTAS (el suelo, colocadas entre duras); Z2 = BASE aeróbica = el volumen, en
 * POCAS sesiones LARGAS (6-10×400, 20×100, o continuo). Por eso el reparto por %
 * de TIEMPO (Z1 ~18 / Z2 ~70) es erróneo para SESIONES: Z1 debe ser el suelo más
 * poblado. [heuristica] ratio de entrenador; el % de tiempo sigue siendo 88/10/2
 * (Cejuela). Otras zonas (no-low) usan su peso normal.
 */
const AEROBIC_SESSION_WEIGHT: Record<string, number> = { Z1: 1.6, Z2: 1.0 };

/**
 * DURACIÓN TÍPICA RELATIVA de una sesión de cada zona aeróbica — lo que el
 * 1,6/1,0 de arriba codifica DE VERDAD (spec §1.2, muerte 2).
 *
 * DERIVADA, no literal: `duración = % del reparto de referencia / peso de
 * sesiones de referencia`. Con la fila `base` de `REFERENCE_AEROBIC_PCT`
 * (Z1 18 · Z2 70) sale Z1 = 18/1,6 = 11,25 y Z2 = 70/1,0 = 70 — es decir, una
 * sesión de Z2 (base, salida larga) dura ~6,2× lo que una de Z1 (recuperación,
 * corta). Esa es exactamente la doctrina que el docstring de arriba enuncia; el
 * 1,6/1,0 era su forma comprimida, válida SOLO en el reparto de referencia.
 *
 * POR QUÉ IMPORTA: aplicado como CONSTANTE, el 1,6/1,0 **sustituía** al % de la
 * metodología en la bolsa aeróbica — que es el 69 % de las sesiones del plan.
 * Resultado medido (scripts/tmp-simulacion-metodologias.ts, 2026-08-13): las 9
 * metodologías daban Z1 = 35 y Z2 = 44 sesiones, byte-idénticas, con repartos
 * declarados tan distintos como 15/40 (threshold) y 35/60 (daniels). Como
 * DIVISOR, el % vuelve a entrar y la identidad se conserva en la referencia.
 *
 * ── EL 6,2× ESTÁ REFUTADO, Y AUN ASÍ NO SE CAMBIA AQUÍ (2026-08-29) ────────
 * En su corpus las sesiones de Z1 y de Z2 duran lo mismo (nado 1,08× · carrera
 * 0,91× · bici 0,67×), así que el 6,2× no describe nada suyo. Pero sustituirlo
 * por lo medido produciría semanas con MÁS Z2 que Z1 (0,26 : 1) cuando él
 * escribe 14,4 sesiones de Z1 por cada una de Z2 — seis veces más lejos de su
 * práctica que el valor de hoy. La avería está en el reparto de TIEMPO
 * (`REFERENCE_AEROBIC_PCT`), no aquí. El razonamiento entero, con su población
 * y la aritmética, vive en `doctrina-z1.ts` ·
 * `DURACION_TIPICA_SESION_AEROBICA`, que es de donde sale ahora esta tabla:
 * deja de ser una constante mágica derivada de otra y pasa a ser un parámetro
 * de doctrina con su medición al lado. Solo lo recalibra el entrenador.
 *
 * `?? 1` es el mismo guard neutro de antes (inalcanzable: la banda "low" solo la
 * producen Z1/Z2). Si se añadiera una tercera zona aeróbica, su duración típica
 * es doctrina y la pone el entrenador.
 */
const AEROBIC_SESSION_DURATION: Record<string, number> = {
  ...Object.fromEntries(
    Object.entries(AEROBIC_SESSION_WEIGHT).map(([zone, w]) => [
      zone,
      (REFERENCE_AEROBIC_PCT[zone] ?? w) / w,
    ]),
  ),
  ...DURACION_TIPICA_SESION_AEROBICA,
};

/**
 * Peso de SESIONES de una zona aeróbica a partir de su % de TIEMPO declarado.
 * `sesiones ∝ tiempo / duración típica de la sesión de esa zona`.
 *
 * Con `pct` igual al reparto de referencia devuelve exactamente
 * `AEROBIC_SESSION_WEIGHT` (identidad). `allocateByWeights` es invariante a
 * escala, así que solo importa la RAZÓN entre zonas.
 */
export function aerobicSessionWeightFor(zoneCode: string, timePct: number): number {
  const duration = AEROBIC_SESSION_DURATION[zoneCode];
  if (duration == null || !(duration > 0)) return Math.max(0, timePct);
  return Math.max(0, timePct) / duration;
}

/**
 * Reparte `totalSessions` por OBJETIVO de zona: `nQuality` sesiones en zonas Z3+
 * (por peso relativo), el resto en el aeróbico Z1/Z2 (por peso de SESIONES, con
 * Z1-recuperación como suelo). Devuelve un array alineado con `zones`. Así las
 * zonas de calidad se pueblan aunque su % de TIEMPO sea pequeño, Z1 es la base
 * más poblada, y la calidad sube de zona conforme avanza el macro.
 */
/**
 * Umbral (peso post-shift ≈ % tiempo) a partir del cual Z2 tiene GARANTIZADA
 * ≥1 sesión en la semana. [heuristica] ~25% de tiempo pre-shift; evita el
 * monocultivo argmax del it01: con Z2=40-46% del tiempo la foto mostraba 0
 * sesiones cuyo objetivo fuera Z2 (todo el aeróbico caía en Z1 por
 * AEROBIC_SESSION_WEIGHT) — contradicción interna y sin salida larga Z2.
 */
const Z2_COVERAGE_MIN_WEIGHT = 20;

/**
 * Fases de INTENSIDAD (PlanPhase) donde la calidad debe aterrizar en una zona
 * DURA (Z4+) antes que en Z3: `build` (especifico) y `peak` (pico). En estas
 * fases un entrenador NO deja la calidad de la carrera/bici en tempo (Z3) todo
 * el bloque — el objetivo específico es umbral/VO2 (Cejuela: la fase específica
 * mueve la calidad a Z4/Z5). En `base` la calidad SÍ es tempo (Z3) y en `taper`
 * manda el opener; por eso NO llevan suelo duro. [P1 it13]
 */
const HARD_FLOOR_PHASES = new Set<string>(["build", "peak"]);

/**
 * ROTACIÓN DE FRANJA ESCASA (bugfix/taper-sin-intensidad, auditoría
 * plan-olimpico-revision) — fuera de `HARD_FLOOR_PHASES` (base y taper) y en
 * el eje aeróbico Z1↔Z2 (todas las fases), la cobertura de la(s) plaza(s)
 * escasa(s) ordenaba por PESO PURO (`b.w - a.w`) o por un suelo fijo (Z2). Con
 * el mismo % objetivo semana tras semana, eso da SIEMPRE la misma ganadora —
 * no por doctrina, sino porque el orden de un array no cambia solo. Confirmado
 * con datos reales de dos planes del coach: taper olímpico, Z4 (10,3% objetivo)
 * se quedaba con el 100% de la plaza de calidad cada semana y Z1 (21,3%, la
 * mayor entre las que quedaban a cero), Z3 (7,2%) y Z5-7 (12,8%) a CERO; taper
 * Ironman, Z3 (28,5%) igual sobre Z4 (19,4%, a cero); base olímpico, Z3 (8%)
 * triplicado (26,2% real) sobre Z4 (6%, hundido a 3,8%).
 *
 * Regla — no reparte por igual, reparte por TURNOS entre quienes de verdad
 * compiten: entre las zonas cuyo peso es al menos `ratio` del peso de la
 * líder ("franja escasa"), la prioridad ROTA por `weekIndex` (el mismo índice
 * GLOBAL de semana que ya usa la rotación de disciplinas protegidas más abajo
 * — spec fase2-disciplinas-y-fuerza §2.2: NO se trocea por mesociclo/fase,
 * para no romper esa garantía ya probada). Con 1 sola semana (weekIndex=0) la
 * rotación no mueve nada (offset 0): reduce exactamente a "manda el peso",
 * igual que antes — el cambio de comportamiento SOLO aparece en bloques de
 * ≥2 semanas, que es donde el monocultivo permanente ocurre de verdad. Una
 * zona muy por debajo de la líder (p.ej. un Z5 individual de un grupo Z5-7
 * repartido, frente a un Z4 que se lleva el doble) se queda fuera, exactamente
 * como hoy: esto NO es "que todos tengan algo", es "que quien compita de
 * verdad tenga su turno".
 */
export function rotateScarceBand<T extends { w: number }>(
  sortedByWeightDesc: readonly T[],
  weekIndex: number,
  ratio: number,
): T[] {
  const arr = [...sortedByWeightDesc];
  if (arr.length <= 1) return arr;
  const leaderW = arr[0]!.w;
  if (!(leaderW > 0)) return arr;
  let bandEnd = 1;
  while (bandEnd < arr.length && arr[bandEnd]!.w >= leaderW * ratio) bandEnd += 1;
  if (bandEnd <= 1) return arr; // nadie más disputa la plaza de verdad — sin cambios
  const band = arr.slice(0, bandEnd);
  const rest = arr.slice(bandEnd);
  const offset = ((weekIndex % band.length) + band.length) % band.length; // guarda weekIndex<0
  return [...band.slice(offset), ...band.slice(0, offset), ...rest];
}

/**
 * Umbral de "disputa de verdad" para `rotateScarceBand`: una zona necesita
 * pesar al menos la MITAD que la líder para contar como competidora (y por
 * tanto turnarse la(s) plaza(s) escasa(s)) — por debajo, se trata como ruido
 * y se queda fuera, igual que hoy. [heurística — magnitud de ingeniería, NO
 * doctrina medida; el coach puede recalibrarla]. Verificado contra los 3
 * casos reales de la auditoría (no ajustado a ellos): Z1/Z2 en aeróbico
 * (ratio 0,57-0,80 según disciplina), Z3/Z4 en calidad taper Ironman (0,68) y
 * base olímpico (0,75) — todos caen holgadamente por encima de 0,5, así que
 * el umbral no es un fit fino a estos casos concretos.
 */
const ROTATE_SCARCE_BAND_RATIO = 0.5;

function allocateSessionsByZone(
  totalSessions: number,
  zones: { zone_code: string; weight: number }[],
  phase: string | null | undefined,
  microcycleType: string | null | undefined,
  zoneBias: (zoneCode: string) => number = () => 1,
  qualityFreqFactor: number = 1,
  enforceVo2Floor: boolean = false,
  weekIndex: number = 0,
  qualitySessionsPerWeek: number | null = null,
): number[] {
  if (totalSessions <= 0 || zones.length === 0) return new Array(zones.length).fill(0);
  const isQuality = zones.map((z) => zoneBandFor(z.zone_code) !== "low");
  // CUOTA de calidad de la semana (muerte 1): el reparto declarado entra como
  // CANTIDAD (Σ % de Z3+), no como booleano.
  //
  // Sobre el % CRUDO, y por DOS razones:
  //   - el sesgo por disciplina redistribuye DENTRO de cada banda y tiene
  //     prohibido cambiar CUÁNTAS sesiones son de calidad (ver DISCIPLINE_ZONE_BIAS);
  //   - `z.weight` YA trae aplicado `microcycleTypeZoneWeightFactor`, y el sesgo
  //     aeróbico↔calidad de esa tabla es la MISMA medición de la que se deriva
  //     `QUALITY_FRACTION_BY_TYPE` (ver su docstring: REC = mid/low de
  //     ZONE_TYPE_SHIFT). Contarlo aquí Y allí sería contar dos veces la misma
  //     descarga. Se deshace dividiendo por el mismo factor.
  let totalPct = 0;
  let qualityPct = 0;
  for (let i = 0; i < zones.length; i += 1) {
    const zone = zones[i]!;
    const typeFactor = microcycleTypeZoneWeightFactor(microcycleType, zone.zone_code);
    const w = Math.max(0, zone.weight) / (typeFactor > 0 ? typeFactor : 1);
    totalPct += w;
    if (isQuality[i]) qualityPct += w;
  }
  const qualitySharePct = totalPct > 0 ? (100 * qualityPct) / totalPct : 0;
  let nQuality = qualitySessionCount(
    totalSessions,
    phase,
    microcycleType,
    { sharePct: qualitySharePct, sessionsPerWeek: qualitySessionsPerWeek },
    qualityFreqFactor,
  );
  // SUELO DE OPENER en el TAPER: ≥1 sesión de calidad (corta, a ritmo de
  // competición) en la semana de afilamiento — no se llega al evento A sin
  // tocar ritmo (P2 it02: el 10k competía tras 2 semanas todo Z1/Z2). Con pocas
  // sesiones la calidad redondeaba a 0; el suelo la garantiza. Con ≥1 sesión
  // (no ≥2): si el cap del taper dejó una disciplina en 1 sola sesión, ESA
  // sesión es el opener corto — antes quedaba Z2 y la disciplina no ensayaba
  // ritmo (regresión de H4 it04: natación/bici del sprint sin Z4). No RECU.
  if (phase === "taper" && qualitySharePct > 0 && totalSessions >= 1 && microcycleType !== "RECU" && nQuality < 1) {
    nQuality = 1;
  }
  // El sesgo por disciplina redistribuye DENTRO de cada banda (no cambia nQuality).
  const qWeights = zones.map((z, i) =>
    isQuality[i] ? Math.max(0, z.weight) * zoneBias(z.zone_code) : 0,
  );
  // Aeróbico (Z1/Z2): peso de SESIONES, DERIVADO del % de tiempo (muerte 2).
  //
  // Antes: `AEROBIC_SESSION_WEIGHT[z.zone_code] * zoneBias(...)` — una CONSTANTE
  // que SUSTITUÍA al % declarado en el 69 % de las sesiones del plan. El
  // comentario que vivía aquí prohibía explícitamente multiplicar por `z.weight`
  // "para revivirlo", y tenía razón en el motivo (multiplicar invierte la
  // doctrina: Z2, con ~70 % del tiempo, aplastaría al Z1-suelo) pero la
  // conclusión era la equivocada. La doctrina "Z1 = muchas cortas, Z2 = pocas
  // largas" NO es un reparto: es una CONVERSIÓN de tiempo a sesiones. Aplicada
  // como constante sustituye al input; aplicada como DIVISOR lo transforma —
  // que es lo que hace `aerobicSessionWeightFor` (sesiones ∝ tiempo / duración
  // típica de la sesión de esa zona).
  //
  // En el reparto de referencia (Z1 18 / Z2 70) devuelve exactamente 1,6 y 1,0:
  // identidad, no recalibración. Con cualquier otro reparto —otra metodología, o
  // el que declare el coach para ese bloque— el % vuelve a decidir.
  //
  // El sesgo "low" de `ZONE_TYPE_SHIFT` sigue sin mover NADA aquí (es uniforme
  // en Z1 y Z2 y `allocateByWeights` es invariante a escala); su camino real de
  // efecto sigue siendo `QUALITY_FRACTION_BY_TYPE`. Lo mismo vale para un
  // `zoneBias` uniforme sobre la banda baja.
  const aWeights = zones.map((z, i) =>
    isQuality[i]
      ? 0
      : aerobicSessionWeightFor(z.zone_code, Math.max(0, z.weight)) * zoneBias(z.zone_code),
  );

  // Fases de INTENSIDAD (build/peak): la calidad aterriza en una zona DURA (Z4+)
  // antes que en Z3 (HARD_FLOOR_PHASES). Fuera de ellas (base=tempo, taper=
  // opener) manda el peso.
  const wantsHardFloor = phase != null && HARD_FLOOR_PHASES.has(phase);

  // ── SUELO DE VO2 (P0 corta/olímpico) ──────────────────────────────────────
  // En distancias CORTAS la banda alta (Z5+ = VO2max/anaeróbico) ES específica de
  // la prueba, pero el modelo session-goal deja nQuality≈1 y esa única dura cae
  // SIEMPRE en Z4 (el suelo del umbral, ascendente): un % de Z5+ pequeño no
  // materializa ni UNA sesión y el olímpico no muestra NADA por encima del 2º
  // umbral en TODO el plan. Aquí, SOLO en corta (`enforceVo2Floor`), en fases de
  // intensidad (build/peak) y en semanas de TRABAJO (CARGA/IMPACTO), garantizamos
  // ≥1 sesión en la zona VO2 = Z5 (VO2max) si está activa, y si no la Z5+ activa
  // MÁS BAJA (la más cercana al VO2) — NUNCA Z6/Z7/Z8 (anaeróbico/neuromuscular,
  // marginales en olímpico). COEXISTE con el suelo de Z4: subimos el presupuesto
  // de calidad para que quepan AMBOS (1 Z4 + 1 Z5+)
  // y la sesión extra se toma del AERÓBICO (aLeft baja), NUNCA del umbral. NO
  // aplica en REC/RECU (recuperación) ni en larga/'all' (su pico sin Z5+ es
  // correcto: ritmo de competición = umbral). El cap de duras por agenda sigue
  // mandando aguas abajo: si no caben, la banda alta (la más alta) es la primera
  // en degradarse — el umbral se preserva. Solo reparte SESIONES sobre el % ya
  // sembrado (is_manual_override se respeta aguas arriba, en fill-empty).
  const wantsVo2Floor =
    enforceVo2Floor &&
    wantsHardFloor &&
    (microcycleType === "CARGA" || microcycleType === "IMPACTO" || microcycleType === "ENTRADA");
  let vo2Code: string | null = null;
  let lowestHardCode: string | null = null;
  if (wantsVo2Floor) {
    for (let i = 0; i < zones.length; i += 1) {
      const code = zones[i]!.zone_code;
      if (!isQuality[i] || qWeights[i]! <= 0 || !isHardZone(code)) continue;
      if (lowestHardCode == null || code < lowestHardCode) lowestHardCode = code;
      // Z5 (VO2max) es el objetivo: la zona VO2 = la Z5+ activa MÁS BAJA (Z5 si
      // está activa; si no, la más cercana al VO2). En olímpico el trabajo
      // específico de alta intensidad es VO2max, NO Z6/Z7/Z8 (anaeróbico/
      // neuromuscular, marginales en corta) → nunca la más alta.
      if (/^Z[5-8]$/.test(code) && (vo2Code == null || code < vo2Code)) vo2Code = code;
    }
    if (vo2Code != null) {
      // Umbral (Z4) y VO2 (Z5+) distintos → 2 duras (1 c/u); si la única dura
      // activa YA es la VO2, basta 1. Acotado por el aeróbico disponible (≥1
      // fácil, totalSessions−1) y el techo de calidad.
      const minFloors = lowestHardCode != null && lowestHardCode !== vo2Code ? 2 : 1;
      nQuality = Math.max(nQuality, Math.min(minFloors, MAX_QUALITY_SESSIONS, totalSessions - 1));
    }
  }

  // ── LOS PESOS REPARTEN; LA COBERTURA SOLO REPARA (muerte 3) ───────────────
  // Antes, una pasada de COBERTURA daba 1 sesión a CADA zona de calidad activa,
  // en orden de prioridad, hasta agotar `nQuality`. Con `nQuality ∈ {1,2}` —el
  // caso normal— `allocateByWeights` NO llegaba a ejecutarse nunca: el % de la
  // metodología solo decidía un remanente que casi siempre estaba vacío. Por eso
  // `threshold_sweet_spot` (35 % de su tiempo en Z3) y `polarized_80_20` (2 %)
  // servían el mismo reparto de duras.
  //
  // Orden nuevo, y las dos garantías previas siguen en pie:
  //   1. SUELOS de doctrina — son garantías, no pesos. En build/peak la primera
  //      plaza es de la zona DURA más baja (umbral, P1 it13: la calidad de la
  //      fase específica no se queda en tempo); con suelo de VO2 activo (corta),
  //      la segunda es de la zona VO2.
  //   2. Los PESOS reparten el resto — aquí es donde el % declarado decide.
  //   3. REPARACIÓN anti-monocultivo (P1 it01: "3×Z6 y 0×Z4" no puede ocurrir),
  //      restringida a las zonas que COMPITEN de verdad (mismo umbral
  //      ROTATE_SCARCE_BAND_RATIO que ya usaba este módulo) y con la misma
  //      rotación por semana, para que con el mismo % semana tras semana no gane
  //      siempre la misma.
  const qAlloc = new Array<number>(zones.length).fill(0);
  let qLeft = nQuality;
  // Orden de cobertura DURA (P1 it13): Z4 (umbral) es el SUELO y va primero; el
  // resto de duras ascendente (Z4<Z5<Z6), así el techo Z5+ se respeta y el % de
  // la metodología manda el remanente. CON suelo de VO2 (corta), la zona VO2
  // (Z5/VO2max, la Z5+ más BAJA) queda en 2ª posición —justo tras el umbral— para
  // que con nQuality=2 salgan 1 Z4 + 1 Z5 (coincide con el orden ascendente
  // natural; explícito por robustez). Si la metodología NO abre ninguna dura, no
  // se inventa: la calidad va a Z3 por peso.
  const qCandidates = zones
    .map((z, i) => ({ i, code: z.zone_code, w: qWeights[i]! }))
    .filter((x) => x.w > 0);
  // (1) SUELOS de doctrina. Fuera de HARD_FLOOR_PHASES (base/taper) no hay
  //     ninguno: ahí manda el peso desde la primera plaza.
  const qFloors: number[] = [];
  if (wantsHardFloor) {
    // Umbral: la zona DURA (Z4+) activa más baja. Si la metodología no abre
    // ninguna dura, no se inventa — la calidad va a Z3 por peso.
    const lowestHard = qCandidates
      .filter((x) => isHardZone(x.code))
      .reduce<{ i: number; code: string } | null>(
        (best, x) => (best == null || x.code < best.code ? { i: x.i, code: x.code } : best),
        null,
      );
    if (lowestHard) qFloors.push(lowestHard.i);
    if (wantsVo2Floor && vo2Code != null) {
      const vo2 = qCandidates.find((x) => x.code === vo2Code);
      if (vo2 && !qFloors.includes(vo2.i)) qFloors.push(vo2.i);
    }
  }
  for (const i of qFloors) {
    if (qLeft <= 0) break;
    qAlloc[i] += 1;
    qLeft -= 1;
  }

  // (2) El RESTO por pesos — el % declarado (metodología o coach) decide.
  if (qLeft > 0) {
    const rest = allocateByWeights(qLeft, qWeights);
    for (let i = 0; i < zones.length; i++) qAlloc[i] += rest[i] ?? 0;
  }

  // (3) ROTACIÓN DE FRANJA ESCASA (anti-monocultivo, P1 it01 +
  //     bugfix/taper-sin-intensidad). El reparto por pesos es correcto cuando
  //     hay plazas para todos, pero cuando NO las hay da SIEMPRE la misma
  //     ganadora, semana tras semana — no por doctrina, sino porque con el mismo
  //     % el argmax no cambia solo. Ése era el caso real de los dos taper del
  //     coach (Z4 al 19,4 % a CERO las 3 semanas frente a un Z3 al 28,5 %).
  //
  //     Regla, la misma de siempre y con el mismo umbral: entre las zonas que
  //     DISPUTAN de verdad (peso ≥ ROTATE_SCARCE_BAND_RATIO × líder), si las
  //     plazas no llegan para todas, rotan por `weekIndex`. Una zona muy por
  //     debajo de la líder se queda fuera, exactamente como antes: esto no es
  //     "que todos tengan algo", es "que quien compita de verdad tenga su turno".
  //     Los SUELOS de doctrina no entran en el sorteo: su plaza está garantizada
  //     y se les descuenta antes de repartir el resto.
  if (nQuality > 0 && qCandidates.length > 1) {
    const leaderW = qCandidates.reduce((m, x) => Math.max(m, x.w), 0);
    const contenders = [...qCandidates]
      .filter((x) => x.w >= leaderW * ROTATE_SCARCE_BAND_RATIO)
      .sort((a, b) => b.w - a.w);
    if (contenders.length > 1) {
      const floorSet = new Set(qFloors);
      const floorSeats = contenders.filter((x) => floorSet.has(x.i)).length;
      const seats = contenders.reduce((s, x) => s + (qAlloc[x.i] ?? 0), 0);
      // Escasez = no alcanza para 1 a cada contendiente. Con holgura no se toca
      // nada: manda el peso, que es lo que declara la metodología/el coach.
      if (seats > floorSeats && seats < contenders.length) {
        for (const x of contenders) qAlloc[x.i] = floorSet.has(x.i) ? 1 : 0;
        const rotating = contenders.filter((x) => !floorSet.has(x.i));
        const order = rotateScarceBand(rotating, weekIndex, ROTATE_SCARCE_BAND_RATIO);
        for (let k = 0; k < seats - floorSeats && k < order.length; k += 1) {
          qAlloc[order[k]!.i] += 1;
        }
      }
    }
  }

  // COBERTURA aeróbica: ≥1 sesión Z2 (base/salida larga) cuando su peso es
  // relevante y hay hueco — la base aeróbica no puede desaparecer de la foto.
  const aAlloc = new Array<number>(zones.length).fill(0);
  let aLeft = totalSessions - nQuality;
  const z1Idx = zones.findIndex((z, i) => !isQuality[i] && z.zone_code === "Z1");
  const z2Idx = zones.findIndex((z, i) => !isQuality[i] && z.zone_code === "Z2");
  const z2Eligible = z2Idx >= 0 && zones[z2Idx]!.weight >= Z2_COVERAGE_MIN_WEIGHT;
  if (z2Eligible && aLeft === 1 && z1Idx >= 0 && aWeights[z1Idx]! > 0) {
    // PLAZA ÚNICA disputada Z1↔Z2 (ver `rotateScarceBand` arriba): el suelo de
    // Z2 de abajo, sin más, le ganaba a Z1 SIEMPRE que quedara 1 solo hueco —
    // es justo lo que dejaba Z1 a CERO cada semana en el taper olímpico real
    // (21,3% objetivo, la mayor entre las zonas que se quedaban a cero)
    // mientras Z2 (48,3%) se lo llevaba TODO. Con ≥2 huecos (aLeft>1) el suelo
    // de Z2 de abajo sigue exactamente igual — este bloque no lo toca.
    // QUIÉN DISPUTA la plaza se decide con los pesos de SESIÓN DE REFERENCIA
    // (la constante), no con los derivados del % de esta semana. No es un
    // descuido: el % ya decide el reparto en cuanto hay ≥2 huecos. Con UN solo
    // hueco, hacer que dispute solo quien tenga más % reproduce el monocultivo
    // por el otro lado — un taper con Z2 al 48 % y Z1 al 21 % dejaría Z1 a CERO
    // las tres semanas, que es exactamente el bug real que esta rotación arregló
    // (y con Z1 al 35 % dejaría a Z2 a cero). Lo que dice la doctrina es que las
    // DOS son estructuralmente relevantes en la vista de sesiones: Z1 el suelo
    // poblado, Z2 la salida larga. Por eso aquí se turnan.
    const byAWeight = [
      { i: z1Idx, w: (AEROBIC_SESSION_WEIGHT.Z1 ?? 1) * zoneBias("Z1") },
      { i: z2Idx, w: (AEROBIC_SESSION_WEIGHT.Z2 ?? 1) * zoneBias("Z2") },
    ].sort((a, b) => b.w - a.w);
    const winner = rotateScarceBand(byAWeight, weekIndex, ROTATE_SCARCE_BAND_RATIO)[0]!;
    aAlloc[winner.i] += 1;
    aLeft -= 1;
  } else if (z2Eligible && aLeft > 0) {
    aAlloc[z2Idx] += 1;
    aLeft -= 1;
  }
  if (aLeft > 0) {
    const rest = allocateByWeights(aLeft, aWeights);
    for (let i = 0; i < zones.length; i++) aAlloc[i] += rest[i] ?? 0;
  }

  return zones.map((_, i) => (qAlloc[i] ?? 0) + (aAlloc[i] ?? 0));
}

/**
 * Computes the full foto grid: one cell per (microcycle, zone, discipline) with
 * a non-zero session count. Cells with zero sessions are omitted.
 */
export function computeZoneDistribution(
  weeks: FotoFillWeekInput[],
  options: FotoFillOptions = {},
): FotoFillCell[] {
  const disciplines = options.disciplines ?? ENDURANCE_DISCIPLINES;
  const baseline = options.baselineWeeklySessions ?? DEFAULT_WEEKLY_SESSIONS_BY_DISCIPLINE;
  const typeFactors = options.typeFactors ?? MICROCYCLE_TYPE_FACTORS;
  const disciplineZoneBias = options.disciplineZoneBias ?? disciplineZoneBiasFactor;
  const disciplineQualityFreq = options.disciplineQualityFreq ?? disciplineQualityFreqFactor;
  const limiterDiscipline = options.limiterDiscipline ?? null;
  // SOLO corta (sprint/olímpico) activa el suelo de VO2 en pico/build (ver
  // allocateSessionsByZone). Larga/'all'/sin banda → comportamiento previo.
  const enforceShortVo2Floor = options.distanceBand === "short";

  const cells: FotoFillCell[] = [];

  // Capacidad de DURAS por semana: días entrenables − salidas largas (bici y
  // carrera reservan su día). El scheduler impone ≤1 dura/día y nunca en día
  // de larga: prescribir más duras que esto deja sesiones sin colocar.
  const daysCount = Math.max(1, Math.min(7, options.availableDaysCount ?? 7));
  const longDisc = disciplines.filter((d) => d === "ciclismo" || d === "carrera").length;
  const nLongs = options.longDayReservations ?? longDisc;
  // Fuente única con el reparto del gimnasio (`sesionesSuavesEstimadas`,
  // reparto-gimnasio.ts): las sesiones que NO son duras son las que pueden
  // compartir día con la fuerza, así que las dos capas tienen que leer el
  // MISMO techo. Antes era esta misma fórmula escrita dos veces.
  const hardCap = topeSesionesDurasPorAgenda(daysCount, nLongs);
  /** Orden de recorte del EXCESO (impacto primero): carrera → ciclismo → natación. */
  const DEMOTE_ORDER = ["carrera", "ciclismo", "natacion"];

  for (let weekIndex = 0; weekIndex < weeks.length; weekIndex += 1) {
    const week = weeks[weekIndex]!;
    // Only zones with a positive % target participate. El peso base es el %
    // objetivo de la fase, desplazado por el TIPO de microciclo (REC→fácil,
    // IMPACTO→calidad) para que el reparto varíe semana a semana.
    const activeZones = week.zone_targets
      .filter((z) => Number.isFinite(z.target_pct) && z.target_pct > 0)
      .map((z) => ({
        zone_code: z.zone_code,
        weight: z.target_pct * microcycleTypeZoneWeightFactor(week.microcycle_type, z.zone_code),
      }));
    if (activeZones.length === 0) continue;
    const activeCodes = new Set(activeZones.map((z) => z.zone_code));

    // Reparto por disciplina de esta semana (en memoria antes de emitir, para
    // poder aplicar el cap de duras CRUZADO entre disciplinas).
    const weekAlloc = new Map<string, Map<string, number>>(); // discipline → zone → sessions
    // `quality_sessions_per_week` entra al motor TAL CUAL, sin repartir entre
    // disciplinas: `qualitySessionCount` lo usa como RAZÓN contra el mismo
    // número del reparto de referencia (`REFERENCE_QUALITY_SESSIONS_PER_WEEK`),
    // así que las unidades se cancelan y da igual si el entrenador lo lee como
    // total semanal o por disciplina — lo que mide es CUÁNTO se separa esta
    // metodología de la de referencia en esa fase.
    const qspwWeek = week.methodology_quality_sessions_per_week;
    const qspwDeclared =
      qspwWeek != null && Number.isFinite(qspwWeek) ? Math.max(0, qspwWeek) : null;
    for (const discipline of disciplines) {
      const sessions = weeklySessionsFor(week, discipline, baseline, typeFactors);
      if (sessions <= 0) continue;

      // 3er argumento (Fase 2c): la SEMANA de la que se pregunta. Los defaults
      // de doctrina lo ignoran; solo lo usa el hook compuesto con la intención
      // por disciplina para saber a qué mesociclo pertenece esta semana.
      const allocation = allocateSessionsByZone(
        sessions,
        activeZones,
        week.phase,
        week.microcycle_type,
        (zoneCode) => disciplineZoneBias(discipline, zoneCode, week.microcycle_id),
        disciplineQualityFreq(discipline, week.microcycle_id),
        enforceShortVo2Floor,
        weekIndex,
        qspwDeclared,
      );
      const byZone = new Map<string, number>();
      for (let i = 0; i < activeZones.length; i += 1) {
        const count = allocation[i] ?? 0;
        if (count > 0) byZone.set(activeZones[i]!.zone_code, count);
      }
      if (byZone.size > 0) weekAlloc.set(discipline, byZone);
    }

    // Cap de duras totales: degrada el EXCESO a Z3 (si activa) o Z2/Z1 —
    // quitando primero de la disciplina con MÁS duras (empate: carrera antes,
    // por coste de impacto — ver reparto-intensidad-por-disciplina.md).
    // SUELO DE INTENSIDAD (P1 it13): el recorte NUNCA baja la ÚLTIMA dura de
    // una disciplina PROTEGIDA (ver `floorProtected` y el `continue` de abajo).
    // CAPACITY-AWARE (P2 it15): "protegida" ya NO significa "todas". Si
    // `hardCap` no llega para dar 1 dura a CADA disciplina que la pide (p.ej.
    // 4 días / 3 deportes → hardCap=2 < 3), ya NO se fuerza 1 a cada una — eso
    // sobre-prescribía (total > hardCap) y el scheduler dejaba sesiones sin
    // colocar (sprint-novato, it15: schedUnplaced=4). En su lugar se PRIORIZA
    // a quién se le protege el suelo (como haría un entrenador con la agenda
    // apretada: un novato de 4 días no necesita 3×Z4 la misma semana). Con
    // capacidad holgada (nº de disciplinas con dura ≤ hardCap) TODAS quedan
    // protegidas: mismo resultado que antes de este fix.
    const hardTotal = () => {
      let n = 0;
      for (const byZone of weekAlloc.values()) {
        for (const [zone, count] of byZone) if (isHardZone(zone)) n += count;
      }
      return n;
    };
    // ── GUARDA DEL SUELO DE VO2 frente al cap (P0 pico-corta, 2026-07-27) ────
    // Reproducido en vivo: olímpico (banda short) con agenda de 4 días →
    // hardCap = 2. El reparto pedía 2×Z4 + el suelo de VO2 añadía 1×Z5, y el
    // recorte de abajo ("degrada desde la zona MÁS ALTA") se comía EXACTAMENTE
    // el Z5 que el suelo acababa de garantizar — pico de corta sin VO2 otra
    // vez, contradiciendo la razón de ser del propio suelo ("en corta la banda
    // alta ES específica de la prueba", ver allocateSessionsByZone ~537).
    // Doctrina: si en pico/build de CORTA solo caben N duras, UNA es la VO2 —
    // con cap=2 → 1×Z5 + 1×Z4 (no 2×Z4); con cap=1 la superviviente es la VO2.
    // Mecánica: la ÚLTIMA sesión GLOBAL en la zona VO2 del suelo (la Z5-Z8
    // activa más baja, mismo criterio que el suelo) no es candidata al demote;
    // esa disciplina ofrece su siguiente dura más alta (p.ej. su Z4). Si nada
    // queda recortable sin romper suelos → `break` (mismo precedente que
    // `floorProtected`). Solo corta + build/peak + CARGA/IMPACTO; el resto de
    // caminos quedan byte-idénticos.
    const vo2GuardActive =
      enforceShortVo2Floor &&
      week.phase != null &&
      HARD_FLOOR_PHASES.has(week.phase) &&
      (week.microcycle_type === "CARGA" || week.microcycle_type === "IMPACTO" || week.microcycle_type === "ENTRADA");
    let vo2ProtectedCode: string | null = null;
    if (vo2GuardActive) {
      for (const z of activeZones) {
        if (!/^Z[5-8]$/.test(z.zone_code) || z.weight <= 0) continue;
        if (vo2ProtectedCode == null || zonaN(z.zone_code) < zonaN(vo2ProtectedCode)) {
          vo2ProtectedCode = z.zone_code;
        }
      }
    }
    /** Sesiones GLOBALES (todas las disciplinas) en una zona esta semana. */
    const globalInZone = (zoneCode: string) => {
      let n = 0;
      for (const byZone of weekAlloc.values()) n += byZone.get(zoneCode) ?? 0;
      return n;
    };
    const demoteTarget = activeCodes.has("Z3") ? "Z3" : activeCodes.has("Z2") ? "Z2" : activeCodes.has("Z1") ? "Z1" : null;
    if (demoteTarget) {
      // ¿A quién se le protege el suelo cuando no caben todas? Prioridad
      // (criterio de entrenador — DISTINTO de DEMOTE_ORDER, que solo ordena
      // el recorte del EXCESO por ENCIMA del suelo, no decide quién lo tiene):
      //   1. La disciplina LIMITADORA del atleta (`limiterDiscipline`), si la
      //      hay — es la que más condiciona el resultado global (rendimiento).
      //   2. Si no hay limitador, la de MÁS frecuencia/volumen esta semana
      //      (más sesiones totales = más central en el plan esta semana; un
      //      novato de 4 días no necesita Z4 en las 3 a la vez).
      //   3. Empate real (mismo volumen, sin limitador) → ROTA por semana
      //      (weekIndex): cada disciplina toca su calidad a lo largo del bloque,
      //      no una SIEMPRE última. Determinista (depende solo de weekIndex).
      // `slice(0, hardCap)` incluye a TODAS cuando caben (nº candidatas ≤
      // hardCap) → idéntico al comportamiento anterior en agenda holgada.
      const floorCandidates = [...weekAlloc.entries()]
        .map(([discipline, byZone]) => {
          let hard = 0;
          let total = 0;
          for (const [zone, count] of byZone) {
            total += count;
            if (isHardZone(zone)) hard += count;
          }
          return { discipline, hard, total };
        })
        .filter((c) => c.hard > 0)
        .sort((a, b) => {
          // GUARDA DEL SUELO DE VO2: la disciplina que lleva la sesión VO2 del
          // suelo ocupa SIEMPRE el primer slot de protección — su dura es la
          // específica de la prueba en pico/build de corta. Sin esto, con
          // agenda apretada podía quedarse fuera del slice(0, hardCap) y el
          // recorte no encontraba nada recortable (break) dejando la semana
          // sobre-prescrita (schedUnplaced) o, peor, recortándole el Z5.
          const aVo2 = vo2ProtectedCode != null && (weekAlloc.get(a.discipline)?.get(vo2ProtectedCode) ?? 0) > 0 ? 0 : 1;
          const bVo2 = vo2ProtectedCode != null && (weekAlloc.get(b.discipline)?.get(vo2ProtectedCode) ?? 0) > 0 ? 0 : 1;
          if (aVo2 !== bVo2) return aVo2 - bVo2;
          const aLimiter = a.discipline === limiterDiscipline ? 0 : 1;
          const bLimiter = b.discipline === limiterDiscipline ? 0 : 1;
          if (aLimiter !== bLimiter) return aLimiter - bLimiter;
          if (b.total !== a.total) return b.total - a.total;
          // Empate real (mismo volumen, sin limitador): ROTA la prioridad por
          // semana para que a lo largo del bloque cada disciplina toque su
          // calidad. El orden estático dejaba a carrera SIEMPRE última (P1 it15:
          // sprint-novato con carrera 0 Z4 las 4 semanas de pico).
          const nDisc = disciplines.length;
          const ra = (disciplines.indexOf(a.discipline) + weekIndex) % nDisc;
          const rb = (disciplines.indexOf(b.discipline) + weekIndex) % nDisc;
          return ra - rb;
        });
      const floorProtected = new Set(floorCandidates.slice(0, hardCap).map((c) => c.discipline));

      const demotePass = (respectFloor: boolean) => {
        let guard = 64;
        while (hardTotal() > hardCap && guard-- > 0) {
          let pick: { discipline: string; zone: string; count: number } | null = null;
          for (const [discipline, byZone] of weekAlloc) {
            let discHard = 0;
            let topZone: { zone: string; count: number } | null = null;
            for (const [zone, count] of byZone) {
              if (!isHardZone(zone) || count <= 0) continue;
              discHard += count;
              // GUARDA DEL SUELO DE VO2: la última sesión GLOBAL en la zona VO2
              // del suelo no es candidata al recorte (ver bloque de arriba) —
              // esta disciplina ofrece su siguiente dura más alta en su lugar.
              if (zone === vo2ProtectedCode && globalInZone(zone) <= 1) continue;
              // Degrada desde la zona dura MÁS ALTA (Z6 antes que Z4).
              // Compara NÚMEROS, no strings: `"Z10" > "Z9"` es false como
              // texto (mismo modo de fallo que el `replace(/\D/g,"")` que este
              // dominio acaba de erradicar), y de un rango hay que mirar el
              // extremo alto, no su primer carácter.
              if (!topZone || zonaN(zone) > zonaN(topZone.zone)) topZone = { zone, count };
            }
            if (discHard <= 0 || !topZone) continue;
            // No toques la ÚLTIMA dura de una disciplina PROTEGIDA: ahí solo se
            // recorta el EXCESO (>1). Una disciplina SIN protección (agenda
            // demasiado apretada para darle suelo — no está entre las
            // `hardCap` prioritarias de `floorProtected`) sí puede bajar a 0:
            // preferible a prescribir más duras de las que caben esta semana.
            if (respectFloor && discHard <= 1 && floorProtected.has(discipline)) continue;
            const better =
              pick == null ||
              discHard > pick.count ||
              (discHard === pick.count &&
                DEMOTE_ORDER.indexOf(discipline) < DEMOTE_ORDER.indexOf(pick.discipline));
            if (better) pick = { discipline, zone: topZone.zone, count: discHard };
          }
          if (!pick) break;
          const byZone = weekAlloc.get(pick.discipline)!;
          byZone.set(pick.zone, (byZone.get(pick.zone) ?? 0) - 1);
          if ((byZone.get(pick.zone) ?? 0) <= 0) byZone.delete(pick.zone);
          byZone.set(demoteTarget, (byZone.get(demoteTarget) ?? 0) + 1);
        }
      };
      demotePass(true);
      // GUARDA DEL SUELO DE VO2, 2ª pasada: con agenda EXTREMA (p.ej. cap=1)
      // el floor por disciplina y el guard del VO2 pueden quedar mutuamente
      // intocables (la Z4 protegida por floor + la Z5 protegida por guard >
      // cap) y la semana quedaría sobre-prescrita. En ese caso la doctrina del
      // pico corto manda: la dura que sobrevive es la VO2 → se repite el
      // recorte SIN el floor por disciplina (el guard del VO2 se mantiene).
      // Solo corre en corta+build/peak+CARGA/IMPACTO con el cap aún violado;
      // el resto de caminos no cambian.
      if (vo2ProtectedCode != null && hardTotal() > hardCap) demotePass(false);
    }

    for (const [discipline, byZone] of weekAlloc) {
      for (const [zone_code, count] of byZone) {
        if (count <= 0) continue;
        cells.push({
          microcycle_id: week.microcycle_id,
          zone_code,
          discipline_code: discipline,
          sessions: count,
        });
      }
    }
  }

  return cells;
}
