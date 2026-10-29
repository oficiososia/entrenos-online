/**
 * duplicar-por-lesion.ts — «DUPLICAR SEMANA» DEL ATLETA CON UNA LESIÓN
 * (gestión de lesiones L3, propuesta §4.2). PURO.
 *
 * Lo copiado a cada semana destino —ya con su peldaño, si se progresa: el
 * criterio único de `siguiente-peldano.ts` va antes— pasa por
 * `adaptarLasSesiones` con la etapa PREVISTA de ESA semana (la vuelta de la
 * semana +3 no es la de hoy). Solo se adapta lo que se sabe qué es: un entreno
 * del catálogo (disciplina y zona del índice) o la fuerza nuestra; una sesión
 * de biblioteca o un texto libre se copian como siempre.
 *
 * La clave de cada copia es `semana destino : fila origen` (`claveDeCopia`):
 * la de la decisión en el resumen y la del registro.
 *
 * Lo usa `lib/periodization/duplicar-semanas.ts` (el pegado y su resumen, con
 * la MISMA función: lo enseñado es lo escrito).
 */

import { adaptarLasSesiones, type EntradaDeLesion, type LineaPorLesion, type SesionParaAdaptar } from "@/lib/athletes/lesiones/por-lesion";
import { mapDateToTargetWeek, type CopyableAssignmentFields } from "./duplicate-week";
import type { CatalogBlockRow } from "./resolve-catalog-workout";
import { isStrengthDoseTitle } from "./strength-volume";
import { disciplinaDelLibre } from "./disciplina-del-libre";

export function claveDeCopia(targetId: string, sourceId: string): string {
  return `${targetId}:${sourceId}`;
}

/** Lo que la lesión hace con las copias de UNA semana destino (clave de copia → línea). PURA. */
export function lineasDeLasCopias(
  filas: readonly CopyableAssignmentFields[],
  source: { week_start: string },
  target: { id: string; week_start: string },
  index: readonly CatalogBlockRow[],
  entrada: EntradaDeLesion,
): Map<string, LineaPorLesion> {
  const bloque = new Map(index.map((r) => [r.workoutId, r] as const));
  const sesiones: SesionParaAdaptar[] = [];
  for (const a of filas) {
    const fecha = mapDateToTargetWeek(source.week_start, target.week_start, a.scheduled_date);
    // Lo que cae en un día ya vivido no se copia: tampoco se adapta.
    if (fecha < entrada.hoy) continue;
    const b = a.workout_id != null ? bloque.get(a.workout_id) : undefined;
    const fuerza = a.workout_id == null && a.session_id == null && isStrengthDoseTitle(a.custom_description);
    // Un Libre de resistencia («Carrera / 45'Z1»): su deporte lo dice su cabecera; su zona, su texto.
    const delLibre = !b && !fuerza && a.workout_id == null && a.session_id == null ? disciplinaDelLibre(a.custom_description) : null;
    const libre = delLibre && delLibre !== "gimnasio" ? delLibre : null;
    if (!b && !fuerza && !libre) continue;
    const disciplina = fuerza ? "gimnasio" : (libre ?? entrada.catalogo.discCodigoPorId.get(b!.disciplineId) ?? null);
    if (!disciplina) continue;
    sesiones.push({
      clave: claveDeCopia(target.id, a.id),
      fecha,
      disciplina,
      zona: fuerza || libre ? null : (b!.zoneCode ?? null),
      tipo: fuerza ? "gym" : null,
      duracionS: a.planned_duration_s ?? b?.targetDurationS ?? null,
      workoutId: a.workout_id,
      titulo: a.custom_description,
      peldano: b?.variationIndex ?? null,
    });
  }
  return adaptarLasSesiones({ ...entrada, sesiones });
}

/**
 * Las filas que se escriben con lo que él decidió: lo quitado y lo que está
 * por decidir no se copian; lo adaptado cambia de entreno (sin la sesión, el
 * marco ni el TSS del de antes, que eran de otro entreno). PURA.
 */
export function filasConLesion(
  filas: readonly CopyableAssignmentFields[],
  targetId: string,
  lineas: ReadonlyMap<string, LineaPorLesion>,
): CopyableAssignmentFields[] {
  return filas.flatMap((a) => {
    const l = lineas.get(claveDeCopia(targetId, a.id));
    if (!l) return [a];
    const r = l.resultado;
    if (!r || r.tipo === "quitar") return [];
    if (r.accion === "sin_adaptar") return [a];
    // Recortada (la carga de la etapa): la MISMA sesión, con su texto y su marco, más corta.
    if (r.accion === "reducir" && r.workoutId === a.workout_id && (r.workoutId != null || (r.titulo ?? null) === (a.custom_description ?? null))) {
      return [{ ...a, planned_duration_s: r.duracionS, planned_distance_m: null, planned_tss: null }];
    }
    return [
      {
        ...a,
        workout_id: r.workoutId,
        session_id: null,
        // Su sesión de texto trasladada o recortada: el texto nuevo ES la sesión.
        custom_description: r.workoutId == null ? r.titulo : null,
        override_warmup_session_id: null,
        override_cooldown_session_id: null,
        planned_duration_s: r.duracionS,
        planned_distance_m: null,
        planned_tss: null,
      },
    ];
  });
}
