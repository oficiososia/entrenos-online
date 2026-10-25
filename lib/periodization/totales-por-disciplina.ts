/**
 * totales-por-disciplina.ts — LO QUE MIDEN las sesiones puestas, por
 * disciplina: horas, metros y nº de sesiones, y cuántas de esas sesiones NO
 * aportan horas porque nadie guardó cuánto duran. Es la ÚNICA cuenta del repo
 * y la usan, con las mismas reglas por construcción:
 *   · el resumen de cada semana (`components/periodization/resumen-de-la-semana.tsx`,
 *     el total bajo la cabecera de la semana, a la izquierda de los siete días);
 *   · la Foto de SOLO LECTURA (`foto-plan-puesto.ts`, que solo traduce estas
 *     medidas a sus filas PLAN y de zona);
 *   · los avisos de coaching (`lib/coaching/analysis-queries.ts`: la carga de
 *     cada semana y el pico de sesión por disciplina);
 *   · la semana del GRUPO, con sus huecos convertidos en cargas
 *     (`totalesDeCargas`, lib/grupos/semana-del-grupo.ts);
 *   · lo planificado de la tabla de volúmenes del análisis
 *     (`lib/carga/volumenes.ts`, por semana o por mes, frente a lo hecho).
 *
 * ── LAS REGLAS ──────────────────────────────────────────────────────────────
 * 1. **Lo que no está puesto no cuenta.** Las propuestas de IA pendientes o
 *    rechazadas (`generated_status`) quedan fuera de TODAS las cuentas
 *    (`estaPuesta`). Un entreno «Libre» (solo texto) cuenta en el deporte
 *    de su CABECERA (`disciplinaDelLibre`: «Ciclismo · …», la que escribe el
 *    importador de TrainingPeaks), con su `planned_duration_s` y su
 *    `planned_distance_m`;
 *    uno sin cabecera (texto suelto, «descanso») no cuenta para ninguna.
 * 2. **La duración es la de `lib/workouts/assignment-duration.ts`**, sin
 *    cascada propia: en un entreno directo manda la del PLAN sobre la del
 *    catálogo (`segundosDelEntrenoDirectoONull`); en una sesión compuesta,
 *    segmento a segmento la del segmento sobre la de su bloque
 *    (`duracionQueManda`). Ni la estimación guardada de la sesión
 *    (`total_duration_estimate_s`, ciega a los overrides) ni la dosis de la
 *    estructura paso a paso inventan horas.
 * 3. **Los segmentos son los EFECTIVOS** (`assignmentEffectiveSegments`): con
 *    el calentamiento / la vuelta a la calma del entrenador ya sustituidos.
 * 4. **Un brick reparte**: cada segmento suma su dosis a SU disciplina
 *    (`segmento ?? sesión`, la regla de la columna nullable, brick-split.ts) y
 *    la sesión cuenta UNA vez, en la disciplina de la sesión.
 * 5. **La fuerza solo cuenta sesiones.** Se reconoce por la unión de los tres
 *    criterios: su dosis en el título (`isStrengthDoseTitle`), sus ítems
 *    (`strength_items`) o la disciplina `gimnasio`. Nunca entra en las horas:
 *    las horas son natación + ciclismo + carrera, como las del mapa de
 *    temporada (`mapa-temporada.ts`, `horas_total`).
 * 6. **Metros**: en un entreno directo o un Libre, los del PLAN
 *    (`planned_distance_m`) mandan sobre los del catálogo; en una sesión
 *    compuesta, los de cada segmento (la distancia de la sesión entera no se
 *    reparte entre sus tramos). **Creíbles**: solo suman los de un tramo con al menos
 *    `MEDIDA_MINIMA_CREIBLE_M` (por debajo es un conteo de repeticiones mal
 *    guardado, no metros — lib/format.ts).
 * 7. **Sin medir NO es cero.** Un tramo sin duración lleva `segundos: null`;
 *    una sesión de resistencia sin ni un segundo se cuenta aparte
 *    (`sinDuracion`) y nunca desaparece en silencio de las horas — casi toda
 *    la natación se mide en metros. Lo que NO se hace aquí, a propósito:
 *    estimar las horas de natación pasando los metros por el ritmo de la zona
 *    (es el ritmo del NIVEL, no el del atleta; es decisión del entrenador).
 *
 * PURO, sin BD ni React. Lo prueba `totales-por-disciplina.test.ts`.
 */

import type { AssignmentRow } from "./queries";
import { isStrengthDoseTitle } from "./strength-volume";
import { assignmentEffectiveSegments } from "@/lib/workouts/assignment-segments";
import { duracionQueManda, segundosDelEntrenoDirectoONull } from "@/lib/workouts/assignment-duration";
import { MEDIDA_MINIMA_CREIBLE_M } from "@/lib/format";
import { isValidStructure } from "@/lib/workouts/structure";
import { sessionZoneSplit } from "@/lib/workouts/session-zone-split";
import { disciplinaDelLibre } from "./disciplina-del-libre";

/** Las tres disciplinas de resistencia, en el orden en que se pintan. */
export const DISCIPLINAS_DE_RESISTENCIA = ["natacion", "ciclismo", "carrera"] as const;
export type DisciplinaDeResistencia = (typeof DISCIPLINAS_DE_RESISTENCIA)[number];

/** El código con el que cuenta la fuerza (la disciplina `gimnasio` del catálogo). */
export const CODIGO_DE_FUERZA = "gimnasio";

function esDeResistencia(code: string | null | undefined): code is DisciplinaDeResistencia {
  return code != null && (DISCIPLINAS_DE_RESISTENCIA as readonly string[]).includes(code);
}

/* -------------------------------------------------------------------------- */
/* Una asignación                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Lo que la cuenta lee de una asignación: un `Pick` estructural de
 * `AssignmentRow`, así vale igual con la fila completa que con las
 * construcciones parciales de los tests.
 */
export type AsignacionContable = Pick<AssignmentRow, "workout" | "session"> &
  Partial<
    Pick<
      AssignmentRow,
      | "custom_description"
      | "planned_duration_s"
      | "planned_distance_m"
      | "generated_status"
      | "strength_items"
      | "override_warmup_session"
      | "override_cooldown_session"
      | "scheduled_date"
      | "marco_editado"
    >
  >;

/** ¿Está puesta? Las propuestas de IA pendientes o rechazadas no lo están. */
export function estaPuesta(a: { generated_status?: string | null }): boolean {
  return a.generated_status !== "pending" && a.generated_status !== "rejected";
}

/** Un TRAMO de una sesión: la dosis que cae en UNA disciplina. */
export interface TramoMedido {
  /** Disciplina del tramo: la del segmento; si no la declara, la de la sesión. */
  code: string;
  /** Segundos; `null` = ninguna medida en tiempo (no es «dura cero»). */
  segundos: number | null;
  /** Metros creíbles; `null` = no prescribe metros. */
  metros: number | null;
  /** La estructura paso a paso (para quien reparta por zonas). */
  estructura: unknown | null;
  /** La zona titular de su bloque (`Z4`), si la tiene. */
  zona: string | null;
}

/** Cómo cuenta UNA asignación puesta. */
export interface MedidaDeAsignacion {
  /** Dónde cuenta como sesión (una vez): su disciplina; `gimnasio` en la fuerza. */
  code: string;
  fuerza: boolean;
  /** Su dosis por tramo (uno por entreno directo o por segmento); ninguno en la fuerza. */
  tramos: TramoMedido[];
}

/** El número si es finito y > 0; si no, `null` (sin medir no es cero). Lo usa también lib/carga/volumenes.ts. */
export function positivo(v: number | null | undefined): number | null {
  return v != null && Number.isFinite(v) && v > 0 ? v : null;
}

function metrosCreibles(v: number | null | undefined): number | null {
  return v != null && Number.isFinite(v) && v >= MEDIDA_MINIMA_CREIBLE_M ? v : null;
}

/** ¿Es fuerza? La unión de los tres criterios de la casa. */
function esFuerza(a: AsignacionContable, code: string | null): boolean {
  if (code === CODIGO_DE_FUERZA) return true;
  if (code != null) return false;
  if (a.strength_items != null && a.strength_items.length > 0) return true;
  return isStrengthDoseTitle(a.custom_description);
}

/**
 * LA MEDIDA de una asignación: dónde cuenta y su dosis por tramo. `null` = no
 * cuenta (una propuesta sin aceptar, o texto libre sin disciplina).
 */
export function medirAsignacion(a: AsignacionContable): MedidaDeAsignacion | null {
  if (!estaPuesta(a)) return null;

  if (a.session) {
    const deLaSesion = a.session.discipline.code || null;
    const tramos: TramoMedido[] = [];
    for (const seg of assignmentEffectiveSegments(a)) {
      const code = seg.discipline_code || deLaSesion;
      if (!code) continue;
      const block = seg.workout?.block ?? null;
      tramos.push({
        code,
        segundos: positivo(duracionQueManda(seg.duration_seconds, block?.target_duration_seconds)),
        metros: metrosCreibles(seg.volume_meters ?? block?.target_volume_meters),
        estructura: seg.workout?.structure ?? seg.structure ?? null,
        zona: block?.zone_code || null,
      });
    }
    const code = deLaSesion ?? tramos[0]?.code ?? null;
    if (!code) return null;
    if (code === CODIGO_DE_FUERZA) return { code, fuerza: true, tramos: [] };
    return { code, fuerza: false, tramos };
  }

  const block = a.workout?.block ?? null;
  // Sin entreno del catálogo (un Libre), el deporte lo dice su cabecera.
  const code = a.workout ? block?.disc_code || null : disciplinaDelLibre(a.custom_description);
  if (esFuerza(a, code)) return { code: CODIGO_DE_FUERZA, fuerza: true, tramos: [] };
  if (!code) return null;
  return {
    code,
    fuerza: false,
    tramos: [
      {
        code,
        segundos: positivo(segundosDelEntrenoDirectoONull(a)),
        // La del plan manda sobre la del catálogo (como la duración).
        metros: metrosCreibles(a.planned_distance_m ?? block?.target_volume_meters),
        estructura: a.workout?.structure ?? null,
        zona: block?.zone_code || null,
      },
    ],
  };
}

/** Los tramos de una medida sumados por disciplina (un brick da varias), en orden de aparición. */
export function dosisPorDisciplina(
  medida: MedidaDeAsignacion,
): Array<{ code: string; segundos: number | null; metros: number | null }> {
  const out: Array<{ code: string; segundos: number | null; metros: number | null }> = [];
  for (const t of medida.tramos) {
    let d = out.find((x) => x.code === t.code);
    if (!d) {
      d = { code: t.code, segundos: null, metros: null };
      out.push(d);
    }
    if (t.segundos != null) d.segundos = (d.segundos ?? 0) + t.segundos;
    if (t.metros != null) d.metros = (d.metros ?? 0) + t.metros;
  }
  return out;
}

/**
 * Los segundos de un tramo repartidos por zona: en proporción a la dosis por
 * zona de su estructura (`sessionZoneSplit`) y, sin estructura (o
 * mono-zona), todos a la zona titular de su bloque. La dosis sin zona
 * declarable hereda la titular. Sin segundos, un par con 0.
 */
export function segundosPorZona(tramo: Pick<TramoMedido, "segundos" | "estructura" | "zona">): Array<{
  zona: string | null;
  segundos: number;
}> {
  const segundos = tramo.segundos ?? 0;
  if (segundos <= 0 || !isValidStructure(tramo.estructura)) return [{ zona: tramo.zona, segundos }];
  const split = sessionZoneSplit(tramo.estructura);
  if (split.total <= 0 || (split.byZone.size <= 1 && split.unknown === 0)) {
    return [{ zona: tramo.zona, segundos }];
  }
  const out: Array<{ zona: string | null; segundos: number }> = [];
  for (const [zona, dosis] of split.byZone) out.push({ zona, segundos: (segundos * dosis) / split.total });
  if (split.unknown > 0) out.push({ zona: tramo.zona, segundos: (segundos * split.unknown) / split.total });
  return out;
}

/* -------------------------------------------------------------------------- */
/* La cuenta                                                                  */
/* -------------------------------------------------------------------------- */

/** Para decir CUÁLES sesiones no tienen duración: su nombre y su día. */
export interface EtiquetaDeSesion {
  nombre: string;
  /** `YYYY-MM-DD`, o `null` si no se sabe. */
  fecha: string | null;
}

/**
 * La carga de UNA sesión ya atribuida, venga de donde venga: una asignación
 * del plan de un atleta (`cargaDeAsignacion`) o un hueco del plan del grupo
 * (lib/grupos/semana-del-grupo.ts). Las reglas de la cuenta viven en
 * `totalesDeCargas`, una vez.
 */
export interface CargaDeSesion {
  /** Dónde cuenta la sesión (`natacion`, `ciclismo`, `carrera`…); null = no cuenta. */
  code: string | null;
  /** Segundos; 0 = nadie guardó cuánto dura (se cuenta aparte, nunca como cero). */
  duration: number;
  /** Metros prescritos (solo suman los creíbles). */
  volume: number;
  /** Va al cubo de fuerza: solo cuenta sesiones, nunca horas. */
  fuerza: boolean;
  /** El reparto por disciplina de un brick; sin él, toda la dosis va a `code`. */
  tramos?: ReadonlyArray<{ code: string; duration: number; volume: number }>;
  /** Su nombre y día, para la lista de las que no tienen duración. */
  etiqueta?: EtiquetaDeSesion;
}

export interface TotalDeDisciplina {
  /** Segundos sumados de los tramos que SÍ traen duración. */
  duration: number;
  /** Metros creíbles sumados (la natación se mide en metros). */
  volume: number;
  /** Sesiones que cuentan en esta disciplina. */
  sessions: number;
  /**
   * De ésas, cuántas no aportan ni un segundo. No es «duración cero»: es
   * «nadie ha guardado cuánto dura», y por eso se cuenta aparte.
   */
  sinDuracion: number;
}

export interface TotalesDeAsignaciones {
  natacion: TotalDeDisciplina;
  ciclismo: TotalDeDisciplina;
  carrera: TotalDeDisciplina;
  /** La fuerza: solo sesiones (`duration` y `sinDuracion` siempre 0). */
  fuerza: TotalDeDisciplina;
  /** Segundos de natación + ciclismo + carrera (la fuerza nunca). */
  duracionTotal: number;
  /** Sesiones de las tres disciplinas y de fuerza. */
  sesionesTotales: number;
  /** Sesiones de resistencia que no aportan horas. */
  sinDuracionTotal: number;
  /** Cuáles son, con su disciplina, en el orden en que llegaron. */
  sinDuracionDetalle: Array<{ code: DisciplinaDeResistencia; etiqueta: EtiquetaDeSesion | null }>;
}

function vacio(): TotalDeDisciplina {
  return { duration: 0, volume: 0, sessions: 0, sinDuracion: 0 };
}

/**
 * LA cuenta por disciplina de unas sesiones. Una sin disciplina de resistencia
 * ni fuerza no cuenta; lo que no trae duración se cuenta aparte
 * (`sinDuracion`), nunca como cero; la fuerza solo cuenta sesiones.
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
    sinDuracionDetalle: [],
  };

  for (const c of cargas) {
    if (c.fuerza) {
      t.fuerza.sessions += 1;
      t.sesionesTotales += 1;
      continue;
    }
    if (!esDeResistencia(c.code)) continue;
    const cubo = t[c.code];
    cubo.sessions += 1;
    t.sesionesTotales += 1;

    const tramos = c.tramos ?? [{ code: c.code, duration: c.duration, volume: c.volume }];
    let segundos = 0;
    for (const tr of tramos) {
      if (!esDeResistencia(tr.code)) continue;
      const d = tr.duration > 0 ? tr.duration : 0;
      t[tr.code].duration += d;
      t[tr.code].volume += metrosCreibles(tr.volume) ?? 0;
      t.duracionTotal += d;
      segundos += d;
    }
    if (segundos <= 0) {
      cubo.sinDuracion += 1;
      t.sinDuracionTotal += 1;
      t.sinDuracionDetalle.push({ code: c.code, etiqueta: c.etiqueta ?? null });
    }
  }

  return t;
}

/** El nombre con el que el entrenador reconoce una asignación. */
function nombreDe(a: AsignacionContable): string {
  return (a.session?.name || a.workout?.description || a.custom_description || "—").trim();
}

/**
 * La carga de UNA asignación para `totalesDeCargas`; `null` = no cuenta. Es
 * `medirAsignacion` con los `null` de cada tramo a 0 (la cuenta los separa).
 */
export function cargaDeAsignacion(a: AsignacionContable): CargaDeSesion | null {
  const medida = medirAsignacion(a);
  if (!medida) return null;
  const etiqueta = { nombre: nombreDe(a), fecha: a.scheduled_date ?? null };
  if (medida.fuerza) return { code: medida.code, duration: 0, volume: 0, fuerza: true, etiqueta };
  const tramos = medida.tramos.map((t) => ({ code: t.code, duration: t.segundos ?? 0, volume: t.metros ?? 0 }));
  return {
    code: medida.code,
    duration: tramos.reduce((s, t) => s + t.duration, 0),
    volume: tramos.reduce((s, t) => s + t.volume, 0),
    fuerza: false,
    tramos,
    etiqueta,
  };
}

/**
 * La cuenta por disciplina de unas asignaciones (las de una semana, las de un
 * plan entero): `totalesDeCargas` sobre la carga de cada una.
 */
export function totalesDeAsignaciones(asignaciones: Iterable<AsignacionContable>): TotalesDeAsignaciones {
  const cargas: CargaDeSesion[] = [];
  for (const a of asignaciones) {
    const c = cargaDeAsignacion(a);
    if (c) cargas.push(c);
  }
  return totalesDeCargas(cargas);
}
