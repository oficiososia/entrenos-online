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
 * Tres estados, nunca dos: `activo`; `pendiente` (la migración
 * 20261014100000 no está aplicada: la pantalla lo dice y enseña, en solo
 * lectura, las carreras de hoy agrupadas como las agruparía la migración); y
 * `error` (no se pudo leer: se dice, no se enseña «sin carreras»).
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
import { esCarrerasSinActivar } from "./leer-carreras";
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
      estado: "activo" | "pendiente";
      carreras: CarreraDelCalendario[];
      atletas: AtletaDelCalendario[];
      grupos: GrupoDelCalendario[];
      /** Sin la migración: los grupos no se pudieron leer (no es «no hay»). */
      gruposPendientes: boolean;
    }
  | { estado: "error"; mensaje: string };

const COLUMNAS_PARTICIPACION_MODELO =
  "id, carrera_id, athlete_id, group_id, priority, participa, notes, periodization_id, dias_afinamiento, dias_transicion, tipo_transicion, event_date, name";
const COLUMNAS_PARTICIPACION_ANTES =
  "id, athlete_id, group_id, priority, notes, periodization_id, event_date, name, sport, distance, created_at";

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

    if (cRes.error && esCarrerasSinActivar(cRes.error)) {
      return { estado: "pendiente", carreras: await calendarioSinModelo(supabase, pertenencias), ...base };
    }
    if (cRes.error) return { estado: "error", mensaje: cRes.error.message ?? "No se pudo leer el calendario." };

    const carreras = (cRes.data ?? []) as Carrera[];
    const ids = carreras.map((c) => c.id);
    const participaciones: ParticipacionVista[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await supabase
        .from("athlete_goal_events")
        .select(COLUMNAS_PARTICIPACION_MODELO)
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

/**
 * Sin la migración: las participaciones de hoy agrupadas como las agrupará la
 * migración (mismo nombre exacto, fecha, deporte y distancia, participantes
 * distintos), en solo lectura. Id `pendiente:<id de la primera>`.
 */
async function calendarioSinModelo(
  supabase: SupabaseLike,
  pertenencias: readonly PertenenciaDeCalendario[],
): Promise<CarreraDelCalendario[]> {
  const { data, error } = await supabase
    .from("athlete_goal_events")
    .select(COLUMNAS_PARTICIPACION_ANTES)
    .order("event_date", { ascending: true });
  if (error) {
    console.error("[calendarioSinModelo]", error);
    return [];
  }
  const filas = (data ?? []) as Array<{
    id: string;
    athlete_id: string | null;
    group_id: string | null;
    priority: string;
    notes: string | null;
    periodization_id: string | null;
    event_date: string;
    name: string;
    sport: string | null;
    distance: string | null;
    created_at?: string;
  }>;
  const porClave = new Map<string, typeof filas>();
  for (const f of filas) {
    const k = `${f.name}|${f.event_date}|${f.sport ?? ""}|${f.distance ?? ""}`;
    const lista = porClave.get(k) ?? [];
    // Un mismo participante dos veces: carrera aparte (como la migración).
    const participante = f.athlete_id ?? f.group_id;
    if (lista.some((x) => (x.athlete_id ?? x.group_id) === participante)) {
      porClave.set(`${k}|${f.id}`, [f]);
    } else {
      lista.push(f);
      porClave.set(k, lista);
    }
  }
  const participaciones: ParticipacionVista[] = [];
  const carreras: Carrera[] = [];
  for (const lista of porClave.values()) {
    const primera = lista[0];
    const id = `pendiente:${primera.id}`;
    carreras.push({
      id,
      nombre: primera.name,
      fecha: primera.event_date,
      fecha_fin: null,
      lugar: null,
      deporte: (primera.sport as Carrera["deporte"]) ?? null,
      distancia: (primera.distance as Carrera["distancia"]) ?? null,
      distancia_oficial: null,
      por_equipos: false,
      categorias: [],
      enlace: null,
      fuente: null,
      notas: null,
      dias_afinamiento: null,
      dias_transicion: null,
      tipo_transicion: null,
      alta: "migracion",
      alta_detalle: null,
    });
    for (const f of lista) {
      participaciones.push({
        id: f.id,
        carrera_id: id,
        athlete_id: f.athlete_id,
        group_id: f.group_id,
        priority: f.priority,
        participa: true,
        notes: f.notes,
        periodization_id: f.periodization_id,
        event_date: f.event_date,
        name: f.name,
        dias_afinamiento: null,
        dias_transicion: null,
        tipo_transicion: null,
      });
    }
  }
  const subgrupos = subgruposPorCarrera(participaciones, pertenencias);
  return carreras
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre, "es"))
    .map((c) => conPorDefecto(c, participaciones.filter((p) => p.carrera_id === c.id), subgrupos.get(c.id) ?? VACIO));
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
 * FAIL-SOFT: sin la migración o con error, el mapa vacío (la ficha enseña lo
 * de siempre).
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
 * (`excluir`: sus carreras y las de su grupo). FAIL-SOFT: sin la migración o
 * con error, lista vacía (la ficha no enseña el selector).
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
