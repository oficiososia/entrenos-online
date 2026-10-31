"use server";

/**
 * Traer al momento desde la app del ENTRENADOR: lo que piden en segundo plano
 * la ficha del atleta (y su plan, que es una pestaña suya) y la semana del
 * grupo al abrirse, y el botón «Traer» de la cabecera del plan. Fina: auth y
 * delega en `lib/intervals/traer-al-momento.ts`; la ficha la lee la sesión del
 * entrenador, así que solo se traen SUS atletas.
 */

import { revalidatePath } from "next/cache";

import { getCurrentCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  depsDelServidor,
  fraseAlMomento,
  nuevasEnTotal,
  traerAlMomentoVarios,
} from "@/lib/intervals/traer-al-momento";

export interface TraidaAlMomento {
  /** Actividades que no estaban: si hay, la pantalla se refresca. */
  nuevas: number;
  /** Para el botón (de un solo atleta). */
  mensaje: string;
  ok: boolean;
}

const UUID = /^[0-9a-f-]{36}$/i;

export async function traerAlMomentoAction(
  athleteIds: string[],
  opciones: { aMano?: boolean; emparejar?: boolean } = {},
): Promise<TraidaAlMomento> {
  const user = await getCurrentCoach();
  if (!user) return { nuevas: 0, mensaje: "No autenticado.", ok: false };
  const ids = (Array.isArray(athleteIds) ? athleteIds : []).filter((id) => typeof id === "string" && UUID.test(id));
  if (ids.length === 0) return { nuevas: 0, mensaje: "", ok: true };

  const rs = await traerAlMomentoVarios(depsDelServidor(await createClient()), {
    athleteIds: ids,
    aMano: opciones.aMano === true,
    emparejar: opciones.emparejar !== false,
  });
  for (const r of rs) if (r.estado === "error") console.error("[traerAlMomento]", r.athleteId, r.motivo);

  const nuevas = nuevasEnTotal(rs);
  if (nuevas > 0) {
    for (const r of rs) if (r.estado === "traidas" && r.nuevas > 0) revalidatePath(`/athletes/${r.athleteId}`, "layout");
    revalidatePath("/athletes/grupos", "layout");
  }
  const uno = rs.length === 1 ? rs[0] : null;
  return {
    nuevas,
    mensaje: uno ? fraseAlMomento(uno) : "",
    ok: rs.every((r) => r.estado !== "error"),
  };
}
