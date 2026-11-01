/**
 * Las LECTURAS de la pestaña «Comunidad» del grupo (app del entrenador): el
 * tablón, la meta común (la que rige y la que él fijó), los rankings enteros,
 * quién comparte, el feed tal como lo ve el grupo y los comentarios de un
 * ítem. Todo por las RPC de `contrato.ts` con `p_group_id` (SECURITY DEFINER:
 * comprueban en SQL que el grupo es de quien llama) salvo la meta fijada, que
 * es una columna de `athlete_groups` que su RLS ya le deja leer.
 *
 * FAIL-SOFT por sección: cada una vuelve `ok`, `pendiente` (la migración
 * `20261101160000_grupo_social.sql` sin aplicar: función, tabla o columna que
 * no existe) o `error` con un mensaje legible — un fallo nunca se pinta como
 * «no hay nada». Reciben el cliente con la sesión del entrenador.
 *
 * Las llaman la página del grupo (`app/(app)/athletes/grupos/[id]/page.tsx`)
 * y las actions de `app/(app)/athletes/grupos/comunidad-actions.ts`.
 */

import {
  motivoDelError,
  RPC_GRUPO,
  type FilaComentario,
  type FilaConsentimiento,
  type FilaFeed,
  type FilaMeta,
  type FilaRanking,
  type FilaTablon,
  type ItemTipo,
} from "@/lib/grupo-social/contrato";

export type ErrorDeBd = { code?: string | null; message?: string | null } | null;

/** Lo mínimo del cliente de Supabase que se usa aquí (el de sesión, tipado, encaja). */
export interface ComunidadSupabase {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: ErrorDeBd }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export type Seccion<T> = { estado: "ok"; datos: T } | { estado: "pendiente" } | { estado: "error"; mensaje: string };

export const MIGRACION_GRUPO_SOCIAL = "20261101160000_grupo_social";

/** ¿El fallo es que la migración no está aplicada (función, tabla o columna que no existe)? */
export function esSinActivar(error: ErrorDeBd): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  if (["42883", "PGRST202", "42P01", "PGRST205", "42703"].includes(code)) return true;
  return /function .* does not exist|could not find the function|relation .* does not exist|column .* does not exist/i.test(
    error.message ?? "",
  );
}

const MENSAJES: Partial<Record<NonNullable<ReturnType<typeof motivoDelError>>, string>> = {
  sin_sesion: "Tu sesión ha caducado. Vuelve a entrar.",
  solo_entrenador: "Este grupo no es tuyo.",
  sin_grupo: "No encuentro el grupo.",
  no_visible: "Ese entreno ya no se ve en el grupo.",
  texto_no_valido: "El texto no es válido.",
  adjunto_no_valido: "La foto no es válida.",
  adjunto_no_subido: "La foto no llegó a subirse. Vuelve a intentarlo.",
};

/** El mensaje que se enseña por un error de BD (los motivos de las RPC, en castellano). */
export function mensajeDeError(error: ErrorDeBd, porDefecto = "No se pudo leer."): string {
  const motivo = motivoDelError(error);
  return (motivo && MENSAJES[motivo]) || porDefecto;
}

function seccionDeError<T>(error: ErrorDeBd, donde: string): Seccion<T> {
  if (esSinActivar(error)) return { estado: "pendiente" };
  console.error(`[comunidad] ${donde}`, error);
  return { estado: "error", mensaje: mensajeDeError(error) };
}

const num = (v: unknown): number | null => {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

async function llamar<T>(
  supabase: ComunidadSupabase,
  fn: string,
  args: Record<string, unknown>,
  donde: string,
  convertir: (data: unknown) => T,
): Promise<Seccion<T>> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return seccionDeError(error, donde);
    return { estado: "ok", datos: convertir(data) };
  } catch (e) {
    console.error(`[comunidad] ${donde}`, e);
    return { estado: "error", mensaje: "No se pudo leer." };
  }
}

const filas = <T>(data: unknown): T[] => (Array.isArray(data) ? (data as T[]) : []);

// ---------------------------------------------------------------------------

/** Cuántas entradas del tablón se leen (lo fijado primero). */
export const TABLON_LIMITE = 50;

export function leerTablon(supabase: ComunidadSupabase, groupId: string): Promise<Seccion<FilaTablon[]>> {
  return llamar(supabase, RPC_GRUPO.tablonLeer, { p_group_id: groupId, p_limite: TABLON_LIMITE }, "tablón", filas<FilaTablon>);
}

/** La meta de esta semana; `null` si la RPC no devuelve fila. Las cifras y `participantes` pueden llegar a `null` (menos de 3 con plan que comparten). */
export function leerMeta(supabase: ComunidadSupabase, groupId: string): Promise<Seccion<FilaMeta | null>> {
  return llamar(supabase, RPC_GRUPO.metaSemana, { p_group_id: groupId }, "meta", (data) => {
    const f = filas<Record<string, unknown>>(data)[0];
    if (!f) return null;
    return {
      semana: String(f.semana ?? ""),
      planificadas: num(f.planificadas),
      hechas: num(f.hechas),
      pct: num(f.pct),
      meta_pct: num(f.meta_pct) ?? 0,
      alcanzada: f.alcanzada === true,
      participantes: num(f.participantes),
    };
  });
}

/** La meta que fijó él (`athlete_groups.meta_semanal_pct`); `null` = la de por defecto. */
export async function leerMetaFijada(supabase: ComunidadSupabase, groupId: string): Promise<Seccion<number | null>> {
  try {
    const { data, error } = await supabase.from("athlete_groups").select("meta_semanal_pct").eq("id", groupId).maybeSingle();
    if (error) return seccionDeError(error, "meta fijada");
    return { estado: "ok", datos: num((data as { meta_semanal_pct?: unknown } | null)?.meta_semanal_pct) };
  } catch (e) {
    console.error("[comunidad] meta fijada", e);
    return { estado: "error", mensaje: "No se pudo leer." };
  }
}

export function leerRankings(supabase: ComunidadSupabase, groupId: string): Promise<Seccion<FilaRanking[]>> {
  return llamar(supabase, RPC_GRUPO.rankingsSemana, { p_group_id: groupId }, "rankings", filas<FilaRanking>);
}

export function leerConsentimientos(supabase: ComunidadSupabase, groupId: string): Promise<Seccion<FilaConsentimiento[]>> {
  return llamar(supabase, RPC_GRUPO.consentimientos, { p_group_id: groupId }, "consentimientos", filas<FilaConsentimiento>);
}

/** Cuántos ítems del feed por página. */
export const FEED_LIMITE = 30;

export interface PaginaDelFeed {
  filas: FilaFeed[];
  /** El `cursor_feed` para pedir la siguiente; `null` si no hay más. */
  siguiente: string | null;
}

/** Una página del feed (la primera sin `antes`), tal como la ve el grupo. */
export function leerFeed(
  supabase: ComunidadSupabase,
  groupId: string,
  antes: string | null = null,
): Promise<Seccion<PaginaDelFeed>> {
  const args: Record<string, unknown> = { p_group_id: groupId, p_limite: FEED_LIMITE };
  if (antes) args.p_antes = antes;
  return llamar(supabase, RPC_GRUPO.feed, args, "feed", (data) => {
    const f = filas<FilaFeed>(data);
    const ultima = f[f.length - 1];
    return { filas: f, siguiente: f.length >= FEED_LIMITE && ultima ? ultima.cursor_feed : null };
  });
}

export function leerComentarios(
  supabase: ComunidadSupabase,
  tipo: ItemTipo,
  itemId: string,
): Promise<Seccion<FilaComentario[]>> {
  return llamar(supabase, RPC_GRUPO.comentariosDe, { p_item_tipo: tipo, p_item_id: itemId }, "comentarios", filas<FilaComentario>);
}

export interface ComunidadLeida {
  tablon: Seccion<FilaTablon[]>;
  meta: Seccion<FilaMeta | null>;
  metaFijada: Seccion<number | null>;
  rankings: Seccion<FilaRanking[]>;
  consentimientos: Seccion<FilaConsentimiento[]>;
  feed: Seccion<PaginaDelFeed>;
}

/** Todo lo de la pestaña, en paralelo. */
export async function leerComunidad(supabase: ComunidadSupabase, groupId: string): Promise<ComunidadLeida> {
  const [tablon, meta, metaFijada, rankings, consentimientos, feed] = await Promise.all([
    leerTablon(supabase, groupId),
    leerMeta(supabase, groupId),
    leerMetaFijada(supabase, groupId),
    leerRankings(supabase, groupId),
    leerConsentimientos(supabase, groupId),
    leerFeed(supabase, groupId),
  ]);
  return { tablon, meta, metaFijada, rankings, consentimientos, feed };
}
