/**
 * errores-de-esquema.ts — ¿el error de PostgREST dice que FALTA una columna o
 * una tabla? Los dos detectores con los que el código degrada sin romper
 * mientras una migración está sin aplicar (fail-soft «pendiente»).
 *
 * Vivían en `lib/periodization/validation-queue.ts`, la cola «Por validar»,
 * que se borró en la limpieza de la periodización (20-dic-2026, decisión 19);
 * se mudaron aquí, a un sitio neutro, porque los usa media app (periodización,
 * grupos, atletas, mensajes, temporada, biblioteca).
 *
 * Módulo plano: sin `"use client"` ni `"server-only"`, y su único import es
 * `import type` (se borra al compilar). Así lo pueden importar Server
 * Components, Client Components y los scripts de `scripts/eval` por igual.
 */
import type { PostgrestError } from "@supabase/supabase-js";

/**
 * true si el error de Postgres/PostgREST significa "columna inexistente"
 * (SQLSTATE 42703 `undefined_column`) O "columna ausente del caché de esquema
 * de PostgREST" (`PGRST204` — mismo efecto práctico: el INSERT/UPDATE que
 * menciona esa columna falla entero, aunque la columna SÍ exista ya en
 * Postgres y solo falte que PostgREST recargue su caché tras un `ALTER
 * TABLE`). Es el código que en la práctica devuelve PostgREST justo después
 * de aplicar una migración, mientras su caché de esquema no se ha recargado.
 */
export function isMissingColumnError(
  error: Pick<PostgrestError, "code" | "message"> | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  return /column .*does not exist/i.test(error.message ?? "");
}

/**
 * true si el error significa "la TABLA/vista no existe" (SQLSTATE 42P01
 * `undefined_table`; PostgREST además responde PGRST205 "Could not find the
 * table … in the schema cache" cuando el esquema aún no se ha recargado).
 *
 * HERMANA de `isMissingColumnError`, NO una ampliación de ella: 42703 y 42P01
 * son errores distintos y quien reintenta "sin la columna" NO puede reintentar
 * "sin la tabla". Mezclarlos haría que un fallback de columna se tragara en
 * silencio una tabla ausente.
 */
export function isMissingRelationError(
  error: Pick<PostgrestError, "code" | "message"> | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  return /relation .* does not exist|could not find the table/i.test(error.message ?? "");
}
