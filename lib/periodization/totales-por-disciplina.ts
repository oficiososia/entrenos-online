/**
 * totales-por-disciplina.ts — LO QUE SUMAN unas asignaciones, por disciplina:
 * horas, metros prescritos y nº de sesiones, y cuántas de esas sesiones NO
 * aportan horas porque nadie guardó cuánto duran. Es la ÚNICA cuenta: la usan
 * los «Totales del plan» (`components/periodization/plan-totals.tsx`, el plan
 * entero) y el resumen de cada semana (`resumen-de-la-semana.tsx`, a la
 * derecha de sus siete días), con las mismas reglas por construcción. La
 * semana del GRUPO entra por la misma puerta (`totalesDeCargas`) con sus
 * huecos convertidos en cargas (`lib/grupos/semana-del-grupo.ts`).
 *
 * ── LAS REGLAS ──────────────────────────────────────────────────────────────
 * · La disciplina de una sesión compuesta la manda el bloque de su segmento
 *   `main`; la de un entreno suelto, su bloque (`cargaDeAsignacion`). Las
 *   sesiones de fuerza no tienen bloque de catálogo: se reconocen por su
 *   dosis (`isStrengthDoseTitle`), por sus ítems o por la disciplina
 *   `gimnasio`, y solo cuentan como sesiones (la fuerza no se mide en horas
 *   de resistencia).
 * · La duración que manda es la del PLAN sobre la del catálogo
 *   (`lib/workouts/assignment-duration.ts`).
 * · **Lo que no tiene duración NO se suma como cero**: se cuenta aparte
 *   (`sinDuracion`). Un bloque declara O duración O volumen, nunca las dos, y
 *   la natación se mide en metros: sin esta cuenta, un plan con 141 km de
 *   nado diría «0 h». Es la regla de la casa —mejor sin medir que mal medido—.
 *   Lo que NO se hace aquí, a propósito: estimar las horas de natación
 *   pasando los metros por el ritmo de la zona (es el ritmo del NIVEL, no el
 *   del atleta, y su aviso de procedencia no cabe en un total agregado; es
 *   una decisión del entrenador, no del código).
 *
 * PURO, sin BD. Lo prueba `totales-por-disciplina.test.ts` (la carga de una
 * asignación y la cuenta por disciplina) y `plan-totals.test.tsx` (el plan
 * entero y su pantalla).
 */

import type { AssignmentRow } from "./queries";
import { isStrengthDoseTitle } from "./strength-volume";
import { assignmentEffectiveSegments } from "@/lib/workouts/assignment-segments";
import { segundosDelEntrenoDirecto } from "@/lib/workouts/assignment-duration";

/** Las tres disciplinas de resistencia, en el orden en que se pintan. */
export const DISCIPLINAS_DE_RESISTENCIA = ["natacion", "ciclismo", "carrera"] as const;
export type DisciplinaDeResistencia = (typeof DISCIPLINAS_DE_RESISTENCIA)[number];

export interface TotalDeDisciplina {
  /** Segundos sumados de las asignaciones que SÍ traen duración. */
  duration: number;
  /** Metros prescritos sumados de las que los traen (la natación se mide en metros). */
  volume: number;
  /** Asignaciones atribuidas a esta disciplina. */
  sessions: number;
  /**
   * De ésas, cuántas no aportan ni un segundo. No es «duración cero»: es
   * «nadie ha guardado cuánto dura», y por eso se cuenta aparte en vez de
   * diluirse dentro de la suma.
   */
  sinDuracion: number;
}

export interface TotalesDeAsignaciones {
  natacion: TotalDeDisciplina;
  ciclismo: TotalDeDisciplina;
  carrera: TotalDeDisciplina;
  /** Sesiones de fuerza: de ellas solo se cuentan las sesiones (y cuántas no tienen duración). */
  fuerza: TotalDeDisciplina;
  /** Segundos de todas las que traen duración. */
  duracionTotal: number;
  /** Sesiones de las cuatro disciplinas. */
  sesionesTotales: number;
  /** De ellas, las que no aportan horas. */
  sinDuracionTotal: number;
}

function vacio(): TotalDeDisciplina {
  return { duration: 0, volume: 0, sessions: 0, sinDuracion: 0 };
}

/**
 * Carga de UNA asignación, atribuida a UNA disciplina.
 *
 * FIX (auditoría de diseño, P0 datos): antes se leía SOLO
 * `a.workout?.block?.disc_code`, así que toda asignación basada en `session`
 * (la sesión compuesta de N bloques — lo que hoy siembra el motor) caía fuera y
 * no contaba ni como sesión ni como tiempo/volumen. Los totales no cuadraban
 * con lo que el coach veía en el calendario.
 *
 * - Sesión compuesta → la disciplina la manda el bloque del segmento `main`
 *   (con la de la sesión como red de seguridad, exactamente el mismo criterio
 *   que `SessionCardBody` en `assignment-card.tsx`), y el tiempo/volumen se
 *   suman SEGMENTO A SEGMENTO sobre los segmentos EFECTIVOS — con el
 *   calentamiento / la vuelta a la calma sustituidos por los del coach si hay
 *   override. Por eso NO se usa `session.total_duration_estimate_s`: es la
 *   estimación GUARDADA de la sesión de catálogo y no sabe de overrides.
 *   Misma precedencia (`segmento ?? bloque ?? 0`) que `loadOf`
 *   (lib/coaching/analysis-queries.ts), que es el canon de "carga" del
 *   proyecto — así los totales y los avisos cuentan lo mismo.
 * - Workout suelto → el bloque de catálogo, como siempre.
 *
 * Devuelve `volume` aunque los totales del plan ya no lo pinten: es el espejo
 * de `loadOf`, y quitarlo aquí separaría las dos lecturas de «carga».
 */
export function cargaDeAsignacion(a: AssignmentRow): {
  code: string | null;
  duration: number;
  volume: number;
} {
  if (a.session) {
    const segments = assignmentEffectiveSegments(a);
    const mainBlock = segments.find((s) => s.segment_kind === "main")?.workout?.block ?? null;
    let duration = 0;
    let volume = 0;
    for (const seg of segments) {
      const block = seg.workout?.block ?? null;
      duration += seg.duration_seconds ?? block?.target_duration_seconds ?? 0;
      volume += seg.volume_meters ?? block?.target_volume_meters ?? 0;
    }
    return {
      code: mainBlock?.disc_code || a.session.discipline.code || null,
      duration,
      volume,
    };
  }

  const block = a.workout?.block ?? null;
  return {
    code: block?.disc_code || null,
    // La duración del PLAN manda sobre la del catálogo — fuente única en
    // `lib/workouts/assignment-duration.ts`, la misma que usa el panel de
    // Cumplimiento. Aquí se sumaba la del catálogo, y por eso la misma semana
    // daba 10h 08' en esta rejilla y 9h 16' en el panel de al lado.
    duration: segundosDelEntrenoDirecto(a),
    volume: block?.target_volume_meters ?? 0,
  };
}

/** ¿Es una sesión de fuerza? Sin bloque de catálogo: se reconoce por su dosis o por sus ítems. */
function esFuerza(a: AssignmentRow, code: string | null): boolean {
  if (code === "gimnasio") return true;
  if (code != null) return false;
  if (a.strength_items != null && a.strength_items.length > 0) return true;
  return a.workout == null && a.session == null && isStrengthDoseTitle(a.custom_description);
}

/**
 * La carga de UNA sesión ya atribuida, venga de donde venga: una asignación
 * del plan de un atleta (`cargaDeAsignacion` + `esFuerza`) o un hueco del plan
 * del grupo (`cargaDeHueco`, lib/grupos/semana-del-grupo.ts, contado por su
 * entreno de referencia). Las reglas de la cuenta viven en `totalesDeCargas`,
 * una vez.
 */
export interface CargaDeSesion {
  /** Código de disciplina (`natacion`, `ciclismo`, `carrera`…); null = no cuenta. */
  code: string | null;
  /** Segundos; 0 = nadie guardó cuánto dura (se cuenta aparte). */
  duration: number;
  /** Metros prescritos. */
  volume: number;
  /** Va al cubo de fuerza (solo cuenta sesiones). */
  fuerza: boolean;
}

/**
 * LA cuenta por disciplina de unas sesiones. Una sin disciplina (texto libre,
 * «descanso») no cuenta para ninguna; lo que no trae duración se cuenta
 * aparte (`sinDuracion`), nunca como cero.
 */
export function totalesDeCargas(cargas: Iterable<CargaDeSesion>): TotalesDeAsignaciones {
  const t: TotalesDeAsignaciones = {
    natacion: vacio(),
    ciclismo: vacio(),
    carrera: vacio(),
    fuerza: vacio(),
    duracionTotal: 0,
    sesionesTotales: 0,
    sinDuracionTotal: 0,
  };

  for (const { code, duration, volume, fuerza } of cargas) {
    const cubo: TotalDeDisciplina | null = fuerza
      ? t.fuerza
      : code != null && (DISCIPLINAS_DE_RESISTENCIA as readonly string[]).includes(code)
        ? t[code as DisciplinaDeResistencia]
        : null;
    if (!cubo) continue;

    cubo.sessions += 1;
    t.sesionesTotales += 1;
    cubo.volume += volume;
    cubo.duration += duration;
    t.duracionTotal += duration;
    if (duration <= 0) {
      cubo.sinDuracion += 1;
      t.sinDuracionTotal += 1;
    }
  }

  return t;
}

/**
 * La cuenta por disciplina de unas asignaciones (las de una semana, las de un
 * plan entero): la de `totalesDeCargas` sobre la carga de cada una.
 */
export function totalesDeAsignaciones(asignaciones: Iterable<AssignmentRow>): TotalesDeAsignaciones {
  const cargas: CargaDeSesion[] = [];
  for (const a of asignaciones) {
    const c = cargaDeAsignacion(a);
    cargas.push({ ...c, fuerza: esFuerza(a, c.code) });
  }
  return totalesDeCargas(cargas);
}
