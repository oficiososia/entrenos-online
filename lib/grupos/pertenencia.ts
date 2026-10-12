/**
 * pertenencia.ts — A qué grupo pertenece un atleta (y en qué tiene excepción),
 * leído de BD, y las dos lecturas que el MOTOR necesita para que «manda el
 * grupo» sea verdad:
 *   · `fetchPertenencia` — la fila de `athlete_group_members` + su grupo.
 *   · `leerObjetivosEfectivos` — las carreras A/B/C que cuentan para un atleta
 *     (las suyas o las de su grupo, según `objetivosEfectivos`), con la MISMA
 *     forma `{ data, error }` que la consulta directa a `athlete_goal_events`
 *     que sustituye; así engancharla es cambiar una llamada, no reescribir.
 *
 * Quién las llama: el alta (`createPeriodization`, `getAthleteProfileLite`),
 * la Foto (`foto-fill-core`, `fetch-foto-core`), el volumen
 * (`seed-plan-volume-core`), la reserva del día de carrera, los diales, la
 * re-siembra de zonas, clonar, el troceado de bloques, la proyección ATP y el
 * ciclo (`ciclo-de-recuperacion.ts`).
 *
 * ── FAIL-SOFT, Y SIN LA MIGRACIÓN ───────────────────────────────────────────
 * Cliente estructural (`SupabaseLike`) y nada de `server-only`: corre en
 * Next, en tests con mocks y en scripts. Cualquier fallo al leer la
 * pertenencia (tabla sin aplicar 42P01/PGRST205, columna 42703, mock que no
 * la conoce, excepción) ⇒ `null` ⇒ «no está en ningún grupo» ⇒ el motor hace
 * exactamente lo de antes. Un fallo de lectura nunca inventa un grupo.
 * Las carreras PROPIAS se leen igual que siempre y su error se devuelve tal
 * cual (cada llamante ya sabe qué hacer con él).
 */

import { isMissingColumnError, isMissingRelationError } from "@/lib/periodization/validation-queue";
import { objetivosEfectivos, type GrupoRef, type OrigenHerencia } from "./quien-manda";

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
  /** Horas/semana de referencia. Las resuelve `horasDelBloque` (horas-del-bloque.ts). */
  weekly_hours_target: number | null;
}

export interface PertenenciaAGrupo {
  grupo: GrupoHeredable;
  /** Excepciones explícitas del atleta: true = manda su ficha. */
  excepciones: { ciclo: boolean; objetivos: boolean; diasHoras: boolean };
}

/** Columnas de la pertenencia + su grupo embebido (una consulta). */
export const COLUMNAS_PERTENENCIA =
  "athlete_id, group_id, ciclo_propio, objetivos_propios, dias_horas_propios, athlete_groups ( id, name, color, recovery_cycle_weeks, available_days, weekly_hours_target )";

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
    },
    excepciones: {
      ciclo: r.ciclo_propio === true,
      objetivos: r.objetivos_propios === true,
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
    const { data, error } = await supabase
      .from("athlete_group_members")
      .select(COLUMNAS_PERTENENCIA)
      .eq("athlete_id", athleteId)
      .maybeSingle();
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

/** Lo que devuelve `leerObjetivosEfectivos`: la forma de siempre + el porqué. */
export interface ObjetivosLeidos<T> {
  data: T[] | null;
  error: { code?: string; message: string } | null;
  origen: OrigenHerencia;
  pertenencia: PertenenciaAGrupo | null;
  /** Propias que no cuentan mientras manda el grupo (para enseñarlas). */
  propiasSinUso: T[];
}

function conColumnasDeHerencia(columnas: string): string {
  const tiene = (c: string) => new RegExp(`(^|[\\s,])${c}([\\s,]|$)`).test(columnas);
  const extra = ["periodization_id", "event_date"].filter((c) => !tiene(c));
  return extra.length > 0 ? `${columnas}, ${extra.join(", ")}` : columnas;
}

/**
 * Las carreras A/B/C que CUENTAN para un atleta — sustituto directo de
 *   supabase.from("athlete_goal_events").select(columnas).eq("athlete_id", id)
 * en los sitios que generan o progresan. Devuelve las filas con las columnas
 * pedidas (más `periodization_id` y `event_date`, que la herencia necesita).
 * Sin grupo, en el orden de la consulta (como antes); mandando el grupo, por
 * fecha ascendente.
 *
 * Las del grupo llegan con `periodization_id = null` y `athlete_id = null`
 * (son del grupo): `selectPlanLinkedEvent` no las tomará por «la carrera de
 * este plan», y `selectPlanTargetEvent` las elegirá por cercanía de fecha —
 * que es exactamente lo que hace hoy con una carrera del atleta sin vincular.
 *
 * Si ya se tiene la pertenencia (p. ej. la ficha la leyó), se pasa en
 * `opts.pertenencia` y no se vuelve a consultar.
 */
export async function leerObjetivosEfectivos<T = unknown>(
  supabase: SupabaseLike,
  athleteId: string,
  columnas: string,
  opts: { pertenencia?: PertenenciaAGrupo | null } = {},
): Promise<ObjetivosLeidos<T>> {
  const cols = conColumnasDeHerencia(columnas);
  const [propiasRes, pertenencia] = await Promise.all([
    supabase.from("athlete_goal_events").select(cols).eq("athlete_id", athleteId),
    opts.pertenencia !== undefined ? Promise.resolve(opts.pertenencia) : fetchPertenencia(supabase, athleteId),
  ]);
  const { data: propiasData, error } = (propiasRes ?? {}) as {
    data: T[] | null;
    error: { code?: string; message?: string } | null;
  };
  if (error) {
    const e = { code: error.code, message: error.message ?? "Error de lectura" };
    return { data: null, error: e, origen: "ficha", pertenencia, propiasSinUso: [] };
  }
  const propias = (propiasData ?? []) as Array<T & { periodization_id?: string | null; event_date?: string | null }>;

  let delGrupo: typeof propias = [];
  if (pertenencia && !pertenencia.excepciones.objetivos) {
    try {
      const { data: gData, error: gErr } = await supabase
        .from("athlete_goal_events")
        .select(cols)
        .eq("group_id", pertenencia.grupo.id);
      if (gErr) {
        if (!esGruposSinActivar(gErr)) {
          console.warn("[grupos] no se pudieron leer las carreras del grupo; cuentan las del atleta:", gErr.message ?? gErr);
        }
      } else {
        delGrupo = (gData ?? []) as typeof propias;
      }
    } catch {
      delGrupo = [];
    }
  }

  const r = objetivosEfectivos({
    grupo: pertenencia?.grupo ?? null,
    excepcion: pertenencia?.excepciones.objetivos ?? false,
    propias,
    delGrupo,
  });
  return {
    data: r.eventos as T[],
    error: null,
    origen: r.origen,
    pertenencia,
    propiasSinUso: r.propiasSinUso as T[],
  };
}
