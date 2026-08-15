/**
 * Evaluación de la calidad de un plan IA-propuesto para un mesociclo.
 *
 * Función pura. Sin DB, sin IA, sin side effects.
 *
 * Devuelve un score 0-100 ponderado a partir de 6 sub-scores:
 *   ramp_rate          25%  (seguridad del atleta)
 *   taper_compliance   20%  (timing de eventos)
 *   loading_pattern    15%  (estructura del mesociclo)
 *   zone_distribution  15%  (cumplimiento de metodología)
 *   event_proximity    10%  (conflictos entre eventos)
 *   catalog_match      15%  (calidad de selección de plantillas)
 *
 * Reutiliza funciones puras existentes:
 *   - computePeakWeeks (peak-weeks.ts)
 *   - computeEventWindow (event-windows.ts)
 *   - validateEventProximity (event-proximity.ts)
 */

import {
  ALPHA_CTL,
  pasoEwma,
  puntuaRampa,
  rampaExcedeElTope,
  RAMPA_CRITICA_CTL_SEM,
  RAMPA_TOPE_CTL_SEM,
} from "./doctrina-carga";
import { computePeakWeeks, type LoadingPattern, type WeekSlot } from "./peak-weeks";
import {
  computeEventWindow,
  taperWeeksForEvent,
  validateEventLabeling,
} from "./event-windows";
import {
  validateEventProximity,
  type EventInput,
  type ProximityWarning,
} from "./event-proximity";

// ─── Input shape

export type ProposedAssignment = {
  /** Fecha YYYY-MM-DD. */
  date: string;
  /** 1=nat, 2=cic, 3=car, 4=gym. */
  discipline_id: number;
  /** Referencia a workout_blocks. */
  block_id: number;
  /** TSS estimado del entreno. */
  planned_tss: number;
  /** Código de zona principal del block, ej 'Z2'. */
  zone_code?: string;
};

export type CatalogBlock = {
  id: number;
  discipline_id: number;
  zone_id: number;
  zone_code: string;
  level_id: number;
  objective_code: string;
  estimated_tss: number | null;
};

export type ScorePlanInput = {
  proposal: ProposedAssignment[];
  context: {
    mesocycle: {
      start_date: string;
      end_date: string;
      duration_weeks: number;
      loading_pattern: LoadingPattern | null;
      phase: "base" | "build" | "peak" | "race" | "transition" | "maintenance";
    };
    athlete: {
      current_ctl: number;
      weekly_hours_target: number | null;
      age: number | null;
    };
    events: EventInput[];
    /**
     * ej: { Z1: 0.20, Z2: 0.45, Z3: 0.20, Z4: 0.10, Z5: 0.03, Z6: 0.02 }
     */
    methodology_target_distribution: Record<string, number> | null;
    /**
     * Macro phase structure (mesocycle blocks). Enables macro-scope STRUCTURAL
     * scoring (taper presence/duration + phase sequence) instead of the
     * mock-data TSS taper. Only consumed when scope === "macro".
     */
    macro_phases?: Array<{ phase_label: string; duration_weeks: number }>;
  };
  catalog_blocks_used: CatalogBlock[];
  /**
   * Scoring scope:
   *   "macro"  — only structural dimensions (ramp_rate, loading_pattern,
   *              event_proximity) count toward total_score. Dimensions that
   *              require real session data (taper_compliance, zone_distribution,
   *              catalog_match) are computed and appear in the breakdown for
   *              transparency, but are excluded from the weighted average and
   *              their weights are redistributed proportionally.
   *   "full"   — all 6 dimensions contribute to total_score (default).
   *
   * Use "macro" when scoring a macro plan proposal where only structural
   * mesocycle assignments exist (no real sessions, no real catalog blocks).
   */
  scope?: "macro" | "full";
};

// ─── Output shape

export type SubScoreName =
  | "ramp_rate"
  | "taper_compliance"
  | "loading_pattern"
  | "zone_distribution"
  | "event_proximity"
  | "catalog_match";

export type QualityWarning = {
  severity: "critical" | "warning" | "info";
  sub_score: SubScoreName;
  message_es: string;
};

export type ScorePlanOutput = {
  total_score: number;
  breakdown: Record<SubScoreName, number>;
  warnings: QualityWarning[];
};

// ─── Pesos del total

export const WEIGHTS: Record<SubScoreName, number> = {
  ramp_rate: 0.25,
  taper_compliance: 0.2,
  loading_pattern: 0.15,
  zone_distribution: 0.15,
  event_proximity: 0.1,
  catalog_match: 0.15,
};

// ─── Helpers fecha

/**
 * Parsea YYYY-MM-DD a milisegundos UTC. Throws si no es válido.
 */
function parseISODateMs(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) {
    throw new Error(`Fecha inválida: "${iso}". Formato esperado: YYYY-MM-DD.`);
  }
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

const MS_PER_DAY = 86_400_000;

function daysBetween(a: string, b: string): number {
  return Math.round((parseISODateMs(b) - parseISODateMs(a)) / MS_PER_DAY);
}

function addDays(iso: string, days: number): string {
  const ms = parseISODateMs(iso) + days * MS_PER_DAY;
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear().toString().padStart(4, "0");
  const mm = (d.getUTCMonth() + 1).toString().padStart(2, "0");
  const dd = d.getUTCDate().toString().padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Índice de semana (0-based) relativo a `start_date`. Convención: mon-sun
 * implícito porque el cliente ya alinea los mesociclos al lunes. Aquí solo
 * agrupamos por bloques de 7 días desde start_date.
 */
function weekIndex(date: string, startDate: string): number {
  return Math.floor(daysBetween(startDate, date) / 7);
}

// ─── Sub-score 1: ramp_rate

/**
 * Modelo CTL: EWMA de 42 días, con la MISMA alpha que los motores
 * (`ALPHA_CTL` de `doctrina-carga.ts` = `1 - e^(-1/42)`).
 *
 * Antes esta función usaba la aproximación LINEAL `(tss - ctl) / 42`, distinta
 * de la exponencial que usan `pmc.ts` y `coach-metrics.ts` para generar. El
 * juez puntuaba con una fórmula que ningún motor ejecuta: con CTL inicial 50 y
 * 666-669 TSS/semana la lineal leía rampa 7,01 (score 50) donde la exponencial
 * lee 6,93 (score 80) — un tramo entero de diferencia por la fórmula, no por el
 * plan.
 */
type RampResult = {
  score: number;
  warnings: QualityWarning[];
};

function scoreRampRate(input: ScorePlanInput): RampResult {
  const { proposal, context } = input;
  const { mesocycle, athlete } = context;
  const warnings: QualityWarning[] = [];

  if (proposal.length === 0) {
    return {
      score: 0,
      warnings: [
        {
          severity: "critical",
          sub_score: "ramp_rate",
          message_es:
            "Plan vacío: no es posible evaluar la progresión de carga.",
        },
      ],
    };
  }

  // TSS total por semana 0..N-1
  const weeklyTss = new Array<number>(mesocycle.duration_weeks).fill(0);
  for (const a of proposal) {
    const w = weekIndex(a.date, mesocycle.start_date);
    if (w >= 0 && w < weeklyTss.length) {
      weeklyTss[w]! += a.planned_tss;
    }
  }

  // Simulamos CTL día a día. CTL inicial = current_ctl.
  let ctl = Math.max(0, athlete.current_ctl);
  // Snapshots de CTL al inicio de cada semana (índice 0..N).
  const ctlAtWeekStart: number[] = [ctl];

  for (let w = 0; w < weeklyTss.length; w++) {
    const dailyTss = weeklyTss[w]! / 7;
    for (let d = 0; d < 7; d++) {
      ctl = pasoEwma(ctl, dailyTss, ALPHA_CTL);
    }
    ctlAtWeekStart.push(ctl);
  }

  // Ramp/semana = CTL(week_end) - CTL(week_start)  (TSS/día/sem)
  const ramps: number[] = [];
  for (let w = 0; w < weeklyTss.length; w++) {
    const ramp = ctlAtWeekStart[w + 1]! - ctlAtWeekStart[w]!;
    ramps.push(ramp);
  }

  // Score por semana, con los tramos de doctrina (`doctrina-carga.ts`). El
  // corte de aviso es el MISMO tope que el motor se impone al generar
  // (`rampCapPerWeek`): antes el juez penalizaba desde 7 mientras el motor
  // topaba en 8, así que TODO plan de un atleta con CTL ≥ 25 nacía con
  // "riesgo overreaching" — un aviso que salta siempre no informa.
  const weekScores: number[] = ramps.map((r) => puntuaRampa(r));

  for (let i = 0; i < ramps.length; i++) {
    const r = ramps[i]!;
    if (rampaExcedeElTope(r)) {
      warnings.push({
        severity: r > RAMPA_CRITICA_CTL_SEM ? "critical" : "warning",
        sub_score: "ramp_rate",
        message_es: `Semana ${i + 1}: ramp ${r.toFixed(1)} TSS/día/sem, por encima del tope de ${RAMPA_TOPE_CTL_SEM} que el motor se impone — riesgo overreaching.`,
      });
    }
  }

  if (athlete.current_ctl === 0) {
    warnings.push({
      severity: "info",
      sub_score: "ramp_rate",
      message_es:
        "current_ctl=0: la progresión se calcula desde 0; puede subestimar el fitness real del atleta.",
    });
  }

  const score = Math.round(
    weekScores.reduce((s, x) => s + x, 0) / Math.max(1, weekScores.length),
  );

  return { score, warnings };
}

// ─── Sub-score 2: taper_compliance

type TaperResult = {
  score: number;
  warnings: QualityWarning[];
};

function scoreTaperCompliance(input: ScorePlanInput): TaperResult {
  const { proposal, context } = input;
  const { mesocycle, athlete, events } = context;
  const warnings: QualityWarning[] = [];

  if (proposal.length === 0) {
    return { score: 0, warnings: [] };
  }

  // Eventos dentro del rango del mesociclo
  const eventsInRange = events.filter(
    (e) =>
      daysBetween(mesocycle.start_date, e.date) >= 0 &&
      daysBetween(e.date, mesocycle.end_date) >= 0,
  );

  // Solo A y B requieren taper formal.
  const relevant = eventsInRange.filter(
    (e) => e.priority === "A" || e.priority === "B",
  );

  if (relevant.length === 0) {
    return { score: 100, warnings: [] };
  }

  const perEventScores: number[] = [];

  for (const ev of relevant) {
    if (ev.priority === "C") {
      perEventScores.push(100);
      continue;
    }

    const win = computeEventWindow({
      priority: ev.priority,
      distance: ev.distance,
      athlete_age: ev.athlete_age ?? athlete.age,
    });
    // OJO: aquí se pregunta «¿cuándo empieza el recorte fuerte?» (grano DÍA),
    // que NO es «¿cuántas semanas dura el mesociclo de descarga?» (grano
    // SEMANA, `taperWeeksForEvent`, ver scoreMacroStructure más abajo). No hay
    // que reconciliar las dos cifras: el mesociclo baja en rampa y sus primeras
    // semanas aún llevan carga; el recorte del 41-60% son los últimos 10-14
    // días. Un taper de 3 semanas con ventana de 14 días es coherente.
    const taperDays = win.taper_days;
    const expectedReduction = win.volume_reduction; // 0.5 A, 0.3 B

    // Ventana de taper: [ev.date - taper_days, ev.date - 1]
    const taperStart = addDays(ev.date, -taperDays);
    const taperEndExclusive = ev.date;

    // Baseline: misma duración terminando antes del taper (semana previa).
    const baselineEnd = taperStart;
    const baselineStart = addDays(taperStart, -taperDays);

    const actualTss = sumTssInRange(proposal, taperStart, taperEndExclusive);
    const baselineTss = sumTssInRange(proposal, baselineStart, baselineEnd);

    if (baselineTss <= 0) {
      // Sin baseline (evento muy al inicio): score neutral.
      perEventScores.push(70);
      warnings.push({
        severity: "info",
        sub_score: "taper_compliance",
        message_es: `Evento ${ev.id}: sin baseline previo para evaluar el taper; score neutral.`,
      });
      continue;
    }

    const reductionActual = 1 - actualTss / baselineTss;
    const delta = Math.abs(reductionActual - expectedReduction);

    // 100 si delta <= 0.15, baja lineal hasta 0 cuando delta = 0.40
    let evScore: number;
    if (delta <= 0.15) evScore = 100;
    else if (delta >= 0.4) evScore = 0;
    else evScore = Math.round(100 - ((delta - 0.15) / 0.25) * 100);

    perEventScores.push(evScore);

    if (evScore < 70) {
      const severity = evScore < 30 ? "critical" : "warning";
      const reductionPct = (reductionActual * 100).toFixed(0);
      const expectedPct = (expectedReduction * 100).toFixed(0);
      warnings.push({
        severity,
        sub_score: "taper_compliance",
        message_es: `Evento ${ev.id} (prioridad ${ev.priority}): reducción real ${reductionPct}% vs esperada ${expectedPct}% — taper insuficiente o inexistente.`,
      });
    }
  }

  const score = Math.round(
    perEventScores.reduce((s, x) => s + x, 0) /
      Math.max(1, perEventScores.length),
  );

  return { score, warnings };
}

function sumTssInRange(
  proposal: ProposedAssignment[],
  startInclusive: string,
  endExclusive: string,
): number {
  let total = 0;
  for (const a of proposal) {
    if (
      daysBetween(startInclusive, a.date) >= 0 &&
      daysBetween(a.date, endExclusive) > 0
    ) {
      total += a.planned_tss;
    }
  }
  return total;
}

// ─── Sub-score 3: loading_pattern

type LoadingResult = {
  score: number;
  warnings: QualityWarning[];
};

function scoreLoadingPattern(input: ScorePlanInput): LoadingResult {
  const { proposal, context } = input;
  const { mesocycle } = context;
  const warnings: QualityWarning[] = [];

  if (proposal.length === 0) {
    return { score: 0, warnings: [] };
  }

  if (
    mesocycle.loading_pattern === null ||
    mesocycle.loading_pattern === "custom"
  ) {
    return {
      score: 70,
      warnings: [
        {
          severity: "info",
          sub_score: "loading_pattern",
          message_es:
            "Loading pattern no determinable (null o custom); score neutral.",
        },
      ],
    };
  }

  let slots: WeekSlot[];
  try {
    slots = computePeakWeeks({
      duration_weeks: mesocycle.duration_weeks,
      loading_pattern: mesocycle.loading_pattern,
    });
  } catch {
    return {
      score: 70,
      warnings: [
        {
          severity: "info",
          sub_score: "loading_pattern",
          message_es:
            "No se pudo computar el patrón de carga; score neutral.",
        },
      ],
    };
  }

  if (slots.length === 0) {
    return { score: 0, warnings: [] };
  }

  // TSS semanal real
  const weeklyTss = new Array<number>(slots.length).fill(0);
  for (const a of proposal) {
    const w = weekIndex(a.date, mesocycle.start_date);
    if (w >= 0 && w < weeklyTss.length) {
      weeklyTss[w]! += a.planned_tss;
    }
  }

  // Peak TSS observado = max weeklyTss
  const peakObserved = Math.max(...weeklyTss);
  if (peakObserved <= 0) {
    return { score: 0, warnings: [] };
  }

  // Para cada semana: TSS esperado = peakObserved * intensity_multiplier
  // Comparamos pct = real/peakObserved vs multiplier ±15%
  const weekScores: number[] = [];
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i]!;
    const realRatio = weeklyTss[i]! / peakObserved;
    const expected = slot.intensity_multiplier;
    const delta = Math.abs(realRatio - expected);

    let s: number;
    if (delta <= 0.15) s = 100;
    else if (delta >= 0.4) s = 0;
    else s = Math.round(100 - ((delta - 0.15) / 0.25) * 100);

    weekScores.push(s);

    if (delta > 0.15) {
      if (slot.is_peak && realRatio < 0.85) {
        warnings.push({
          severity: "warning",
          sub_score: "loading_pattern",
          message_es: `Semana ${slot.week_number}: pico esperado pero TSS ratio ${(realRatio * 100).toFixed(0)}% (esperado ~100%).`,
        });
      } else if (slot.is_deload && realRatio > 0.65) {
        warnings.push({
          severity: "warning",
          sub_score: "loading_pattern",
          message_es: `Semana ${slot.week_number}: deload faltante (TSS ratio ${(realRatio * 100).toFixed(0)}% vs esperado ~50%).`,
        });
      } else {
        warnings.push({
          severity: "info",
          sub_score: "loading_pattern",
          message_es: `Semana ${slot.week_number}: desvío de carga ${(delta * 100).toFixed(0)}%.`,
        });
      }
    }
  }

  const score = Math.round(
    weekScores.reduce((s, x) => s + x, 0) / Math.max(1, weekScores.length),
  );

  return { score, warnings };
}

// ─── Sub-score 4: zone_distribution

type ZoneResult = {
  score: number;
  warnings: QualityWarning[];
};

function scoreZoneDistribution(input: ScorePlanInput): ZoneResult {
  const { proposal, context, catalog_blocks_used } = input;
  const target = context.methodology_target_distribution;
  const warnings: QualityWarning[] = [];

  if (proposal.length === 0) {
    return { score: 0, warnings: [] };
  }

  if (!target || Object.keys(target).length === 0) {
    return {
      score: 70,
      warnings: [
        {
          severity: "info",
          sub_score: "zone_distribution",
          message_es:
            "Sin distribución objetivo definida; score neutral.",
        },
      ],
    };
  }

  // Mapa de blocks para fallback de zona
  const blockMap = new Map<number, CatalogBlock>();
  for (const b of catalog_blocks_used) blockMap.set(b.id, b);

  // Conteo por zona
  const counts: Record<string, number> = {};
  let total = 0;
  for (const a of proposal) {
    const zone =
      a.zone_code ?? blockMap.get(a.block_id)?.zone_code ?? null;
    if (!zone) continue;
    counts[zone] = (counts[zone] ?? 0) + 1;
    total++;
  }

  if (total === 0) {
    return {
      score: 0,
      warnings: [
        {
          severity: "warning",
          sub_score: "zone_distribution",
          message_es:
            "Ninguna sesión tiene zona identificable; no se puede evaluar distribución.",
        },
      ],
    };
  }

  // Score por zona presente en target
  const zoneScores: number[] = [];
  for (const zone of Object.keys(target)) {
    const real = (counts[zone] ?? 0) / total;
    const expected = target[zone]!;
    const delta = Math.abs(real - expected);
    // 100 - delta*200 → muy estricto. Cap 0.
    const s = Math.max(0, Math.round(100 - delta * 200));
    zoneScores.push(s);

    if (delta > 0.15) {
      warnings.push({
        severity: delta > 0.3 ? "warning" : "info",
        sub_score: "zone_distribution",
        message_es: `Zona ${zone}: ${(real * 100).toFixed(0)}% real vs ${(expected * 100).toFixed(0)}% objetivo (desvío ${(delta * 100).toFixed(0)}%).`,
      });
    }
  }

  const score = Math.round(
    zoneScores.reduce((s, x) => s + x, 0) / Math.max(1, zoneScores.length),
  );

  return { score, warnings };
}

// ─── Sub-score 5: event_proximity

type ProximityResult = {
  score: number;
  warnings: QualityWarning[];
};

function scoreEventProximity(input: ScorePlanInput): ProximityResult {
  const { events } = input.context;
  const proxWarnings: ProximityWarning[] = validateEventProximity(events);

  // ETIQUETADO prioridad↔distancia (`validateEventLabeling`, event-windows.ts).
  // GUARDARRAÍL QUE ESTABA MUERTO: la función existía completa (9 reglas, con
  // severidad `error` para «un Ironman no debería ser C-race»), su hermana
  // `validateEventProximity` sí se consumía aquí, y ella no tenía UN SOLO
  // call-site fuera de su propio test. Un Ironman etiquetado C pasaba el juez
  // con 100/100 en esta dimensión. Se enchufa al MISMO contador: es el mismo
  // eje (el calendario de competición) y la misma escala de severidad.
  const labelWarnings = events.flatMap((e) =>
    validateEventLabeling({ priority: e.priority, distance: e.distance }).map((w) => ({
      level: w.severity,
      message_es: `Evento ${e.id}: ${w.message_es}`,
    })),
  );

  const todos: Array<{ level: "error" | "warning" | "info"; message_es: string }> = [
    ...proxWarnings.map((w) => ({ level: w.level, message_es: w.message_es })),
    ...labelWarnings,
  ];

  let errors = 0;
  let warns = 0;
  let infos = 0;
  for (const w of todos) {
    if (w.level === "error") errors++;
    else if (w.level === "warning") warns++;
    else infos++;
  }

  let score: number;
  if (errors >= 2) score = 0;
  else if (errors === 1) score = 40;
  else if (warns >= 1) score = 70;
  else if (infos >= 1) score = 90;
  else score = 100;

  const warnings: QualityWarning[] = todos.map((w) => ({
    severity:
      w.level === "error"
        ? "critical"
        : w.level === "warning"
          ? "warning"
          : "info",
    sub_score: "event_proximity",
    message_es: w.message_es,
  }));

  return { score, warnings };
}

// ─── Sub-score 6: catalog_match

type CatalogResult = {
  score: number;
  warnings: QualityWarning[];
};

function scoreCatalogMatch(input: ScorePlanInput): CatalogResult {
  const { proposal, catalog_blocks_used } = input;
  const warnings: QualityWarning[] = [];

  if (proposal.length === 0) {
    return {
      score: 0,
      warnings: [
        {
          severity: "critical",
          sub_score: "catalog_match",
          message_es: "Plan vacío: no hay asignaciones que validar contra el catálogo.",
        },
      ],
    };
  }

  const map = new Map<number, CatalogBlock>();
  for (const b of catalog_blocks_used) map.set(b.id, b);

  const perScores: number[] = [];
  for (let i = 0; i < proposal.length; i++) {
    const a = proposal[i]!;
    const block = map.get(a.block_id);

    if (!block) {
      perScores.push(0);
      warnings.push({
        severity: "critical",
        sub_score: "catalog_match",
        message_es: `Asignación ${i + 1} (${a.date}): block_id ${a.block_id} fuera del catálogo.`,
      });
      continue;
    }

    if (block.discipline_id !== a.discipline_id) {
      perScores.push(0);
      warnings.push({
        severity: "critical",
        sub_score: "catalog_match",
        message_es: `Asignación ${i + 1} (${a.date}): disciplina ${a.discipline_id} no coincide con la del block ${block.discipline_id}.`,
      });
      continue;
    }

    if (block.estimated_tss !== null && block.estimated_tss > 0) {
      const ratio =
        Math.abs(block.estimated_tss - a.planned_tss) /
        block.estimated_tss;
      if (ratio > 0.3) {
        perScores.push(70);
        warnings.push({
          severity: "warning",
          sub_score: "catalog_match",
          message_es: `Asignación ${i + 1} (${a.date}): TSS planificado ${a.planned_tss} se desvía >30% del estimado del block (${block.estimated_tss}).`,
        });
        continue;
      }
    }

    perScores.push(100);
  }

  const score = Math.round(
    perScores.reduce((s, x) => s + x, 0) / Math.max(1, perScores.length),
  );

  return { score, warnings };
}

// ─── Macro structural taper + sequence (macro scope only)

const PHASE_RANK: Record<string, number> = {
  base: 0,
  build: 1,
  peak: 2,
  race: 3,
  taper: 4,
  transition: 5,
  // Offseason phases can appear anywhere — they "float" like transition.
  maintenance: 5,
};

/**
 * Structural quality of a MACRO phase plan (no real sessions). Evaluates what a
 * coach checks first on a skeleton: a proper taper before the priority-A event
 * (present + duration vs the event window) and a sane phase sequence
 * (base→build→peak→taper, no going backwards). Replaces the TSS-based
 * taper_compliance at macro scope, where mock 1-session-per-week data makes the
 * TSS taper unreliable (the baseline window may land on a deload week).
 *
 * Offseason / maintenance plans score high when they correctly skip build/peak:
 *   - Pure maintenance (all weeks = maintenance): score 100 (correct doctrine).
 *   - Maintenance + taper around A event: score high if taper is sized right.
 *   - Build plan when doctrine says maintenance: NOT scored here (upstream
 *     `distributeMesocycles` already generates the right structure; the score
 *     reflects the structure it receives, not what the input CTL suggests).
 */
function scoreMacroStructure(input: ScorePlanInput): {
  score: number;
  warnings: QualityWarning[];
} {
  const phases = input.context.macro_phases ?? [];
  const { events } = input.context;
  const warnings: QualityWarning[] = [];
  if (phases.length === 0) return { score: 70, warnings: [] };

  // ── Offseason / maintenance plan: a pure maintenance structure is correct ──
  // If ALL phases are maintenance (or maintenance + taper), the structure is
  // doctrinally correct — do NOT penalise the absence of build/peak.
  const isMaintenancePlan =
    phases.some((p) => p.phase_label === "maintenance") &&
    phases.every((p) =>
      p.phase_label === "maintenance" ||
      p.phase_label === "taper" ||
      p.phase_label === "transition",
    );

  // ── Taper: present + duration vs the event window ──
  const eventA = events.find((e) => e.priority === "A");
  let taperScore = 100;
  if (eventA) {
    // MISMA fuente que los generadores (`taperWeeksForEvent`): si el juez
    // esperase otra cifra, penalizaría planes correctos. Antes usaba
    // `ceil(taper_days / 7)`, que topa en 2 semanas y no mira la ventana del
    // plan → castigaba con 80/100 el taper de 3 semanas —correcto— que el
    // formulario genera para un Ironman A preparado en ≥28 semanas.
    const planWeeks = phases.reduce((s, p) => s + (p.duration_weeks || 0), 0);
    const expectedWeeks = Math.max(
      1,
      taperWeeksForEvent({
        priority: "A",
        distance: eventA.distance,
        plan_weeks: planWeeks > 0 ? planWeeks : null,
      }),
    );
    const taper = phases.find((p) => p.phase_label === "taper");
    if (!taper) {
      // Maintenance plan with A event but no taper: warn but don't score critically —
      // for very short events (sprint/olympic) a maintenance athlete may skip taper.
      if (isMaintenancePlan) {
        taperScore = 70;
        warnings.push({
          severity: "warning",
          sub_score: "taper_compliance",
          message_es: `Plan de mantenimiento sin fase de taper explícita antes del evento A (recomendado aunque sea 1 sem).`,
        });
      } else {
        taperScore = 30;
        warnings.push({
          severity: "critical",
          sub_score: "taper_compliance",
          message_es: `Sin fase de taper antes del evento A (se recomiendan ~${expectedWeeks} sem de afinamiento).`,
        });
      }
    } else {
      // For maintenance plans, a short taper (1–2 weeks) is expected and correct —
      // don't penalise if it's shorter than the full-build recommendation.
      const minExpected = isMaintenancePlan ? 1 : expectedWeeks;
      const diff = Math.abs(taper.duration_weeks - minExpected);
      taperScore = diff === 0 ? 100 : diff === 1 ? 80 : 50;
      if (diff >= 2 && !isMaintenancePlan) {
        warnings.push({
          severity: "warning",
          sub_score: "taper_compliance",
          message_es: `Taper de ${taper.duration_weeks} sem; para esta prueba se esperan ~${expectedWeeks} sem.`,
        });
      }
    }
  } else if (!isMaintenancePlan) {
    // Normal plan with no A event: taper not required → full score
    taperScore = 100;
  }
  // Maintenance plan with no A event: full score (no taper expected)

  // ── Sequence: phases must not go backwards (base→build→peak→taper). An
  // out-of-order skeleton can't score high regardless of the taper → cap it. ──
  // Maintenance and transition phases float (like transition) and are excluded
  // from the sequence check.
  let prevRank = -1;
  for (const p of phases) {
    const rank = PHASE_RANK[p.phase_label] ?? 99;
    // Phases that can float: transition, maintenance, taper (taper always last)
    if (rank >= (PHASE_RANK.transition ?? 5)) continue;
    if (rank < prevRank) {
      taperScore = Math.min(taperScore, 50);
      warnings.push({
        severity: "warning",
        sub_score: "taper_compliance",
        message_es: `Secuencia de fases fuera de orden (${p.phase_label} tras una fase más avanzada).`,
      });
      break;
    }
    prevRank = rank;
  }

  return { score: taperScore, warnings };
}

// ─── Función principal

/**
 * Evalúa la calidad de un plan propuesto.
 *
 * Función pura: no DB, no IA, no side effects.
 */
export function scorePlanQuality(input: ScorePlanInput): ScorePlanOutput {
  const { mesocycle } = input.context;

  if (
    !Number.isFinite(mesocycle.duration_weeks) ||
    mesocycle.duration_weeks <= 0
  ) {
    throw new Error(
      `Duración inválida: ${mesocycle.duration_weeks}. Debe ser > 0.`,
    );
  }

  const allWarnings: QualityWarning[] = [];
  const isMacro = input.scope === "macro";
  const hasMacroPhases = !!input.context.macro_phases?.length;

  const ramp = scoreRampRate(input);
  const taper = scoreTaperCompliance(input);
  const loading = scoreLoadingPattern(input);
  const zones = scoreZoneDistribution(input);
  const proximity = scoreEventProximity(input);
  const catalog = scoreCatalogMatch(input);

  // At macro scope WITH a phase structure, the TSS-based taper is unreliable on
  // mock data → use a structural taper/sequence assessment and let it count.
  const useStructuralTaper = isMacro && hasMacroPhases;
  const structural = useStructuralTaper ? scoreMacroStructure(input) : null;
  const taperScore = structural ? structural.score : taper.score;
  const taperWarnings = structural ? structural.warnings : taper.warnings;

  allWarnings.push(
    ...ramp.warnings,
    ...taperWarnings,
    ...loading.warnings,
    ...zones.warnings,
    ...proximity.warnings,
    ...catalog.warnings,
  );

  const breakdown: Record<SubScoreName, number> = {
    ramp_rate: ramp.score,
    taper_compliance: taperScore,
    loading_pattern: loading.score,
    zone_distribution: zones.score,
    event_proximity: proximity.score,
    catalog_match: catalog.score,
  };

  // Determine which dimensions are active (contribute to the weighted average).
  //
  // Dimensions excluded in macro scope ("macro"):
  //   - taper_compliance: requires real session density to compare taper vs
  //     baseline TSS windows reliably. Mock assignments (1 per week at week-
  //     start) produce unreliable comparisons, especially when the baseline
  //     window coincides with a deload week in the preceding mesocycle.
  //   - zone_distribution: requires real sessions with zone_code labels. Mock
  //     assignments carry no zone information.
  //   - catalog_match: requires real catalog blocks. Macro passes [] always.
  //
  // Dimensions excluded in full scope when data is absent:
  //   - catalog_match: excluded when catalog_blocks_used is empty.
  //   - zone_distribution: excluded when methodology_target_distribution is
  //     null or empty (Mode B / custom methodology — no structured target).
  //
  // All excluded dimensions still appear in breakdown for transparency but
  // their weights are redistributed proportionally to remaining dimensions.
  const hasNoCatalogBlocks =
    input.proposal.length === 0 || input.catalog_blocks_used.length === 0;
  const hasNoZoneTarget =
    !input.context.methodology_target_distribution ||
    Object.keys(input.context.methodology_target_distribution).length === 0;

  const activeDimensions: SubScoreName[] = (
    [
      "ramp_rate",
      "taper_compliance",
      "loading_pattern",
      "zone_distribution",
      "event_proximity",
      "catalog_match",
    ] as SubScoreName[]
  ).filter((dim) => {
    if (isMacro) {
      // Structural dimensions only. taper_compliance counts when the phase
      // structure is present (reliable structural taper); excluded otherwise
      // (mock-data TSS taper is noisy).
      if (dim === "taper_compliance") return useStructuralTaper;
      if (dim === "zone_distribution") return false;
      if (dim === "catalog_match") return false;
      return true;
    }
    // Full scope: exclude when data is absent.
    if (dim === "catalog_match" && hasNoCatalogBlocks) return false;
    if (dim === "zone_distribution" && hasNoZoneTarget) return false;
    return true;
  });

  const activeWeightSum = activeDimensions.reduce(
    (s, k) => s + WEIGHTS[k],
    0,
  );

  const total = activeDimensions.reduce(
    (s, k) => s + breakdown[k] * (WEIGHTS[k] / activeWeightSum),
    0,
  );

  return {
    total_score: Math.round(total),
    breakdown,
    warnings: allWarnings,
  };
}
