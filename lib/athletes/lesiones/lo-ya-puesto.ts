/**
 * lo-ya-puesto.ts — LO YA PUESTO EN SU CALENDARIO CUANDO ENTRA O SALE UNA
 * LESIÓN (gestión de lesiones L4, propuesta §6, decisión 8a). PURO.
 *
 *  · «Revisar» (§6.1): de hoy en adelante, las sesiones planificadas que su
 *    lesión cambiaría (con la etapa PREVISTA de cada fecha) y que aún no ha
 *    revisado. Son las mismas líneas «por lesión» que en cualquier vista
 *    previa (`adaptarLasSesiones`): Aceptar · Cambiar · Quitar · Dejar como
 *    está. Nunca se reescribe sola.
 *  · «Devolver» (§6.3): al dar el alta, lo que sigue adaptado de hoy en
 *    adelante, fila a fila, con lo que había antes. Lo que se quitó vuelve a
 *    ponerse; lo que venía del grupo vuelve a lo del grupo.
 *  · El banner (§6.1): la cuenta de las dos cosas, más los avisos de dolor.
 *
 * Lo que ya revisó queda en `injury_adjustments` (también «Dejar como está»,
 * como `como_el_grupo`, para no volver a preguntar). Las sesiones hechas y
 * las pasadas no se tocan nunca.
 *
 * Lo leen y escriben `lo-ya-puesto-queries.ts`; lo pinta
 * `components/athletes/lesiones/banner-de-lesion.tsx`.
 */

import { adaptarLasSesiones, type EntradaDeLesion, type FotoDeSesion, type LineaPorLesion } from "@/lib/athletes/lesiones/por-lesion";

/** Una sesión ya puesta en su calendario (de cualquiera de sus planes). */
export interface SesionYaPuesta {
  id: string;
  fecha: string;
  microcycleId: string;
  disciplina: string | null;
  zona: string | null;
  workoutId: number | null;
  titulo: string | null;
  duracionS: number | null;
  /** Su peldaño (1-based), si es de una escalera. */
  peldano: number | null;
  /** El hueco del grupo del que vino (null = suya). */
  groupSlotId: string | null;
  status: "planned" | "completed" | "skipped";
}

/** Un ajuste por lesión que sigue vivo (`injury_adjustments` sin `revertido_en`). */
export interface AjusteVivo {
  id: string;
  injuryId: string;
  assignmentId: string | null;
  slotId: string | null;
  accion: string;
  antes: FotoDeSesion | null;
  despues: FotoDeSesion | null;
  porque: string;
}

/** Las sesiones de hoy en adelante que su lesión cambiaría y que no ha revisado (id → línea). PURA. */
export function lineasParaRevisar(
  sesiones: readonly SesionYaPuesta[],
  ajustes: readonly AjusteVivo[],
  entrada: EntradaDeLesion,
): Map<string, LineaPorLesion> {
  const revisadas = new Set(ajustes.map((a) => a.assignmentId).filter((x): x is string => !!x));
  const pendientes = sesiones.filter((s) => s.status === "planned" && s.fecha >= entrada.hoy && s.disciplina && !revisadas.has(s.id));
  return adaptarLasSesiones({
    ...entrada,
    sesiones: pendientes.map((s) => ({
      clave: s.id,
      fecha: s.fecha,
      disciplina: s.disciplina!,
      zona: s.zona,
      tipo: s.disciplina === "gimnasio" ? "gym" : null,
      duracionS: s.duracionS,
      workoutId: s.workoutId,
      titulo: s.titulo,
      peldano: s.peldano,
    })),
    // Lo hecho y lo ya revisado también cuenta para «no dos duras» y para el tipo.
    yaPuesto: sesiones
      .filter((s) => !pendientes.includes(s))
      .map((s) => ({ fecha: s.fecha, disciplina: s.disciplina, zona: s.zona, duracionS: s.duracionS })),
  });
}

/** Una fila de «Devolver»: lo que tiene ahora y lo que tenía antes de la lesión. */
export interface FilaParaDevolver {
  ajusteId: string;
  injuryId: string;
  fecha: string;
  accion: string;
  assignmentId: string | null;
  slotId: string | null;
  antes: FotoDeSesion | null;
  despues: FotoDeSesion | null;
  porque: string;
}

/**
 * Lo que sigue adaptado de hoy en adelante por lesiones ya de ALTA: lo que se
 * puede devolver. Lo que él tocó después (la fila ya no está planificada o ya
 * no es la adaptada) no se devuelve: es suyo. PURA.
 */
export function filasParaDevolver(
  ajustes: readonly AjusteVivo[],
  deAlta: ReadonlySet<string>,
  sesiones: readonly SesionYaPuesta[],
  hoy: string,
): FilaParaDevolver[] {
  const porId = new Map(sesiones.map((s) => [s.id, s] as const));
  const out: FilaParaDevolver[] = [];
  for (const a of ajustes) {
    if (!deAlta.has(a.injuryId) || a.accion === "como_el_grupo") continue;
    const fecha = a.despues?.fecha ?? a.antes?.fecha ?? null;
    if (!fecha || fecha < hoy) continue;
    if (a.accion === "quitar") {
      // Se quitó: vuelve si sabemos qué era y dónde iba (o si era del grupo).
      if (!a.slotId && (!a.antes?.microcycleId || a.antes.workoutId == null)) continue;
    } else {
      const s = a.assignmentId ? porId.get(a.assignmentId) : undefined;
      if (!s || s.status !== "planned") continue;
      if (a.despues && s.workoutId !== a.despues.workoutId) continue;
    }
    out.push({ ajusteId: a.id, injuryId: a.injuryId, fecha, accion: a.accion, assignmentId: a.assignmentId, slotId: a.slotId, antes: a.antes, despues: a.despues, porque: a.porque });
  }
  return out.sort((x, y) => x.fecha.localeCompare(y.fecha) || x.ajusteId.localeCompare(y.ajusteId));
}
