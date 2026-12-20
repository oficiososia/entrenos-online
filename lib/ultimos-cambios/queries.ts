/**
 * «ÚLTIMOS CAMBIOS» EN LA BASE — apuntar, leer y marcar como deshecho, en la
 * tabla `ultimos_cambios` (migración 20261220120000, RLS: cada uno lo suyo).
 *
 * Apuntar NUNCA hace fallar lo que se apunta: si la tabla aún no existe (la
 * migración sin aplicar) o la escritura falla, se calla y sigue. Leer sin la
 * tabla devuelve `sinTabla`, para que la lista lo diga en vez de «no hay nada».
 *
 * SIEMPRE POR DUEÑO (`owner_id = ownerId`), no solo por RLS: la política
 * `super_admin_todo` (migración 20261220160000) abre TODAS las filas a la
 * cuenta super admin, que sin este filtro vería —y desharía— los cambios de
 * otros entrenadores. Quien llama pasa el id de `requireCoach()`.
 *
 * DESHACER UNA SOLA VEZ (`reclamarCambio`): antes de deshacer se marca la fila
 * por su id con un UPDATE condicional (`deshecho_at is null`), atómico en
 * Postgres. Si no devuelve fila, ya lo deshizo otro clic (el toast y la lista,
 * dos pestañas) y no se toca nada. Si el deshacer falla después, `soltarCambio`
 * la deja como estaba. Antes se marcaba DESPUÉS y por el token entero en la
 * URL del PATCH (riesgo de 414, y deshacer dos veces volvía a aplicar la foto).
 *
 * Lo llaman las acciones de cada ámbito (la biblioteca:
 * `escribir-entreno-actions.ts`, `generar-diez-niveles-actions.ts`,
 * `rejilla-derivada-actions.ts`, `transiciones-actions.ts`,
 * `ultimos-cambios-actions.ts`). Lo prueba `queries.test.ts` (PGlite).
 */

import type { createClient } from "@/lib/supabase/server";

import { DIAS_A_LA_VISTA, DIAS_QUE_SE_GUARDAN, type Ambito, type CambioApuntado, type CambioNuevo } from "./cambios";

type Db = Awaited<ReturnType<typeof createClient>>;

const SIN_TABLA = new Set(["42P01", "PGRST205"]);
const esSinTabla = (e: { code?: string } | null) => e != null && SIN_TABLA.has(e.code ?? "");

const haceDias = (d: number, ahora = new Date()) => new Date(ahora.getTime() - d * 86_400_000).toISOString();

/** Apunta un cambio. Devuelve su id, o `null` si no se pudo (sin romper nada). */
export async function apuntarCambio(supabase: Db, c: CambioNuevo): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from("ultimos_cambios")
      .insert({ ambito: c.ambito, tipo: c.tipo, que: c.que.slice(0, 300), donde: c.donde ?? null, deshacer: c.deshacer ?? null })
      .select("id")
      .single();
    if (error) {
      if (!esSinTabla(error)) console.error("[apuntarCambio]", error.message);
      return null;
    }
    return (data as { id: string } | null)?.id ?? null;
  } catch (err) {
    console.error("[apuntarCambio]", err);
    return null;
  }
}

export type LecturaDeCambios = { ok: true; data: CambioApuntado[]; sinTabla?: boolean } | { ok: false; error: string };

/** Lo SUYO de los últimos `DIAS_A_LA_VISTA` días del ámbito, lo más nuevo primero. Purga lo suyo viejo. */
export async function leerCambios(supabase: Db, ambito: Ambito, ownerId: string, ahora = new Date()): Promise<LecturaDeCambios> {
  const { data, error } = await supabase
    .from("ultimos_cambios")
    .select("id, ambito, tipo, que, donde, deshacer, deshecho_at, created_at")
    .eq("owner_id", ownerId)
    .eq("ambito", ambito)
    .gte("created_at", haceDias(DIAS_A_LA_VISTA, ahora))
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    if (esSinTabla(error)) return { ok: true, data: [], sinTabla: true };
    return { ok: false, error: "No he podido leer los últimos cambios." };
  }
  // La purga no rompe la lectura: si falla, se intentará la próxima vez.
  try {
    await supabase
      .from("ultimos_cambios")
      .delete()
      .eq("owner_id", ownerId)
      .lte("created_at", haceDias(DIAS_QUE_SE_GUARDAN, ahora));
  } catch {
    /* no fatal */
  }
  type Fila = {
    id: string;
    ambito: Ambito;
    tipo: string;
    que: string;
    donde: string | null;
    deshacer: unknown;
    deshecho_at: string | null;
    created_at: string;
  };
  return {
    ok: true,
    data: ((data ?? []) as Fila[]).map((f) => ({
      id: f.id,
      ambito: f.ambito,
      tipo: f.tipo,
      que: f.que,
      donde: f.donde,
      deshacer: f.deshacer,
      deshecho: f.deshecho_at != null,
      fecha: f.created_at,
    })),
  };
}

/** Lee un cambio SUYO por id (`null` si no existe o es de otro). */
export async function leerCambio(supabase: Db, id: string, ownerId: string): Promise<CambioApuntado | null> {
  const { data, error } = await supabase
    .from("ultimos_cambios")
    .select("id, ambito, tipo, que, donde, deshacer, deshecho_at, created_at")
    .eq("id", id)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error || !data) return null;
  const f = data as { id: string; ambito: Ambito; tipo: string; que: string; donde: string | null; deshacer: unknown; deshecho_at: string | null; created_at: string };
  return { id: f.id, ambito: f.ambito, tipo: f.tipo, que: f.que, donde: f.donde, deshacer: f.deshacer, deshecho: f.deshecho_at != null, fecha: f.created_at };
}

/**
 * El reclamo: `reclamado` = esta llamada lo ha marcado y es la única que lo
 * deshace; `ya_deshecho` = otra llegó antes (o no es suyo): no tocar nada;
 * `sin_tabla` = no hay historial (no hay fila que marcar): se deshace igual;
 * `fallo` = no se pudo comprobar: mejor no deshacer.
 */
export type Reclamo = "reclamado" | "ya_deshecho" | "sin_tabla" | "fallo";

export const YA_ESTABA_DESHECHO = "Ya estaba deshecho.";
export const NO_SE_PUDO_RECLAMAR = "No he podido comprobar si ya estaba deshecho. Inténtalo de nuevo.";

/** Marca el cambio como deshecho SI aún no lo estaba (atómico). Antes de deshacer. */
export async function reclamarCambio(supabase: Db, id: string, ownerId: string): Promise<Reclamo> {
  try {
    const { data, error } = await supabase
      .from("ultimos_cambios")
      .update({ deshecho_at: new Date().toISOString() })
      .eq("id", id)
      .eq("owner_id", ownerId)
      .is("deshecho_at", null)
      .select("id");
    if (error) {
      if (esSinTabla(error)) return "sin_tabla";
      console.error("[reclamarCambio]", error.message);
      return "fallo";
    }
    return ((data ?? []) as unknown[]).length > 0 ? "reclamado" : "ya_deshecho";
  } catch (err) {
    console.error("[reclamarCambio]", err);
    return "fallo";
  }
}

/** El deshacer reclamado ha fallado: la fila vuelve a «sin deshacer». Callado. */
export async function soltarCambio(supabase: Db, id: string, ownerId: string): Promise<void> {
  try {
    const { error } = await supabase
      .from("ultimos_cambios")
      .update({ deshecho_at: null })
      .eq("id", id)
      .eq("owner_id", ownerId);
    if (error && !esSinTabla(error)) console.error("[soltarCambio]", error.message);
  } catch (err) {
    console.error("[soltarCambio]", err);
  }
}

/**
 * Deshacer UNA vez: reclama `cambioId` (si viene), deshace y, si falla, suelta.
 * Sin `cambioId` (no se pudo apuntar: no hay fila) deshace sin más. La usan
 * todas las acciones de «Deshacer» de los ámbitos: el toast y la lista pasan
 * el id del cambio, así que el segundo clic no vuelve a aplicar la foto vieja.
 */
export async function deshacerUnaVez<R extends { ok: boolean }>(
  supabase: Db,
  ownerId: string,
  cambioId: string | null | undefined,
  deshacer: () => Promise<R>,
): Promise<R | { ok: false; error: string }> {
  let reclamado = false;
  if (cambioId) {
    const r = await reclamarCambio(supabase, cambioId, ownerId);
    if (r === "ya_deshecho") return { ok: false, error: YA_ESTABA_DESHECHO };
    if (r === "fallo") return { ok: false, error: NO_SE_PUDO_RECLAMAR };
    reclamado = r === "reclamado";
  }
  let res: R;
  try {
    res = await deshacer();
  } catch (err) {
    if (reclamado) await soltarCambio(supabase, cambioId!, ownerId);
    throw err;
  }
  if (!res.ok && reclamado) await soltarCambio(supabase, cambioId!, ownerId);
  return res;
}
