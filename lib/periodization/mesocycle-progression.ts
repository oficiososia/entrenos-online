/**
 * mesocycle-progression.ts — Rampa de carga semana-a-semana dentro de un
 * mesociclo: el tipo de cada semana (CARGA/IMPACTO/REC…) y su factor de horas.
 *
 * PROBLEMA que resuelve: los sembradores de horas (seed-plan-volume-core.ts) y
 * de TSS (seed-target-tss-core.ts) modulaban el volumen SOLO por
 * `MICROCYCLE_TYPE_FACTORS` (CARGA=1.0 plano), de forma que todas las semanas de
 * carga de un mesociclo salían idénticas (16.5h × 3, 19.5h × 6…).
 *
 * LA RAMPA (`rampa-del-ciclo.ts`): cada semana de carga sube la SUBIDA POR
 * SEMANA sobre la anterior (la suya, medida en sus planes: +4 %; ajustable por
 * plan, `opts.subidaPorSemana`, desde el 26-oct-2026). Un 3+1 sale
 * 1,00 · 1,04 · 1,08 antes del re-anclaje. Del 22 al 26-oct era +7 % de la
 * primera a la última, fuese cual fuese el ciclo. Hasta el 22-oct convivían tres
 * rampas: 0,82→1,18 (pico único) y 0,7/0,85/1,0 (ciclos del atleta y tileado
 * de `peak-weeks.ts`), unas seis veces más empinadas que sus planes
 * (docs/investigacion/progresion-historico-vs-app.md §1.4).
 *
 * LA DESCARGA (17-oct-2026, «la descarga quita demasiadas horas»): la semana
 * REC de cada ciclo vale `factorDeDescarga(cargas del ciclo, ajuste del
 * bloque)` × la media de las semanas de carga de ESE ciclo, después del
 * re-anclaje (`fijarDescargas`). Fuente única: `factor-de-descarga.ts`
 * (1+1 → 0,80 · 2+1 → 0,75 · 3+1 → 0,70 · 4+1 o más → 0,65; suelo 0,60,
 * techo 0,95). Antes: 0,55 en el pico único y 0,59 en los ciclos N+1.
 *
 * RE-ANCLAJE (decisión de doctrina): re-escalamos el factor de forma que la
 * MEDIA de las semanas de trabajo (no-deload) sea 1.0. Así el objetivo de
 * horas del atleta (`weekly_hours_target`, ya modulado por `PHASE_VOLUME_FACTOR`)
 * representa la semana de trabajo MEDIA del bloque y el presupuesto total se
 * preserva; la progresión aparece como desviación alrededor de esa media.
 * [heuristica] el re-anclaje a media=1.0 es ingeniería para no cambiar el
 * volumen total — no es un número medido por un estudio.
 *
 * Pura (sin DB, sin server-only): fuente única para tipado + factor de horas por
 * semana, reutilizable en cliente, servidor y tests.
 */

import {
  computePeakWeeks,
  type LoadingPattern,
  type MicrocycleType,
} from "../planning/peak-weeks";
import { esCicloUsable } from "./ciclo-de-recuperacion";
import { CARGAS_POR_DEFECTO, factorDeDescarga } from "./factor-de-descarga";
import { rampaDeCargas, rampaDeLaLarga } from "./rampa-del-ciclo";
import type { PlanPhase } from "./discipline-volume";

export interface WeekPlan {
  /** Tipo de microciclo para esta semana (CARGA/IMPACTO/REC/AJUSTE). */
  type: MicrocycleType;
  /**
   * Factor de HORAS/TSS de esta semana, re-anclado para que la media de las
   * semanas de trabajo del bloque sea 1.0. Se multiplica sobre
   * `weekly_hours × PHASE_VOLUME_FACTOR[fase] × %tiempo[disc]`.
   */
  hoursFactor: number;
  /**
   * Factor de la sesión LARGA de esta semana (`rampaDeLaLarga`,
   * rampa-del-ciclo.ts): sube +7,5 % por semana de carga, centrado en 1. En
   * las descargas, el afinamiento y la transición es el mismo `hoursFactor`.
   * Es el `micro_type_factor` de `resolveLongSessionDuration`.
   */
  factorLarga: number;
}

/**
 * Patrón de carga por fase (mismo criterio que `LOADING_PATTERN_BY_META` del
 * macro-pipeline, aquí como fuente única para el tipado del seed):
 *   base        → 4+1  (bloque largo, principiante/acumulación)
 *   build       → 3+1  (intermedio)
 *   peak        → 2+1  (avanzado, poca acumulación antes del pico)
 *   maintenance → 3+1
 * `taper`/`transition` NO usan patrón de carga (se tratan aparte).
 */
export function loadingPatternForPhase(phase: PlanPhase): LoadingPattern {
  switch (phase) {
    case "base":
      return "4+1";
    case "build":
      return "3+1";
    case "peak":
      return "2+1";
    case "maintenance":
      return "3+1";
    case "taper":
    case "transition":
      return "custom"; // manejadas por sus propios shapes, no por peak-weeks
    default:
      return "3+1";
  }
}

/**
 * Shape descendente de descarga/taper: el volumen BAJA cada semana hacia la
 * competición (además del recorte macro de `PHASE_VOLUME_FACTOR[taper]=0.5`).
 * [heuristica] Descenso lineal 1.0 → 0.6; la profundidad exacta del taper se
 * refina con literatura (Bosquet/Mujika: recorte de volumen 41-60% manteniendo
 * intensidad). Aquí es la MODULACIÓN intra-fase, no el recorte macro.
 */
function taperWeekPlan(numWeeks: number): WeekPlan[] {
  if (numWeeks <= 0) return [];
  if (numWeeks === 1) return [{ type: "AJUSTE", hoursFactor: 0.7, factorLarga: 0.7 }];
  const out: WeekPlan[] = [];
  for (let i = 0; i < numWeeks; i++) {
    const t = i / (numWeeks - 1); // 0 → 1
    const factor = 1.0 - 0.4 * t; // 1.0 → 0.6
    const f = Math.round(factor * 100) / 100;
    out.push({ type: "AJUSTE", hoursFactor: f, factorLarga: f });
  }
  return out;
}

/** Transición/offseason: recuperación plana y baja (el recorte macro ya aplica). */
function transitionWeekPlan(numWeeks: number): WeekPlan[] {
  return Array.from({ length: Math.max(0, Math.floor(numWeeks)) }, () => ({
    type: "REC" as MicrocycleType,
    hoursFactor: 1.0,
    factorLarga: 1.0,
  }));
}

/** Slot interno: tipo + si es semana de descarga. Las horas las pone `conRampa`. */
interface BlockSlot {
  type: MicrocycleType;
  is_deload: boolean;
}

const CARGA: BlockSlot = { type: "CARGA", is_deload: false };
const IMPACTO: BlockSlot = { type: "IMPACTO", is_deload: false };
const REC: BlockSlot = { type: "REC", is_deload: true };

/**
 * Bloque de PICO ÚNICO para mesos cortos (≤5 semanas, el caso real que produce
 * `buildMesocycles`): cargas → un solo IMPACTO (penúltimo) → REC (descarga).
 * Evita la meseta de dos IMPACTO idénticos que salía al forzar la REC sobre el
 * tileado de peak-weeks (p.ej. [C,I,REC,C] → [C,I,I,REC]). Doctrina Cejuela
 * 2026: el penúltimo microciclo es el de mayor carga y el bloque cierra con
 * descarga. Las horas de las cargas las pone `conRampa` (rampa-del-ciclo.ts,
 * +4 % por semana de carga; hasta el 22-oct-2026, 0,82→1,18) y la REC
 * `fijarDescargas` (factor-de-descarga.ts: un 3+1 de 4 semanas → 0,70 de la
 * media).
 *
 * endsInImpact: el meso está justo antes de un TAPER → NO cierra en su propia
 * REC: cargas sobre TODAS las semanas terminando en IMPACTO; el taper que sigue
 * absorbe la recuperación (evita 2-3 semanas planas antes del evento A y deja
 * el último estímulo fuerte a ~2 semanas de la carrera). (P1 del veredicto
 * it02: REC redundante pre-taper.)
 */
function singlePeakBlockSlots(n: number, endsInImpact = false): BlockSlot[] {
  if (endsInImpact) {
    if (n === 1) return [IMPACTO];
    return Array.from({ length: n }, (_, j) => (j === n - 1 ? IMPACTO : CARGA));
  }
  if (n === 1) return [CARGA];
  if (n === 2) return [IMPACTO, REC];
  const workingCount = n - 1; // semanas de trabajo antes de la REC final
  const slots: BlockSlot[] = Array.from({ length: workingCount }, (_, j) =>
    j === workingCount - 1 ? IMPACTO : CARGA,
  );
  slots.push(REC);
  return slots;
}

/**
 * PARÁMETRO DE DOCTRINA · cuántas semanas puede ESTIRARSE la última racha de
 * carga de un bloque cuando el ciclo del atleta no cabe exacto (resto de 1
 * semana al trocear el bloque en ciclos de N+1). Con 1: «3+1 en un bloque de
 * 9 → 3+1 y luego 4+1» (una carga extra, una sola vez, al final). Con 0, ese
 * resto se convertiría en una REC suelta pegada a la anterior — dos descargas
 * casi seguidas, que es tirar una semana del bloque. **El valor lo calibra el
 * entrenador**; 1 es la propuesta inicial (criterio: mejor una semana más de
 * carga puntual que una descarga que nadie pidió).
 */
export const CICLO_ESTIRAMIENTO_MAX = 1;

/**
 * Un ciclo del patrón del atleta: (size−1) cargas, la última IMPACTO, + 1 REC
 * (para size=2 sale [IMPACTO, REC] = el patrón 1+1 literal). size=1 —solo
 * alcanzable si `CICLO_ESTIRAMIENTO_MAX` se calibrara a 0— emite una REC
 * suelta: nunca sobrecarga de más. Horas: `conRampa` y `fijarDescargas`.
 */
function cicloCycleSlots(size: number): BlockSlot[] {
  const loads = size - 1;
  const out: BlockSlot[] = Array.from({ length: Math.max(0, loads) }, (_, j) =>
    j === loads - 1 ? IMPACTO : CARGA,
  );
  out.push(REC);
  return out;
}

/**
 * Ondulación de un bloque cuando el ATLETA tiene ciclo de recuperación propio
 * (`athletes.recovery_cycle_weeks` / override del plan): N cargas + 1 descarga.
 *
 * REGLA DE RESOLUCIÓN cuando el bloque no es múltiplo del ciclo — **cede el
 * CICLO, nunca el tamaño del bloque ni su descarga de cierre**:
 *   - bloque ≤ N+1 semanas → UN ciclo comprimido: la rampa de pico único de
 *     siempre ((n−1) cargas + REC; con n = N+1 el ciclo sale exacto);
 *   - resto de 1 semana tras los ciclos completos → la última racha de carga
 *     se ESTIRA en +1 (≤ `CICLO_ESTIRAMIENTO_MAX`, ver arriba);
 *   - resto ≥2 → ciclo CORTO de cierre ((r−1) cargas + REC).
 * Consecuencias que el coach puede auditar: nunca hay más de
 * N+CICLO_ESTIRAMIENTO_MAX cargas seguidas, las descargas caen a la cadencia
 * pedida desde el PRINCIPIO del bloque (el ciclo que cede es el último), y el
 * bloque siempre cierra en REC — salvo `endsInImpact` (meso pegado al taper),
 * donde la REC final se convierte en IMPACTO y el taper absorbe la
 * recuperación, exactamente igual que en el tileado por fase de siempre.
 */
function cicloBlockSlots(n: number, cargas: number, endsInImpact: boolean): BlockSlot[] {
  const cycleLen = cargas + 1;
  if (n <= cycleLen) return singlePeakBlockSlots(n, endsInImpact);

  const full = Math.floor(n / cycleLen);
  const resto = n - full * cycleLen;
  const sizes = Array.from({ length: full }, () => cycleLen);
  if (resto > 0 && resto <= CICLO_ESTIRAMIENTO_MAX) {
    sizes[sizes.length - 1]! += resto; // estira la última racha de carga
  } else if (resto > 0) {
    sizes.push(resto); // ciclo corto de cierre
  }

  const slots = sizes.flatMap((s) => cicloCycleSlots(s));
  if (endsInImpact) {
    // Pegado a un taper: la REC de cierre (por construcción la última) pasa a
    // IMPACTO — mismo criterio que el tileado por fase de abajo.
    slots[slots.length - 1] = IMPACTO;
  }
  return slots;
}

/**
 * Plan semana-a-semana de un mesociclo: tipo + factor de horas re-anclado.
 *
 * Bloques de carga (base/build/peak/maintenance):
 *   - con `cicloSemanasDeCarga` (el ciclo de recuperación del ATLETA, resuelto
 *     por `ciclo-de-recuperacion.ts`) → ciclos de N cargas + 1 REC
 *     (`cicloBlockSlots`, regla de resolución en su docblock). La FASE deja de
 *     decidir la cadencia: la decide el atleta.
 *   - sin él (null/undefined — el caso de HOY, bit a bit):
 *       · mesos cortos (≤5 semanas, el caso real) → PICO ÚNICO
 *         (`singlePeakBlockSlots`): rampa → un IMPACTO → REC. Sin mesetas de
 *         doble pico.
 *       · mesos largos (≥6) → tileado de `peak-weeks.ts` con descargas
 *         internas, forzando SIEMPRE una REC de cierre.
 * En todos, cada racha de cargas sube con `rampaDeCargas` (`conRampa`,
 * `opts.subidaPorSemana`; null = la suya), se re-ancla a
 * media(no-deload)=1.0 para
 * preservar el presupuesto de horas del atleta, y DESPUÉS cada REC queda en
 * `factorDeDescarga(cargas del ciclo que cierra, opts.factorDescarga)` × la
 * media de esas cargas (`fijarDescargas`, factor-de-descarga.ts).
 * `opts.factorDescarga` es el ajuste del entrenador para ESTE bloque
 * (`mesocycles.deload_factor`); null/ausente = la tabla por nº de cargas.
 * Taper y transición usan shapes propios (descendente / plano bajo) y NO
 * llevan patrón de carga: el ciclo del atleta no les aplica.
 *
 * El TIPADO (foto-fill-core) y el factor de horas/TSS (seed-*) derivan AMBOS de
 * aquí → tipo y volumen SIEMPRE sincronizados: la REC descarga de verdad.
 * (Opus P1: deload roto + tipos desincronizados en mesos cortos.)
 *
 * NOTA de alcance: `composeMesocycle` (propuestas Modo-B del copiloto) sigue
 * llamando sin ciclo — es una PROPUESTA que el coach revisa y edita antes de
 * materializar, no el motor escribiendo el plan; si algún día su brief lleva
 * atleta, este parámetro ya está esperándole.
 *
 * @param numWeeks Nº de microciclos del mesociclo (ordenados por fecha).
 * @param phase    Fase del plan (PlanPhase).
 * @returns Un WeekPlan por semana, en orden.
 */
export function mesocycleWeekPlan(
  numWeeks: number,
  phase: PlanPhase,
  opts?: {
    endsInImpact?: boolean;
    cicloSemanasDeCarga?: number | null;
    sinDescarga?: boolean;
    /** Ajuste del entrenador de la profundidad de la descarga de este bloque (0,60-0,95). */
    factorDescarga?: number | null;
    /** Subida por semana de carga del plan (rampa-del-ciclo.ts, `periodizations.load_ramp_per_week`); null = la suya (0,04). */
    subidaPorSemana?: number | null;
  },
): WeekPlan[] {
  const n = Math.max(0, Math.floor(numWeeks));
  if (n === 0) return [];
  if (phase === "taper") return taperWeekPlan(n);
  if (phase === "transition") return transitionWeekPlan(n);
  const endsInImpact = opts?.endsInImpact ?? false;
  const ciclo = opts?.cicloSemanasDeCarga;

  let slots: BlockSlot[];
  if (opts?.sinDescarga) {
    // «Sin descarga» (lo elige el entrenador en el bloque, mapa de temporada):
    // la rampa de pico único SIN su REC — cargas que suben hasta un IMPACTO
    // final, la misma que el bloque pegado a un taper. Media 1.0.
    slots = singlePeakBlockSlots(n, true);
  } else if (esCicloUsable(ciclo)) {
    slots = cicloBlockSlots(n, ciclo, endsInImpact);
  } else if (n <= 5) {
    slots = singlePeakBlockSlots(n, endsInImpact);
  } else {
    const pattern = loadingPatternForPhase(phase);
    // Defensa: si por lo que sea el patrón no es determinable, cae a 3+1.
    const safePattern: LoadingPattern = pattern === "custom" ? "3+1" : pattern;
    slots = computePeakWeeks({ duration_weeks: n, loading_pattern: safePattern }).map((s) =>
      s.is_deload ? REC : s.type === "IMPACTO" ? IMPACTO : CARGA,
    );
    if (endsInImpact) {
      // Antes de un taper: la última semana es de carga máxima (IMPACTO), no
      // una REC — el taper absorbe la recuperación.
      slots[n - 1] = IMPACTO;
    } else if (!slots[n - 1]!.is_deload) {
      // Cierra SIEMPRE en descarga: si el tileado no dejó REC al final, la
      // forzamos y subimos la penúltima a IMPACTO. Cuando esa penúltima era la
      // REC interna del tileado (n ≡ 1 mod ciclo: base de 6 con 4+1, build de
      // 9, peak de 7…) pasa a ser carga y alarga la racha anterior, así que
      // `conRampa` la deja como la semana más alta de su ciclo (B8, H3 del
      // diff de baterías: antes salía una IMPACTO con MENOS horas que la REC
      // de cierre). Doctrina Cejuela: la penúltima es la de mayor carga.
      slots[n - 1] = REC;
      slots[n - 2] = IMPACTO;
    }
  }

  // Re-anclaje: media de las semanas de trabajo (no-deload) = 1.0 (preserva el
  // presupuesto; la progresión aparece como desviación alrededor de la media).
  const crudos = conRampa(slots, opts?.subidaPorSemana ?? null);
  const working = crudos.filter((s) => !s.is_deload);
  const mean =
    working.length > 0 ? working.reduce((acc, s) => acc + s.factor, 0) / working.length : 1;

  const reanclados = crudos.map((s) => ({
    type: s.type,
    is_deload: s.is_deload,
    factor: s.is_deload ? 0 : mean > 0 ? s.factor / mean : 1,
    larga: s.larga,
  }));
  return fijarDescargas(reanclados, opts?.factorDescarga ?? null).map((s) => {
    const hoursFactor = Math.round(s.factor * 1000) / 1000;
    return {
      type: s.type,
      hoursFactor,
      factorLarga: s.is_deload ? hoursFactor : Math.round(s.larga * 1000) / 1000,
    };
  });
}

/**
 * Pone las horas crudas de las cargas: cada racha de cargas seguidas (las que
 * van de una descarga a la siguiente, o del inicio del bloque) sube con
 * `rampaDeCargas`, y su larga con `rampaDeLaLarga` (rampa-del-ciclo.ts). Las
 * descargas quedan a 0 hasta `fijarDescargas`.
 */
function conRampa(
  slots: readonly BlockSlot[],
  subida: number | null,
): Array<BlockSlot & { factor: number; larga: number }> {
  const out: Array<BlockSlot & { factor: number; larga: number }> = [];
  let i = 0;
  while (i < slots.length) {
    if (slots[i]!.is_deload) {
      out.push({ ...slots[i]!, factor: 0, larga: 0 });
      i++;
      continue;
    }
    let j = i;
    while (j < slots.length && !slots[j]!.is_deload) j++;
    const rampa = rampaDeCargas(j - i, subida);
    const larga = rampaDeLaLarga(j - i);
    for (let k = i; k < j; k++) out.push({ ...slots[k]!, factor: rampa[k - i]!, larga: larga[k - i]! });
    i = j;
  }
  return out;
}

/**
 * Pone cada semana de descarga en `factorDeDescarga(cargas, ajuste)` × la
 * media de las semanas de carga de SU ciclo: las que van desde la descarga
 * anterior (o el inicio del bloque) hasta ella, ya re-ancladas. Una descarga
 * sin cargas delante (solo posible con `CICLO_ESTIRAMIENTO_MAX` = 0) toma el
 * factor del ciclo por defecto sobre la media del bloque (1,0).
 */
function fijarDescargas<T extends { is_deload: boolean; factor: number }>(
  semanas: readonly T[],
  ajuste: number | null,
): T[] {
  const out: T[] = [];
  let cargas: number[] = [];
  for (const s of semanas) {
    if (!s.is_deload) {
      cargas.push(s.factor);
      out.push(s);
      continue;
    }
    const media = cargas.length > 0 ? cargas.reduce((a, b) => a + b, 0) / cargas.length : 1;
    const factor = factorDeDescarga(cargas.length > 0 ? cargas.length : CARGAS_POR_DEFECTO, ajuste) * media;
    out.push({ ...s, factor });
    cargas = [];
  }
  return out;
}

/**
 * Fases de CARGA a las que aplica la sobrecarga progresiva entre mesos.
 * MANTENIMIENTO NO: mantener ≠ progresar — un bloque de mantenimiento sostiene
 * la forma (factor inter-meso 1.0), no sube +5% cada meso (P2 it03/it04:
 * edge-mantenimiento rampaba +5% bajo etiqueta "mantener").
 */
const ACCUM_LOAD_PHASES: ReadonlySet<PlanPhase> = new Set(["base", "build"]);

/**
 * SOBRECARGA PROGRESIVA entre mesociclos de la MISMA fase consecutivos: cuando
 * un plan tiene varios mesos de la misma fase seguidos (p.ej. un IM con 3
 * bloques "específico"), un entrenador no repite el mismo bloque idéntico —
 * sube el techo de volumen de bloque en bloque hacia el último antes del pico.
 * Sin esto, la foto muestra 3 bloques CLAVADOS (mentira macro).
 *
 * Devuelve un factor por mesociclo, aplicado sobre el `hoursFactor` de cada
 * semana. Rampa lineal 0.95→1.05 dentro de cada racha de misma fase de carga;
 * MEDIA de la racha = 1.0 → preserva el presupuesto de horas de la fase (la
 * progresión es desviación alrededor de la media, igual criterio que el
 * re-anclaje intra-meso). Rachas de 1 solo meso → 1.0 (sin cambio: el caso
 * común sprint/olímpico queda intacto). Fases no-carga (pico/taper/transición)
 * → 1.0 (su volumen lo gobiernan PHASE_VOLUME_FACTOR y los shapes de taper).
 * [heuristica] Magnitud ±5% de ingeniería; la DIRECCIÓN (sobrecarga progresiva
 * hacia el bloque previo al pico) es doctrina de periodización estándar.
 */
function mesoAccumulationByMeso(
  orderedMesos: Array<{ mesoId: string; phase: PlanPhase }>,
): Map<string, number> {
  const out = new Map<string, number>();
  const LO = 0.95;
  const HI = 1.05;
  let i = 0;
  while (i < orderedMesos.length) {
    const phase = orderedMesos[i]!.phase;
    let j = i;
    while (j < orderedMesos.length && orderedMesos[j]!.phase === phase) j++;
    const run = orderedMesos.slice(i, j);
    if (!ACCUM_LOAD_PHASES.has(phase) || run.length <= 1) {
      for (const m of run) out.set(m.mesoId, 1.0);
    } else {
      run.forEach((m, k) => {
        const t = k / (run.length - 1); // 0 → 1
        out.set(m.mesoId, Math.round((LO + (HI - LO) * t) * 1000) / 1000);
      });
    }
    i = j;
  }
  return out;
}

/**
 * Resuelve el WeekPlan (tipo + hoursFactor) por microciclo para toda una
 * periodización. PURA: los sembradores/orquestadores hacen el fetch (mesos con
 * su PlanPhase + micros con week_start) y llaman aquí — así el tipado, el
 * seed de horas y el de TSS derivan de la MISMA fuente (posición-en-mesociclo
 * ordenada por fecha), y nunca divergen.
 *
 * Agrupa micros por mesociclo, los ordena por `week_start` y aplica
 * `mesocycleWeekPlan(nSemanas, fase)`, y encima compone la SOBRECARGA
 * PROGRESIVA entre mesos de la misma fase (`mesoAccumulationByMeso`). Micros sin
 * mesociclo conocido se omiten.
 *
 * `opts.cicloSemanasDeCarga` — el ciclo de recuperación del atleta (resuelto
 * con `ciclo-de-recuperacion.ts`; null = doctrina por fase, HOY bit a bit) —
 * se aplica a TODOS los mesos de carga del plan por igual: los SEIS llamantes
 * (foto-fill-core, seed-plan-volume-core, seed-target-tss-core,
 * fetch-foto-core, assign-catalog-workouts, analysis-queries) deben pasarlo,
 * o las capas divergen delante del coach — el pecado que esta fuente única
 * existe para impedir.
 */
export function resolveWeekPlansByMicrocycle(
  mesos: Array<{
    id: string;
    phase: PlanPhase;
    /** Ciclo propio de ESTE bloque (su patrón de descarga); ausente = `opts.cicloSemanasDeCarga`. */
    cicloSemanasDeCarga?: number | null;
    /** El bloque va sin descarga (ver `mesocycleWeekPlan`). */
    sinDescarga?: boolean;
    /** Ajuste del entrenador de la profundidad de su descarga (`mesocycles.deload_factor`). */
    factorDescarga?: number | null;
  }>,
  micros: Array<{ id: string; mesocycle_id: string; week_start: string | null }>,
  opts?: {
    cicloSemanasDeCarga?: number | null;
    /** Subida por semana de carga del PLAN (`subida-del-plan-queries.ts`); null/ausente = la suya. */
    subidaPorSemana?: number | null;
  },
): Map<string, WeekPlan> {
  const phaseByMeso = new Map(mesos.map((m) => [m.id, m.phase] as const));
  const mesoPorId = new Map(mesos.map((m) => [m.id, m] as const));
  const byMeso = new Map<string, Array<{ id: string; week_start: string | null }>>();
  for (const mc of micros) {
    const arr = byMeso.get(mc.mesocycle_id) ?? [];
    arr.push({ id: mc.id, week_start: mc.week_start });
    byMeso.set(mc.mesocycle_id, arr);
  }

  // Orden cronológico de los mesos por la fecha más temprana de sus micros, para
  // detectar rachas de misma fase consecutivas y rampar la sobrecarga.
  const orderedMesos = [...byMeso.entries()]
    .map(([mesoId, list]) => ({
      mesoId,
      phase: phaseByMeso.get(mesoId) ?? ("base" as PlanPhase),
      firstWeek: list.reduce<string>(
        (min, mc) => (mc.week_start && (min === "" || mc.week_start < min) ? mc.week_start : min),
        "",
      ),
    }))
    .sort((a, b) => a.firstWeek.localeCompare(b.firstWeek));
  const accumByMeso = mesoAccumulationByMeso(orderedMesos);

  // Meso de carga inmediatamente ANTES de un taper/transición: su último
  // microciclo NO debe ser una REC (el taper absorbe la recuperación) — evita
  // 2-3 semanas planas antes del evento A. (P1 it02.)
  const endsInImpactMesos = new Set<string>();
  for (let k = 0; k < orderedMesos.length - 1; k++) {
    const cur = orderedMesos[k]!;
    const next = orderedMesos[k + 1]!;
    const curIsLoad = cur.phase !== "taper" && cur.phase !== "transition";
    const nextIsTaper = next.phase === "taper" || next.phase === "transition";
    if (curIsLoad && nextIsTaper) endsInImpactMesos.add(cur.mesoId);
  }

  const out = new Map<string, WeekPlan>();
  for (const [mesoId, list] of byMeso) {
    const phase = phaseByMeso.get(mesoId) ?? "base";
    const sorted = [...list].sort((a, b) =>
      (a.week_start ?? "").localeCompare(b.week_start ?? ""),
    );
    const propio = mesoPorId.get(mesoId);
    const plan = mesocycleWeekPlan(sorted.length, phase, {
      endsInImpact: endsInImpactMesos.has(mesoId),
      cicloSemanasDeCarga:
        propio?.cicloSemanasDeCarga !== undefined ? propio.cicloSemanasDeCarga : (opts?.cicloSemanasDeCarga ?? null),
      sinDescarga: propio?.sinDescarga ?? false,
      factorDescarga: propio?.factorDescarga ?? null,
      subidaPorSemana: opts?.subidaPorSemana ?? null,
    });
    const accum = accumByMeso.get(mesoId) ?? 1.0;
    sorted.forEach((mc, i) => {
      const wp = plan[i];
      if (!wp) return;
      out.set(
        mc.id,
        accum === 1
          ? wp
          : {
              ...wp,
              hoursFactor: Math.round(wp.hoursFactor * accum * 1000) / 1000,
              factorLarga: Math.round(wp.factorLarga * accum * 1000) / 1000,
            },
      );
    });
  }
  return out;
}
