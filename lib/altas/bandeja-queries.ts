/**
 * LA BANDEJA DE ALTAS en la BD: leer las altas y las invitaciones del
 * entrenador, crear una invitación y cerrar un alta (creada o descartada).
 * Recibe el cliente con la sesión del entrenador: la RLS de la migración
 * `20261020120000_alta_de_atletas` limita todo a lo suyo.
 *
 * Lo llaman la página de Atletas (`app/(app)/athletes/page.tsx`: la sección
 * «Por verificar» y el diálogo «Invitar») y `app/(app)/athletes/altas-actions.ts`
 * (que además crea la ficha). Sin la migración, las lecturas
 * devuelven `pendiente` (42P01 / PGRST205) en vez de «no hay altas».
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

import { leerCuestionario, type Cuestionario } from "./cuestionario";

type Cliente = SupabaseClient<Database>;

export const MIGRACION_ALTAS = "20261020200000_alta_de_atletas_auditoria";
export const MENSAJE_ALTAS_PENDIENTE = `Falta aplicar la migración ${MIGRACION_ALTAS} en la base de datos.`;

export type EstadoDelAlta = "pendiente" | "creado" | "descartado";

export interface AltaDeLaBandeja {
  id: string;
  estado: EstadoDelAlta;
  enviadaEn: string;
  athleteId: string | null;
  /** `null` = lo guardado no cuadra con el esquema (no se crea; se puede descartar). */
  cuestionario: Cuestionario | null;
  grupoId: string | null;
  para: string | null;
  /** El atleta puede volver a enviarlo (lo reabrió el entrenador). */
  reabierta: boolean;
  /** La prueba del consentimiento: cuándo y qué texto. */
  consentimientoEn: string;
  consentimientoVersion: string | null;
  tutor: string | null;
  /** Los datos se vaciaron (queda la prueba). */
  datosBorrados: boolean;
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
  // Columnas de la auditoría (20261020200000) sin aplicar: 42703 / PGRST204.
  if ((e.code === "42703" || e.code === "PGRST204") && /reabierta|reservada_en|consentimiento_version|tutor_nombre|datos_borrados_en/.test(m)) {
    return true;
  }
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
      .select(
        "id, invitacion_id, estado, creada_en, actualizada_en, athlete_id, datos, reabierta, consentimiento_salud_en, consentimiento_version, tutor_nombre, datos_borrados_en",
      )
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
      reabierta: a.reabierta,
      consentimientoEn: a.consentimiento_salud_en,
      consentimientoVersion: a.consentimiento_version,
      tutor: a.tutor_nombre,
      datosBorrados: a.datos_borrados_en != null,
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

type Hecho = { ok: true } | { ok: false; error: string };

/**
 * La RESERVA de «Crear atleta»: marca el alta antes de crear nada, con un
 * UPDATE condicional (pendiente y sin reservar, o reserva de hace más de 5
 * minutos —una petición que murió—). Dos peticiones a la vez: solo una la
 * consigue; la otra sale sin crear una segunda ficha.
 */
export async function reservarAlta(supabase: Cliente, altaId: string): Promise<Hecho> {
  const hace5 = new Date(Date.now() - 5 * 60_000).toISOString();
  const { data, error } = await supabase
    .from("altas_pendientes")
    .update({ reservada_en: new Date().toISOString() })
    .eq("id", altaId)
    .eq("estado", "pendiente")
    .or(`reservada_en.is.null,reservada_en.lt.${hace5}`)
    .select("id");
  if (error) return fallo(error, "reservar el alta");
  if (!data || data.length === 0) return { ok: false, error: "Este atleta ya se está creando o ya está creado." };
  return { ok: true };
}

/** Suelta la reserva cuando la ficha no llegó a nacer (para corregir y reintentar). */
export async function soltarAlta(supabase: Cliente, altaId: string): Promise<void> {
  await supabase.from("altas_pendientes").update({ reservada_en: null }).eq("id", altaId).eq("estado", "pendiente");
}

/** Deja al atleta volver a enviar el cuestionario (corrige lo suyo). */
export async function reabrirAlta(supabase: Cliente, altaId: string): Promise<Hecho> {
  const { data, error } = await supabase
    .from("altas_pendientes")
    .update({ reabierta: true })
    .eq("id", altaId)
    .eq("estado", "pendiente")
    .select("id");
  if (error) return fallo(error, "reabrir el alta");
  if (!data || data.length === 0) return { ok: false, error: "Esa alta ya está resuelta." };
  return { ok: true };
}

/** Vacía los datos de un alta resuelta; la prueba del consentimiento se queda. */
export async function borrarDatosDelAlta(supabase: Cliente, altaId: string): Promise<Hecho> {
  const { data, error } = await supabase.rpc("borrar_datos_alta", { p_alta: altaId });
  if (error) return fallo(error, "borrar los datos");
  if (data === "borrados") return { ok: true };
  return { ok: false, error: data === "pendiente" ? "Primero créala o descártala." : "No encuentro esa alta." };
}
