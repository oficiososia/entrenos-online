import "server-only";

/**
 * eventos-de-la-semana.ts — los eventos de intervals.icu de UNA semana del
 * plan, compuestos con el compositor de «Copiar».
 *
 * Es la única composición de lo que viaja al reloj, y la comparten las dos
 * puertas que publican:
 *
 *  · «Al reloj» del entrenador (`app/(app)/periodization/publish-icu-actions.ts`),
 *    con su sesión en cookies, y
 *  · «Mandar a mi reloj» del atleta (`lib/publish/mandar-a-mi-reloj.ts`), con
 *    el JWT del atleta.
 *
 * Por eso recibe el cliente de Supabase en vez de crearlo: quién lee lo decide
 * quien llama, y la RLS hace el resto. Si las dos puertas compusieran por su
 * cuenta, el mismo entreno llegaría distinto según quién pulsara el botón.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { componerSesionConCliente } from "@/lib/publish/componer-sesion-core";
import { weekToIcuEvents, type IcuEvent } from "@/lib/publish/icu-payload";
import { medirNotacion } from "@/lib/publish/medir-notacion";
import { entradasDelCompositor, type PartesCompuestas } from "@/lib/publish/sesion-para-pegar";
import type { EstadoEnIcu } from "@/lib/publish/estado-en-icu";
import type { AssignmentRow } from "@/lib/periodization/queries";

/** El estado de cada sesión, por id de asignación. */
export type EstadosPorSesion = Record<string, EstadoEnIcu>;

/** Las partes de cada sesión de catálogo, con el compositor de «Copiar». */
export async function componerAsignaciones(
  supabase: SupabaseClient,
  asignaciones: readonly AssignmentRow[],
): Promise<{ partes: Map<string, PartesCompuestas | null>; fallidas: EstadosPorSesion }> {
  const partes = new Map<string, PartesCompuestas | null>();
  const fallidas: EstadosPorSesion = {};
  await Promise.all(
    entradasDelCompositor(asignaciones).map(async ({ clave, ...entrada }) => {
      const r = await componerSesionConCliente(supabase, entrada).catch((err: unknown) => {
        console.error("[publish-icu] componiendo", clave, err);
        return { ok: false as const, error: "No se pudo componer esta sesión." };
      });
      if (r.ok) partes.set(clave, r.data);
      else fallidas[clave] = { estado: "error", motivo: r.error };
    }),
  );
  return { partes, fallidas };
}

/**
 * Los eventos de una semana (`asignaciones` = TODAS las de esa semana: el
 * compositor las necesita enteras para saber, p. ej., cuál es la primera de
 * nado del día). Las que no se pudieron componer NO salen —saldrían
 * amputadas— y vuelven en `fallidas`.
 */
export async function eventosDeLaSemana(
  supabase: SupabaseClient,
  asignaciones: readonly AssignmentRow[],
  nombreDeFase: string | null,
): Promise<{ events: IcuEvent[]; fallidas: EstadosPorSesion }> {
  const { partes, fallidas } = await componerAsignaciones(supabase, asignaciones);
  const events = weekToIcuEvents(
    asignaciones.filter((a) => !fallidas[a.id]),
    nombreDeFase,
    // Las piezas de las sesiones compuestas (fuerza, sesiones de varios
    // segmentos) se miden en servidor: sus calentamientos son texto suelto.
    { partes, medir: medirNotacion, delDia: asignaciones },
  );
  return { events, fallidas };
}
