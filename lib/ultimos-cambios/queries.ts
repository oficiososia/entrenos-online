/**
 * «ÚLTIMOS CAMBIOS» EN LA BASE — apuntar, leer y marcar como deshecho, en la
 * tabla `ultimos_cambios` (migración 20261220120000, RLS: cada uno lo suyo).
 *
 * Apuntar NUNCA hace fallar lo que se apunta: si la tabla aún no existe (la
 * migración sin aplicar) o la escritura falla, se calla y sigue. Leer sin la
 * tabla devuelve `sinTabla`, para que la lista lo diga en vez de «no hay nada».
 *
 * Lo llaman las acciones de cada ámbito (la biblioteca:
 * `escribir-entreno-actions.ts`, `generar-diez-niveles-actions.ts`,
 * `rejilla-derivada-actions.ts`, `ultimos-cambios-actions.ts`).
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

/** Lo de los últimos `DIAS_A_LA_VISTA` días del ámbito, lo más nuevo primero. Purga lo viejo. */
export async function leerCambios(supabase: Db, ambito: Ambito, ahora = new Date()): Promise<LecturaDeCambios> {
  const { data, error } = await supabase
    .from("ultimos_cambios")
    .select("id, ambito, tipo, que, donde, deshacer, deshecho_at, created_at")
    .eq("ambito", ambito)
    .gte("created_at", haceDias(DIAS_A_LA_VISTA, ahora))
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    if (esSinTabla(error)) return { ok: true, data: [], sinTabla: true };
    return { ok: false, error: "No he podido leer los últimos cambios." };
  }
  // La purga no bloquea la lectura: si falla, se intentará la próxima vez.
  void supabase.from("ultimos_cambios").delete().lt("created_at", haceDias(DIAS_QUE_SE_GUARDAN, ahora)).then(
    () => undefined,
    () => undefined,
  );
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

/** Lee un cambio suyo por id (RLS: solo lo suyo). */
export async function leerCambio(supabase: Db, id: string): Promise<CambioApuntado | null> {
  const { data, error } = await supabase
    .from("ultimos_cambios")
    .select("id, ambito, tipo, que, donde, deshacer, deshecho_at, created_at")
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  const f = data as { id: string; ambito: Ambito; tipo: string; que: string; donde: string | null; deshacer: unknown; deshecho_at: string | null; created_at: string };
  return { id: f.id, ambito: f.ambito, tipo: f.tipo, que: f.que, donde: f.donde, deshacer: f.deshacer, deshecho: f.deshecho_at != null, fecha: f.created_at };
}

/**
 * Marca como deshecho el cambio de ese tipo con ESE token (el «Deshacer» del
 * toast y el de la lista pasan por la misma acción, que llama a esto). Callado
 * si no hay tabla o no hay fila.
 */
export async function marcarDeshechoPorToken(supabase: Db, tipo: string, token: unknown): Promise<void> {
  try {
    const { error } = await supabase
      .from("ultimos_cambios")
      .update({ deshecho_at: new Date().toISOString() })
      .eq("tipo", tipo)
      .is("deshecho_at", null)
      .eq("deshacer", JSON.stringify(token));
    if (error && !esSinTabla(error)) console.error("[marcarDeshechoPorToken]", error.message);
  } catch (err) {
    console.error("[marcarDeshechoPorToken]", err);
  }
}
