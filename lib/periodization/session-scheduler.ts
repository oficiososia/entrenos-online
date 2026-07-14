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

function hasCloseGap(daysAsc: number[], minGap: number): boolean {
  for (let i = 1; i < daysAsc.length; i++) {
    if (daysAsc[i]! - daysAsc[i - 1]! < minGap) return true;
  }
  return false;
}

/** Día MÁS CENTRADO de una lista ascendente (1ª dura sin anclas → patrón midweek,
 *  evita empezar la calidad en lunes o domingo). */
function centeredDay(daysAsc: number[]): number | null {
  if (daysAsc.length === 0) return null;
  return daysAsc[Math.floor((daysAsc.length - 1) / 2)]!;
}

/** Día de `free` que MAXIMIZA la distancia mínima a `anchors` (días ya ocupados
 *  por duras): reparte la calidad por la semana (ritmo global). Sin anclas, el
 *  central. */
function farthestFreeDay(free: number[], anchors: Set<number>): number | null {
  if (free.length === 0) return null;
  if (anchors.size === 0) return centeredDay(free);
  let best: number | null = null;
  let bestDist = -1;
  for (const d of free) {
    let md = Infinity;
    for (const a of anchors) md = Math.min(md, Math.abs(d - a));
    if (md > bestDist) {
      bestDist = md;
      best = d;
    }
  }
  return best;
}

/** Empaqueta hasta `k` duras de UNA disciplina en `daysAsc` (ascendente) al
 *  stride MÍNIMO `minGap` desde el primer día libre: todas ≥minGap entre sí y con
 *  el MENOR span posible, dejando el resto de días libres para las demás
 *  disciplinas (clave: que la 2ª disciplina no quede aplastada en el centro). Bici
 *  3 duras, minGap 2, días 1-5 → 1/3/5. Si no caben `k` con el hueco, devuelve las
 *  que sí (el resto quedará sin colocar → aviso, nunca <48h del mismo sistema). */
function stridePack(daysAsc: number[], k: number, minGap: number): number[] {
  if (k <= 0) return [];
  const out: number[] = [];
  let last = -Infinity;
  for (const d of daysAsc) {
    if (out.length >= k) break;
    if (d - last >= minGap) {
      out.push(d);
      last = d;
    }
  }
  return out;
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

  // 2. DURAS: POR DISCIPLINA (la de MÁS duras primero, la más difícil de
  //    espaciar), a los días ENTRE SEMANA (excluye las largas, que reclaman el
  //    finde) MÁXIMAMENTE separados. ≤1 dura/día global (usedHardDays). Repartir
  //    por disciplina — en vez de elegir días globales y asignarlos en bloque —
  //    garantiza que dos duras del MISMO sistema queden ≥minRest siempre que la
  //    agenda dé (P1 it15: ciclismo Z4/Z5/Z6 en días contiguos; duatlón it16: 3
  //    duras de una disciplina que la selección global amontonaba en 2/3/4/5 en
  //    vez de 1/3/5). El <48h prohibido es del mismo sistema (cabecera); dos
  //    duras de distinta disciplina contiguas son defendibles.
  const midweekDays = availableDays.filter((d) => !longDay.has(d));
  const hardByDisc = new Map<string, PrescribedSession[]>();
  for (const s of hard) {
    const q = hardByDisc.get(s.discipline);
    if (q) q.push(s);
    else hardByDisc.set(s.discipline, [s]);
  }
  // Más duras primero → la disciplina más constreñida reclama los días bien
  // espaciados antes de que las demás ocupen huecos. Determinista (empate por
  // orden de aparición: Map preserva inserción).
  const discByLoad = [...hardByDisc.entries()].sort((a, b) => b[1].length - a[1].length);
  const usedHardDays = new Set<number>();
  const unplacedHard: PrescribedSession[] = [];
  const tightDiscs: string[] = [];
  for (const [disc, discHard] of discByLoad) {
    const free = midweekDays.filter((d) => !usedHardDays.has(d)).sort((a, b) => a - b);
    // 1 dura → el día libre MÁS LEJOS de las duras ya puestas (reparto global,
    // ritmo); ≥2 → empaquetado al stride mínimo (≥minRest, menor span → deja
    // huecos para las demás disciplinas).
    const picks =
      discHard.length === 1
        ? [farthestFreeDay(free, usedHardDays)].filter((d): d is number => d != null)
        : stridePack(free, discHard.length, minRest);
    if (picks.length >= 2 && hasCloseGap([...picks].sort((a, b) => a - b), minRest)) {
      tightDiscs.push(disc);
    }
    discHard.forEach((s, i) => {
      const day = picks[i];
      if (day == null) {
        unplacedHard.push(s);
        return;
      }
      byDay.get(day)!.push(s);
      hardDay.add(day);
      usedHardDays.add(day);
    });
  }
  if (unplacedHard.length > 0) {
    warnings.push(
      `${unplacedHard.length} sesión(es) dura(s) (Z4+) no caben sin poner dos duras el mismo día en los ${midweekDays.length} días entre semana disponibles. Reduce las duras, añade días o baja alguna a Z3. Sin colocar: ${unplacedHard
        .map((s) => `${s.discipline} Z${s.zone.replace(/[^0-9]/g, "")}`)
        .join(", ")}.`,
    );
  } else if (tightDiscs.length > 0) {
    // Solo avisa si dos duras del MISMO sistema quedan a <minRest (la regla real
    // — cabecera). Cross-disciplina contiguas NO generan aviso.
    warnings.push(
      `Duras de ${tightDiscs.join(", ")} quedan a <${minRest} días entre sí (recuperación justa del mismo sistema). Reduce las duras de esa disciplina o añade días.`,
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
