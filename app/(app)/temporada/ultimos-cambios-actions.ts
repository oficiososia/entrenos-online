"use server";

/**
 * ultimos-cambios-actions.ts — «ÚLTIMOS CAMBIOS» DE UNA TEMPORADA (decisión
 * 18, fase 10). Actions FINAS: autentican (`requireCoach`), validan el borde
 * con zod y delegan en `lib/temporada/ultimos-cambios-queries.ts`; la RLS
 * decide de quién es la temporada (y `temporadaVisible` lo comprueba antes).
 * Leer y deshacer van SIEMPRE con el `user.id` de la sesión: la cuenta super
 * admin ve todas las filas por RLS y sin él tocaría las de otros.
 *
 * `apuntarCambioDeTemporada` se llama desde el cliente JUSTO ANTES de una
 * escritura (Next despacha las server actions de un cliente de una en una:
 * la instantánea queda guardada antes de que empiece la escritura). Lo llama
 * `components/temporada/rellenar-la-semana.tsx`; la lista
 * (`components/temporada/ultimos-cambios.tsx`) lee y deshace.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { TIPOS_DE_CAMBIO_DE_TEMPORADA, type TipoDeCambioDeTemporada } from "@/lib/temporada/ultimos-cambios";
import { apuntarAntesDe, deshacerCambio, listarCambios, temporadaVisible, type LecturaDeCambios } from "@/lib/temporada/ultimos-cambios-queries";

const UUID = z.string().uuid({ message: "ID inválido." });
const apunte = z.object({
  planId: UUID,
  tipo: z.enum(TIPOS_DE_CAMBIO_DE_TEMPORADA),
  donde: z.string().max(300).nullable().optional(),
  detalle: z.string().max(200).nullable().optional(),
});

/**
 * Guarda la temporada entera y apunta el cambio que va a hacer. `id: null` =
 * historial apagado o no se pudo: la escritura sigue igual, sin «Deshacer».
 */
export async function apuntarCambioDeTemporada(input: {
  planId: string;
  tipo: TipoDeCambioDeTemporada;
  donde?: string | null;
  detalle?: string | null;
}): Promise<{ ok: true; id: string | null } | { ok: false; error: string }> {
  await requireCoach();
  const p = apunte.safeParse(input);
  if (!p.success) return { ok: false, error: "Cambio no válido." };
  const supabase = await createClient();
  return { ok: true, id: await apuntarAntesDe(supabase, p.data) };
}

/** Los cambios de la temporada de los últimos 7 días. */
export async function listarCambiosDeTemporada(planId: string): Promise<LecturaDeCambios> {
  const user = await requireCoach();
  const p = UUID.safeParse(planId);
  if (!p.success) return { ok: false, error: "Temporada no válida." };
  const supabase = await createClient();
  if (!(await temporadaVisible(supabase, p.data))) return { ok: false, error: "No encuentro esa temporada." };
  return listarCambios(supabase, p.data, new Date(), user.id);
}

/** Deshace un cambio (y los posteriores de su temporada). */
export async function deshacerCambioDeTemporada(cambioId: string): Promise<{ ok: true; deshechos: number; conservadas: number } | { ok: false; error: string }> {
  const user = await requireCoach();
  const p = UUID.safeParse(cambioId);
  if (!p.success) return { ok: false, error: "No encuentro ese cambio." };
  const supabase = await createClient();
  const r = await deshacerCambio(supabase, p.data, user.id);
  if (!r.ok) return r;
  revalidatePath("/temporada/atleta/[id]", "page");
  revalidatePath("/athletes/[id]/temporada", "page");
  return { ok: true, deshechos: r.data.deshechos, conservadas: r.data.conservadas };
}
