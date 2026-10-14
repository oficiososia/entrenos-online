/**
 * carreras-queries.ts — Lecturas de las carreras para PANTALLA:
 *   · `leerCalendarioDeCarreras` — el calendario del entrenador (/carreras):
 *     cada carrera con quién va (grupos y atletas, con su prioridad y por qué
 *     va), quién no va y por qué, y los atletas y grupos para apuntar.
 *   · `infoDeCarreras` — los datos de la carrera (lugar, fechas, enlace,
 *     días) de unas participaciones, para las fichas del atleta y del grupo.
 * El motor no lee de aquí: lee de `leer-carreras.ts`. El «quién va» sale de
 * `subgruposPorCarrera`, la MISMA regla que el motor.
 *
 * Dos estados, nunca uno: `activo`, y `error` (no se pudo leer: se dice, no
 * se enseña «sin carreras»).
 * Cliente estructural (`SupabaseLike`): corre en Next y en tests.
 */

import { fetchGruposDelEntrenador } from "@/lib/grupos/grupos-queries";
import type { SupabaseLike } from "@/lib/grupos/pertenencia";
import { COLUMNAS_CARRERA, type Carrera } from "./carrera";
import {
  subgruposPorCarrera,
  type ParticipacionDeCalendario,
  type PertenenciaDeCalendario,
  type SubgrupoDeCarrera,
} from "./carreras-efectivas";
import { diasPorDefecto, type TipoTransicion } from "./ventana-de-carrera";

export interface ParticipacionVista extends ParticipacionDeCalendario {
  notes: string | null;
  dias_afinamiento: number | null;
  dias_transicion: number | null;
  tipo_transicion: TipoTransicion | null;
}

export interface AtletaDelCalendario {
  id: string;
  nombre: string;
  esPrueba: boolean;
}

export interface GrupoDelCalendario {
  id: string;
  nombre: string;
  color: string;
  miembros: string[];
}

export interface CarreraDelCalendario extends Carrera {
  participaciones: ParticipacionVista[];
  subgrupo: SubgrupoDeCarrera;
  /** Los días que tendría sin fijar (por la prioridad más alta de quien va). */
  porDefecto: { afinamiento: number; transicion: number; prioridad: "A" | "B" | "C" };
}

export type CalendarioDeCarreras =
  | {
      estado: "activo";
      carreras: CarreraDelCalendario[];
      atletas: AtletaDelCalendario[];
      grupos: GrupoDelCalendario[];
      /** Sin la migración de grupos: los grupos no se pudieron leer (no es «no hay»). */
      gruposPendientes: boolean;
    }
  | { estado: "error"; mensaje: string };

const COLUMNAS_PARTICIPACION =
  "id, carrera_id, athlete_id, group_id, priority, participa, notes, periodization_id, dias_afinamiento, dias_transicion, tipo_transicion, event_date, name";

const VACIO: SubgrupoDeCarrera = { van: [], noVan: [], grupos: [] };

function mejorPrioridad(ps: readonly string[]): "A" | "B" | "C" {
  if (ps.includes("A")) return "A";
  if (ps.includes("B")) return "B";
  return "C";
}

function conPorDefecto(c: Carrera, participaciones: ParticipacionVista[], subgrupo: SubgrupoDeCarrera): CarreraDelCalendario {
  const prioridad = mejorPrioridad([
    ...subgrupo.van.map((v) => v.prioridad),
    ...participaciones.filter((p) => p.participa !== false).map((p) => p.priority),
  ]);
  const d = diasPorDefecto(prioridad, c.distancia);
  return { ...c, participaciones, subgrupo, porDefecto: { afinamiento: d.afinamiento, transicion: d.transicion, prioridad } };
}

function nombreDe(a: { first_name?: string | null; last_name?: string | null }): string {
  return `${a.first_name ?? ""} ${a.last_name ?? ""}`.trim() || "Atleta";
}

/** El calendario de carreras del entrenador. */
export async function leerCalendarioDeCarreras(supabase: SupabaseLike, coachId: string): Promise<CalendarioDeCarreras> {
  try {
    const [cRes, aRes, grupos] = await Promise.all([
      supabase.from("carreras").select(COLUMNAS_CARRERA).eq("coach_id", coachId).order("fecha", { ascending: true }),
      supabase
        .from("athletes")
        .select("id, first_name, last_name, is_test")
        .eq("coach_id", coachId)
        .order("first_name", { ascending: true }),
      fetchGruposDelEntrenador(supabase),
    ]);
    if (aRes.error) return { estado: "error", mensaje: aRes.error.message ?? "No se pudieron leer los atletas." };
    if (grupos.estado === "error") return { estado: "error", mensaje: grupos.mensaje };

    const atletas: AtletaDelCalendario[] = ((aRes.data ?? []) as Array<{
      id: string;
      first_name: string | null;
      last_name: string | null;
      is_test?: boolean | null;
    }>).map((a) => ({ id: a.id, nombre: nombreDe(a), esPrueba: a.is_test === true }));
    const gruposVista: GrupoDelCalendario[] =
      grupos.estado === "activo"
        ? grupos.grupos.map((g) => ({ id: g.id, nombre: g.nombre, color: g.color, miembros: g.miembros }))
        : [];
    const pertenencias: PertenenciaDeCalendario[] =
      grupos.estado === "activo"
        ? Object.values(grupos.pertenencias).map((p) => ({
            athleteId: p.athlete_id,
            groupId: p.group_id,
          }))
        : [];
    const base = { atletas, grupos: gruposVista, gruposPendientes: grupos.estado === "pendiente" };

    if (cRes.error) return { estado: "error", mensaje: cRes.error.message ?? "No se pudo leer el calendario." };

    const carreras = (cRes.data ?? []) as Carrera[];
    const ids = carreras.map((c) => c.id);
    const participaciones: ParticipacionVista[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await supabase
        .from("athlete_goal_events")
        .select(COLUMNAS_PARTICIPACION)
        .in("carrera_id", ids.slice(i, i + 200));
      if (error) return { estado: "error", mensaje: error.message ?? "No se pudieron leer las participaciones." };
      participaciones.push(...((data ?? []) as ParticipacionVista[]));
    }
    const subgrupos = subgruposPorCarrera(participaciones, pertenencias);
    return {
      estado: "activo",
      carreras: carreras.map((c) =>
        conPorDefecto(
          { ...c, categorias: c.categorias ?? [] },
          participaciones.filter((p) => p.carrera_id === c.id),
          subgrupos.get(c.id) ?? VACIO,
        ),
      ),
      ...base,
    };
  } catch (err) {
    console.error("[leerCalendarioDeCarreras]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "Error de lectura" };
  }
}

/* -------------------------------------------------------------------------- */
/* Lo de la carrera para las fichas                                            */
/* -------------------------------------------------------------------------- */

/** Lo que una ficha enseña de la carrera de una participación. */
export interface InfoDeCarrera {
  id: string;
  lugar: string | null;
  fecha_fin: string | null;
  enlace: string | null;
  distancia_oficial: string | null;
  por_equipos: boolean;
  /** Cuántos participantes tiene (atletas + grupos, sin bajas). */
  participantes: number;
}

/**
 * Los datos de carrera de unas participaciones (por su `carrera_id`).
 * FAIL-SOFT: con error, el mapa vacío (la ficha enseña la participación sin
 * lo de la carrera).
 */
export async function infoDeCarreras(
  supabase: SupabaseLike,
  carreraIds: readonly (string | null | undefined)[],
): Promise<Map<string, InfoDeCarrera>> {
  const out = new Map<string, InfoDeCarrera>();
  const ids = [...new Set(carreraIds.filter((x): x is string => typeof x === "string" && x.length > 0))];
  if (ids.length === 0) return out;
  try {
    const [cRes, pRes] = await Promise.all([
      supabase.from("carreras").select("id, lugar, fecha_fin, enlace, distancia_oficial, por_equipos").in("id", ids),
      supabase.from("athlete_goal_events").select("carrera_id, participa").in("carrera_id", ids),
    ]);
    if (cRes.error) return out;
    const cuenta = new Map<string, number>();
    for (const p of (pRes.error ? [] : (pRes.data ?? [])) as Array<{ carrera_id: string; participa: boolean | null }>) {
      if (p.participa === false) continue;
      cuenta.set(p.carrera_id, (cuenta.get(p.carrera_id) ?? 0) + 1);
    }
    for (const c of (cRes.data ?? []) as Array<Omit<InfoDeCarrera, "participantes">>) {
      out.set(c.id, { ...c, por_equipos: c.por_equipos === true, participantes: cuenta.get(c.id) ?? 0 });
    }
  } catch {
    /* fail-soft */
  }
  return out;
}

/**
 * Las carreras de tu calendario a partir de `desde` (YYYY-MM-DD) a las que se
 * puede apuntar a un atleta desde su ficha, sin las que ya cuentan para él
 * (`excluir`: sus carreras y las de su grupo). FAIL-SOFT: con error, lista
 * vacía (la ficha no enseña el selector).
 */
export async function carrerasParaApuntar(
  supabase: SupabaseLike,
  coachId: string,
  desde: string,
  excluir: readonly (string | null | undefined)[],
): Promise<Array<{ id: string; nombre: string; fecha: string }>> {
  try {
    const { data, error } = await supabase
      .from("carreras")
      .select("id, nombre, fecha")
      .eq("coach_id", coachId)
      .gte("fecha", desde)
      .order("fecha", { ascending: true })
      .limit(200);
    if (error) return [];
    const fuera = new Set(excluir.filter((x): x is string => typeof x === "string"));
    return ((data ?? []) as Array<{ id: string; nombre: string; fecha: string }>).filter((c) => !fuera.has(c.id));
  } catch {
    return [];
  }
}
