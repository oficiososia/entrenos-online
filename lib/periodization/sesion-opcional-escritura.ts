/**
 * lib/periodization/sesion-opcional-escritura.ts — MARCAR Y DESMARCAR
 * «Opcional» (decisión 15): en la sesión de un atleta
 * (`workout_assignments.opcional`) y en la sesión del grupo
 * (`group_plan_slots.opcional`). La del grupo sube la revisión del hueco:
 * así el siguiente «Aplicar» la lleva a cada atleta (reemplaza su fila, como
 * cualquier cambio del grupo; un atleta con la sesión tocada a mano sale como
 * conflicto, como siempre).
 *
 * FAIL-SOFT: sin la migración 20261220150000 no escribe nada y devuelve el
 * aviso «falta aplicar un cambio» (`MENSAJE_FALTA_OPCIONAL`). Nunca lanza.
 * Lo pide la RLS de siempre: cada entrenador solo marca lo suyo.
 *
 * Marcarla en la sesión de un atleta es un cambio A MANO: antes se apunta en
 * «Últimos cambios» (`apuntarCambioAMano`, como editar o mover una sesión),
 * así se puede deshacer. Y si la sesión viene del grupo, la marca puesta a
 * mano es un CAMBIO INDIVIDUAL (M6, decisión del dueño: «manda la marca del
 * atleta»): se registra en `group_slot_overrides` (`registrarCambioIndividual`,
 * como la hora o el calentamiento puestos a mano) y el siguiente «Aplicar» no
 * se la pisa; si el grupo cambia después ese hueco, sale como conflicto y
 * decide el entrenador (mantener la suya / adoptar la del grupo).
 *
 * Por qué un override y no «solo la marca»: la base no guarda de dónde viene
 * la marca de una fila (del grupo o a mano), y sin eso «el grupo la quitó» y
 * «el atleta la puso» son la misma fila. Distinguirlas sin congelar el resto
 * de la sesión pediría una columna nueva (p. ej. `opcional_a_mano`).
 *
 * Lo llama `app/(app)/temporada/opcional-actions.ts`; lo prueba
 * `sesion-opcional-escritura.test.ts` (PGlite).
 */

import { apuntarCambioAMano } from "@/lib/temporada/ultimos-cambios-queries";

import { antesDeTocarFila, registrarCambioIndividual } from "@/lib/grupos/plan-del-grupo-escritura";

import { anotarSinOpcional, faltaLaColumnaOpcional, MENSAJE_FALTA_OPCIONAL } from "./sesion-opcional";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export type ResultadoOpcional = { ok: true } | { ok: false; error: string };

type ErrorBD = { code?: string; message?: string } | null;

function fallo(supabase: SupabaseLike, error: ErrorBD, donde: string): ResultadoOpcional {
  if (faltaLaColumnaOpcional(error)) {
    anotarSinOpcional(supabase);
    return { ok: false, error: MENSAJE_FALTA_OPCIONAL };
  }
  console.error(`[sesion-opcional] ${donde}`, error?.message);
  return { ok: false, error: `No se pudo ${donde}.` };
}

/** Marca (o desmarca) opcional la sesión `assignmentId` de un atleta. */
export async function marcarSesionOpcional(supabase: SupabaseLike, assignmentId: string, opcional: boolean): Promise<ResultadoOpcional> {
  // Un cambio a mano: se apunta antes (instantánea) para poder deshacerlo. Nunca lanza.
  await apuntarCambioAMano(supabase, { assignmentId });
  // La marca de antes y, si es del grupo, lo que tenía (para registrarlo como suyo).
  const { data: previa, error: lErr } = (await supabase
    .from("workout_assignments")
    .select("id, opcional")
    .eq("id", assignmentId)
    .maybeSingle()) as { data: { opcional: boolean | null } | null; error: ErrorBD };
  if (lErr) return fallo(supabase, lErr, "leer la sesión");
  if (!previa) return { ok: false, error: "Esa sesión ya no existe." };
  const antes = await antesDeTocarFila(supabase, assignmentId);
  const { data, error } = (await supabase
    .from("workout_assignments")
    .update({ opcional })
    .eq("id", assignmentId)
    .select("id")) as { data: unknown[] | null; error: ErrorBD };
  if (error) return fallo(supabase, error, "marcar la sesión");
  if (!data || data.length === 0) return { ok: false, error: "Esa sesión ya no existe." };
  const eraOpcional = previa.opcional === true;
  if (eraOpcional !== opcional) {
    await registrarCambioIndividual(supabase, antes, "editar", { antes: eraOpcional, ahora: opcional });
  }
  return { ok: true };
}

/**
 * Marca (o desmarca) opcional la sesión del grupo `slotId` y sube su revisión
 * (pendiente de aplicar). Si ya estaba así, no toca nada: subir la revisión
 * sin cambio reemplazaría a todos al «Aplicar».
 */
export async function marcarHuecoOpcional(supabase: SupabaseLike, slotId: string, opcional: boolean): Promise<ResultadoOpcional> {
  const { data: actual, error: lErr } = (await supabase
    .from("group_plan_slots")
    .select("id, revision, borrado_en, opcional")
    .eq("id", slotId)
    .maybeSingle()) as { data: { revision: number | null; borrado_en: string | null; opcional: boolean | null } | null; error: ErrorBD };
  if (lErr) return fallo(supabase, lErr, "leer la sesión del grupo");
  if (!actual) return { ok: false, error: "Esa sesión del grupo ya no existe." };
  if (actual.borrado_en) return { ok: false, error: "Esa sesión está quitada." };
  if ((actual.opcional === true) === opcional) return { ok: true };
  const { error } = (await supabase
    .from("group_plan_slots")
    .update({ opcional, revision: (actual.revision ?? 1) + 1, updated_at: new Date().toISOString() })
    .eq("id", slotId)) as { error: ErrorBD };
  if (error) return fallo(supabase, error, "marcar la sesión del grupo");
  return { ok: true };
}
