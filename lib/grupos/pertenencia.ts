/**
 * pertenencia.ts — A qué grupo pertenece un atleta (y en qué tiene excepción),
 * leído de BD: `fetchPertenencia` (la fila de `athlete_group_members` + su
 * grupo). Las carreras que cuentan para un atleta (las de su grupo ∪ las
 * suyas) las lee `lib/carreras/leer-carreras.ts`, que usa esta pertenencia.
 *
 * Quién la llama: las carreras (`lib/carreras/leer-carreras.ts`), el ciclo
 * (`ciclo-de-recuperacion.ts`), las horas y días (`horas-del-bloque.ts`), la
 * Foto, el volumen, clonar y las fichas.
 *
 * ── FAIL-SOFT, Y SIN LA MIGRACIÓN ───────────────────────────────────────────
 * Cliente estructural (`SupabaseLike`) y nada de `server-only`: corre en
 * Next, en tests con mocks y en scripts. Cualquier fallo al leer la
 * pertenencia (tabla sin aplicar 42P01/PGRST205, columna 42703, mock que no
 * la conoce, excepción) ⇒ `null` ⇒ «no está en ningún grupo» ⇒ el motor hace
 * exactamente lo de antes. Un fallo de lectura nunca inventa un grupo.
 *
 * ── EL RANGO DE HORAS DEL GRUPO (migración 20261016210000) ──────────────────
 * El grupo decide las horas con la MISMA forma que la ficha: referencia,
 * mínimo y máximo. Las columnas `min_weekly_hours`/`max_weekly_hours` pueden
 * no estar aplicadas: `conRangoDelGrupo` las pide y, si la base responde 42703
 * por ellas, lo recuerda (una vez por proceso) y lee sin ellas — el grupo
 * queda «sin mínimo ni máximo», nunca «sin grupo». TODA lectura de
 * `athlete_groups` con sus horas pasa por `columnasDelGrupo` + esa función.
 */

import { isMissingColumnError, isMissingRelationError } from "@/lib/periodization/validation-queue";
import type { GrupoRef } from "./quien-manda";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/** Lo que el grupo decide y sus miembros heredan. */
export interface GrupoHeredable extends GrupoRef {
  /** N del patrón «N+1». null = el grupo no lo decide. */
  recovery_cycle_weeks: number | null;
  /** Días de referencia (1=lunes … 7=domingo). Los resuelve `diasDelAtleta` (horas-del-bloque.ts). */
  available_days: number[] | null;
  /**
   * Horas/semana del grupo: referencia, mínimo y máximo (null = no lo fija).
   * Las resuelve `horasDelAtleta` (horas-del-bloque.ts), los tres juntos.
   */
  weekly_hours_target: number | null;
  min_weekly_hours: number | null;
  max_weekly_hours: number | null;
}

export interface PertenenciaAGrupo {
  grupo: GrupoHeredable;
  /** Excepciones explícitas del atleta: true = manda su ficha. */
  excepciones: { ciclo: boolean; diasHoras: boolean };
}

/* -------------------------------------------------------------------------- */
/* Columnas, con y sin el rango de horas                                       */
/* -------------------------------------------------------------------------- */

/** La migración que añade el mínimo y el máximo del grupo. */
export const MIGRACION_RANGO_DEL_GRUPO = "supabase/migrations/20261016210000_horas_del_grupo_rango.sql";

/** Lo que el grupo decide y sus atletas heredan, como columnas de `athlete_groups`. */
export function columnasDelGrupo(conRango: boolean): string {
  return `id, name, color, recovery_cycle_weeks, available_days, weekly_hours_target${conRango ? ", min_weekly_hours, max_weekly_hours" : ""}`;
}

/** Columnas de la pertenencia + su grupo embebido (una consulta). */
export function columnasPertenencia(conRango: boolean): string {
  return `athlete_id, group_id, ciclo_propio, dias_horas_propios, athlete_groups ( ${columnasDelGrupo(conRango)} )`;
}

/** ¿Este error es «aún no existen el mínimo/máximo del grupo»? */
export function faltaElRangoDelGrupo(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  return (code === "42703" || code === "PGRST204") && /(min|max)_weekly_hours/.test(error.message ?? "");
}

let rangoDelGrupoSinMigrar = false;

/** Solo para tests: olvida lo detectado. */
export function olvidarDeteccionDelRangoDelGrupo(): void {
  rangoDelGrupoSinMigrar = false;
}

/**
 * Hace la consulta pidiendo el rango del grupo; si la base no lo tiene (42703
 * por esas columnas), lo recuerda y la repite sin él. Una vez detectado, las
 * siguientes van directas sin el rango.
 */
export interface RespuestaDeLectura {
  data: unknown;
  error: { code?: string | null; message?: string | null } | null;
}

export async function conRangoDelGrupo(
  consulta: (conRango: boolean) => PromiseLike<RespuestaDeLectura>,
): Promise<RespuestaDeLectura> {
  if (!rangoDelGrupoSinMigrar) {
    const r = await consulta(true);
    if (!faltaElRangoDelGrupo(r.error)) return r;
    rangoDelGrupoSinMigrar = true;
  }
  return consulta(false);
}

/** ¿Este error significa «la migración de grupos no está aplicada»? */
export function esGruposSinActivar(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  const e = { code: error.code ?? "", message: error.message ?? "" };
  return isMissingRelationError(e) || isMissingColumnError(e);
}

function numeroONull(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Convierte una fila cruda de `athlete_group_members` (con `athlete_groups`
 * embebido) en `PertenenciaAGrupo`. `null` si la fila no tiene la forma
 * esperada — defensivo a propósito: un mock o una respuesta rara no puede
 * colar un grupo.
 */
export function parsearPertenencia(row: unknown): PertenenciaAGrupo | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const r = row as Record<string, unknown>;
  if (typeof r.group_id !== "string") return null;
  const gRaw = Array.isArray(r.athlete_groups) ? r.athlete_groups[0] : r.athlete_groups;
  if (!gRaw || typeof gRaw !== "object") return null;
  const g = gRaw as Record<string, unknown>;
  if (typeof g.id !== "string" || typeof g.name !== "string") return null;
  const dias = Array.isArray(g.available_days)
    ? (g.available_days as unknown[]).map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7)
    : null;
  return {
    grupo: {
      id: g.id,
      nombre: g.name,
      color: typeof g.color === "string" ? g.color : "gris",
      recovery_cycle_weeks: numeroONull(g.recovery_cycle_weeks),
      available_days: dias && dias.length > 0 ? dias : null,
      weekly_hours_target: numeroONull(g.weekly_hours_target),
      min_weekly_hours: numeroONull(g.min_weekly_hours),
      max_weekly_hours: numeroONull(g.max_weekly_hours),
    },
    excepciones: {
      ciclo: r.ciclo_propio === true,
      diasHoras: r.dias_horas_propios === true,
    },
  };
}

/**
 * La pertenencia de un atleta. FAIL-SOFT por contrato: sin tabla, error,
 * forma rara o excepción ⇒ `null` («no está en ningún grupo»).
 */
export async function fetchPertenencia(
  supabase: SupabaseLike,
  athleteId: string | null | undefined,
): Promise<PertenenciaAGrupo | null> {
  if (!athleteId) return null;
  try {
    const { data, error } = await conRangoDelGrupo((conRango) =>
      supabase.from("athlete_group_members").select(columnasPertenencia(conRango)).eq("athlete_id", athleteId).maybeSingle(),
    );
    if (error) {
      if (!esGruposSinActivar(error)) {
        console.warn("[grupos] no se pudo leer la pertenencia; se resuelve sin grupo:", error.message ?? error);
      }
      return null;
    }
    return parsearPertenencia(data);
  } catch {
    return null;
  }
}
