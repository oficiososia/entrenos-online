/**
 * validar-pedido.ts — «PIDE UN ENTRENO» PARA UN ATLETA CON UNA LESIÓN
 * (gestión de lesiones L3, propuesta §4.2). PURO.
 *
 * Lo que encuentra o propone se VALIDA contra las restricciones DURAS que
 * rigen ese día (la etapa prevista para la fecha del hueco, nunca pasando de
 * etapa sola) ANTES de enseñarlo: disciplina, zona, duración de la sesión y
 * tramo continuo. Si incumple, la pantalla lo dice («Este entreno pide Z4 en
 * carrera y la rodilla derecha está en aguda: nada por encima de Z2») y él
 * pide otro o lo guarda igual: es un aviso, no un bloqueo. Lo que él marcó
 * «solo aviso» en la etapa no avisa aquí (ya lo sabe).
 *
 * La lectura de restricciones es la de siempre (`parseRestrictions`); el
 * tramo continuo se mide con `measureHardness` sobre la principal leída por
 * el lector de siempre (`parseWorkoutDescription`), solo si va en tiempo.
 *
 * Lo llaman las acciones de «Pide un entreno» (`app/(app)/library/pedido-actions.ts`).
 */

import { DISCIPLINE_LABEL, parseRestrictions, zonaYLado, type AthleteInjuryRow } from "@/lib/athletes/injuries";
import { ETAPA_LABEL, etapaEnLaFecha } from "@/lib/athletes/lesiones/etapas";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { zoneNumber } from "@/lib/zones";

export interface LoQueSePide {
  disciplina: string | null;
  zona: string | null;
  /** La sesión entera (s), si se sabe. */
  duracionS: number | null;
  /** La principal en su notación, para medir el tramo continuo. */
  principal: string | null;
}

type Disc = "natacion" | "ciclismo" | "carrera";

function deDonde(lesiones: readonly AthleteInjuryRow[], injuryId: string | undefined, fecha: string, hoy: string): string {
  const l = lesiones.find((x) => x.id === injuryId);
  if (!l) return "su lesión";
  const e = etapaEnLaFecha({ etapas: l.etapas ?? [], etapa_actual_id: l.etapa_actual_id ?? null }, fecha, hoy);
  return `la ${zonaYLado(l)} está en ${e ? ETAPA_LABEL[e.etapa].toLowerCase() : "su etapa"}`;
}

/** Los avisos por lesión de lo que se pide para ese día. `[]` = nada que decir. PURA. */
export function avisosDeLesionDelPedido(
  p: LoQueSePide,
  lesiones: readonly AthleteInjuryRow[],
  cuando: { fecha: string; hoy: string },
): string[] {
  const vigentes = lesiones.filter((l) => l.status !== "historica");
  if (vigentes.length === 0 || !p.disciplina) return [];
  const c = parseRestrictions(vigentes, null, cuando);
  const d = p.disciplina as Disc;
  const nombre = DISCIPLINE_LABEL[d]?.toLowerCase() ?? d;
  const origen = (code: string) => deDonde(vigentes, c.provenance.get(code)?.injuryId, cuando.fecha, cuando.hoy);
  const out: string[] = [];

  if (c.excludedDisciplines.has(d)) {
    out.push(`Este entreno es de ${nombre} y ${origen(`sin:${d}`)}: sin ${nombre}.`);
    return out;
  }
  const tope = c.zoneCapByDiscipline.get(d);
  if (tope && p.zona && (zoneNumber(p.zona) ?? 0) > (zoneNumber(tope) ?? 99)) {
    out.push(`Este entreno pide ${p.zona} en ${nombre} y ${origen(`tope_zona:${d}:${tope}`)}: nada por encima de ${tope}.`);
  }
  const topeS = c.durationCapS.get(d);
  if (topeS != null && p.duracionS != null && p.duracionS > topeS) {
    const min = Math.round(topeS / 60);
    out.push(`Este entreno dura ${Math.round(p.duracionS / 60)}′ y ${origen(`tope_duracion:${d}:${min}`)}: ${min}′ como máximo.`);
  }
  const topeTramo = c.continuousBoutCapS.get(d);
  if (topeTramo != null && p.principal) {
    const leida = parseWorkoutDescription(p.principal, d as DisciplineCode);
    const m = leida.structure ? measureHardness(leida.structure) : null;
    if (m && m.unit === "s" && m.longestBoutSeconds > topeTramo) {
      const min = Math.round(topeTramo / 60);
      out.push(`Este entreno lleva un tramo seguido de ${Math.round(m.longestBoutSeconds / 60)}′ y ${origen(`tope_bloque:${d}:${min}`)}: ${min}′ como máximo.`);
    }
  }
  return out;
}
