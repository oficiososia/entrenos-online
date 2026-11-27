/**
 * Lo que el ENTRENADOR lee de «Preparar carrera» con su sesión (la RLS de la
 * migración 20261127100000 ya lo limita a lo suyo):
 *   · los informes de SUS atletas (`informes_carrera`, nunca los de una
 *     petición pública);
 *   · sus peticiones públicas CONFIRMADAS (correo, carrera, fechas: sin
 *     fichas ni respuestas; REGISTRO.md actividad 11);
 *   · su lista comercial (`destinatarios_comerciales`: correo y carrera
 *     elegida; sin cruzarla con la petición, CHECKLIST.md C-06).
 * Los informes los pinta /carreras (`leerInformesDeMisAtletas`, solo lectura)
 * y su vista `/carreras/informes/[id]`; la bandeja de peticiones, sin pantalla
 * todavía. Sin la migración: `sinActivar`, nunca «no hay nada».
 */
import "server-only";

import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";

import type { ClienteDelCatalogo, LecturaDelCatalogo } from "./catalogo-queries";
import { COLUMNAS_INFORME, informeDeFila, TABLAS_PREPARAR, type InformeDeCarrera } from "./modelo";

export interface PeticionConfirmada {
  id: string;
  email: string;
  catalogo_id: string;
  fecha_carrera: string;
  actualizar_d7: boolean;
  created_at: string;
  confirmado_at: string;
}

export interface DestinatarioComercial {
  id: string;
  email: string;
  carrera_nombre: string | null;
  consentido_en: string;
  confirmado_en: string;
}

/** Las columnas que el entrenador PUEDE pedir (GRANT por columnas). */
export const COLUMNAS_PETICION_ENTRENADOR = "id, email, catalogo_id, fecha_carrera, actualizar_d7, created_at, confirmado_at";
export const COLUMNAS_DESTINATARIO_ENTRENADOR = "id, email, carrera_nombre, consentido_en, confirmado_en";

async function leer<T>(etiqueta: string, consulta: PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>, convertir: (f: Record<string, unknown>) => T): Promise<LecturaDelCatalogo<T[]>> {
  try {
    const { data, error } = await consulta;
    if (error) {
      if (!esSinActivar(error)) console.error(`[preparacion.${etiqueta}]`, error.code, error.message);
      return { ok: false, sinActivar: esSinActivar(error) };
    }
    return { ok: true, datos: ((data ?? []) as Array<Record<string, unknown>>).map(convertir) };
  } catch (e) {
    console.error(`[preparacion.${etiqueta}]`, e);
    return { ok: false, sinActivar: false };
  }
}

/** Los informes de un atleta suyo, del más nuevo al más viejo. */
export function leerInformesDelAtleta(cliente: ClienteDelCatalogo, athleteId: string): Promise<LecturaDelCatalogo<InformeDeCarrera[]>> {
  return leer(
    "informes_del_atleta",
    cliente.from(TABLAS_PREPARAR.informes).select(COLUMNAS_INFORME).eq("athlete_id", athleteId).order("fecha_carrera", { ascending: false }),
    informeDeFila,
  );
}

/** Sus peticiones públicas confirmadas, las más recientes primero. */
export function leerPeticionesConfirmadas(cliente: ClienteDelCatalogo): Promise<LecturaDelCatalogo<PeticionConfirmada[]>> {
  return leer(
    "peticiones",
    cliente.from(TABLAS_PREPARAR.peticiones).select(COLUMNAS_PETICION_ENTRENADOR).order("confirmado_at", { ascending: false }),
    (f) => f as unknown as PeticionConfirmada,
  );
}

/** Su lista comercial (quien le dio permiso para escribirle), por fecha de alta. */
export function leerListaComercial(cliente: ClienteDelCatalogo): Promise<LecturaDelCatalogo<DestinatarioComercial[]>> {
  return leer(
    "lista_comercial",
    cliente.from(TABLAS_PREPARAR.destinatarios).select(COLUMNAS_DESTINATARIO_ENTRENADOR).order("confirmado_en", { ascending: false }),
    (f) => f as unknown as DestinatarioComercial,
  );
}

/** Los informes de TODOS sus atletas con carrera desde `desde` (AAAA-MM-DD), del más próximo al más lejano. */
export function leerInformesDeMisAtletas(cliente: ClienteDelCatalogo, desde: string): Promise<LecturaDelCatalogo<InformeDeCarrera[]>> {
  return leer(
    "informes_de_mis_atletas",
    cliente.from(TABLAS_PREPARAR.informes).select(COLUMNAS_INFORME).not("athlete_id", "is", null).gte("fecha_carrera", desde).order("fecha_carrera", { ascending: true }),
    informeDeFila,
  );
}

/** Un informe de un atleta suyo por id (la RLS deja solo los suyos); `datos: []` si no. */
export function leerInformeDeMiAtleta(cliente: ClienteDelCatalogo, id: string): Promise<LecturaDelCatalogo<InformeDeCarrera[]>> {
  return leer("informe_de_mi_atleta", cliente.from(TABLAS_PREPARAR.informes).select(COLUMNAS_INFORME).eq("id", id).not("athlete_id", "is", null).limit(1), informeDeFila);
}
