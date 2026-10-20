/**
 * LA BANDEJA DE ALTAS en la BD: leer las altas y las invitaciones del
 * entrenador, crear una invitación y cerrar un alta (creada o descartada).
 * Recibe el cliente con la sesión del entrenador: la RLS de la migración
 * `20261020120000_alta_de_atletas` limita todo a lo suyo.
 *
 * Lo llaman la página `app/(app)/athletes/altas/page.tsx` y sus acciones
 * (`actions.ts`, que además crean la ficha). Sin la migración, las lecturas
 * devuelven `pendiente` (42P01 / PGRST205) en vez de «no hay altas».
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

import { leerCuestionario, type Cuestionario } from "./cuestionario";

type Cliente = SupabaseClient<Database>;

export const MIGRACION_ALTAS = "20261020120000_alta_de_atletas";
export const MENSAJE_ALTAS_PENDIENTE = `Falta aplicar la migración ${MIGRACION_ALTAS} en la base de datos.`;

export type EstadoDelAlta = "pendiente" | "creado" | "descartado";

export interface AltaDeLaBandeja {
  id: string;
  estado: EstadoDelAlta;
  enviadaEn: string;
  athleteId: string | null;
  /** `null` = lo guardado no cuadra con el esquema (se enseña, no se crea). */
  cuestionario: Cuestionario | null;
  grupoId: string | null;
  para: string | null;
}

export interface InvitacionDeLaBandeja {
  id: string;
  codigo: string;
  para: string | null;
  grupoId: string | null;
  caducaEn: string;
  usada: boolean;
  caducada: boolean;
  /** Ya hay un alta enviada con este código. */
  conAlta: boolean;
}

export type LecturaDeLaBandeja =
  | { ok: true; altas: AltaDeLaBandeja[]; invitaciones: InvitacionDeLaBandeja[] }
  | { ok: false; error: string; pendiente: boolean };

interface ErrorBD {
  code?: string | null;
  message?: string | null;
}

export function faltanLasAltas(e: ErrorBD | null | undefined): boolean {
  if (!e) return false;
  if (e.code === "42P01" || e.code === "PGRST205") return true;
  const m = e.message ?? "";
  return /alta_invitaciones|altas_pendientes/.test(m) && /does not exist|schema cache/.test(m);
}

function fallo(e: ErrorBD, que: string): { ok: false; error: string; pendiente: boolean } {
  if (faltanLasAltas(e)) return { ok: false, error: MENSAJE_ALTAS_PENDIENTE, pendiente: true };
  return { ok: false, error: `No se ha podido ${que}: ${e.message ?? "error"}`, pendiente: false };
}

export async function leerBandeja(supabase: Cliente): Promise<LecturaDeLaBandeja> {
  const [inv, altas] = await Promise.all([
    supabase
      .from("alta_invitaciones")
      .select("id, codigo, para, grupo_id, caduca_en, usada_en")
      .order("creada_en", { ascending: false })
      .limit(200),
    supabase
      .from("altas_pendientes")
      .select("id, invitacion_id, estado, creada_en, actualizada_en, athlete_id, datos")
      .order("actualizada_en", { ascending: false })
      .limit(200),
  ]);
  if (inv.error) return fallo(inv.error, "leer las invitaciones");
  if (altas.error) return fallo(altas.error, "leer las altas");

  const porId = new Map((inv.data ?? []).map((i) => [i.id, i]));
  const ahora = Date.now();
  const conAlta = new Set((altas.data ?? []).map((a) => a.invitacion_id));
  return {
    ok: true,
    altas: (altas.data ?? []).map((a) => ({
      id: a.id,
      estado: a.estado as EstadoDelAlta,
      enviadaEn: a.actualizada_en,
      athleteId: a.athlete_id,
      cuestionario: leerCuestionario(a.datos),
      grupoId: porId.get(a.invitacion_id)?.grupo_id ?? null,
      para: porId.get(a.invitacion_id)?.para ?? null,
    })),
    invitaciones: (inv.data ?? []).map((i) => ({
      id: i.id,
      codigo: i.codigo,
      para: i.para,
      grupoId: i.grupo_id,
      caducaEn: i.caduca_en,
      usada: i.usada_en != null,
      caducada: new Date(i.caduca_en).getTime() <= ahora,
      conAlta: conAlta.has(i.id),
    })),
  };
}

export async function crearInvitacion(
  supabase: Cliente,
  entrada: { grupoId: string | null; para: string | null },
): Promise<{ ok: true; codigo: string } | { ok: false; error: string; pendiente: boolean }> {
  const para = entrada.para?.trim().slice(0, 80) || null;
  const { data, error } = await supabase
    .from("alta_invitaciones")
    .insert({ grupo_id: entrada.grupoId, para })
    .select("codigo")
    .single();
  if (error || !data) return fallo(error ?? {}, "crear la invitación");
  return { ok: true, codigo: data.codigo };
}

/** Lee UN alta pendiente con su grupo (para crearla). */
export async function leerAltaPendiente(
  supabase: Cliente,
  altaId: string,
): Promise<{ ok: true; cuestionario: Cuestionario; grupoId: string | null } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("altas_pendientes")
    .select("estado, datos, alta_invitaciones(grupo_id)")
    .eq("id", altaId)
    .maybeSingle();
  if (error) return fallo(error, "leer el alta");
  if (!data) return { ok: false, error: "No encuentro esa alta." };
  if (data.estado !== "pendiente") return { ok: false, error: "Esa alta ya está resuelta." };
  const cuestionario = leerCuestionario(data.datos);
  if (!cuestionario) return { ok: false, error: "El cuestionario de esa alta no se puede leer." };
  const inv = data.alta_invitaciones as { grupo_id: string | null } | { grupo_id: string | null }[] | null;
  const grupoId = (Array.isArray(inv) ? inv[0]?.grupo_id : inv?.grupo_id) ?? null;
  return { ok: true, cuestionario, grupoId };
}

/** Cierra un alta pendiente. La invitación queda usada (lo hace la base). */
export async function cerrarAlta(
  supabase: Cliente,
  altaId: string,
  cierre: { estado: "creado"; athleteId: string } | { estado: "descartado" },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("altas_pendientes")
    .update(cierre.estado === "creado" ? { estado: "creado", athlete_id: cierre.athleteId } : { estado: "descartado" })
    .eq("id", altaId)
    .eq("estado", "pendiente")
    .select("id");
  if (error) return fallo(error, "cerrar el alta");
  if (!data || data.length === 0) return { ok: false, error: "Esa alta ya está resuelta." };
  return { ok: true };
}

/** Cuántas altas esperan (el número del botón «Altas»); `null` si no se pudo contar. */
export async function contarAltasPendientes(supabase: Cliente): Promise<number | null> {
  const { count, error } = await supabase
    .from("altas_pendientes")
    .select("id", { count: "exact", head: true })
    .eq("estado", "pendiente");
  return error ? null : (count ?? 0);
}
