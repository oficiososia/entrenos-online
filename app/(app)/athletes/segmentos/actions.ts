"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { esIdConTraza } from "@/lib/actividades/fusion";
import { getCurrentCoach } from "@/lib/auth";
import {
  archivarSegmentoDelEntrenador,
  borrarSegmentoDelEntrenador,
  insertarSegmentoDelEntrenador,
  renombrarSegmentoDelEntrenador,
} from "@/lib/segmentos/del-entrenador-escritura";
import { buscarEnHistorico, type TandaDelHistorico } from "@/lib/segmentos/historico";
import { LIMITES_DE_SEGMENTO } from "@/lib/segmentos/segmento";

/**
 * LAS ACTIONS DE LOS SEGMENTOS DEL ENTRENADOR (`/athletes/segmentos`): crear
 * uno de la actividad de un atleta —de intervals.icu (`i…`) o de un fichero de
 * TrainingPeaks (`tp-…`)— (el navegador manda de dónde sale y DOS
 * DISTANCIAS, nunca coordenadas: la forma la corta el servidor), buscarlo en
 * las salidas ya guardadas de TODOS sus atletas, renombrarlo, archivarlo y
 * borrarlo. Finas: validan la entrada (zod) y la sesión (`getCurrentCoach`) y
 * delegan en `lib/segmentos/`.
 *
 * AQUÍ es donde se mide desde esta app (además de la traída de cada
 * actividad): crear lanza la primera tanda de la búsqueda y «Buscar otra vez»
 * la relanza. Abrir una pantalla no mide nada.
 */

export type Resultado<T = undefined> = { ok: true; datos: T } | { ok: false; motivo: string };

const SIN_SESION: Resultado<never> = { ok: false, motivo: "Tu sesión ha caducado. Vuelve a entrar." };

const Nombre = z.string().trim().min(1).max(LIMITES_DE_SEGMENTO.nombreMax);
const Id = z.object({ id: z.string().uuid() });
const Renombrar = Id.extend({ nombre: Nombre });
const Archivar = Id.extend({ archivar: z.boolean() });
const Crear = z
  .object({
    athleteId: z.string().uuid(),
    actividadId: z.string().max(40).refine(esIdConTraza),
    desdeM: z.number().finite().min(0).max(2_000_000),
    hastaM: z.number().finite().min(0).max(2_000_000),
    nombre: Nombre,
    subidaDetectada: z.boolean().optional(),
  })
  .strict();
const Buscar = Id.extend({ cursor: z.string().max(64).nullable() });

function revalidar() {
  // La lista, las fichas y, en la ficha de cada atleta, su pestaña y sus actividades.
  revalidatePath("/athletes", "layout");
}

/** Crea el segmento y mira la primera tanda de las salidas de sus atletas; si quedan más, `busqueda.siguiente` dice por dónde seguir. */
export async function crearSegmento(entrada: unknown): Promise<Resultado<{ id: string; busqueda: TandaDelHistorico | null }>> {
  const coach = await getCurrentCoach();
  if (!coach) return SIN_SESION;
  const p = Crear.safeParse(entrada);
  if (!p.success) return { ok: false, motivo: `Ponle un nombre (de 1 a ${LIMITES_DE_SEGMENTO.nombreMax} letras).` };
  if (!(p.data.hastaM > p.data.desdeM)) return { ok: false, motivo: "El final tiene que ir después del inicio." };
  const r = await insertarSegmentoDelEntrenador({ coachId: coach.id, ...p.data });
  if (!r.ok) return r;
  // Si la búsqueda falla, el segmento ya está: su ficha deja seguirla.
  const b = await buscarEnHistorico({ coachId: coach.id }, r.datos.id, null);
  revalidar();
  return { ok: true, datos: { id: r.datos.id, busqueda: b.ok ? b.tanda : null } };
}

/** Una tanda de la búsqueda en las salidas de sus atletas (crear la empieza; «Buscar otra vez» y «Seguir buscando» la relanzan). */
export async function buscarEnLasSalidas(entrada: unknown): Promise<Resultado<TandaDelHistorico>> {
  const coach = await getCurrentCoach();
  if (!coach) return SIN_SESION;
  const p = Buscar.safeParse(entrada);
  if (!p.success) return { ok: false, motivo: "Ese segmento ya no está." };
  const r = await buscarEnHistorico({ coachId: coach.id }, p.data.id, p.data.cursor || null);
  if (!r.ok) return r;
  if (r.tanda.siguiente === null) revalidar();
  return { ok: true, datos: r.tanda };
}

export async function renombrarSegmento(entrada: unknown): Promise<Resultado> {
  const coach = await getCurrentCoach();
  if (!coach) return SIN_SESION;
  const p = Renombrar.safeParse(entrada);
  if (!p.success) return { ok: false, motivo: `El nombre, de 1 a ${LIMITES_DE_SEGMENTO.nombreMax} letras.` };
  const r = await renombrarSegmentoDelEntrenador(coach.id, p.data.id, p.data.nombre);
  if (r.ok) revalidar();
  return r;
}

/** Archiva el segmento (ya no se mide en las salidas nuevas) o lo recupera; al recuperarlo, quien llama relanza la búsqueda. */
export async function archivarSegmento(entrada: unknown): Promise<Resultado> {
  const coach = await getCurrentCoach();
  if (!coach) return SIN_SESION;
  const p = Archivar.safeParse(entrada);
  if (!p.success) return { ok: false, motivo: "Ese segmento ya no está." };
  const r = await archivarSegmentoDelEntrenador(coach.id, p.data.id, p.data.archivar);
  if (r.ok) revalidar();
  return r;
}

export async function borrarSegmento(entrada: unknown): Promise<Resultado> {
  const coach = await getCurrentCoach();
  if (!coach) return SIN_SESION;
  const p = Id.safeParse(entrada);
  if (!p.success) return { ok: false, motivo: "Ese segmento ya no está." };
  const r = await borrarSegmentoDelEntrenador(coach.id, p.data.id);
  if (r.ok) revalidar();
  return r;
}
