import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { leerTodas, type ClienteActividades } from "@/lib/actividades/leer";
import { trazaDeLaFila, type FilaDeTraza } from "@/lib/actividades/traza-resumida";
import { createClient } from "@/lib/supabase/server";

import { leerActividadesParaMedir } from "./al-llegar";
import { deporteDeLaActividad } from "./detectar";
import { pasosEnLaActividad, subidasPropuestas, type PasoEnLaActividad, type SegmentoDelPaso, type SubidaPropuesta } from "./en-la-actividad";
import { filasPorAtleta, ordenarLosDelEntrenador, resumenDelEntrenador, type FilaPorAtleta, type ResumenDelEntrenador } from "./por-atleta";
import { ordenarLaLista, resumenDePasos, type PasoBreve, type SegmentoEnLaLista } from "./resumen";
import {
  COLUMNAS_DE_PASO,
  COLUMNAS_DE_SEGMENTO,
  COLUMNAS_DE_SEGMENTO_CON_FORMA,
  pasoDeFila,
  segmentoConFormaDeFila,
  segmentoDeFila,
  type DeporteDeSegmento,
  type FilaDePaso,
  type FilaDeSegmento,
  type PasoPorSegmento,
  type Segmento,
  type SegmentoConForma,
} from "./segmento";

/**
 * LEER LOS SEGMENTOS DESDE LA APP DEL ENTRENADOR (paso 3 de
 * `docs/specs/mis-rutas/MIS-SEGMENTOS.md`, §9.8). Tablas `segmentos` y
 * `segmento_pasos` (migración 20261119100000); el modelo, en `segmento.ts`.
 * SOLO LEE: aquí no se mide nada — los pasos los guarda la traída de cada
 * actividad (`sin-sesion.ts`) y la búsqueda al crear un segmento o al pulsar
 * «Buscar otra vez» (`historico.ts`).
 *
 *   · `leerSegmentosDelEntrenador`: SUS segmentos, cada uno con cuántos
 *     atletas lo han recorrido, cuántas veces y cuándo la última;
 *   · `leerSegmentoConSusAtletas`: uno con su forma y los pasos de TODOS sus
 *     atletas (la tabla «Tiempos»). Vale también para el segmento de uno de
 *     sus atletas (lo ve, no lo cambia): entonces los pasos son de ese atleta;
 *   · `leerSalidasParaCrear`: las últimas salidas con recorrido de sus
 *     atletas, para elegir de cuál se corta un segmento;
 *   · `leerOrigenParaCrear`: el recorrido de UNA de esas salidas, con sus
 *     subidas (los atajos de la pantalla de crear);
 *   · `leerSegmentosDeLaSesion`: lo mismo que la siguiente, eligiendo la
 *     traza de la sesión (la de intervals.icu si la tiene; si no, la de su
 *     fichero de TrainingPeaks);
 *   · `leerSegmentosDeLaActividad`: lo que el detalle de una actividad de un
 *     atleta enseña de esto — por qué segmentos pasó (los del atleta y los del
 *     entrenador) y las subidas de su perfil que aún no lo son;
 *   · `leerSegmentosDelAtleta`: los segmentos por los que ha pasado un atleta
 *     (los suyos, pase o no, y los del entrenador con algún paso suyo), con
 *     su mejor tiempo y el último.
 *
 * La RLS decide lo que se ve: el entrenador, sus segmentos, los de sus atletas
 * y los pasos de sus atletas. Si las tablas aún no existen se dice `sin-tabla`;
 * cualquier otro fallo es `error`, nunca una lista vacía.
 *
 * El cliente va sin tipos de tabla (`segmentos` no está en
 * `lib/database.types.ts`). Lo llaman las páginas de `/athletes/segmentos`, la
 * pestaña «Segmentos» de la ficha del atleta y el detalle de una actividad.
 */
export type Lectura<T> = { estado: "ok"; datos: T } | { estado: "sin-tabla" } | { estado: "error" };

function fallo<T>(donde: string, error: { code?: string; message?: string }): Lectura<T> {
  if (error.code === "PGRST205" || error.code === "42P01") {
    console.warn(`[segmentos] ${donde}: la tabla aún no existe (falta la migración 20261119100000)`);
    return { estado: "sin-tabla" };
  }
  console.error(`[segmentos] ${donde}`, error.message);
  return { estado: "error" };
}

async function cliente(): Promise<SupabaseClient> {
  return (await createClient()) as unknown as SupabaseClient;
}

/** Cuántos ids caben en un `in` sin alargar la URL de más. */
const IDS_POR_CONSULTA = 150;

function enTrozos<T>(ids: readonly T[], cada = IDS_POR_CONSULTA): T[][] {
  const trozos: T[][] = [];
  for (let i = 0; i < ids.length; i += cada) trozos.push(ids.slice(i, i + cada));
  return trozos;
}

interface FilaBreve {
  segmento_id: string;
  athlete_id: string | null;
  actividad_id: string;
  inicio_at: string;
  duracion_s: number;
  pausa_s: number;
  calidad: PasoBreve["calidad"];
}
const COLUMNAS_BREVES = "segmento_id, athlete_id, actividad_id, inicio_at, duracion_s, pausa_s, calidad";
const breve = (f: FilaBreve): PasoBreve => ({ actividadId: f.actividad_id, inicioAt: f.inicio_at, duracionS: f.duracion_s, pausaS: f.pausa_s, calidad: f.calidad });

/** Los pasos (lo mínimo) de unos segmentos; con `athleteId`, solo los de ese atleta. */
async function pasosBrevesDe(sb: SupabaseClient, segmentoIds: readonly string[], athleteId?: string) {
  const filas: FilaBreve[] = [];
  for (const trozo of enTrozos(segmentoIds)) {
    const r = await leerTodas<FilaBreve>((desde, hasta) => {
      let q = sb.from("segmento_pasos").select(COLUMNAS_BREVES).in("segmento_id", trozo);
      if (athleteId) q = q.eq("athlete_id", athleteId);
      return q.order("id").range(desde, hasta);
    });
    if (r.error) return { filas, error: r.error };
    filas.push(...r.filas);
  }
  return { filas, error: null };
}

const nombreDe = (a: { first_name: string | null; last_name: string | null }): string => `${a.first_name ?? ""} ${a.last_name ?? ""}`.trim() || "Atleta";

/** El nombre de cada atleta, por id. */
async function nombresDe(sb: SupabaseClient, athleteIds: readonly string[]) {
  const nombres = new Map<string, string>();
  for (const trozo of enTrozos(athleteIds)) {
    const { data, error } = await sb.from("athletes").select("id, first_name, last_name").in("id", trozo);
    if (error) return { nombres, error };
    for (const a of data ?? []) nombres.set(a.id, nombreDe(a));
  }
  return { nombres, error: null };
}

// ───────────────────────────────────────────────────────────────── La lista

export interface SegmentoDelEntrenador extends Segmento {
  resumen: ResumenDelEntrenador;
}

/** Los segmentos de este entrenador; los que aún se miden, primero. */
export async function leerSegmentosDelEntrenador(coachId: string): Promise<Lectura<SegmentoDelEntrenador[]>> {
  const sb = await cliente();
  const s = await sb.from("segmentos").select(COLUMNAS_DE_SEGMENTO).eq("coach_id", coachId).order("created_at", { ascending: false });
  if (s.error) return fallo("lista", s.error);
  const segmentos = ((s.data ?? []) as unknown as FilaDeSegmento[]).map(segmentoDeFila).filter((x): x is Segmento => x !== null);
  const p = await pasosBrevesDe(sb, segmentos.map((x) => x.id));
  if (p.error) return fallo("pasos de la lista", p.error);
  const porSegmento = new Map<string, Array<{ athleteId: string | null; inicioAt: string }>>();
  for (const f of p.filas) {
    const paso = { athleteId: f.athlete_id, inicioAt: f.inicio_at };
    const lista = porSegmento.get(f.segmento_id);
    if (lista) lista.push(paso);
    else porSegmento.set(f.segmento_id, [paso]);
  }
  return { estado: "ok", datos: ordenarLosDelEntrenador(segmentos.map((x) => ({ ...x, resumen: resumenDelEntrenador(porSegmento.get(x.id) ?? []) }))) };
}

// ───────────────────────────────────────────────────────────────── La ficha

export interface SegmentoConSusAtletas {
  segmento: SegmentoConForma;
  /** Es de este entrenador: lo puede renombrar, archivar, borrar y volver a buscar. */
  esMio: boolean;
  /** Si es de un atleta, su nombre. */
  deAtleta: string | null;
  /** Un paso por fila, del más reciente al más antiguo, con su atleta. */
  filas: FilaPorAtleta[];
}

/** El peso (kg) que cada actividad traía ese día, por id de actividad. Accesorio: si falla, no hay W/kg. */
async function pesosDe(sb: SupabaseClient, actividadIds: readonly string[]): Promise<Map<string, number>> {
  const pesos = new Map<string, number>();
  for (const trozo of enTrozos(actividadIds)) {
    const { data, error } = await sb.from("intervals_activities").select("id, peso:datos->icu_weight").in("id", trozo);
    if (error) {
      console.error("[segmentos] pesos", error.message);
      return pesos;
    }
    for (const f of (data ?? []) as Array<{ id: string; peso: unknown }>) {
      if (typeof f.peso === "number" && Number.isFinite(f.peso)) pesos.set(f.id, f.peso);
    }
  }
  return pesos;
}

/** Un segmento que este entrenador ve (suyo o de uno de sus atletas) con todos sus pasos; `datos: null` si no existe o no lo ve. */
export async function leerSegmentoConSusAtletas(coachId: string, id: string): Promise<Lectura<SegmentoConSusAtletas | null>> {
  const sb = await cliente();
  const [s, p] = await Promise.all([
    sb.from("segmentos").select(COLUMNAS_DE_SEGMENTO_CON_FORMA).eq("id", id).maybeSingle(),
    leerTodas<FilaDePaso>((desde, hasta) =>
      sb.from("segmento_pasos").select(COLUMNAS_DE_PASO).eq("segmento_id", id).order("inicio_at", { ascending: false }).order("id").range(desde, hasta),
    ),
  ]);
  if (s.error) return fallo("ficha", s.error);
  if (p.error) return fallo("pasos de la ficha", p.error);
  const fila = s.data as unknown as FilaDeSegmento | null;
  const segmento = fila ? segmentoConFormaDeFila(fila) : null;
  if (!fila || !segmento) return { estado: "ok", datos: null };
  const pasos = p.filas.map(pasoDeFila).filter((x): x is PasoPorSegmento => x !== null);
  const atletas = [...new Set([...pasos.map((x) => x.athleteId), segmento.athleteId].filter((x): x is string => !!x))];
  const [n, pesos] = await Promise.all([nombresDe(sb, atletas), pesosDe(sb, [...new Set(pasos.filter((x) => x.potenciaW != null).map((x) => x.actividadId))])]);
  if (n.error) return fallo("atletas de la ficha", n.error);
  return {
    estado: "ok",
    datos: {
      segmento,
      esMio: fila.coach_id === coachId,
      deAtleta: segmento.athleteId ? (n.nombres.get(segmento.athleteId) ?? null) : null,
      filas: filasPorAtleta(pasos, n.nombres, pesos),
    },
  };
}

// ───────────────────────────────────────────────────────────────── Crear

export interface SalidaParaCrear {
  id: string;
  athleteId: string;
  atleta: string;
  nombre: string;
  /** El día local de la salida (`AAAA-MM-DD`). */
  dia: string;
  deporte: DeporteDeSegmento;
  distanciaM: number | null;
}

/** Cuántas de las últimas actividades de sus atletas se miran, y cuántas salidas se enseñan. */
const ACTIVIDADES_QUE_SE_MIRAN = 400;
export const SALIDAS_PARA_ELEGIR = 100;

/**
 * Las últimas salidas de bici y carrera con recorrido guardado de sus atletas
 * (o de uno), de la más reciente a la más antigua.
 */
export async function leerSalidasParaCrear(athleteId?: string): Promise<Lectura<SalidaParaCrear[]>> {
  const sb = await cliente();
  let q = sb.from("intervals_activities").select("id, athlete_id, name, type, trainer, start_date_local, distance_m");
  if (athleteId) q = q.eq("athlete_id", athleteId);
  const a = await q.order("start_date_local", { ascending: false }).limit(ACTIVIDADES_QUE_SE_MIRAN);
  if (a.error) return fallo("salidas", a.error);
  const candidatas: Array<Omit<SalidaParaCrear, "atleta">> = [];
  for (const f of a.data ?? []) {
    const deporte = deporteDeLaActividad({ tipo: f.type, rodillo: f.trainer });
    if (deporte) candidatas.push({ id: f.id, athleteId: f.athlete_id, nombre: f.name ?? "Actividad", dia: String(f.start_date_local).slice(0, 10), deporte, distanciaM: f.distance_m ?? null });
  }
  if (candidatas.length === 0) return { estado: "ok", datos: [] };
  const conTraza = new Set<string>();
  for (const trozo of enTrozos(candidatas.map((c) => c.id))) {
    const t = await sb.from("actividad_trazas").select("actividad_id").in("actividad_id", trozo);
    if (t.error) return fallo("salidas: trazas", t.error);
    for (const f of t.data ?? []) conTraza.add(f.actividad_id as string);
  }
  const salidas = candidatas.filter((c) => conTraza.has(c.id)).slice(0, SALIDAS_PARA_ELEGIR);
  const n = await nombresDe(sb, [...new Set(salidas.map((x) => x.athleteId))]);
  if (n.error) return fallo("salidas: atletas", n.error);
  return { estado: "ok", datos: salidas.filter((x) => n.nombres.has(x.athleteId)).map((x) => ({ ...x, atleta: n.nombres.get(x.athleteId)! })) };
}

/** Una subida del perfil de la salida, como atajo de la pantalla de crear. */
export type SubidaDeLaSalida = Pick<SubidaPropuesta, "desdeM" | "hastaM" | "largoM" | "pendientePct" | "subidaM">;

/** Lo que la pantalla de crear necesita de la salida de origen. */
export interface OrigenParaCrear {
  actividadId: string;
  athleteId: string;
  atleta: string;
  nombre: string;
  dia: string;
  deporte: DeporteDeSegmento;
  /** Su traza resumida, solo con el tiempo, la distancia y la altitud: lo que la pantalla enseña. */
  traza: Pick<FilaDeTraza, "version" | "polilinea" | "canales" | "min_lat" | "min_lon" | "max_lat" | "max_lon">;
  /** Las subidas de su perfil, en el orden en que se subieron. */
  subidas: SubidaDeLaSalida[];
}

const CANALES_DE_LA_PANTALLA = ["t_s", "d_m", "mov_s", "alt_m"] as const;
const COLUMNAS_DE_TRAZA = "version, polilinea, canales, min_lat, min_lon, max_lat, max_lon";
type TrazaLeida = Pick<FilaDeTraza, "version" | "polilinea" | "canales" | "min_lat" | "min_lon" | "max_lat" | "max_lon">;

/**
 * El recorrido de una actividad de uno de sus atletas para cortar un segmento
 * (`actividadId` es el id de la fuente de su traza: `i…` de intervals.icu o
 * `tp-…` de TrainingPeaks); `datos: null` si no es de ese atleta, no tiene
 * traza guardada o no es de bici ni de carrera al aire libre.
 */
export async function leerOrigenParaCrear(athleteId: string, actividadId: string): Promise<Lectura<OrigenParaCrear | null>> {
  const sb = await cliente();
  const [t, actividades, n] = await Promise.all([
    sb.from("actividad_trazas").select(COLUMNAS_DE_TRAZA).eq("actividad_id", actividadId).eq("athlete_id", athleteId).maybeSingle(),
    // El deporte, el nombre y el día, de la lectura única de las dos fuentes.
    leerActividadesParaMedir(sb as unknown as ClienteActividades, [actividadId]),
    nombresDe(sb, [athleteId]),
  ]);
  if (t.error) return fallo("origen: traza", t.error);
  if (!actividades) return { estado: "error" };
  if (n.error) return fallo("origen: atleta", n.error);
  const atleta = n.nombres.get(athleteId);
  const actividad = actividades.get(actividadId);
  if (!t.data || !actividad || !atleta) return { estado: "ok", datos: null };
  const deporte = deporteDeLaActividad(actividad);
  const fila = t.data as TrazaLeida;
  const traza = deporte ? trazaDeLaFila(fila) : null;
  if (!deporte || !traza) return { estado: "ok", datos: null };
  const todos = (fila.canales ?? {}) as Record<string, string>;
  const canales: Record<string, string> = {};
  for (const c of CANALES_DE_LA_PANTALLA) if (typeof todos[c] === "string") canales[c] = todos[c];
  return {
    estado: "ok",
    datos: {
      actividadId,
      athleteId,
      atleta,
      nombre: actividad.nombre ?? "Actividad",
      dia: actividad.dia ?? "",
      deporte,
      traza: { ...fila, canales },
      subidas: subidasPropuestas(traza, deporte, []).map(({ desdeM, hastaM, largoM, pendientePct, subidaM }) => ({ desdeM, hastaM, largoM, pendientePct, subidaM })),
    },
  };
}

// ──────────────────────────────────────────────── En el detalle de una actividad

/** Una subida propuesta con su n.º (desde 1) entre TODAS las de la salida: el que abre la pantalla de crear con ella marcada. */
export type SubidaConNumero = SubidaPropuesta & { numero: number };

/** Lo de los segmentos que enseña el detalle de una actividad de un atleta. */
export interface SegmentosDeLaActividad {
  /** El id de la fuente de la traza con la que se ha medido (`i…` o `tp-…`): el que lleva «Crear segmento». */
  actividadId: string;
  deporte: DeporteDeSegmento;
  /** Por qué segmentos pasó (los del atleta y los del entrenador), en su orden; `null` si no se han podido leer (se dice, no se calla). */
  pasos: PasoEnLaActividad[] | null;
  /** Las subidas de su perfil que aún no son un segmento. */
  subidas: SubidaConNumero[];
}

type FilaDePasoConInicio = FilaDePaso & { t_inicio_s: number };

/**
 * Lo de los segmentos de UNA actividad de un atleta: `null` si de ella no se
 * puede cortar un segmento (no es de bici ni de carrera al aire libre, o no
 * tiene su traza resumida guardada) — entonces el detalle no enseña nada de
 * esto, ni «Crear segmento».
 *
 * SOLO LEE: los pasos ya estaban medidos; las subidas se calculan aquí, de la
 * traza, y no se guardan. El puesto de cada paso es entre los de ESE atleta.
 */
export async function leerSegmentosDeLaActividad(athleteId: string, actividadId: string, tipo: string | null, rodillo: boolean | null): Promise<SegmentosDeLaActividad | null> {
  const deporte = deporteDeLaActividad({ tipo, rodillo });
  if (!deporte) return null;
  const sb = await cliente();
  const [t, p] = await Promise.all([
    sb.from("actividad_trazas").select(COLUMNAS_DE_TRAZA).eq("actividad_id", actividadId).eq("athlete_id", athleteId).maybeSingle(),
    sb.from("segmento_pasos").select(`${COLUMNAS_DE_PASO}, t_inicio_s`).eq("actividad_id", actividadId).eq("athlete_id", athleteId).order("inicio_at"),
  ]);
  if (t.error) console.error("[segmentos] actividad: traza", t.error.message);
  const traza = t.data ? trazaDeLaFila(t.data as TrazaLeida) : null;
  if (!traza) return null;
  if (p.error) {
    // Sin las tablas no hay nada que enseñar; otro fallo se dice.
    return { actividadId, deporte, pasos: fallo("actividad: pasos", p.error).estado === "sin-tabla" ? [] : null, subidas: [] };
  }
  const filas = (p.data ?? []) as unknown as FilaDePasoConInicio[];
  const ids = [...new Set(filas.map((f) => f.segmento_id))];
  const segmentos = new Map<string, SegmentoDelPaso>();
  const deCadaSegmento = new Map<string, PasoBreve[]>();
  if (ids.length > 0) {
    const [s, todos] = await Promise.all([sb.from("segmentos").select("id, nombre, deporte, tipo, coach_id").in("id", ids), pasosBrevesDe(sb, ids, athleteId)]);
    if (s.error || todos.error) {
      console.error("[segmentos] actividad: segmentos", s.error?.message ?? todos.error?.message);
      return { actividadId, deporte, pasos: null, subidas: [] };
    }
    for (const f of (s.data ?? []) as unknown as Array<Omit<SegmentoDelPaso, "delEntrenador"> & { coach_id: string | null }>) {
      if ((f.deporte === "bici" || f.deporte === "carrera") && typeof f.nombre === "string") {
        segmentos.set(f.id, { id: f.id, nombre: f.nombre, deporte: f.deporte, tipo: f.tipo, delEntrenador: f.coach_id != null });
      }
    }
    for (const f of todos.filas) {
      const lista = deCadaSegmento.get(f.segmento_id);
      if (lista) lista.push(breve(f));
      else deCadaSegmento.set(f.segmento_id, [breve(f)]);
    }
  }
  const deEsta = filas.map(pasoDeFila).filter((x): x is PasoPorSegmento => x !== null);
  const yaMedidos = filas.filter((f) => segmentos.has(f.segmento_id)).map((f) => ({ tInicioS: f.t_inicio_s, duracionS: f.duracion_s }));
  // El n.º de cada una es su sitio entre TODAS las de la salida (las que enseña la pantalla de crear, `leerOrigenParaCrear`).
  const todas = subidasPropuestas(traza, deporte, []);
  const subidas = subidasPropuestas(traza, deporte, yaMedidos).map((s) => ({ ...s, numero: 1 + todas.findIndex((t) => t.desdeM === s.desdeM && t.hastaM === s.hastaM) }));
  return { actividadId, deporte, pasos: pasosEnLaActividad(deEsta, segmentos, deCadaSegmento), subidas };
}

/**
 * Lo mismo, de una SESIÓN que puede estar por las dos fuentes: con la traza de
 * intervals.icu si la tiene (manda ella: es la que se mide) y, si no, con la
 * de su fichero de TrainingPeaks. `null` si ninguna tiene traza.
 */
export async function leerSegmentosDeLaSesion(
  athleteId: string,
  sesion: { intervals_id: string | null; trainingpeaks_id: string | null; sport_type: string | null; trainer: boolean | null },
): Promise<SegmentosDeLaActividad | null> {
  for (const id of [sesion.intervals_id, sesion.trainingpeaks_id]) {
    const r = id ? await leerSegmentosDeLaActividad(athleteId, id, sesion.sport_type, sesion.trainer) : null;
    if (r) return r;
  }
  return null;
}

// ───────────────────────────────────────────────── En la ficha de un atleta

/**
 * Los segmentos por los que ha pasado un atleta: los SUYOS (también sin
 * tiempos todavía) y los de su entrenador en los que tiene alguno. Cada uno,
 * con SUS veces, su mejor tiempo y el último. Los de paso más reciente,
 * primero.
 */
export async function leerSegmentosDelAtleta(athleteId: string): Promise<Lectura<SegmentoEnLaLista[]>> {
  const sb = await cliente();
  const [propios, p] = await Promise.all([
    sb.from("segmentos").select(COLUMNAS_DE_SEGMENTO).eq("athlete_id", athleteId),
    leerTodas<FilaBreve>((desde, hasta) => sb.from("segmento_pasos").select(COLUMNAS_BREVES).eq("athlete_id", athleteId).order("id").range(desde, hasta)),
  ]);
  if (propios.error) return fallo("atleta: segmentos", propios.error);
  if (p.error) return fallo("atleta: pasos", p.error);
  const porSegmento = new Map<string, PasoBreve[]>();
  for (const f of p.filas) {
    const lista = porSegmento.get(f.segmento_id);
    if (lista) lista.push(breve(f));
    else porSegmento.set(f.segmento_id, [breve(f)]);
  }
  const filas = new Map<string, FilaDeSegmento>();
  for (const f of (propios.data ?? []) as unknown as FilaDeSegmento[]) filas.set(f.id, f);
  // Los que no son suyos (de su entrenador) y tienen algún paso suyo.
  for (const trozo of enTrozos([...porSegmento.keys()].filter((id) => !filas.has(id)))) {
    const s = await sb.from("segmentos").select(COLUMNAS_DE_SEGMENTO).in("id", trozo);
    if (s.error) return fallo("atleta: segmentos del entrenador", s.error);
    for (const f of (s.data ?? []) as unknown as FilaDeSegmento[]) filas.set(f.id, f);
  }
  const lista: SegmentoEnLaLista[] = [];
  for (const f of filas.values()) {
    const segmento = segmentoDeFila(f);
    if (segmento) lista.push({ ...segmento, resumen: resumenDePasos(porSegmento.get(segmento.id) ?? []) });
  }
  return { estado: "ok", datos: ordenarLaLista(lista) };
}
