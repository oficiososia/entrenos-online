/**
 * leer-carreras.ts — LA LECTURA de las carreras que cuentan para uno o varios
 * atletas: lee de BD sus participaciones, su grupo y las del grupo, y resuelve
 * con `carrerasEfectivas` (las del grupo ∪ las suyas). Es el sustituto de
 *   supabase.from("athlete_goal_events").select(columnas).eq("athlete_id", id)
 * en todo sitio que necesite «las carreras del atleta»: el motor (alta, Foto,
 * volumen, reserva del día de carrera, diales, re-siembra, ATP, clonar,
 * troceado de bloques), el copiloto y el MCP, el roster y las fichas.
 *
 * ── CON Y SIN LA MIGRACIÓN 20261014100000 ───────────────────────────────────
 * Con ella, cada fila trae `carrera_id` y `participa` (la baja): la misma
 * carrera se reconoce por su id. Sin ella, esas columnas no existen (42703):
 * se vuelve a pedir sin ellas y «la misma carrera» es mismo día + mismo
 * nombre (`esLaMismaCarrera`). Lo que se aprende se recuerda un minuto por
 * proceso, para no pagar el intento fallido en cada lectura del motor.
 *
 * Cliente estructural (`SupabaseLike`), nada de `server-only`: corre en Next,
 * en tests con mocks y en scripts. La pertenencia es FAIL-SOFT (sin grupos o
 * con error = «no está en ningún grupo»); el error de SUS carreras se devuelve
 * tal cual (cada llamante ya sabe qué hacer con él).
 */

import { isMissingColumnError, isMissingRelationError } from "@/lib/periodization/validation-queue";
import {
  COLUMNAS_PERTENENCIA,
  esGruposSinActivar,
  fetchPertenencia,
  parsearPertenencia,
  type PertenenciaAGrupo,
  type SupabaseLike,
} from "@/lib/grupos/pertenencia";
import type { OrigenHerencia } from "@/lib/grupos/quien-manda";
import { carrerasEfectivas, type FilaDeParticipacion } from "./carreras-efectivas";
import { ventanaDeCarrera, type FilaParaVentana, type VentanaDeCarrera } from "./ventana-de-carrera";

/* -------------------------------------------------------------------------- */
/* ¿Está el modelo de carrera?                                                 */
/* -------------------------------------------------------------------------- */

const RECORDAR_MS = 60_000;
let modeloRecordado: { activo: boolean; hasta: number } | null = null;

/** Para tests: olvida lo aprendido sobre la migración. */
export function olvidarModeloDeCarreras(): void {
  modeloRecordado = null;
}

/** ¿Este error significa «la migración de carreras no está aplicada»? */
export function esCarrerasSinActivar(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  const e = { code: error.code ?? "", message: error.message ?? "" };
  // PGRST200: PostgREST no conoce la relación athlete_goal_events → carreras
  // (la tabla no existe todavía) al embeberla.
  return (
    isMissingColumnError(e) ||
    isMissingRelationError(e) ||
    e.code === "PGRST200" ||
    /could not find a relationship/i.test(e.message)
  );
}

function modeloSupuesto(): boolean {
  if (modeloRecordado && modeloRecordado.hasta > Date.now()) return modeloRecordado.activo;
  return true;
}

function recordarModelo(activo: boolean): void {
  modeloRecordado = { activo, hasta: Date.now() + RECORDAR_MS };
}

function tieneColumna(columnas: string, c: string): boolean {
  return new RegExp(`(^|[\\s,])${c}([\\s,]|$)`).test(columnas);
}

/** La carrera embebida: sus días de afinamiento y transición, y qué hacen los de transición. */
const CARRERA_EMBEBIDA = "carreras ( dias_afinamiento, dias_transicion, tipo_transicion )";

/** Las columnas pedidas + las que la resolución (y la ventana) necesitan. */
export function columnasParaResolver(columnas: string, modelo: boolean): string {
  const necesarias = [
    "id",
    "periodization_id",
    "event_date",
    "name",
    "priority",
    "distance",
    ...(modelo ? ["carrera_id", "participa", "dias_afinamiento", "dias_transicion", "tipo_transicion"] : []),
  ];
  const extra = necesarias.filter((c) => !tieneColumna(columnas, c));
  if (modelo && !/carreras\s*\(/.test(columnas)) extra.push(CARRERA_EMBEBIDA);
  return extra.length > 0 ? `${columnas}, ${extra.join(", ")}` : columnas;
}

/** Una fila leída, con la ventana (afinamiento/transición) que cuenta para ella. */
export type ConVentana<T> = T & { ventana: VentanaDeCarrera };

function conVentana<T>(filas: readonly T[]): Array<ConVentana<T>> {
  return filas.map((f) => ({ ...f, ventana: ventanaDeCarrera(f as FilaParaVentana) }));
}

type Respuesta<T> = { data: T[] | null; error: { code?: string; message?: string } | null };

/**
 * Lee participaciones con el modelo nuevo y, si sus columnas no existen,
 * otra vez sin ellas. `construir` recibe la consulta ya con `.select(...)`.
 */
export async function leerParticipaciones<T>(
  supabase: SupabaseLike,
  columnas: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  construir: (q: any) => any,
): Promise<Respuesta<T> & { modelo: boolean }> {
  const intentar = async (modelo: boolean) =>
    ((await construir(supabase.from("athlete_goal_events").select(columnasParaResolver(columnas, modelo)))) ?? {
      data: null,
      error: null,
    }) as Respuesta<T>;

  if (modeloSupuesto()) {
    const r = await intentar(true);
    if (!r.error || !esCarrerasSinActivar(r.error)) {
      if (!r.error) recordarModelo(true);
      return { ...r, modelo: true };
    }
    recordarModelo(false);
  }
  const r = await intentar(false);
  return { ...r, modelo: false };
}

/* -------------------------------------------------------------------------- */
/* Un atleta                                                                   */
/* -------------------------------------------------------------------------- */

/** Lo que devuelve la lectura: la forma de siempre (`data`/`error`) + el porqué. */
export interface ObjetivosLeidos<T> {
  /** Las carreras que cuentan (sin las bajas), cada una con su ventana. */
  data: Array<ConVentana<T>> | null;
  error: { code?: string; message: string } | null;
  /** Para la frase de herencia: «grupo» si hereda alguna del grupo, «ficha» si no. */
  origen: OrigenHerencia;
  pertenencia: PertenenciaAGrupo | null;
  /** De `data`, las que vienen del grupo. */
  heredadas: Array<ConVentana<T>>;
  /** Carreras del grupo a las que no va (baja explícita). */
  noVa: T[];
  /**
   * TODAS las participaciones de su grupo (las que hereda, aquellas en las que
   * está apuntado él y las de baja): la ficha del atleta las cambia una a una.
   */
  delGrupo: T[];
  /** Sus participaciones, incluidas las bajas (para cruzarlas con `delGrupo`). */
  propiasConBajas: T[];
  /** ¿Está aplicada la migración de carreras? */
  modelo: boolean;
}

function origenDe(pertenencia: PertenenciaAGrupo | null, heredadas: number): OrigenHerencia {
  if (!pertenencia) return "ficha";
  return heredadas > 0 ? "grupo" : "ficha";
}

/**
 * Las carreras que CUENTAN para un atleta: las de su grupo ∪ las suyas.
 * Devuelve las filas con las columnas pedidas (más las que la resolución
 * necesita). Sin heredadas, en el orden de la consulta (como antes); con
 * heredadas, por fecha. Las del grupo llegan con `athlete_id = null` y
 * `periodization_id = null`: `selectPlanLinkedEvent` no las toma por «la
 * carrera de este plan» y `selectPlanTargetEvent` las elige por cercanía.
 *
 * Si ya se tiene la pertenencia, se pasa en `opts.pertenencia`.
 */
// Sin tipo, `any`: los llamantes de siempre convierten `data` a su forma.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function leerObjetivosEfectivos<T = any>(
  supabase: SupabaseLike,
  athleteId: string,
  columnas: string,
  opts: { pertenencia?: PertenenciaAGrupo | null } = {},
): Promise<ObjetivosLeidos<T>> {
  const [propiasRes, pertenencia] = await Promise.all([
    leerParticipaciones<T & FilaDeParticipacion>(supabase, columnas, (q) => q.eq("athlete_id", athleteId)),
    opts.pertenencia !== undefined ? Promise.resolve(opts.pertenencia) : fetchPertenencia(supabase, athleteId),
  ]);
  const vacio = { heredadas: [] as Array<ConVentana<T>>, noVa: [] as T[], delGrupo: [] as T[], propiasConBajas: [] as T[] };
  if (propiasRes.error) {
    const e = { code: propiasRes.error.code, message: propiasRes.error.message ?? "Error de lectura" };
    return { data: null, error: e, origen: "ficha", pertenencia, modelo: propiasRes.modelo, ...vacio };
  }
  const propias = propiasRes.data ?? [];

  let delGrupo: typeof propias = [];
  if (pertenencia) {
    try {
      const g = await leerParticipaciones<T & FilaDeParticipacion>(supabase, columnas, (q) =>
        q.eq("group_id", pertenencia.grupo.id),
      );
      if (g.error) {
        if (!esGruposSinActivar(g.error)) {
          console.warn("[carreras] no se pudieron leer las carreras del grupo; cuentan las del atleta:", g.error.message ?? g.error);
        }
      } else {
        delGrupo = g.data ?? [];
      }
    } catch {
      delGrupo = [];
    }
  }

  const r = carrerasEfectivas({
    grupo: pertenencia?.grupo ?? null,
    propias: conVentana(propias),
    delGrupo: conVentana(delGrupo),
  });
  return {
    data: r.eventos,
    error: null,
    origen: origenDe(pertenencia, r.heredadas.length),
    pertenencia,
    heredadas: r.heredadas,
    noVa: r.noVa,
    delGrupo,
    propiasConBajas: propias,
    modelo: propiasRes.modelo,
  };
}

/* -------------------------------------------------------------------------- */
/* Varios atletas (roster, MCP): tres consultas para todos                     */
/* -------------------------------------------------------------------------- */

/**
 * Las carreras que cuentan para VARIOS atletas, en tres consultas (sus
 * participaciones, sus pertenencias y las de sus grupos), sin N+1.
 * `opts.desde` (YYYY-MM-DD) se queda con las de esa fecha en adelante;
 * `opts.prioridad` con las de esa prioridad.
 *
 * `error` = no se pudieron leer sus participaciones (lo de los grupos es
 * fail-soft, como en `leerObjetivosEfectivos`).
 */
// Sin tipo, `any`: los llamantes de siempre convierten `data` a su forma.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function leerCarrerasEfectivasDeVarios<T = any>(
  supabase: SupabaseLike,
  athleteIds: readonly string[],
  columnas: string,
  opts: { desde?: string } = {},
): Promise<{
  porAtleta: Map<string, Array<ConVentana<T>>>;
  error: { code?: string; message: string } | null;
  modelo: boolean;
}> {
  const ids = [...new Set(athleteIds)];
  const porAtleta = new Map<string, Array<ConVentana<T>>>();
  if (ids.length === 0) return { porAtleta, error: null, modelo: modeloSupuesto() };

  const cols = tieneColumna(columnas, "athlete_id") ? columnas : `${columnas}, athlete_id`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const conFecha = (q: any) => (opts.desde ? q.gte("event_date", opts.desde) : q);

  const [propiasRes, pertenencias] = await Promise.all([
    leerParticipaciones<T & FilaDeParticipacion & { athlete_id: string | null }>(supabase, cols, (q) =>
      conFecha(q.in("athlete_id", ids)).order("event_date", { ascending: true }),
    ),
    leerPertenenciasDeVarios(supabase, ids),
  ]);
  if (propiasRes.error) {
    return {
      porAtleta,
      error: { code: propiasRes.error.code, message: propiasRes.error.message ?? "Error de lectura" },
      modelo: propiasRes.modelo,
    };
  }

  const grupos = [...new Set([...pertenencias.values()].map((p) => p.grupo.id))];
  const delGrupoPorGrupo = new Map<string, Array<T & FilaDeParticipacion>>();
  if (grupos.length > 0) {
    try {
      const g = await leerParticipaciones<T & FilaDeParticipacion & { group_id?: string | null }>(
        supabase,
        tieneColumna(columnas, "group_id") ? columnas : `${columnas}, group_id`,
        (q) => conFecha(q.in("group_id", grupos)).order("event_date", { ascending: true }),
      );
      if (!g.error) {
        for (const f of g.data ?? []) {
          const gid = f.group_id;
          if (!gid) continue;
          delGrupoPorGrupo.set(gid, [...(delGrupoPorGrupo.get(gid) ?? []), f]);
        }
      } else if (!esGruposSinActivar(g.error)) {
        console.warn("[carreras] no se pudieron leer las carreras de los grupos:", g.error.message ?? g.error);
      }
    } catch {
      /* fail-soft: sin las del grupo */
    }
  }

  const propiasPorAtleta = new Map<string, Array<T & FilaDeParticipacion>>();
  for (const f of propiasRes.data ?? []) {
    if (!f.athlete_id) continue;
    propiasPorAtleta.set(f.athlete_id, [...(propiasPorAtleta.get(f.athlete_id) ?? []), f]);
  }
  for (const id of ids) {
    const p = pertenencias.get(id) ?? null;
    const r = carrerasEfectivas({
      grupo: p?.grupo ?? null,
      propias: conVentana(propiasPorAtleta.get(id) ?? []),
      delGrupo: conVentana(p ? (delGrupoPorGrupo.get(p.grupo.id) ?? []) : []),
    });
    if (r.eventos.length > 0) porAtleta.set(id, r.eventos);
  }
  return { porAtleta, error: null, modelo: propiasRes.modelo };
}

/** Las pertenencias de varios atletas. FAIL-SOFT: cualquier fallo ⇒ sin grupos. */
export async function leerPertenenciasDeVarios(
  supabase: SupabaseLike,
  athleteIds: readonly string[],
): Promise<Map<string, PertenenciaAGrupo>> {
  const out = new Map<string, PertenenciaAGrupo>();
  if (athleteIds.length === 0) return out;
  try {
    const { data, error } = await supabase
      .from("athlete_group_members")
      .select(COLUMNAS_PERTENENCIA)
      .in("athlete_id", [...athleteIds]);
    if (error) {
      if (!esGruposSinActivar(error)) console.warn("[carreras] no se pudieron leer los grupos:", error.message ?? error);
      return out;
    }
    for (const fila of (data ?? []) as Array<Record<string, unknown>>) {
      const p = parsearPertenencia(fila);
      if (p && typeof fila.athlete_id === "string") out.set(fila.athlete_id, p);
    }
  } catch {
    /* fail-soft */
  }
  return out;
}
