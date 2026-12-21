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
 *
 * Las LESIONES también se leen aquí (24-oct-2026, clavícula, validado por el
 * entrenador): la bici de un día con `solo_rodillo` sale `indoor` y «En
 * rodillo» (`lib/athletes/lesiones/en-rodillo.ts`, leídas por
 * `bici-en-rodillo-queries.ts`, lo mismo que «Copiar»; si `sin:ciclismo` rige
 * también, gana la exclusión). Si no se pueden leer, se LANZA
 * `LesionesIlegibles` y no se publica nada: nunca a carretera a ciegas.
 *
 * Los BRICKS (sesiones-transición) salen un evento por tramo, `eo-<id>-tN`
 * (P2-6, `brick-en-tramos.ts`); sus columnas de brick se leen aquí
 * (`bricks-de-las-sesiones-queries.ts`).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { QuienLeeLesiones } from "@/lib/athletes/injuries-queries";
import { biciEnRodilloDeLasFechas } from "@/lib/publish/bici-en-rodillo-queries";
import { bricksDeLasSesiones } from "@/lib/publish/bricks-de-las-sesiones-queries";
import { leerPiscinaNatacion } from "@/lib/athletes/piscina-natacion-queries";
import { componerSesionConCliente } from "@/lib/publish/componer-sesion-core";
import { esNado, weekToIcuEvents, type IcuEvent } from "@/lib/publish/icu-payload";
import { medirNotacion, medirNotacionEntera } from "@/lib/publish/medir-notacion";
import { entradasDelCompositor, type PartesCompuestas } from "@/lib/publish/sesion-para-pegar";
import type { EstadoEnIcu } from "@/lib/publish/estado-en-icu";
import type { AssignmentRow } from "@/lib/periodization/queries";

/** El estado de cada sesión, por id de asignación. */
export type EstadosPorSesion = Record<string, EstadoEnIcu>;

/** De quién son las sesiones y quién lee sus lesiones. */
export interface LesionesDeQuien {
  athleteId: string;
  quien: QuienLeeLesiones;
}

/** No se pudieron leer sus lesiones: la semana NO se publica. */
export class LesionesIlegibles extends Error {
  constructor() {
    super("No he podido leer sus lesiones: no publico la semana sin saberlo.");
    this.name = "LesionesIlegibles";
  }
}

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
  deQuien: LesionesDeQuien,
): Promise<{ events: IcuEvent[]; fallidas: EstadosPorSesion }> {
  const rodillo = await biciEnRodilloDeLasFechas(
    supabase,
    deQuien.athleteId,
    deQuien.quien,
    asignaciones.map((a) => a.scheduled_date),
  );
  if (!rodillo.ok) throw new LesionesIlegibles();
  const biciEnRodillo = rodillo.fechas;
  const { partes, fallidas } = await componerAsignaciones(supabase, asignaciones);
  // Los bricks salen un evento por tramo (P2-6). Si sus tramos no se leen, ese
  // brick no sale: entero, como un solo evento, no llegaría bien al reloj.
  const leidos = await bricksDeLasSesiones(supabase, asignaciones);
  if (!leidos.ok) {
    for (const a of asignaciones) {
      if (a.session && leidos.sesiones.has(a.session.id)) {
        fallidas[a.id] = { estado: "error", motivo: "No he podido leer los tramos de este brick." };
      }
    }
  }
  const bricks = leidos.ok ? leidos.bricks : undefined;
  // Su piscina, para la línea de los nados. Fail-soft: si no se lee, 25 m.
  const hayNado = asignaciones.some(esNado);
  const leida = hayNado ? await leerPiscinaNatacion(supabase, "athletes", deQuien.athleteId) : null;
  const piscinaM = leida?.estado === "ok" ? leida.piscina : null;
  const events = weekToIcuEvents(
    asignaciones.filter((a) => !fallidas[a.id]),
    nombreDeFase,
    // Las piezas de las sesiones compuestas (fuerza, sesiones de varios
    // segmentos) se miden en servidor: sus calentamientos son texto suelto.
    { partes, medir: medirNotacion, medirEntera: medirNotacionEntera, delDia: asignaciones, biciEnRodillo, piscinaM, bricks },
  );
  return { events, fallidas };
}
