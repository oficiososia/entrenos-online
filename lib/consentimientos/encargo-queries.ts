/**
 * El ENCARGO DEL TRATAMIENTO del entrenador en la base (migración
 * 20261129150000): leer sus aceptaciones (`encargos_del_entrenador`, la RLS
 * solo le deja ver las suyas) y aceptar la versión vigente (RPC
 * `encargo_aceptar`, con el texto literal de `encargo.ts`). Lo llaman Ajustes
 * (`app/(app)/settings`) y «Competiciones» (para avisar antes de lanzar).
 *
 * Un fallo (o la migración sin aplicar) es «no consta»: falla cerrado, y la
 * base no deja lanzar sin él (`informe_carrera_lanzar: sin_encargo`).
 */
import "server-only";

import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";

import { encargoVigente, textoDelEncargo, VERSION_ENCARGO, type EncargoAceptado } from "./encargo";

export interface ClienteDelEncargo {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (tabla: string) => any;
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
}

export interface EstadoDelEncargo {
  /** ¿Tiene aceptada la versión vigente? */
  vigente: boolean;
  /** La última aceptación (la que sea), si hay. */
  ultima: EncargoAceptado | null;
  /** La tabla aún no existe (migración sin aplicar). */
  sinActivar: boolean;
}

/** Sus aceptaciones; `null` si no se pudieron leer. */
export async function leerEstadoDelEncargo(supabase: ClienteDelEncargo, coachId: string): Promise<EstadoDelEncargo | null> {
  try {
    const { data, error } = await supabase.from("encargos_del_entrenador").select("version, aceptado_at").eq("coach_id", coachId).order("aceptado_at", { ascending: false }).limit(20);
    if (error) {
      if (esSinActivar(error)) return { vigente: false, ultima: null, sinActivar: true };
      console.error("[encargo.leer]", error.code, error.message);
      return null;
    }
    const filas = ((data ?? []) as Array<Record<string, unknown>>).map((f) => ({ version: String(f.version ?? ""), aceptado_at: String(f.aceptado_at ?? "") }));
    return { vigente: encargoVigente(filas), ultima: filas[0] ?? null, sinActivar: false };
  } catch (e) {
    console.error("[encargo.leer]", e);
    return null;
  }
}

/** Acepta la versión vigente con su texto literal. */
export async function aceptarEncargo(supabase: ClienteDelEncargo): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabase.rpc("encargo_aceptar", { p_version: VERSION_ENCARGO, p_texto: textoDelEncargo() });
  if (!error) return { ok: true };
  if (esSinActivar(error)) return { ok: false, error: "Falta activar el encargo en la base (migración 39)." };
  if (/version_vieja/.test(error.message)) return { ok: false, error: "El texto ha cambiado: recarga la página." };
  console.error("[encargo.aceptar]", error.code, error.message);
  return { ok: false, error: "No se pudo guardar. Inténtalo de nuevo." };
}
