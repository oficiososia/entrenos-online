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
 *   · `guardarEntrenosAction`: de los ficheros de entreno (.FIT) de UN atleta,
 *     solo `{ dia, deporte, duracionS, mmp, np, ritmo }` por fichero (los ficheros se
 *     leen en el navegador); el servidor los casa con sus sesiones guardadas y
 *     guarda la potencia (`entrenos-core.ts`).
 *   · `guardarTrazasAction`: de esos mismos ficheros, el RECORRIDO de los de
 *     bici y carrera al aire libre (la traza resumida, ~11 KB cada una), en
 *     llamadas que no pasan de ~400 KB; el servidor la casa, comprueba su hora
 *     contra el detalle guardado, la guarda y la mide contra los segmentos
 *     (`trazas-core.ts`).
 *   · `guardarCompeticionesAction`: las competiciones detectadas de UN atleta
 *     (las seguras y las que el entrenador marcó en la pasada), como
 *     `{ dia, tipo, duracionMin, tramos, confianza }`; el servidor las guarda
 *     como carreras suyas sin repetir las que ya tiene ese día
 *     (`competiciones-core.ts`).
 *   · `calcularUmbralesDelImportadoAction`: AL TERMINAR de importar a un atleta,
 *     calcula los umbrales de cada temporada de su histórico (la misma función
 *     que el botón «Calcular» de la ficha) y recalcula su TSS. Una petición
 *     aparte por atleta, fail-soft (`umbrales-core.ts`).
 *   · `deshacerImportacionAction`: borra por sello.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { aplicarImportacion, type ResultadoAplicar } from "@/lib/importacion-tp/aplicar-core";
import { calcularCarga, type ResultadoCarga } from "@/lib/importacion-tp/carga-core";
import { guardarCompeticiones, type ResultadoGuardarCompeticiones } from "@/lib/importacion-tp/competiciones-core";
import { leerCruce, type ResultadoCruce } from "@/lib/importacion-tp/cruce-core";
import { deshacerImportacion, type ResultadoDeshacer } from "@/lib/importacion-tp/deshacer-core";
import {
  CUENTA_DE_ENTRENOS_VACIA,
  DETALLES_POR_LLAMADA,
  ENTRENOS_POR_LLAMADA,
  type EntrenoConTraza,
  type ResultadoGuardarEntrenos,
  type ResultadoGuardarTrazas,
} from "@/lib/importacion-tp/entrenos";
import { guardarTrazas } from "@/lib/importacion-tp/trazas-core";
import { guardarEntrenos } from "@/lib/importacion-tp/entrenos-core";
import { guardarDetalles, type ResultadoGuardarDetalles } from "@/lib/importacion-tp/detalles-core";
import { leerDetalleReconstruido } from "@/lib/actividades/detalle-reconstruido";
import { calcularUmbralesDelImportado, type ResultadoUmbralesDelImportado } from "@/lib/importacion-tp/umbrales-core";
import type { EntrenoAEnviar } from "@/lib/importacion-tp/pasada-entrenos";
import { leerMmpGuardada } from "@/lib/actividades/mmp-guardada";
import { leerRitmoGuardado } from "@/lib/actividades/mejores-marcas";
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
  const user = await requireCoach();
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
  conEntrenos: z.array(z.uuid()).max(MAX_ATLETAS_DEL_CRUCE),
});

/**
 * Lo que cada atleta (que ya existe) tiene en Strava, intervals.icu y
 * TrainingPeaks entre `desde` y `hasta`, y sus umbrales de hoy. De los de
 * `conEntrenos` (traen ficheros .FIT), además sus sesiones de TrainingPeaks y
 * cuáles tienen ya su potencia. Solo lee.
 */
export async function cruceAction(
  atletaIds: string[],
  desde: string,
  hasta: string,
  conEntrenos: string[] = [],
): Promise<ResultadoCruce> {
  const user = await requireCoach();
  const valida = entradaCruce.safeParse({ atletaIds, desde, hasta, conEntrenos });
  if (!valida.success || valida.data.desde > valida.data.hasta) {
    return { ok: false, error: "Lo que ha llegado al servidor no tiene la forma esperada. Recarga la página y vuelve a intentarlo." };
  }
  const supabase = await createClient();
  return leerCruce(supabase, user.id, valida.data.atletaIds, valida.data.desde, valida.data.hasta, valida.data.conEntrenos);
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
  const user = await requireCoach();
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

/* ------------------------------------------------------------------ */
/* La potencia de los ficheros de entreno                              */
/* ------------------------------------------------------------------ */

const entreno = z.object({
  dia,
  deporte: z.string().max(40).nullable(),
  duracionS: z.number().int().min(0).max(7 * 86_400).nullable(),
  mmp: z.record(z.string().max(7), z.number()).nullable(),
  // La potencia normalizada del fichero (W), para el TSS de bici. Opcional: una pantalla de antes no la manda.
  np: z.number().int().positive().max(1999).nullable().optional(),
  // Si es carrera, su mejor tiempo por distancia (metros → segundos). Opcional: una pantalla de antes no lo manda.
  ritmo: z.record(z.string().max(7), z.number()).nullable().optional(),
});

const entradaEntrenos = z.object({
  importacionId: z.uuid(),
  atletaId: z.uuid(),
  // La pantalla parte por días enteros en trozos de `ENTRENOS_POR_LLAMADA` (`trocearEntrenos`).
  entrenos: z.array(entreno).min(1).max(ENTRENOS_POR_LLAMADA),
});

/**
 * Guarda la potencia (MMP) de los ficheros de entreno de UN atleta en las
 * sesiones con que casan (`entrenos-core.ts`). Va DESPUÉS de guardar sus
 * sesiones del CSV. Reintentar no duplica: lo que ya estaba cuenta como «ya
 * estaba».
 */
export async function guardarEntrenosAction(
  importacionId: string,
  atletaId: string,
  entrenos: EntrenoAEnviar[],
): Promise<ResultadoGuardarEntrenos> {
  const user = await requireCoach();
  const valida = entradaEntrenos.safeParse({ importacionId, atletaId, entrenos });
  // La MMP y el ritmo se vuelven a leer con su forma estricta (segundos → vatios
  // enteros; metros → segundos enteros): lo que no la tenga no entra.
  const conMmp = valida.success
    ? valida.data.entrenos.map((e) => ({
        ...e,
        mmp: e.mmp === null ? null : leerMmpGuardada(e.mmp),
        ritmo: e.ritmo == null ? null : leerRitmoGuardado(e.ritmo),
      }))
    : null;
  if (
    !valida.success ||
    !conMmp ||
    conMmp.some(
      (e, i) =>
        (e.mmp === null && valida.data.entrenos[i].mmp !== null) ||
        (e.ritmo === null && valida.data.entrenos[i].ritmo != null),
    )
  ) {
    return {
      ok: false,
      error: "Lo que ha llegado al servidor no tiene la forma esperada. Reintenta; si sigue igual, recarga la página.",
      ...CUENTA_DE_ENTRENOS_VACIA,
    };
  }
  const supabase = await createClient();
  return guardarEntrenos(supabase, user.id, valida.data.importacionId, valida.data.atletaId, conMmp);
}

/* ------------------------------------------------------------------ */
/* El detalle de los ficheros de entreno (mapa, parciales…)            */
/* ------------------------------------------------------------------ */

const entradaDetalles = z.object({
  importacionId: z.uuid(),
  atletaId: z.uuid(),
  // La pantalla parte por días enteros en trozos de `DETALLES_POR_LLAMADA`; un día con más va solo.
  entrenos: z
    .array(
      z.object({
        dia,
        deporte: z.string().max(40).nullable(),
        duracionS: z.number().int().min(0).max(7 * 86_400).nullable(),
        detalle: z.unknown(),
      }),
    )
    .min(1)
    .max(DETALLES_POR_LLAMADA * 10),
});

/**
 * Guarda el detalle reconstruido de los ficheros de entreno de UN atleta en
 * las sesiones con que casan (`detalles-core.ts`). Va DESPUÉS de la potencia y
 * es accesorio: sin la migración, `sinTabla`. Lo que no tenga la forma
 * (`leerDetalleReconstruido`) viaja como «sin detalle» (sigue ocupando su
 * sesión al casar).
 */
export async function guardarDetallesAction(
  importacionId: string,
  atletaId: string,
  entrenos: Array<{ dia: string; deporte: string | null; duracionS: number | null; detalle: unknown }>,
): Promise<ResultadoGuardarDetalles> {
  const user = await requireCoach();
  const valida = entradaDetalles.safeParse({ importacionId, atletaId, entrenos });
  if (!valida.success) {
    return { ok: false, error: "Lo que ha llegado al servidor no tiene la forma esperada. Reintenta; si sigue igual, recarga la página." };
  }
  const supabase = await createClient();
  return guardarDetalles(
    supabase,
    user.id,
    valida.data.importacionId,
    valida.data.atletaId,
    valida.data.entrenos.map((e) => ({ dia: e.dia, deporte: e.deporte, duracionS: e.duracionS, detalle: leerDetalleReconstruido(e.detalle) })),
  );
}

/* ------------------------------------------------------------------ */
/* Los recorridos de los ficheros de entreno (la traza resumida)       */
/* ------------------------------------------------------------------ */

const grados = (tope: number) => z.number().min(-tope).max(tope);

/** La fila de `actividad_trazas` sin sus ids: lo que arma `trazaDelFichero` en el navegador. */
const traza = z.object({
  version: z.number().int().min(1).max(99),
  polilinea: z.string().min(4).max(60_000),
  canales: z.record(z.string().max(12), z.string().max(250_000)).refine((c) => Object.keys(c).length <= 12, "demasiados canales"),
  min_lat: grados(90),
  min_lon: grados(180),
  max_lat: grados(90),
  max_lon: grados(180),
});

const entradaTrazas = z.object({
  importacionId: z.uuid(),
  atletaId: z.uuid(),
  // La pantalla parte por días enteros sin pasar de `BYTES_DE_TRAZAS_POR_LLAMADA`; el tope del número es un seguro.
  entrenos: z
    .array(
      z.object({
        dia,
        deporte: z.string().max(40).nullable(),
        duracionS: z.number().int().min(0).max(7 * 86_400).nullable(),
        inicioMs: z.number().finite(),
        traza: traza.nullable(),
      }),
    )
    .min(1)
    .max(ENTRENOS_POR_LLAMADA),
});

/**
 * Guarda el recorrido (la traza resumida) de los ficheros de bici y carrera al
 * aire libre de UN atleta en las sesiones con que casan, y lo mide contra sus
 * segmentos (`trazas-core.ts`). Va DESPUÉS del detalle (la hora de una traza
 * es la del detalle guardado) y es accesorio: sin la migración, `sinColumna`.
 * Reintentar no duplica.
 */
export async function guardarTrazasAction(importacionId: string, atletaId: string, entrenos: EntrenoConTraza[]): Promise<ResultadoGuardarTrazas> {
  const user = await requireCoach();
  const valida = entradaTrazas.safeParse({ importacionId, atletaId, entrenos });
  if (!valida.success) {
    return { ok: false, error: "Lo que ha llegado al servidor no tiene la forma esperada. Reintenta; si sigue igual, recarga la página." };
  }
  const supabase = await createClient();
  const r = await guardarTrazas(supabase, user.id, valida.data.importacionId, valida.data.atletaId, valida.data.entrenos);
  // Los pasos nuevos cambian la ficha de sus segmentos y la pestaña del atleta.
  if (r.ok && r.pasos > 0) {
    revalidatePath("/athletes/segmentos", "layout");
    revalidatePath(`/athletes/${valida.data.atletaId}`, "layout");
  }
  return r;
}

/* ------------------------------------------------------------------ */
/* Las competiciones detectadas                                        */
/* ------------------------------------------------------------------ */

/** Más que esto en una importación de UN atleta no son competiciones: es un error. */
const MAX_COMPETICIONES = 200;

const competicion = z.object({
  dia,
  tipo: z.enum(["triatlon", "duatlon", "carrera_a_pie"]),
  duracionMin: z.number().int().min(0).max(7 * 24 * 60),
  tramos: z.string().regex(/^[NBC](-[NBC]){0,9}$/),
  confianza: z.enum(["alta", "media", "baja"]),
});

const entradaCompeticiones = z.object({
  importacionId: z.uuid(),
  atletaId: z.uuid(),
  competiciones: z.array(competicion).min(1).max(MAX_COMPETICIONES),
});

/**
 * Guarda las competiciones detectadas de UN atleta como carreras suyas
 * (prioridad C), sin repetir las que ya tiene ese día. Va DESPUÉS de sus
 * sesiones. Reintentar no duplica.
 */
export async function guardarCompeticionesAction(
  importacionId: string,
  atletaId: string,
  competiciones: z.input<typeof competicion>[],
): Promise<ResultadoGuardarCompeticiones> {
  const user = await requireCoach();
  const valida = entradaCompeticiones.safeParse({ importacionId, atletaId, competiciones });
  if (!valida.success) {
    return {
      ok: false,
      error: "Lo que ha llegado al servidor no tiene la forma esperada. Reintenta; si sigue igual, recarga la página.",
      guardadas: 0,
      yaEstaban: 0,
    };
  }
  const supabase = await createClient();
  const r = await guardarCompeticiones(supabase, user.id, valida.data.importacionId, valida.data.atletaId, valida.data.competiciones);
  if (r.guardadas > 0) {
    revalidatePath("/competiciones/carreras", "page");
    revalidatePath("/athletes/[id]", "page");
  }
  return r;
}

/* ------------------------------------------------------------------ */
/* Los umbrales del histórico recién importado                         */
/* ------------------------------------------------------------------ */

const entradaUmbrales = z.object({ importacionId: z.uuid(), atletaId: z.uuid() });

/**
 * Calcula los umbrales de cada temporada del histórico de UN atleta y recalcula
 * su TSS (`umbrales-core.ts`, que llama a la misma función que el botón
 * «Calcular» de la ficha). Va DESPUÉS de sus sesiones, su potencia y sus
 * competiciones. No pisa lo que el entrenador corrigió a mano. Si falla,
 * devuelve el error (la importación sigue siendo buena).
 */
export async function calcularUmbralesDelImportadoAction(
  importacionId: string,
  atletaId: string,
): Promise<ResultadoUmbralesDelImportado> {
  const user = await requireCoach();
  const valida = entradaUmbrales.safeParse({ importacionId, atletaId });
  if (!valida.success) {
    return { ok: false, error: "Lo que ha llegado al servidor no tiene la forma esperada. Recarga la página." };
  }
  const supabase = await createClient();
  const r = await calcularUmbralesDelImportado(supabase, user.id, valida.data.importacionId, valida.data.atletaId);
  if (r.ok) {
    // La ficha entera: su cabecera y todas sus pestañas (PMC, Carga…).
    revalidatePath(`/athletes/${valida.data.atletaId}`, "layout");
  }
  return r;
}

export async function deshacerImportacionAction(importacionId: string): Promise<ResultadoDeshacer> {
  const user = await requireCoach();
  if (!z.uuid().safeParse(importacionId).success) {
    return { ok: false, error: "No encuentro esa importación." };
  }
  const supabase = await createClient();
  const r = await deshacerImportacion(supabase, user.id, importacionId);
  // Un fallo puede haber devuelto los grupos a como estaban antes de parar.
  revalidarTodo();
  return r;
}
