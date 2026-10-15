"use server";

/**
 * Server actions de la pantalla de importación de TrainingPeaks, FINAS:
 * autentican, validan el borde, delegan en `lib/importacion-tp/` y revalidan
 * las pantallas que pintan atletas y grupos. Las llama
 * `components/athletes/importar-tp/`.
 *
 * Todas reciben el cliente del entrenador (la RLS decide qué es suyo): nada
 * aquí salta RLS. El navegador abre los ZIP él mismo y NUNCA manda el fichero:
 * un server action admite 1 MB. Lo que viaja es:
 *
 *   · `aplicarImportacionAction`: TEXTO y banderas (crea atletas y grupos y
 *     apunta la importación; el servidor vuelve a leer el roster).
 *   · `cruceAction`: ids y fechas; devuelve lo que cada atleta YA tiene, para la
 *     pasada en seco (solo lee).
 *   · `guardarSesionesAction`: un trozo de filas de UN atleta, como
 *     `{ orden, crudo }` (las columnas del CSV); el servidor las interpreta de
 *     nuevo y guarda lo hecho como actividades y lo planificado en el corpus.
 *     La pantalla las parte para no pasar de ~600 KB por llamada
 *     (`sesiones.ts`). Con `ultimo`, calcula además la carga de ese atleta.
 *   · `deshacerImportacionAction`: borra por sello.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { aplicarImportacion, type ResultadoAplicar } from "@/lib/importacion-tp/aplicar-core";
import { calcularCarga, type ResultadoCarga } from "@/lib/importacion-tp/carga-core";
import { leerCruce, type ResultadoCruce } from "@/lib/importacion-tp/cruce-core";
import { deshacerImportacion, type ResultadoDeshacer } from "@/lib/importacion-tp/deshacer-core";
import { CUENTA_VACIA, type ResultadoGuardarAccion } from "@/lib/importacion-tp/sesiones";
import { guardarSesiones } from "@/lib/importacion-tp/sesiones-core";

const MAX_TEXTO = 100_000;

const entradaAplicar = z.object({
  texto: z.string().max(MAX_TEXTO),
  grupoPorDefecto: z.string().max(200).nullable(),
  gruposQueNoSeCrean: z.array(z.string().max(200)).max(200),
  consentimiento: z.object({ declarado: z.boolean(), version: z.string().max(40) }),
  resumen: z.record(z.string().max(40), z.number().finite()).optional(),
  /** Hay ficheros asignados con sesiones por guardar: se admite una importación sin atletas nuevos. */
  conFicheros: z.boolean().optional(),
});

export type EntradaDeLaPantalla = z.input<typeof entradaAplicar>;

const sinEscribir = (error: string): ResultadoAplicar => ({
  ok: false,
  error,
  importacionId: null,
  atletas: [],
  gruposCreados: [],
});

/** Lo que cambia al crear o deshacer: la lista de atletas, los grupos y esta misma pantalla. */
function revalidarTodo(): void {
  revalidatePath("/athletes", "page");
  revalidatePath("/athletes/importar", "page");
  revalidatePath("/athletes/grupos/[id]", "page");
}

export async function aplicarImportacionAction(entrada: EntradaDeLaPantalla): Promise<ResultadoAplicar> {
  const user = await requireUser();
  const valida = entradaAplicar.safeParse(entrada);
  if (!valida.success) {
    return sinEscribir("Lo que ha llegado al servidor no tiene la forma esperada. Recarga la página y vuelve a intentarlo.");
  }
  const supabase = await createClient();
  const r = await aplicarImportacion(supabase, user.id, valida.data);
  // Aunque falle a medias, lo escrito (y sellado) ya cambia lo que hay que pintar.
  if (r.ok || r.importacionId) revalidarTodo();
  return r;
}

/* ------------------------------------------------------------------ */
/* El cruce de la pasada en seco                                       */
/* ------------------------------------------------------------------ */

/** Cuántos atletas por llamada: cada uno son varias consultas. */
const MAX_ATLETAS_DEL_CRUCE = 50;

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const entradaCruce = z.object({
  atletaIds: z.array(z.uuid()).min(1).max(MAX_ATLETAS_DEL_CRUCE),
  desde: dia,
  hasta: dia,
});

/**
 * Lo que cada atleta (que ya existe) tiene en Strava, intervals.icu y
 * TrainingPeaks entre `desde` y `hasta`, y sus umbrales de hoy. Solo lee.
 */
export async function cruceAction(atletaIds: string[], desde: string, hasta: string): Promise<ResultadoCruce> {
  const user = await requireUser();
  const valida = entradaCruce.safeParse({ atletaIds, desde, hasta });
  if (!valida.success || valida.data.desde > valida.data.hasta) {
    return { ok: false, error: "Lo que ha llegado al servidor no tiene la forma esperada. Recarga la página y vuelve a intentarlo." };
  }
  const supabase = await createClient();
  return leerCruce(supabase, user.id, valida.data.atletaIds, valida.data.desde, valida.data.hasta);
}

/* ------------------------------------------------------------------ */
/* Guardar las sesiones                                                */
/* ------------------------------------------------------------------ */

/** Sesiones por llamada: el servidor las inserta de 500 en 500. */
const MAX_SESIONES_POR_LLAMADA = 500;

const sesion = z.object({
  orden: z.number().int().min(1).max(10_000),
  // Las columnas del CSV por su nombre (45 como mucho); el servidor se queda solo con las de la lista firmada.
  crudo: z
    .record(z.string().max(60), z.string().max(30_000))
    .refine((c) => Object.keys(c).length <= 100, "demasiadas columnas"),
});

const entradaGuardar = z.object({
  importacionId: z.uuid(),
  atletaId: z.uuid(),
  filas: z.array(sesion).min(1).max(MAX_SESIONES_POR_LLAMADA),
  ultimo: z.boolean(),
});

/**
 * Guarda un trozo de filas de un atleta bajo una importación: lo HECHO como
 * actividades y lo PLANIFICADO en el corpus (`sesiones-core.ts`). Con `ultimo`
 * (el último trozo de ese atleta) calcula además NUESTRO TSS de las que van
 * solas y devuelve la cuenta (`carga-core.ts`). Reintentar no duplica: lo que
 * ya estaba cuenta como «ya estaba».
 */
export async function guardarSesionesAction(
  importacionId: string,
  atletaId: string,
  filas: Array<{ orden: number; crudo: Record<string, string> }>,
  ultimo: boolean,
): Promise<ResultadoGuardarAccion> {
  const user = await requireUser();
  const valida = entradaGuardar.safeParse({ importacionId, atletaId, filas, ultimo });
  if (!valida.success) {
    return {
      ok: false,
      error: "Lo que ha llegado al servidor no tiene la forma esperada. Reintenta; si sigue igual, recarga la página.",
      ...CUENTA_VACIA,
    };
  }
  const supabase = await createClient();
  const g = await guardarSesiones(supabase, user.id, valida.data.importacionId, valida.data.atletaId, valida.data.filas);
  if (!g.ok) return g;

  let carga: ResultadoCarga | null = null;
  let errorDeCarga: string | null = null;
  if (valida.data.ultimo) {
    const c = await calcularCarga(supabase, user.id, valida.data.importacionId, valida.data.atletaId);
    if (c.ok) {
      const { ok: _ok, ...resto } = c;
      void _ok;
      carga = resto;
    } else {
      errorDeCarga = `${c.error} Las sesiones están guardadas; puedes recalcular su carga con «Recalcular TSS» en la ficha del atleta.`;
    }
  }
  return { ...g, carga, errorDeCarga };
}

export async function deshacerImportacionAction(importacionId: string): Promise<ResultadoDeshacer> {
  const user = await requireUser();
  if (!z.uuid().safeParse(importacionId).success) {
    return { ok: false, error: "No encuentro esa importación." };
  }
  const supabase = await createClient();
  const r = await deshacerImportacion(supabase, user.id, importacionId);
  // Un fallo puede haber devuelto los grupos a como estaban antes de parar.
  revalidarTodo();
  return r;
}
