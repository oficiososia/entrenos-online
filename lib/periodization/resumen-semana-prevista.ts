/**
 * resumen-semana-prevista.ts — LO QUE UNA SEMANA PREVISTA **SÍ TIENE**.
 *
 * EL RIESGO QUE ESTE MÓDULO EXISTE PARA EVITAR: con el horizonte encendido, una
 * semana `sembrada` no tiene ni un entreno escrito, así que la pestaña
 * Calendario le enseñaría al coach siete casillas vacías — y siete casillas
 * vacías se leen como «el plan está roto», no como «todavía no toca». Pero la
 * semana NO está vacía: tiene volumen por disciplina, reparto de zonas y tipo
 * de microciclo, todo decidido y todo ya pintado en la Foto. Este módulo saca
 * ese contenido de la Foto para que el calendario pueda enseñarlo.
 *
 * PURO y estructural a propósito: los tipos de entrada son subconjuntos de
 * `PeriodizationFoto["weeks"][number]` (no el tipo entero) para no arrastrar
 * `coach_metrics` y compañía a cada fixture de test, y para que el día que la
 * Foto crezca esto siga compilando.
 */

/** Subconjunto de una semana de la Foto: lo que hace falta para el resumen. */
export interface SemanaConPlanPrevisto {
  microcycle_id: string;
  week_start: string;
  /** Tipo de semana (CARGA/IMPACTO/AJUSTE/REC/RECU). `null` = sin dato. */
  microcycle_type: string | null;
  /** true si el tipo viene de la derivación del motor, no de BD. */
  microcycle_type_is_derived?: boolean;
  plan_volume_by_discipline: Record<
    string,
    {
      planned_duration_s: number | null;
      planned_sessions_count?: number | null;
    }
  >;
  /** Respaldo COMPUTADO cuando la celda no trae dato propio. */
  plan_volume_computed_by_discipline?: Record<
    string,
    { duration_s: number | null; sessions_count: number | null }
  >;
  /** % objetivo por zona (`microcycle_zone_targets`). */
  zone_targets: Array<{ zone_code: string; target_pct: number }>;
}

/** Subconjunto de `PeriodizationFoto["disciplines"]`. */
export interface DisciplinaDeLaFoto {
  code: string;
  name: string;
  order_index: number;
}

export interface VolumenPrevistoDeDisciplina {
  code: string;
  /** Nombre de la disciplina tal cual lo tiene el catálogo. */
  label: string;
  /** Segundos planeados esa semana en esa disciplina (> 0 siempre). */
  segundos: number;
  /** Nº de sesiones planeadas, si se sabe. */
  sesiones: number | null;
}

export interface ZonaPrevista {
  code: string;
  /** % del tiempo de la semana en esa zona. */
  pct: number;
}

export interface ResumenSemanaPrevista {
  microcycleId: string;
  weekStart: string;
  tipo: string | null;
  tipoDerivado: boolean;
  /** Suma de `volumen[].segundos`. */
  segundosTotales: number;
  /** Disciplinas con volumen > 0, en el orden del catálogo. */
  volumen: VolumenPrevistoDeDisciplina[];
  /** Zonas con % > 0, de mayor a menor. */
  zonas: ZonaPrevista[];
  /**
   * ¿Hay algo que enseñar? `false` = la semana está de verdad en blanco (ni
   * volumen ni zonas ni tipo), y entonces la UI NO debe prometer contenido que
   * no existe: eso sería la otra mentira, la simétrica de pintar siete casillas
   * vacías.
   */
  tieneContenido: boolean;
}

/**
 * Segundos planeados de una disciplina: manda el dato propio de la celda; si no
 * lo hay, el respaldo computado (misma cascada que pinta la Foto).
 */
function segundosDeDisciplina(
  semana: SemanaConPlanPrevisto,
  code: string,
): number {
  const propio = semana.plan_volume_by_discipline?.[code]?.planned_duration_s;
  if (typeof propio === "number" && Number.isFinite(propio) && propio > 0) {
    return propio;
  }
  const computado = semana.plan_volume_computed_by_discipline?.[code]?.duration_s;
  if (typeof computado === "number" && Number.isFinite(computado) && computado > 0) {
    return computado;
  }
  return 0;
}

function sesionesDeDisciplina(
  semana: SemanaConPlanPrevisto,
  code: string,
): number | null {
  const propio = semana.plan_volume_by_discipline?.[code]?.planned_sessions_count;
  if (typeof propio === "number" && Number.isFinite(propio) && propio > 0) {
    return propio;
  }
  const computado =
    semana.plan_volume_computed_by_discipline?.[code]?.sessions_count;
  if (typeof computado === "number" && Number.isFinite(computado) && computado > 0) {
    return computado;
  }
  return null;
}

/**
 * Reduce una semana de la Foto a lo que se puede ENSEÑAR de ella sin un solo
 * entreno escrito.
 *
 * @param disciplinas El catálogo de la Foto — fija el orden y el nombre. Las
 *   disciplinas sin volumen no aparecen: la lista dice lo que hay, no lo que
 *   falta.
 */
export function resumenSemanaPrevista(
  semana: SemanaConPlanPrevisto,
  disciplinas: readonly DisciplinaDeLaFoto[],
): ResumenSemanaPrevista {
  const ordenadas = [...disciplinas].sort((a, b) => a.order_index - b.order_index);

  const volumen: VolumenPrevistoDeDisciplina[] = [];
  let segundosTotales = 0;
  for (const d of ordenadas) {
    const segundos = segundosDeDisciplina(semana, d.code);
    if (segundos <= 0) continue;
    segundosTotales += segundos;
    volumen.push({
      code: d.code,
      label: d.name,
      segundos,
      sesiones: sesionesDeDisciplina(semana, d.code),
    });
  }

  const zonas: ZonaPrevista[] = (semana.zone_targets ?? [])
    .filter((z) => Number.isFinite(z.target_pct) && z.target_pct > 0)
    .map((z) => ({ code: z.zone_code, pct: z.target_pct }))
    .sort((a, b) => b.pct - a.pct || a.code.localeCompare(b.code));

  const tipo = semana.microcycle_type ?? null;

  return {
    microcycleId: semana.microcycle_id,
    weekStart: semana.week_start,
    tipo,
    tipoDerivado: semana.microcycle_type_is_derived === true,
    segundosTotales,
    volumen,
    zonas,
    tieneContenido: volumen.length > 0 || zonas.length > 0 || tipo != null,
  };
}

/**
 * Todos los resúmenes de una Foto, indexados por `microcycle_id` — la forma en
 * que la página se los pasa al calendario, que solo conoce SU microciclo.
 */
export function resumenesPrevistosPorMicrociclo(
  semanas: readonly SemanaConPlanPrevisto[],
  disciplinas: readonly DisciplinaDeLaFoto[],
): Record<string, ResumenSemanaPrevista> {
  const out: Record<string, ResumenSemanaPrevista> = {};
  for (const s of semanas) {
    out[s.microcycle_id] = resumenSemanaPrevista(s, disciplinas);
  }
  return out;
}

/** `18000` → `"5:00"`. Horas:minutos, sin ceros a la izquierda en la hora. */
export function formatHoras(segundos: number): string {
  const total = Math.max(0, Math.round(segundos / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}
