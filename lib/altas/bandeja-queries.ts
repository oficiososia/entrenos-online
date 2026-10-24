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

import { COLUMNAS_FICHA_PARA_COMPLETAR, type FichaParaCompletar } from "./completar-ficha";
import { leerCuestionario, type Cuestionario } from "./cuestionario";

type Cliente = SupabaseClient<Database>;

export const MIGRACION_ALTAS = "20261020220000_alta_completar_y_grupo";
export const MENSAJE_ALTAS_PENDIENTE = `Falta aplicar la migración ${MIGRACION_ALTAS} en la base de datos.`;

type Hecho = { ok: true } | { ok: false; error: string };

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
  /** Llegó por un enlace «para completar»: la ficha que completa (o `null` si ya no existe). */
  completa: FichaParaCompletar | null;
  /** Llegó por un enlace para completar, aunque su ficha ya no exista. */
  esCompletar: boolean;
  /**
   * El atleta es de un grupo (el enlace llevaba grupo, o la ficha que completa
   * ya está en uno): días, gimnasio y piscina los pone el grupo y no se proponen.
   */
  deGrupo: boolean;
}

export type TipoDeInvitacion = "individual" | "grupo" | "completar";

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
  tipo: TipoDeInvitacion;
  /** La ficha que completa (tipo «completar»). */
  athleteId: string | null;
  /** Cuántos han enviado con él (enlace de grupo) y su tope, si lo tiene. */
  usos: number;
  usosMaximos: number | null;
  revocada: boolean;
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
  if (
    (e.code === "42703" || e.code === "PGRST204") &&
    /reabierta|reservada_en|consentimiento_version|tutor_nombre|datos_borrados_en|tipo|usos|revocada_en|padre_id/.test(m)
  ) {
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
      .select("id, codigo, para, grupo_id, caduca_en, usada_en, tipo, athlete_id, padre_id, usos, usos_maximos, revocada_en")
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

  // Las fichas que se completan, en una sola lectura (la RLS deja solo las suyas).
  const idsACompletar = [
    ...new Set((inv.data ?? []).filter((i) => i.tipo === "completar" && i.athlete_id).map((i) => i.athlete_id!)),
  ];
  const fichas = new Map<string, FichaParaCompletar>();
  if (idsACompletar.length > 0) {
    const f = await supabase.from("athletes").select(COLUMNAS_FICHA_PARA_COMPLETAR).in("id", idsACompletar);
    if (f.error) return fallo(f.error, "leer las fichas que se completan");
    for (const a of (f.data ?? []) as unknown as FichaParaCompletar[]) fichas.set(a.id, a);
  }
  const enGrupo = await fichasEnGrupo(supabase, idsACompletar);
  if (!enGrupo.ok) return fallo(enGrupo.error, "leer los grupos de las fichas que se completan");
  const deGrupo = (invitacionId: string): boolean => {
    const i = porId.get(invitacionId);
    return i != null && esDeGrupo(i, enGrupo.ids);
  };
  const conAlta = new Set((altas.data ?? []).map((a) => a.invitacion_id));
  return {
    ok: true,
    altas: (altas.data ?? []).map((a) => ({
      id: a.id,
      estado: a.estado as EstadoDelAlta,
      enviadaEn: a.actualizada_en,
      athleteId: a.athlete_id,
      cuestionario: leerCuestionario(a.datos, { deGrupo: deGrupo(a.invitacion_id) }),
      grupoId: porId.get(a.invitacion_id)?.grupo_id ?? null,
      para: porId.get(a.invitacion_id)?.para ?? null,
      reabierta: a.reabierta,
      consentimientoEn: a.consentimiento_salud_en,
      consentimientoVersion: a.consentimiento_version,
      tutor: a.tutor_nombre,
      datosBorrados: a.datos_borrados_en != null,
      completa: fichas.get(porId.get(a.invitacion_id)?.athlete_id ?? "") ?? null,
      esCompletar: porId.get(a.invitacion_id)?.tipo === "completar",
      deGrupo: deGrupo(a.invitacion_id),
    })),
    // Las hijas de un enlace de grupo (una por envío) no son enlaces que compartir.
    invitaciones: (inv.data ?? []).filter((i) => !i.padre_id).map((i) => ({
      id: i.id,
      codigo: i.codigo,
      para: i.para,
      grupoId: i.grupo_id,
      caducaEn: i.caduca_en,
      usada: i.usada_en != null,
      caducada: new Date(i.caduca_en).getTime() <= ahora,
      conAlta: conAlta.has(i.id),
      tipo: i.tipo as TipoDeInvitacion,
      athleteId: i.athlete_id,
      usos: i.usos,
      usosMaximos: i.usos_maximos,
      revocada: i.revocada_en != null,
    })),
  };
}

/** Días que dura un enlace por defecto: el de grupo, corto (lo puede reenviar cualquiera). */
export const DIAS_POR_DEFECTO: Record<TipoDeInvitacion, number> = { individual: 30, grupo: 7, completar: 30 };

export type NuevaInvitacion =
  | { tipo: "individual"; grupoId: string | null; para: string | null }
  | { tipo: "grupo"; grupoId: string; dias: number; usosMaximos: number | null }
  | { tipo: "completar"; athleteId: string };

export async function crearInvitacion(
  supabase: Cliente,
  entrada: NuevaInvitacion,
): Promise<{ ok: true; codigo: string } | { ok: false; error: string; pendiente: boolean }> {
  const dias = entrada.tipo === "grupo" ? entrada.dias : DIAS_POR_DEFECTO[entrada.tipo];
  const fila = {
    tipo: entrada.tipo,
    caduca_en: new Date(Date.now() + dias * 86_400_000).toISOString(),
    grupo_id: entrada.tipo === "completar" ? null : entrada.grupoId,
    para: entrada.tipo === "individual" ? entrada.para?.trim().slice(0, 80) || null : null,
    athlete_id: entrada.tipo === "completar" ? entrada.athleteId : null,
    usos_maximos: entrada.tipo === "grupo" ? entrada.usosMaximos : null,
  };
  const { data, error } = await supabase
    .from("alta_invitaciones")
    .insert(fila)
    .select("codigo")
    .single();
  if (error || !data) return fallo(error ?? {}, "crear la invitación");
  return { ok: true, codigo: data.codigo };
}

/** Revoca un enlace (deja de valer al instante) o lo amplía `dias` desde hoy. */
export async function revocarInvitacion(supabase: Cliente, invitacionId: string): Promise<Hecho> {
  const { data, error } = await supabase
    .from("alta_invitaciones")
    .update({ revocada_en: new Date().toISOString() })
    .eq("id", invitacionId)
    .select("id");
  if (error) return fallo(error, "revocar el enlace");
  return data && data.length > 0 ? { ok: true } : { ok: false, error: "No encuentro ese enlace." };
}

export async function ampliarInvitacion(supabase: Cliente, invitacionId: string, dias: number): Promise<Hecho> {
  const { data, error } = await supabase
    .from("alta_invitaciones")
    .update({ caduca_en: new Date(Date.now() + dias * 86_400_000).toISOString(), revocada_en: null })
    .eq("id", invitacionId)
    .select("id");
  if (error) return fallo(error, "ampliar el enlace");
  return data && data.length > 0 ? { ok: true } : { ok: false, error: "No encuentro ese enlace." };
}

/**
 * El atleta de una invitación es de un GRUPO: el enlace lleva grupo (el de
 * grupo, sus hijas o uno suelto con grupo) o la ficha que completa ya es
 * miembro de uno. La misma regla que `fn_alta_es_de_grupo` en la base
 * (migración `20261024200000_alta_en_grupo_manda_el_grupo`).
 */
export function esDeGrupo(
  inv: { grupo_id: string | null; tipo: string; athlete_id: string | null },
  fichasEnGrupo: ReadonlySet<string>,
): boolean {
  return inv.grupo_id != null || (inv.athlete_id != null && fichasEnGrupo.has(inv.athlete_id));
}

/** De estas fichas, las que son miembro de algún grupo. */
async function fichasEnGrupo(
  supabase: Cliente,
  ids: readonly string[],
): Promise<{ ok: true; ids: Set<string> } | { ok: false; error: ErrorBD }> {
  if (ids.length === 0) return { ok: true, ids: new Set() };
  const { data, error } = await supabase.from("athlete_group_members").select("athlete_id").in("athlete_id", [...ids]);
  if (error) return { ok: false, error };
  return { ok: true, ids: new Set((data ?? []).map((m) => m.athlete_id)) };
}

/** Lee UN alta pendiente con su grupo y, si completa una ficha, cuál (para crearla o volcarla). */
export async function leerAltaPendiente(
  supabase: Cliente,
  altaId: string,
): Promise<
  | {
      ok: true;
      cuestionario: Cuestionario;
      grupoId: string | null;
      completaId: string | null;
      esCompletar: boolean;
      /** Días, gimnasio y piscina los pone el grupo (`esDeGrupo`): el cuestionario los trae vacíos. */
      deGrupo: boolean;
    }
  | { ok: false; error: string }
> {
  const { data, error } = await supabase
    .from("altas_pendientes")
    .select("estado, datos, alta_invitaciones(grupo_id, tipo, athlete_id)")
    .eq("id", altaId)
    .maybeSingle();
  if (error) return fallo(error, "leer el alta");
  if (!data) return { ok: false, error: "No encuentro esa alta." };
  if (data.estado !== "pendiente") return { ok: false, error: "Esa alta ya está resuelta." };
  type Inv = { grupo_id: string | null; tipo: string; athlete_id: string | null };
  const crudo = data.alta_invitaciones as Inv | Inv[] | null;
  const inv = Array.isArray(crudo) ? crudo[0] : crudo;
  const enGrupo = await fichasEnGrupo(supabase, inv?.athlete_id ? [inv.athlete_id] : []);
  if (!enGrupo.ok) return fallo(enGrupo.error, "leer el grupo de la ficha");
  const deGrupo = inv != null && esDeGrupo(inv, enGrupo.ids);
  const cuestionario = leerCuestionario(data.datos, { deGrupo });
  if (!cuestionario) return { ok: false, error: "El cuestionario de esa alta no se puede leer." };
  return {
    ok: true,
    cuestionario,
    grupoId: inv?.grupo_id ?? null,
    completaId: inv?.athlete_id ?? null,
    esCompletar: inv?.tipo === "completar",
    deGrupo,
  };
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
