import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { ClienteActividades } from "@/lib/actividades/leer";
import { trazaDeLaFila } from "@/lib/actividades/traza-resumida";
import { createClient } from "@/lib/supabase/server";

import { leerActividadesParaMedir } from "./al-llegar";
import { columnasDeLaForma, cortarLinea, formaDelSegmento, lineaDeLaTraza, motivoDeLaForma } from "./cortar";
import { deporteDeLaActividad } from "./detectar";
import { LIMITES_DE_SEGMENTO } from "./segmento";

/**
 * ESCRIBIR LOS SEGMENTOS DEL ENTRENADOR (tabla `segmentos`, `coach_id`): crear
 * uno de una actividad de uno de sus atletas, renombrarlo, archivarlo y
 * borrarlo. La RLS hace que cada entrenador solo toque los suyos (nunca los de
 * un atleta); el tope de 300 y la versión los pone la base.
 *
 * AL CREAR, EL NAVEGADOR NO MANDA COORDENADAS: manda de qué actividad sale y
 * entre qué dos distancias. La forma se corta aquí, de la traza resumida
 * guardada (`cortar.ts`), y se mide aquí.
 *
 * NO SE GUARDA DE QUIÉN SALIÓ (`origen_ref` va vacío): desde la migración
 * 20261119110000 los atletas de este entrenador leen la fila del segmento, y
 * la actividad de la que se cortó es de UNO de ellos. En la fila queda un
 * trozo de terreno con el nombre que le pone el entrenador, nada más.
 *
 * Los pasos NO se escriben aquí: después de crear, quien llama lanza la
 * búsqueda en las salidas de todos sus atletas (`historico.ts`).
 *
 * Lo llaman las actions de `app/(app)/athletes/segmentos/actions.ts`, que
 * validan antes la entrada (zod) y la sesión (`getCurrentCoach`).
 */
export type Escritura<T = undefined> = { ok: true; datos: T } | { ok: false; motivo: string };

async function cliente(): Promise<SupabaseClient> {
  return (await createClient()) as unknown as SupabaseClient;
}

/** El error de la base, dicho al entrenador. */
function motivoDe(error: { code?: string; message?: string }): string {
  if (error.code === "PGRST205" || error.code === "42P01") return "Aún no se pueden guardar segmentos.";
  if (error.code === "42501") return "Tu cuenta no puede guardar segmentos.";
  if (error.message?.includes("Como mucho")) return `Como mucho ${LIMITES_DE_SEGMENTO.porEntrenador} segmentos. Borra uno para guardar otro.`;
  return "No se ha podido guardar. Inténtalo en un momento.";
}

export interface SegmentoNuevoDelEntrenador {
  coachId: string;
  /** El atleta de cuya actividad se corta, y la actividad: el id de la fuente de su traza (`i…` de intervals.icu o `tp-…` de TrainingPeaks). */
  athleteId: string;
  actividadId: string;
  desdeM: number;
  hastaM: number;
  nombre: string;
  /** `true`: el trozo es una subida que la app detectó en su perfil. Nace como subida. */
  subidaDetectada?: boolean;
}

export async function insertarSegmentoDelEntrenador(s: SegmentoNuevoDelEntrenador): Promise<Escritura<{ id: string }>> {
  const sb = await cliente();
  const [t, a] = await Promise.all([
    sb.from("actividad_trazas").select("version, polilinea, canales, min_lat, min_lon, max_lat, max_lon").eq("actividad_id", s.actividadId).eq("athlete_id", s.athleteId).maybeSingle(),
    // El deporte, de la lectura única de las dos fuentes (`i…` y `tp-…`).
    leerActividadesParaMedir(sb as unknown as ClienteActividades, [s.actividadId]),
  ]);
  if (t.error || !a) {
    console.error("[segmentos] crear: origen", t.error?.message ?? "no se pudo leer la actividad");
    return { ok: false, motivo: "No se ha podido leer esa actividad. Inténtalo en un momento." };
  }
  const traza = t.data ? trazaDeLaFila(t.data) : null;
  const actividad = a.get(s.actividadId);
  const deporte = actividad ? deporteDeLaActividad(actividad) : null;
  if (!traza || !deporte) return { ok: false, motivo: "Esa actividad no tiene un recorrido del que sacar un segmento." };
  const r = formaDelSegmento(cortarLinea(lineaDeLaTraza(traza), s.desdeM, s.hastaM), s.subidaDetectada ? "subida" : undefined);
  if (!r.ok) return { ok: false, motivo: motivoDeLaForma(r.motivo) };
  const { data, error } = await sb
    .from("segmentos")
    .insert({ coach_id: s.coachId, nombre: s.nombre, deporte, ...columnasDeLaForma(r.forma), origen: s.subidaDetectada ? "subida_detectada" : "actividad", origen_ref: null })
    .select("id")
    .single();
  if (error) {
    console.error("[segmentos] crear", error.message);
    return { ok: false, motivo: motivoDe(error) };
  }
  return { ok: true, datos: { id: data.id as string } };
}

/** Un cambio en un segmento SUYO; sin fila tocada, no es suyo o ya no está. */
async function cambiar(coachId: string, id: string, cambio: Record<string, unknown>, que: string): Promise<Escritura> {
  const sb = await cliente();
  const { data, error } = await sb.from("segmentos").update(cambio).eq("id", id).eq("coach_id", coachId).select("id");
  if (error) {
    console.error(`[segmentos] ${que}`, error.message);
    return { ok: false, motivo: motivoDe(error) };
  }
  if (!data || data.length === 0) return { ok: false, motivo: "Ese segmento ya no está." };
  return { ok: true, datos: undefined };
}

export const renombrarSegmentoDelEntrenador = (coachId: string, id: string, nombre: string): Promise<Escritura> => cambiar(coachId, id, { nombre }, "renombrar");

/**
 * Archiva el segmento (deja de medirse en las salidas nuevas; sus tiempos se
 * quedan) o lo recupera. Al recuperarlo se vacía `buscado_at`: lo que pasó por
 * él mientras estuvo archivado no se midió, y quien llama relanza la búsqueda.
 */
export const archivarSegmentoDelEntrenador = (coachId: string, id: string, archivar: boolean, ahora: Date = new Date()): Promise<Escritura> =>
  cambiar(coachId, id, archivar ? { archivado_at: ahora.toISOString() } : { archivado_at: null, buscado_at: null }, "archivar");

/** Borra el segmento y, con él (cascada), los pasos de todos sus atletas. */
export async function borrarSegmentoDelEntrenador(coachId: string, id: string): Promise<Escritura> {
  const sb = await cliente();
  const { data, error } = await sb.from("segmentos").delete().eq("id", id).eq("coach_id", coachId).select("id");
  if (error) {
    console.error("[segmentos] borrar", error.message);
    return { ok: false, motivo: "No se ha podido borrar. Inténtalo en un momento." };
  }
  if (!data || data.length === 0) return { ok: false, motivo: "Ese segmento ya no está." };
  return { ok: true, datos: undefined };
}
