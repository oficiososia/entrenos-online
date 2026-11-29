/**
 * «PREPARAR CARRERA» EN EL CALENDARIO DEL ENTRENADOR (/competiciones/carreras), con su
 * sesión (la RLS ya lo limita a lo suyo):
 *   · `leerEnlacesAlCatalogo` — qué carrera suya apunta a qué ficha del
 *     catálogo (`carreras.catalogo_id`);
 *   · `enlazarAlCatalogo` — apuntarla (o quitarla). Es lo que hace que el
 *     informe de Nexo de sus atletas tome esa ficha;
 *   · `opcionesDelCatalogo` — las fichas de los próximos 12 meses, para elegir.
 * Los informes de sus atletas se leen en `motor/queries.ts`.
 * Sin la migración 24 (`catalogo_id` y las tablas no existen): `sinActivar`,
 * y la pantalla esconde lo de Preparar carrera en vez de romperse.
 *
 * Lo llaman `app/(app)/competiciones/carreras/page.tsx` y su acción.
 */
import "server-only";

import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";

import { leerCatalogo, type ClienteDelCatalogo, type LecturaDelCatalogo } from "./catalogo-queries";
import { sumarDias } from "./reglas";

const sinColumna = (e: { code?: string }) => e.code === "42703";

export async function leerEnlacesAlCatalogo(cliente: ClienteDelCatalogo, carreraIds: readonly string[]): Promise<LecturaDelCatalogo<Record<string, string | null>>> {
  if (carreraIds.length === 0) return { ok: true, datos: {} };
  try {
    const { data, error } = await cliente.from("carreras").select("id, catalogo_id").in("id", carreraIds);
    if (error) {
      const no = esSinActivar(error) || sinColumna(error);
      if (!no) console.error("[preparacion.enlaces]", error.code, error.message);
      return { ok: false, sinActivar: no };
    }
    return { ok: true, datos: Object.fromEntries(((data ?? []) as Array<{ id: string; catalogo_id: string | null }>).map((f) => [f.id, f.catalogo_id])) };
  } catch (e) {
    console.error("[preparacion.enlaces]", e);
    return { ok: false, sinActivar: false };
  }
}

export type ResultadoDeEnlazar = { ok: true } | { ok: false; error: string };

export async function enlazarAlCatalogo(cliente: ClienteDelCatalogo, carreraId: string, catalogoId: string | null): Promise<ResultadoDeEnlazar> {
  try {
    const { error } = await cliente.from("carreras").update({ catalogo_id: catalogoId }).eq("id", carreraId);
    if (error) {
      if (esSinActivar(error) || sinColumna(error)) return { ok: false, error: "Preparar carrera aún no está activado en la base." };
      console.error("[preparacion.enlazar]", error.code, error.message);
      return { ok: false, error: "No se pudo enlazar la carrera." };
    }
    return { ok: true };
  } catch (e) {
    console.error("[preparacion.enlazar]", e);
    return { ok: false, error: "No se pudo enlazar la carrera." };
  }
}

export interface OpcionDelCatalogo {
  id: string;
  nombre: string;
  /** El año de la edición: dos fichas de la misma carrera (Valencia 2026 y 2027) se distinguen por ella. */
  edicion: number;
  fecha: string | null;
  ciudad: string | null;
  distancia: string | null;
}

/** Las fichas de hace un mes a dentro de un año (las de un calendario que ya empezó también cuentan). */
export async function opcionesDelCatalogo(cliente: ClienteDelCatalogo, hoy: string): Promise<LecturaDelCatalogo<OpcionDelCatalogo[]>> {
  const r = await leerCatalogo(cliente, { desde: sumarDias(hoy, -31), hasta: sumarDias(hoy, 366) });
  if (!r.ok) return r;
  return { ok: true, datos: r.datos.map((c) => ({ id: c.id, nombre: c.nombre, edicion: c.edicion, fecha: c.fecha, ciudad: c.ciudad, distancia: c.distancia })) };
}
