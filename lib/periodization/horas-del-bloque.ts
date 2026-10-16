/**
 * horas-del-bloque.ts — LA regla del PRESUPUESTO SEMANAL de un atleta: cuántas
 * horas entrena a la semana (en cada bloque), entre qué mínimo y qué máximo, y
 * qué días.
 *
 * Las horas/semana son UN concepto con TRES números —referencia, mínimo y
 * máximo— y la MISMA forma en la ficha (`athletes.weekly_hours_target`,
 * `.min_weekly_hours`, `.max_weekly_hours`) y en el grupo (`athlete_groups.`
 * las mismas tres columnas, migración 20261016210000). Tres niveles pueden
 * fijarlas, con UNA precedencia:
 *
 *   bloque  (`mesocycles.weekly_hours_target`; solo la referencia)   ← el más específico
 *     → grupo (sus tres números / `.available_days`),
 *        salvo que el atleta tenga la excepción `dias_horas_propios`
 *     → ficha del atleta (sus tres números / `.available_days`)
 *
 * Entre grupo y ficha decide `quienManda` (lib/grupos/quien-manda.ts), el
 * resolvedor único de la herencia del grupo, y decide los TRES JUNTOS: si
 * manda el grupo, su mínimo y su máximo mandan con su referencia (aunque estén
 * vacíos); nunca la referencia de uno con el máximo del otro — eso era el
 * aviso «15 h/sem, máximo 13 h» del 16-oct (referencia del grupo, máximo de la
 * ficha). El bloque solo cambia la referencia: el rango sigue siendo el del
 * atleta. Días y horas comparten la MISMA excepción porque el grupo los fija
 * juntos («su semana de referencia»).
 *
 * Historia: hasta el 12-oct el MOTOR (seedPlanVolumeCore) leía solo la ficha.
 * Las horas del bloque se editaban y se pintaban pero no movían el volumen; y
 * los días y horas del grupo se guardaban sin que nada los usara. El 16-oct el
 * grupo ganó mínimo y máximo y el rango pasó a resolverse aquí también.
 *
 * QUIÉN LA LLAMA (nadie reescribe el `??`): seed-plan-volume-core.ts (el techo
 * del volumen = `maximo`), foto-fill-core.ts (→ plan-warnings.ts),
 * fetch-foto-core.ts (la cabecera de la Foto), assign-catalog-workouts.ts,
 * assign-strength-sessions.ts, plan-cockpit.ts, queries.ts, mesocycle-bar.tsx,
 * mapa-temporada/fuente-del-atleta.ts (el aviso del máximo del mapa),
 * lib/ai/tools.ts, app/api/ai/generate-week-v2 y lib/mcp/plan.ts; y la ficha
 * del atleta, para ENSEÑAR quién manda.
 *
 * Pura, sin BD y sin `"use client"`/`"server-only"`: la importan componentes de
 * cliente y código de servidor. La pertenencia la lee el llamante con
 * `fetchPertenencia` (lib/grupos/pertenencia.ts, fail-soft: sin grupos ⇒ null).
 */

import { quienManda, type GrupoRef, type OrigenHerencia } from "@/lib/grupos/quien-manda";

/**
 * Lo mínimo de la pertenencia a un grupo que hace falta aquí. Lo cumple
 * `PertenenciaAGrupo` (lib/grupos/pertenencia.ts) tal cual.
 */
export interface PertenenciaDiasHoras {
  grupo: GrupoRef & {
    available_days: number[] | null;
    weekly_hours_target: number | null;
    /** Ausente = la lectura no lo trae (sin la migración del rango): no lo fija. */
    min_weekly_hours?: number | null;
    max_weekly_hours?: number | null;
  };
  excepciones: { diasHoras: boolean };
}

/** Los tres números de las horas/semana, como columnas (ficha o grupo). */
export interface ColumnasDeHoras {
  weekly_hours_target?: number | null;
  min_weekly_hours?: number | null;
  max_weekly_hours?: number | null;
}

/**
 * De dónde salen las horas o los días que se usan. «atleta» = la ficha (sin
 * grupo, o con un grupo que no lo fija); «excepcion» = la ficha porque el
 * atleta tiene la excepción `dias_horas_propios`.
 */
export type OrigenHorasDelBloque = "bloque" | "grupo" | "excepcion" | "atleta";

export interface HorasDelBloque {
  /** Horas semanales de referencia efectivas. `null` = no las dice nadie (el motor asumirá y avisará). */
  horas: number | null;
  /** Mínimo de horas/semana de quien manda (`null` = no lo fija). */
  minimo: number | null;
  /** Máximo de horas/semana de quien manda (`null` = no lo fija: sin techo, sin aviso). */
  maximo: number | null;
  /** `null` cuando nadie fija ninguno de los tres números. */
  origen: OrigenHorasDelBloque | null;
  /** El grupo del atleta, si lo tiene (también cuando manda otro nivel). */
  grupo: GrupoRef | null;
}

export interface DiasDelAtleta {
  /** Días entrenables (1=lunes … 7=domingo). `null` = no los dice nadie (el motor asume 7 y avisa). */
  dias: number[] | null;
  origen: Exclude<OrigenHorasDelBloque, "bloque"> | null;
  grupo: GrupoRef | null;
}

function esHoras(v: number | null | undefined): v is number {
  return v != null && Number.isFinite(v) && v >= 0;
}

function esDias(v: number[] | null | undefined): v is number[] {
  return Array.isArray(v) && v.length > 0;
}

/** Solo la referencia del grupo (para nombrarlo), no lo que decide. */
function refDe(p: PertenenciaDiasHoras | null | undefined): GrupoRef | null {
  return p ? { id: p.grupo.id, nombre: p.grupo.nombre, color: p.grupo.color } : null;
}

function origenDe(o: OrigenHerencia): Exclude<OrigenHorasDelBloque, "bloque"> {
  return o === "ficha" ? "atleta" : o;
}

interface Rango {
  referencia: number | null;
  minimo: number | null;
  maximo: number | null;
}

function rangoDe(c: ColumnasDeHoras | null | undefined): Rango {
  const n = (v: number | null | undefined) => (esHoras(v) ? v : null);
  return { referencia: n(c?.weekly_hours_target), minimo: n(c?.min_weekly_hours), maximo: n(c?.max_weekly_hours) };
}

/** ¿Fija algo? Un rango vacío es «no lo decide» (cae al siguiente nivel). */
function fijaAlgo(r: Rango): boolean {
  return r.referencia != null || r.minimo != null || r.maximo != null;
}

/**
 * Horas del ATLETA (sin bloque): referencia, mínimo y máximo del grupo salvo
 * excepción, si no los de la ficha — `quienManda`, los TRES JUNTOS. El 0 es
 * un valor DECLARADO (las columnas lo admiten: una semana de parada); un
 * negativo o un no finito cuenta como «no fijado».
 *
 * `ficha` son sus tres columnas. Un número suelto es solo la referencia: quien
 * lo pasa así no ha leído el rango de la ficha, y el mínimo y el máximo de la
 * ficha salen `null` (los del grupo, si manda, sí salen).
 */
export function horasDelAtleta(
  ficha: ColumnasDeHoras | number | null | undefined,
  pertenencia?: PertenenciaDiasHoras | null,
): HorasDelBloque {
  const deLaFicha = rangoDe(typeof ficha === "number" ? { weekly_hours_target: ficha } : ficha);
  const r = quienManda<Rango>({
    grupo: refDe(pertenencia),
    excepcion: pertenencia?.excepciones.diasHoras ?? false,
    delGrupo: pertenencia ? rangoDe(pertenencia.grupo) : null,
    deLaFicha,
    usable: fijaAlgo,
  });
  const v = r.valor;
  return v == null
    ? { horas: null, minimo: null, maximo: null, origen: null, grupo: r.grupo }
    : { horas: v.referencia, minimo: v.minimo, maximo: v.maximo, origen: origenDe(r.origen), grupo: r.grupo };
}

/**
 * Horas efectivas de un BLOQUE: las suyas si las fijó el entrenador y, si no,
 * las del atleta (`horasDelAtleta`: grupo → ficha).
 */
export function horasDelBloque(
  horasDelMesociclo: number | null | undefined,
  ficha: ColumnasDeHoras | number | null | undefined,
  pertenencia?: PertenenciaDiasHoras | null,
): HorasDelBloque {
  return horasDelBloqueSobre(horasDelMesociclo, horasDelAtleta(ficha, pertenencia));
}

/**
 * Lo mismo, para quien ya tiene las horas del atleta RESUELTAS (la cabina las
 * recibe de la consulta del plan): el bloque manda en la referencia y, si no
 * la fija, esas. El mínimo y el máximo siguen siendo los del atleta.
 */
export function horasDelBloqueSobre(
  horasDelMesociclo: number | null | undefined,
  delAtleta: HorasDelBloque,
): HorasDelBloque {
  if (esHoras(horasDelMesociclo)) {
    return { ...delAtleta, horas: horasDelMesociclo, origen: "bloque" };
  }
  return delAtleta;
}

/** Días entrenables del atleta: los del grupo salvo excepción, si no los de la ficha. */
export function diasDelAtleta(
  diasDeLaFicha: number[] | null | undefined,
  pertenencia?: PertenenciaDiasHoras | null,
): DiasDelAtleta {
  const r = quienManda<number[]>({
    grupo: refDe(pertenencia),
    excepcion: pertenencia?.excepciones.diasHoras ?? false,
    delGrupo: pertenencia?.grupo.available_days,
    deLaFicha: diasDeLaFicha,
    usable: esDias,
  });
  return r.valor == null
    ? { dias: null, origen: null, grupo: r.grupo }
    : { dias: r.valor, origen: origenDe(r.origen), grupo: r.grupo };
}

/* -------------------------------------------------------------------------- */
/* Texto                                                                       */
/* -------------------------------------------------------------------------- */

function numero(h: number): string {
  return String(h).replace(".", ",");
}

/** El rango en pantalla: «6–13 h», «desde 6 h», «hasta 13 h» o «—». */
export function textoDelRango(minimo: number | null | undefined, maximo: number | null | undefined): string {
  if (minimo != null && maximo != null) return `${numero(minimo)}–${numero(maximo)} h`;
  if (minimo != null) return `desde ${numero(minimo)} h`;
  if (maximo != null) return `hasta ${numero(maximo)} h`;
  return "—";
}

/** De dónde salen las horas, en las palabras de la cabecera: «grupo Adarraga», «excepción del atleta»… */
export function origenDeHorasTexto(h: Pick<HorasDelBloque, "origen" | "grupo">): string {
  switch (h.origen) {
    case "grupo":
      return h.grupo ? `grupo ${h.grupo.nombre}` : "grupo";
    case "excepcion":
      return "excepción del atleta";
    case "bloque":
      return "bloque";
    case "atleta":
      return "atleta";
    default:
      return "sin fijar";
  }
}
