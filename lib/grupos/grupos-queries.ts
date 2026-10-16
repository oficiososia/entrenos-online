/**
 * grupos-queries.ts — Lecturas de los grupos para PANTALLA: la sección de
 * grupos de la vista de atletas (`fetchGruposDelEntrenador`) y la ficha de un
 * grupo (`fetchGrupoConDetalle`). El motor no lee de aquí: lee de
 * `pertenencia.ts`.
 *
 * Los llaman `app/(app)/athletes/page.tsx`,
 * `app/(app)/athletes/grupos/[id]/page.tsx` y `app/(app)/athletes/[id]/page.tsx`.
 *
 * Tres estados, nunca dos: `activo`, `pendiente` (la migración
 * 20261012400000 no está aplicada: la pantalla lo dice y nada se rompe) y
 * `error` (no se pudo leer: la pantalla lo dice en vez de enseñar «sin
 * grupos», que sería afirmar algo que no se sabe).
 */

import { leerParticipaciones } from "@/lib/carreras/leer-carreras";
import {
  columnasDelGrupo,
  conRangoDelGrupo,
  esGruposSinActivar,
  type PertenenciaAGrupo,
  type SupabaseLike,
} from "./pertenencia";
import type { PertenenciaCruda } from "./grupos";

export interface GrupoResumen {
  id: string;
  nombre: string;
  color: string;
  recovery_cycle_weeks: number | null;
  available_days: number[] | null;
  /** Horas/semana: referencia, mínimo y máximo (null = no lo fija). */
  weekly_hours_target: number | null;
  min_weekly_hours: number | null;
  max_weekly_hours: number | null;
  /** Ids de sus atletas. */
  miembros: string[];
}

export type GruposDelEntrenador =
  | {
      estado: "activo";
      grupos: GrupoResumen[];
      /** athleteId → su pertenencia (grupo y excepciones). */
      pertenencias: Record<string, PertenenciaCruda>;
    }
  | { estado: "pendiente" }
  | { estado: "error"; mensaje: string };

const COLUMNAS_MIEMBRO = "athlete_id, group_id, ciclo_propio, dias_horas_propios";

interface FilaGrupo {
  id: string;
  name: string;
  color: string | null;
  recovery_cycle_weeks: number | null;
  available_days: number[] | null;
  weekly_hours_target: number | string | null;
  /** Ausentes sin la migración del rango. */
  min_weekly_hours?: number | string | null;
  max_weekly_hours?: number | string | null;
}

function horasONull(v: number | string | null | undefined): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function aResumen(g: FilaGrupo, miembros: string[]): GrupoResumen {
  return {
    id: g.id,
    nombre: g.name,
    color: g.color ?? "gris",
    recovery_cycle_weeks: g.recovery_cycle_weeks ?? null,
    available_days: Array.isArray(g.available_days) && g.available_days.length > 0 ? g.available_days : null,
    weekly_hours_target: horasONull(g.weekly_hours_target),
    min_weekly_hours: horasONull(g.min_weekly_hours),
    max_weekly_hours: horasONull(g.max_weekly_hours),
    miembros,
  };
}

function aPertenencia(r: Record<string, unknown>): PertenenciaCruda {
  return {
    athlete_id: String(r.athlete_id),
    group_id: String(r.group_id),
    ciclo_propio: r.ciclo_propio === true,
    dias_horas_propios: r.dias_horas_propios === true,
  };
}

/**
 * La pertenencia de un atleta en la forma de los resolvedores (`horasDelAtleta`,
 * `diasDelAtleta`, `resolverCicloDeRecuperacion`) a partir de lo que ya trae
 * `fetchGruposDelEntrenador`: la lista de atletas resuelve sin otra consulta.
 * `null` = sin grupo (o su grupo no está en la lista). PURA.
 */
export function pertenenciaDesdeResumen(
  grupos: readonly GrupoResumen[],
  p: PertenenciaCruda | null | undefined,
): PertenenciaAGrupo | null {
  if (!p) return null;
  const g = grupos.find((x) => x.id === p.group_id);
  if (!g) return null;
  return {
    grupo: {
      id: g.id,
      nombre: g.nombre,
      color: g.color,
      recovery_cycle_weeks: g.recovery_cycle_weeks,
      available_days: g.available_days,
      weekly_hours_target: g.weekly_hours_target,
      min_weekly_hours: g.min_weekly_hours,
      max_weekly_hours: g.max_weekly_hours,
    },
    excepciones: { ciclo: p.ciclo_propio, diasHoras: p.dias_horas_propios },
  };
}

/** Todos los grupos del entrenador y quién está en cada uno (RLS acota). */
export async function fetchGruposDelEntrenador(supabase: SupabaseLike): Promise<GruposDelEntrenador> {
  try {
    const [gRes, mRes] = await Promise.all([
      conRangoDelGrupo((conRango) =>
        supabase.from("athlete_groups").select(columnasDelGrupo(conRango)).order("name", { ascending: true }),
      ),
      supabase.from("athlete_group_members").select(COLUMNAS_MIEMBRO),
    ]);
    if (esGruposSinActivar(gRes.error) || esGruposSinActivar(mRes.error)) return { estado: "pendiente" };
    if (gRes.error || mRes.error) {
      const e = gRes.error ?? mRes.error;
      console.error("[fetchGruposDelEntrenador]", e);
      return { estado: "error", mensaje: e?.message ?? "Error de lectura" };
    }
    const pertenencias: Record<string, PertenenciaCruda> = {};
    const miembrosPorGrupo = new Map<string, string[]>();
    for (const raw of (mRes.data ?? []) as Array<Record<string, unknown>>) {
      const p = aPertenencia(raw);
      pertenencias[p.athlete_id] = p;
      const lista = miembrosPorGrupo.get(p.group_id) ?? [];
      lista.push(p.athlete_id);
      miembrosPorGrupo.set(p.group_id, lista);
    }
    const grupos = ((gRes.data ?? []) as FilaGrupo[]).map((g) => aResumen(g, miembrosPorGrupo.get(g.id) ?? []));
    return { estado: "activo", grupos, pertenencias };
  } catch (err) {
    console.error("[fetchGruposDelEntrenador]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "Error de lectura" };
  }
}

/** Una carrera del grupo, con la forma que pinta la tarjeta de carreras. */
export interface CarreraDeGrupo {
  id: string;
  /** La carrera (`carreras.id`). */
  carrera_id?: string | null;
  periodization_id: null;
  event_date: string;
  name: string;
  priority: "A" | "B" | "C";
  sport: string | null;
  distance: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  target_ctl: number | null;
  tsb_target_race_day: number;
}

export interface MiembroDeGrupo {
  athleteId: string;
  nombre: string;
  /** Su ficha (lo que manda si tiene excepción). */
  recovery_cycle_weeks: number | null;
  excepciones: { ciclo: boolean; diasHoras: boolean };
}

export type GrupoConDetalle =
  | {
      estado: "activo";
      grupo: GrupoResumen;
      miembros: MiembroDeGrupo[];
      carreras: CarreraDeGrupo[];
      /** true = no se pudieron leer las carreras (no es «no tiene»). */
      carrerasError: boolean;
    }
  | { estado: "pendiente" }
  | { estado: "no_existe" }
  | { estado: "error"; mensaje: string };

/** La ficha de un grupo: él, sus atletas (con sus excepciones) y sus carreras. */
export async function fetchGrupoConDetalle(supabase: SupabaseLike, grupoId: string): Promise<GrupoConDetalle> {
  try {
    const [gRes, mRes, cRes] = await Promise.all([
      conRangoDelGrupo((conRango) =>
        supabase.from("athlete_groups").select(columnasDelGrupo(conRango)).eq("id", grupoId).maybeSingle(),
      ),
      supabase
        .from("athlete_group_members")
        .select(`${COLUMNAS_MIEMBRO}, athletes ( first_name, last_name, recovery_cycle_weeks )`)
        .eq("group_id", grupoId),
      leerParticipaciones(
        supabase,
        "id, periodization_id, event_date, name, priority, sport, distance, notes, created_at, updated_at, target_ctl, tsb_target_race_day",
        (q) => q.eq("group_id", grupoId).order("event_date", { ascending: true }),
      ),
    ]);
    if (esGruposSinActivar(gRes.error) || esGruposSinActivar(mRes.error)) return { estado: "pendiente" };
    if (gRes.error || mRes.error) {
      const e = gRes.error ?? mRes.error;
      console.error("[fetchGrupoConDetalle]", e);
      return { estado: "error", mensaje: e?.message ?? "Error de lectura" };
    }
    if (!gRes.data) return { estado: "no_existe" };

    const miembros: MiembroDeGrupo[] = ((mRes.data ?? []) as Array<Record<string, unknown>>)
      .map((raw) => {
        const p = aPertenencia(raw);
        const aRaw = Array.isArray(raw.athletes) ? raw.athletes[0] : raw.athletes;
        const a = (aRaw ?? {}) as { first_name?: string | null; last_name?: string | null; recovery_cycle_weeks?: number | null };
        return {
          athleteId: p.athlete_id,
          nombre: `${a.first_name ?? ""} ${a.last_name ?? ""}`.trim() || "Atleta",
          recovery_cycle_weeks: a.recovery_cycle_weeks ?? null,
          excepciones: { ciclo: p.ciclo_propio, diasHoras: p.dias_horas_propios },
        };
      })
      .sort((x, y) => x.nombre.localeCompare(y.nombre, "es"));

    if (cRes.error) console.error("[fetchGrupoConDetalle] carreras", cRes.error);
    const carreras = ((cRes.error ? [] : cRes.data) ?? []) as CarreraDeGrupo[];

    return {
      estado: "activo",
      grupo: aResumen(gRes.data as FilaGrupo, miembros.map((m) => m.athleteId)),
      miembros,
      carreras: carreras.map((c) => ({ ...c, periodization_id: null, tsb_target_race_day: c.tsb_target_race_day ?? 20 })),
      carrerasError: cRes.error != null,
    };
  } catch (err) {
    console.error("[fetchGrupoConDetalle]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "Error de lectura" };
  }
}
