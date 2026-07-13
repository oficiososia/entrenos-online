/**
 * session-scheduler.ts — Coloca las sesiones prescritas de una semana en los
 * DÍAS, como un entrenador: es la capa que faltaba DEBAJO de la foto (la foto da
 * cuántas sesiones por zona/disciplina; esto decide QUÉ DÍA va cada una).
 *
 * Reglas de entrenador y su nivel de evidencia (brief recuperación/interferencia
 * 2026-07-02):
 *   - ≤1 sesión DURA (objetivo Z4+) por día → nunca dos duras el mismo día.
 *     [HEURISTICA, no [evidencia]]: NO existe estudio que mida interferencia de
 *     dos sesiones duras de distinta disciplina de RESISTENCIA el mismo día. El
 *     "interference effect" (Hickson 1980; Wilson 2012 meta; Robineau 2016) es
 *     FUERZA+resistencia, no resistencia+resistencia. Regla defendible extrapolada
 *     (Robineau: ≥6h entre concurrentes), no medida. Documentado honestamente.
 *   - ≥ `minRestDaysBetweenHard` (≈48-72h) entre duras del mismo sistema:
 *     [evidencia] recuperación glucógeno/DOMS 48-72h; día-duro/día-fácil con
 *     duras en Ma/Ju/Sa (Tønnessen 2024, Sports Med 54(11):2935; consenso de 12
 *     entrenadores olímpicos, cualitativo — no RCT).
 *   - ≤ `maxSessionsPerDay` (dobles fácil+fácil / fácil+dura sí; dura+dura no —
 *     solo documentada en remo/patinaje). Twice-a-day habitual; ≥6h entre dobles.
 *   - Solo días en `availableDays`.
 * Si no se pueden cumplir, NO falla: coloca lo mejor posible y devuelve
 * `warnings` explícitos (nunca truncado en silencio).
 *
 * Puro (sin DB, sin IA): fuente única, testeable, reusable en cliente/servidor.
 */

/** Una sesión a colocar: su disciplina y su zona OBJETIVO (serie principal). */
export interface PrescribedSession {
  discipline: string; // natacion | ciclismo | carrera | gimnasio | ...
  zone: string; // "Z1".."Z8"
  /** Sesión LARGA (rodaje/salida larga): prefiere finde (domingo). */
  isLong?: boolean;
  /** Etiqueta opcional (p.ej. "Base aeróbica", "Rodaje largo") para mostrar. */
  label?: string;
  /** Coordenada del catálogo (objetivo/función) — clave del entreno real. */
  objectiveCode?: string;
  /** Nivel del atleta (N1-N10) para la coordenada. */
  levelN?: number;
}

export interface ScheduleConstraints {
  /** Días entrenables (1=lunes .. 7=domingo). Por defecto los 7. */
  availableDays?: number[];
  /** Máx. sesiones por día (dobles). Por defecto 2. */
  maxSessionsPerDay?: number;
  /** Mín. días de separación entre sesiones DURAS (Z4+). Por defecto 2 (≈48h). */
  minRestDaysBetweenHard?: number;
  /** Permitir dos duras de distinta disciplina el mismo día. Por defecto false. */
  allowSameDayCrossDisciplineHard?: boolean;
}

export interface ScheduledDay {
  day: number; // 1..7
  sessions: PrescribedSession[];
}

export interface ScheduleResult {
  days: ScheduledDay[];
  warnings: string[];
}

/** Una sesión es DURA cuando su zona objetivo es Z4 o superior. */
export function isHardZone(zone: string): boolean {
  const n = Number(String(zone).replace(/[^0-9]/g, ""));
  return Number.isFinite(n) && n >= 4;
}

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

/**
 * Elige, entre `days`, `count` días lo más espaciados posible (para las duras).
 * Devuelve los días elegidos ordenados + si algún hueco quedó por debajo de
 * `minGap` (día duro pegado a otro).
 */
function pickSpreadDays(
  days: number[],
  count: number,
  minGap: number,
): { chosen: number[]; tooClose: boolean } {
  if (count <= 0 || days.length === 0) return { chosen: [], tooClose: false };
  const sorted = [...days].sort((a, b) => a - b);
  if (count >= sorted.length) {
    // Caben en días distintos pero puede que pegados.
    const chosen = sorted.slice(0, count);
    return { chosen, tooClose: hasCloseGap(chosen, minGap) };
  }
  // Puntos CENTRADOS (no en los extremos): idx = round((i+0.5)·n/count). Para
  // 6 días útiles y 3 duras da Ma/Ju/Sa (días 2/4/6), el patrón de Tønnessen
  // 2024; evita amontonar la calidad al principio o final de la semana.
  const n = sorted.length;
  const chosen: number[] = [];
  const used = new Set<number>();
  for (let i = 0; i < count; i++) {
    let idx = Math.round(((i + 0.5) * n) / count);
    idx = Math.max(0, Math.min(n - 1, idx));
    while (used.has(idx)) idx = (idx + 1) % n;
    used.add(idx);
    chosen.push(sorted[idx]!);
  }
  chosen.sort((a, b) => a - b);
  return { chosen, tooClose: hasCloseGap(chosen, minGap) };
}

function hasCloseGap(daysAsc: number[], minGap: number): boolean {
  for (let i = 1; i < daysAsc.length; i++) {
    if (daysAsc[i]! - daysAsc[i - 1]! < minGap) return true;
  }
  return false;
}

/**
 * Coloca las sesiones de la semana en días respetando las reglas de entrenador.
 * Coloca primero las DURAS (espaciadas, ≤1/día), luego rellena las fáciles.
 */
export function scheduleWeek(
  sessions: PrescribedSession[],
  constraints: ScheduleConstraints = {},
): ScheduleResult {
  const availableDays = (constraints.availableDays ?? ALL_DAYS)
    .filter((d) => d >= 1 && d <= 7)
    .sort((a, b) => a - b);
  const maxPerDay = constraints.maxSessionsPerDay ?? 2;
  const minRest = constraints.minRestDaysBetweenHard ?? 2;
  const warnings: string[] = [];

  const byDay = new Map<number, PrescribedSession[]>();
  const hardDay = new Set<number>();
  for (const d of availableDays) byDay.set(d, []);

  if (availableDays.length === 0) {
    return { days: [], warnings: ["No hay días disponibles para entrenar."] };
  }

  const hard = sessions.filter((s) => isHardZone(s.zone));
  const easy = sessions.filter((s) => !isHardZone(s.zone));
  const longs = easy.filter((s) => s.isLong);
  const normals = easy.filter((s) => !s.isLong);

  const dist = (day: number, disc: string): number => {
    const sameDays = availableDays.filter((d) => byDay.get(d)!.some((x) => x.discipline === disc));
    if (sameDays.length === 0) return 99;
    return Math.min(...sameDays.map((d) => Math.abs(d - day)));
  };
  const weekendScore = (day: number): number => (day === 7 ? 2 : day === 6 ? 1 : 0);

  // 1. LARGAS primero — reclaman el FINDE. ≤1 larga por día: NUNCA la salida
  //    larga de bici y el rodaje largo de carrera el mismo día (cada una es un
  //    pico de volumen; juntas son imposibles). Cada una a un día distinto.
  const longDay = new Set<number>();
  for (const s of longs) {
    const free = availableDays.filter((d) => byDay.get(d)!.length < maxPerDay && !longDay.has(d));
    if (free.length === 0) {
      warnings.push(
        `No cabe la sesión larga de ${s.discipline} sin juntarla con otra larga. Añade un día de finde o reduce las largas.`,
      );
      continue;
    }
    // Finde primero (domingo, luego sábado), después el día más tardío libre.
    free.sort((a, b) => weekendScore(b) - weekendScore(a) || b - a);
    const day = free[0]!;
    byDay.get(day)!.push(s);
    longDay.add(day);
  }

  // 2. DURAS: días espaciados ENTRE SEMANA (excluye los días de las largas, para
  //    dejar el finde a las largas). ≤1 dura por día, SIEMPRE. Si no caben una
  //    por día, las que sobran quedan sin colocar y se avisa (nunca se apilan).
  const midweekDays = availableDays.filter((d) => !longDay.has(d));
  const { chosen, tooClose } = pickSpreadDays(midweekDays, hard.length, minRest);
  const unplacedHard: PrescribedSession[] = [];
  hard.forEach((s, i) => {
    const day = chosen[i];
    if (day == null) {
      unplacedHard.push(s);
      return;
    }
    byDay.get(day)!.push(s);
    hardDay.add(day);
  });
  if (unplacedHard.length > 0) {
    warnings.push(
      `${unplacedHard.length} sesión(es) dura(s) (Z4+) no caben sin poner dos duras el mismo día en los ${midweekDays.length} días entre semana disponibles. Reduce las duras, añade días o baja alguna a Z3. Sin colocar: ${unplacedHard
        .map((s) => `${s.discipline} Z${s.zone.replace(/[^0-9]/g, "")}`)
        .join(", ")}.`,
    );
  } else if (tooClose) {
    warnings.push(
      `Algunas sesiones duras quedan a <${minRest} días entre sí (recuperación justa). Revisa disponibilidad de días.`,
    );
  }

  // 3. FÁCILES: repartir CADA disciplina en días no consecutivos (que el nado
  //    caiga L-X-V y no L-M-X). Score: (a) día más vacío; (b) más lejos de la
  //    misma disciplina.

  // 2b. FÁCILES: repartir CADA disciplina en días no consecutivos (nado L-X-V,
  //     no L-M-X). Score: (a) día más vacío; (b) más lejos de la misma disciplina.
  for (const s of normals) {
    const candidates = availableDays.filter((d) => byDay.get(d)!.length < maxPerDay);
    if (candidates.length === 0) {
      warnings.push(
        `No cabe una sesión de ${s.discipline} (Z${s.zone.replace(/[^0-9]/g, "")}): todos los días llenos (máx. ${maxPerDay}/día).`,
      );
      continue;
    }
    candidates.sort((a, b) => {
      const load = byDay.get(a)!.length - byDay.get(b)!.length;
      if (load !== 0) return load;
      const d = dist(b, s.discipline) - dist(a, s.discipline);
      if (d !== 0) return d;
      return a - b;
    });
    byDay.get(candidates[0]!)!.push(s);
  }

  const days: ScheduledDay[] = availableDays.map((d) => ({
    day: d,
    // Dentro del día: la dura primero (en fresco), luego las fáciles.
    sessions: [...byDay.get(d)!].sort(
      (a, b) => Number(isHardZone(b.zone)) - Number(isHardZone(a.zone)),
    ),
  }));

  return { days, warnings };
}
