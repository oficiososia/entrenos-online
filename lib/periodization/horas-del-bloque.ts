/**
 * horas-del-bloque.ts — LA regla del PRESUPUESTO SEMANAL de un atleta: cuántas
 * horas entrena a la semana (en cada bloque) y qué días.
 *
 * Un concepto, tres niveles que pueden fijarlo, y UNA precedencia:
 *
 *   bloque  (`mesocycles.weekly_hours_target`; solo horas)          ← el más específico
 *     → grupo (`athlete_groups.weekly_hours_target` / `.available_days`),
 *        salvo que el atleta tenga la excepción `dias_horas_propios`
 *     → ficha del atleta (`athletes.weekly_hours_target` / `.available_days`)
 *
 * Vacío en un nivel = hereda del siguiente. Entre grupo y ficha decide
 * `quienManda` (lib/grupos/quien-manda.ts), el resolvedor único de la herencia
 * del grupo — este módulo no reescribe esa precedencia, solo le pone el bloque
 * delante. Días y horas comparten la MISMA excepción porque el grupo los fija
 * juntos («su semana de referencia»).
 *
 * Historia: hasta el 12-oct el MOTOR (seedPlanVolumeCore) leía solo la ficha.
 * Las horas del bloque se editaban y se pintaban (la barra del bloque decía
 * «12 h/semana guardadas para este bloque») pero no movían el volumen; y los
 * días y horas del grupo se guardaban sin que nada los usara. Desde entonces
 * el sembrado de volumen, los avisos de la foto, la asignación de sesiones y
 * de fuerza, la generación de semana con IA, la cabina y la barra del bloque
 * pasan por aquí.
 *
 * QUIÉN LA LLAMA (nadie reescribe el `??`): seed-plan-volume-core.ts,
 * foto-fill-core.ts (→ plan-warnings.ts), assign-catalog-workouts.ts,
 * assign-strength-sessions.ts, plan-cockpit.ts, queries.ts,
 * mesocycle-bar.tsx, lib/ai/tools.ts, app/api/ai/generate-week-v2 y
 * lib/mcp/plan.ts; y la ficha del atleta, para ENSEÑAR quién manda.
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
  grupo: GrupoRef & { available_days: number[] | null; weekly_hours_target: number | null };
  excepciones: { diasHoras: boolean };
}

/**
 * De dónde salen las horas o los días que se usan. «atleta» = la ficha (sin
 * grupo, o con un grupo que no lo fija); «excepcion» = la ficha porque el
 * atleta tiene la excepción `dias_horas_propios`.
 */
export type OrigenHorasDelBloque = "bloque" | "grupo" | "excepcion" | "atleta";

export interface HorasDelBloque {
  /** Horas semanales objetivo efectivas. `null` = no las dice nadie (el motor asumirá y avisará). */
  horas: number | null;
  /** `null` cuando `horas` es `null`. */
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

/**
 * Horas del ATLETA (sin bloque): las del grupo salvo excepción, si no las de
 * la ficha — `quienManda`. El 0 es un valor DECLARADO (las columnas lo admiten:
 * una semana de parada); un negativo o un no finito cuenta como «no fijado».
 */
export function horasDelAtleta(
  horasDeLaFicha: number | null | undefined,
  pertenencia?: PertenenciaDiasHoras | null,
): HorasDelBloque {
  const r = quienManda<number>({
    grupo: refDe(pertenencia),
    excepcion: pertenencia?.excepciones.diasHoras ?? false,
    delGrupo: pertenencia?.grupo.weekly_hours_target,
    deLaFicha: horasDeLaFicha,
    usable: esHoras,
  });
  return r.valor == null
    ? { horas: null, origen: null, grupo: r.grupo }
    : { horas: r.valor, origen: origenDe(r.origen), grupo: r.grupo };
}

/**
 * Horas efectivas de un BLOQUE: las suyas si las fijó el entrenador y, si no,
 * las del atleta (`horasDelAtleta`: grupo → ficha).
 */
export function horasDelBloque(
  horasDelMesociclo: number | null | undefined,
  horasDeLaFicha: number | null | undefined,
  pertenencia?: PertenenciaDiasHoras | null,
): HorasDelBloque {
  return horasDelBloqueSobre(horasDelMesociclo, horasDelAtleta(horasDeLaFicha, pertenencia));
}

/**
 * Lo mismo, para quien ya tiene las horas del atleta RESUELTAS (la cabina las
 * recibe de la consulta del plan): el bloque manda y, si no las fija, esas.
 */
export function horasDelBloqueSobre(
  horasDelMesociclo: number | null | undefined,
  delAtleta: HorasDelBloque,
): HorasDelBloque {
  if (esHoras(horasDelMesociclo)) {
    return { horas: horasDelMesociclo, origen: "bloque", grupo: delAtleta.grupo };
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
