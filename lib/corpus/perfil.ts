/**
 * EL PERFIL DEL ATLETA EN EL CORPUS — su SEUDÓNIMO (`corpus_perfiles` +
 * `corpus_identidad`, la única unión con `athletes.id`) y su FOTO ANÓNIMA
 * (`perfil_entonces` de cada temporada).
 *
 * Lo llaman `lib/importacion-tp/planificadas-core.ts` (al guardar lo
 * planificado asegura el seudónimo; al deshacer, lo olvida si queda vacío),
 * `temporadas-core.ts` (la foto de las temporadas nuevas) y `leer.ts` (la foto
 * que sale como precedente, pasada por `perfilEntoncesSeguro`). Recibe el
 * cliente del entrenador: la RLS (solo el entrenador que lo importó) decide qué
 * es suyo; nada salta RLS ni usa service_role.
 *
 * ## Un seudónimo por atleta, reutilizado
 *
 * Se busca la identidad por `athlete_id`; si no hay, se crea el perfil
 * (`returning id`) y luego la identidad. Las dos escrituras no son atómicas:
 * si la identidad no entra se borra el perfil recién creado (un perfil sin
 * identidad no lo encontraría nadie). Si choca con el UNIQUE (23505) es que
 * otra pestaña la creó a la vez —se relee y se usa esa— o que la tiene OTRO
 * entrenador (un atleta que cambió de entrenador: su corpus es del anterior y
 * la RLS no se la deja ver), y eso se dice. La huella de lo planificado lleva
 * este seudónimo, nunca el id del atleta (la CHECK de la tabla lo exige).
 *
 * ## El olvido
 *
 * Al deshacer, un perfil que se queda sin sesiones ni temporadas se OLVIDA:
 * se borra su identidad y el trigger `corpus_identidad_olvido` borra el perfil.
 * Un seudónimo sigue siendo dato personal: no se deja uno vacío apuntando al
 * atleta (§3.2, regla 1 del importador; la primera versión de la spec lo
 * dejaba, y se corrigió al integrar F4).
 *
 * ## La foto anónima (`perfil_entonces`)
 *
 * Lo que ven los precedentes de OTROS atletas (§3.6): niveles por disciplina,
 * horas semanales, días disponibles, limitador por disciplina y distancia
 * objetivo, los que haya. Nunca nombre, email, grupo, fisiología ni fechas.
 * Al crear una temporada se toma la foto de HOY de la ficha (no hay otra; el
 * entrenador puede corregirla después). `perfilEntoncesSeguro` es la lista
 * blanca: cualquier otra clave que alguien escriba en la columna no sale.
 * La distancia objetivo no se rellena sola: las carreras se resuelven por
 * grupo y fecha, y la de hoy no es la de una temporada pasada.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { NIVELES_EMBED, nivelesPorDisciplina, type FilaNivelEmbebida } from "@/lib/athletes/niveles-por-disciplina";
import type { Database, Json } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";

type Cliente = SupabaseClient<Database>;
type ErrorPg = { code?: string | null; message?: string | null };

/* ------------------------------------------------------------------ */
/* El seudónimo                                                        */
/* ------------------------------------------------------------------ */

/** El seudónimo de `atletaId` si ya lo tiene (solo los del entrenador que pregunta: RLS). */
export async function perfilDelAtleta(
  supabase: Cliente,
  atletaId: string,
): Promise<{ ok: true; perfilId: string | null } | { ok: false; error: ErrorPg }> {
  const { data, error } = await supabase
    .from("corpus_identidad")
    .select("perfil_id")
    .eq("athlete_id", atletaId)
    .maybeSingle();
  if (error) return { ok: false, error };
  return { ok: true, perfilId: data?.perfil_id ?? null };
}

export type ResultadoPerfil = { ok: true; perfilId: string; creado: boolean } | { ok: false; error: string };

/** El seudónimo de `atletaId`: el que ya tiene o uno nuevo (ver la cabecera). */
export async function asegurarPerfil(supabase: Cliente, coachId: string, atletaId: string): Promise<ResultadoPerfil> {
  const fallo = (evento: string, error: unknown, queIntentaba: string): ResultadoPerfil => ({
    ok: false,
    error: registrarError(evento, error, { userId: coachId, queIntentaba }).mensaje,
  });

  const ya = await perfilDelAtleta(supabase, atletaId);
  if (!ya.ok) return fallo("corpus.perfil.leer_identidad", ya.error, "Buscar el seudónimo del atleta en el corpus");
  if (ya.perfilId) return { ok: true, perfilId: ya.perfilId, creado: false };

  const { data: perfil, error: errPerfil } = await supabase
    .from("corpus_perfiles")
    .insert({ coach_id: coachId })
    .select("id")
    .single();
  if (errPerfil || !perfil) {
    return fallo("corpus.perfil.crear", errPerfil ?? new Error("sin fila"), "Crear el seudónimo del atleta en el corpus");
  }

  const { error: errIdentidad } = await supabase
    .from("corpus_identidad")
    .insert({ perfil_id: perfil.id, athlete_id: atletaId });
  if (!errIdentidad) return { ok: true, perfilId: perfil.id, creado: true };

  // No ha entrado: el perfil recién creado sobra (sin identidad nadie lo encontraría).
  const { error: errLimpiar } = await supabase.from("corpus_perfiles").delete().eq("id", perfil.id);
  if (errLimpiar) {
    registrarError("corpus.perfil.limpiar", errLimpiar, {
      userId: coachId,
      queIntentaba: "Borrar un seudónimo que se quedó sin identidad",
    });
  }
  if (errIdentidad.code === "23505") {
    const otra = await perfilDelAtleta(supabase, atletaId);
    if (!otra.ok) return fallo("corpus.perfil.releer_identidad", otra.error, "Buscar el seudónimo del atleta en el corpus");
    if (otra.perfilId) return { ok: true, perfilId: otra.perfilId, creado: false };
    return {
      ok: false,
      error:
        "No puedo guardar los días planificados de este atleta: su histórico ya está en el corpus de otro entrenador.",
    };
  }
  return fallo("corpus.perfil.crear_identidad", errIdentidad, "Unir el seudónimo con el atleta en el corpus");
}

/**
 * Olvida el perfil si ya no tiene ni sesiones ni temporadas: borra su identidad
 * (el trigger se lleva el perfil) y, por si el perfil se hubiera quedado sin
 * identidad, el perfil. `olvidado` dice si se borró.
 */
export async function olvidarPerfilSiVacio(
  supabase: Cliente,
  perfilId: string,
): Promise<{ ok: true; olvidado: boolean } | { ok: false; error: ErrorPg }> {
  const [sesiones, temporadas] = await Promise.all([
    supabase.from("corpus_sesiones").select("id", { count: "exact", head: true }).eq("perfil_id", perfilId),
    supabase.from("corpus_temporadas").select("id", { count: "exact", head: true }).eq("perfil_id", perfilId),
  ]);
  if (sesiones.error) return { ok: false, error: sesiones.error };
  if (temporadas.error) return { ok: false, error: temporadas.error };
  if ((sesiones.count ?? 0) > 0 || (temporadas.count ?? 0) > 0) return { ok: true, olvidado: false };

  const { error: errIdentidad } = await supabase.from("corpus_identidad").delete().eq("perfil_id", perfilId);
  if (errIdentidad) return { ok: false, error: errIdentidad };
  const { error: errPerfil } = await supabase.from("corpus_perfiles").delete().eq("id", perfilId);
  if (errPerfil) return { ok: false, error: errPerfil };
  return { ok: true, olvidado: true };
}

/* ------------------------------------------------------------------ */
/* La foto anónima                                                     */
/* ------------------------------------------------------------------ */

export const DISCIPLINAS = ["natacion", "ciclismo", "carrera"] as const;
export type Disciplina = (typeof DISCIPLINAS)[number];

/** Los valores de `athletes.performance_limiter_*` que dicen algo (`none` = sin limitador). */
const LIMITADORES = ["vo2max", "economy", "strength"] as const;
type Limitador = (typeof LIMITADORES)[number];

/** El perfil ANÓNIMO de una temporada. Todas las claves son opcionales: las que haya. */
export interface PerfilEntonces {
  /** N1-N10 por disciplina. */
  niveles?: Partial<Record<Disciplina, number>>;
  /** Horas semanales objetivo. */
  horas_semana?: number;
  horas_semana_min?: number;
  horas_semana_max?: number;
  /** Días a la semana que puede entrenar. */
  dias_semana?: number;
  limitador?: Partial<Record<Disciplina, Limitador>>;
  /** «70.3», «maratón»… (la pone el entrenador). */
  distancia_objetivo?: string;
}

/** Lo que la foto lee de `athletes` (con los niveles embebidos). */
export const COLUMNAS_DE_LA_FOTO = [
  "weekly_hours_target",
  "min_weekly_hours",
  "max_weekly_hours",
  "available_days",
  "performance_limiter_swim",
  "performance_limiter_bike",
  "performance_limiter_run",
  NIVELES_EMBED,
].join(", ");

export interface FilaDeLaFoto {
  weekly_hours_target?: number | null;
  min_weekly_hours?: number | null;
  max_weekly_hours?: number | null;
  available_days?: number[] | null;
  performance_limiter_swim?: string | null;
  performance_limiter_bike?: string | null;
  performance_limiter_run?: string | null;
  athlete_discipline_levels?: FilaNivelEmbebida[] | null;
}

const LIMITADOR_DE: Record<Disciplina, keyof FilaDeLaFoto> = {
  natacion: "performance_limiter_swim",
  ciclismo: "performance_limiter_bike",
  carrera: "performance_limiter_run",
};

/** La foto anónima de la ficha de HOY. Pura. */
export function fotoAnonima(fila: FilaDeLaFoto): PerfilEntonces {
  const niveles: Partial<Record<Disciplina, number>> = {};
  for (const n of nivelesPorDisciplina(fila.athlete_discipline_levels)) {
    if ((DISCIPLINAS as readonly string[]).includes(n.disciplina)) niveles[n.disciplina as Disciplina] = n.n;
  }
  const limitador: Partial<Record<Disciplina, string>> = {};
  for (const d of DISCIPLINAS) {
    const v = fila[LIMITADOR_DE[d]];
    if (typeof v === "string") limitador[d] = v;
  }
  return perfilEntoncesSeguro({
    niveles,
    horas_semana: fila.weekly_hours_target,
    horas_semana_min: fila.min_weekly_hours,
    horas_semana_max: fila.max_weekly_hours,
    dias_semana: Array.isArray(fila.available_days) ? new Set(fila.available_days).size : null,
    limitador,
  });
}

const numeroEn = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : undefined;

const esObjeto = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** La distancia objetivo admitida: texto corto, sin arrobas ni nada que parezca una fecha. */
const DISTANCIA_ADMITIDA = /^[\p{L}\p{N} .,/+-]{1,40}$/u;
const PARECE_FECHA = /\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}/;

/**
 * LA LISTA BLANCA de `perfil_entonces`: de lo que haya en la columna (lo
 * escribe este módulo, el entrenador o quien venga), solo salen las claves de
 * `PerfilEntonces` con valores con sentido. Lo demás no sale. Pura.
 */
export function perfilEntoncesSeguro(crudo: unknown): PerfilEntonces {
  if (!esObjeto(crudo)) return {};
  const out: PerfilEntonces = {};

  if (esObjeto(crudo.niveles)) {
    const niveles: Partial<Record<Disciplina, number>> = {};
    for (const d of DISCIPLINAS) {
      const n = numeroEn(crudo.niveles[d], 1, 10);
      if (n !== undefined && Number.isInteger(n)) niveles[d] = n;
    }
    if (Object.keys(niveles).length > 0) out.niveles = niveles;
  }

  const horas = numeroEn(crudo.horas_semana, 0, 60);
  if (horas !== undefined && horas > 0) out.horas_semana = horas;
  const min = numeroEn(crudo.horas_semana_min, 0, 60);
  if (min !== undefined && min > 0) out.horas_semana_min = min;
  const max = numeroEn(crudo.horas_semana_max, 0, 60);
  if (max !== undefined && max > 0) out.horas_semana_max = max;
  const dias = numeroEn(crudo.dias_semana, 1, 7);
  if (dias !== undefined && Number.isInteger(dias)) out.dias_semana = dias;

  if (esObjeto(crudo.limitador)) {
    const limitador: Partial<Record<Disciplina, Limitador>> = {};
    for (const d of DISCIPLINAS) {
      const v = crudo.limitador[d];
      if (typeof v === "string" && (LIMITADORES as readonly string[]).includes(v)) limitador[d] = v as Limitador;
    }
    if (Object.keys(limitador).length > 0) out.limitador = limitador;
  }

  if (typeof crudo.distancia_objetivo === "string") {
    const t = crudo.distancia_objetivo.trim();
    if (DISTANCIA_ADMITIDA.test(t) && !PARECE_FECHA.test(t)) out.distancia_objetivo = t;
  }
  return out;
}

/** La foto anónima de HOY de un atleta del entrenador. */
export async function leerFotoAnonima(
  supabase: Cliente,
  atletaId: string,
): Promise<{ ok: true; foto: PerfilEntonces } | { ok: false; error: ErrorPg }> {
  const { data, error } = await supabase.from("athletes").select(COLUMNAS_DE_LA_FOTO).eq("id", atletaId).maybeSingle();
  if (error) return { ok: false, error };
  if (!data) return { ok: false, error: { message: "No encuentro la ficha del atleta para la foto del corpus." } };
  return { ok: true, foto: fotoAnonima(data as unknown as FilaDeLaFoto) };
}

/** `PerfilEntonces` como el `jsonb` que se escribe. */
export const comoJson = (p: PerfilEntonces): Json => p as unknown as Json;
