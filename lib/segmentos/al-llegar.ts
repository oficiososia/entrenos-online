/**
 * MEDIR UNA ACTIVIDAD CONTRA LOS SEGMENTOS, CON SESIÓN: lo que corre justo
 * después de guardar su traza resumida (camino A de
 * `docs/specs/mis-rutas/MIS-SEGMENTOS.md` §4.2, entrenos-online). LAS
 * PANTALLAS NO LLAMAN A ESTO: abrir una lista o una ficha solo lee.
 *
 *   · `leerActividadesParaMedir`: el deporte, el rodillo y el comienzo (y el
 *     nombre, el día y la distancia) de unas actividades — LA lectura de eso
 *     para todo lo que mide o corta con sesión (aquí, `historico.ts` y quien
 *     crea un segmento de una salida), venga la traza de intervals.icu (`i…`)
 *     o de un .FIT de TrainingPeaks (`tp-…`);
 *   · `leerSalidasConRecorrido`: las últimas salidas de las que se puede
 *     cortar un segmento, de las DOS fuentes y cada una UNA vez (manda la de
 *     icu) — la lista de «elegir una salida» de las dos apps. Solo lee;
 *   · `pasosParaGuardar`: los pasos del detector → la lista que entiende la
 *     base (`segmento_pasos_reemplazar`), con el instante de cada uno;
 *   · `medirYGuardar`: UN segmento contra UNA traza — el prefiltro (deporte y
 *     caja), el detector (`detectar.ts`) y la escritura. La usan también la
 *     búsqueda en las salidas ya guardadas (`historico.ts`) y la traída sin
 *     sesión de la app del entrenador;
 *   · `medirTrazasRecienGuardadas`: unas trazas de UN atleta recién guardadas
 *     contra todos los segmentos que le tocan (los suyos y, si quien llama es
 *     su entrenador, los del entrenador). La RLS decide lo que se ve;
 *   · `detectarAlLlegar`: lo mismo para UNA actividad, leyendo su traza.
 *
 * DE DÓNDE SALE CADA COSA, SEGÚN LA FUENTE:
 *   · `i…`: `intervals_activities` (`type`, `trainer`, `start_date`);
 *   · `tp-…`: el deporte, de `trainingpeaks_activities.sport_type`; el
 *     comienzo, de `trainingpeaks_detalle.detalle.salida.instante` (la sesión
 *     de TrainingPeaks no tiene hora: solo el día); el rodillo, nunca: una
 *     traza `tp-…` solo se guarda de un fichero al aire libre
 *     (`lib/importacion-tp/trazas-core.ts`, entrenos-online).
 *
 * LA MISMA SALIDA POR LAS DOS FUENTES SE MIDE UNA VEZ: MANDA LA DE ICU. Una
 * sesión de TrainingPeaks que es la misma que una de intervals.icu (la regla
 * de toda la app: `emparejarTp`, mismo día, familia y duración) y cuya gemela
 * tiene traza guardada va marcada (`eclipsadaPor`): no deja pasos, y los que
 * tuviera se quitan al medirla. Cuando la traza de icu llega DESPUÉS
 * (`medirTrazasRecienGuardadas` con una `i…`), los pasos de su gemela de
 * TrainingPeaks se quitan ahí.
 *
 * Es accesorio: NUNCA tumba la traída. Sin las tablas (migración
 * 20261119100000 sin aplicar) no hace nada; cualquier otro fallo se registra y
 * devuelve 0. Lo que se quede sin medir lo recoge la red diaria o «Buscar otra
 * vez».
 *
 * Quién lo llama: en Nexo, el detalle de una actividad cuando acaba de traer
 * su serie (`app/(app)/actividades/[id]/page.tsx`); en entrenos-online, la
 * importación de TrainingPeaks al guardar los recorridos de sus ficheros
 * (`lib/importacion-tp/trazas-core.ts`) y quien guarde una traza con sesión.
 * Las dos lecturas (`leerActividadesParaMedir`, `leerSalidasConRecorrido`),
 * las de cada app: `segmentos-queries.ts` en Nexo y
 * `del-entrenador-queries.ts` en entrenos-online.
 *
 * ES EL MISMO FICHERO EN LAS DOS APPS (por eso el cliente va sin tipos de
 * tabla: la app del entrenador aún no tiene estas en su `database.types.ts`).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { emparejarTp, esIdTp, type FilaIntervals, type FilaTp } from "@/lib/actividades/fusion";
import { esFaltaDeEsquema, leerTodas, type ClienteActividades } from "@/lib/actividades/leer";
import { trazaDeLaFila, type FilaDeTraza, type TrazaResumida } from "@/lib/actividades/traza-resumida";

import { cajaContiene, deporteDeLaActividad, detectarPasos, PARAMETROS_DE_DETECCION, type PasoDetectado } from "./detectar";
import { COLUMNAS_DE_SEGMENTO_CON_FORMA, segmentoConFormaDeFila, type DeporteDeSegmento, type FilaDeSegmento, type SegmentoConForma } from "./segmento";

/** Lo que hace falta saber de la actividad para medirla. */
export interface ActividadParaMedir {
  id: string;
  /** El tipo de la fuente (`Ride`, `TrailRun`…). */
  tipo: string | null;
  rodillo: boolean | null;
  /** Cuándo empezó (instante, ISO); sin él no se puede fechar un paso. */
  inicio: string | null;
  /** Cómo se llama, de qué día (local, `AAAA-MM-DD`) es y cuánto midió (m): lo que enseña quien corta un segmento de ella. */
  nombre?: string | null;
  dia?: string | null;
  distanciaM?: number | null;
  /**
   * Solo en una `tp-…`: el id de su gemela de intervals.icu CON traza
   * guardada. La misma salida no se mide dos veces: manda la de icu.
   */
  eclipsadaPor?: string | null;
}

const IDS_POR_CONSULTA = 100;

function enTrozos<T>(xs: readonly T[], n = IDS_POR_CONSULTA): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

type SesionDeTp = FilaTp;

/** Una distancia de la base (PostgREST da un `numeric` como número o como texto), en metros; `null` si no la hay. */
function metros(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Las sesiones de TrainingPeaks `ids`, con lo que mira el casado con intervals.icu. `null` si no se pudo leer. */
async function sesionesDeTp(sb: SupabaseClient, ids: readonly string[]): Promise<SesionDeTp[] | null> {
  const out: SesionDeTp[] = [];
  for (const trozo of enTrozos(ids)) {
    const { data, error } = await sb.from("trainingpeaks_activities").select("id, athlete_id, workout_day, sport_type, moving_time_s, name, distance_m").in("id", trozo);
    if (error) {
      console.error("[segmentos] sesiones de TrainingPeaks para medir", error.message);
      return null;
    }
    for (const f of data ?? []) {
      const dia = String(f.workout_day).slice(0, 10);
      out.push({ id: f.id, athlete_id: f.athlete_id, workout_day: dia, start_date_local: `${dia}T00:00:00+00:00`, sport_type: f.sport_type ?? null, moving_time_s: f.moving_time_s ?? null, name: f.name ?? null, distance_m: f.distance_m ?? null });
    }
  }
  return out;
}

/**
 * De cada sesión de TrainingPeaks, el id de su gemela de intervals.icu CON
 * traza guardada (las que no la tienen no salen). El casado es el de toda la
 * app (`emparejarTp`), contra TODAS las de icu de esos días —no solo las que
 * tienen traza— para que la pareja sea la misma que ve el resto de pantallas.
 * `null` si no se pudo leer.
 */
async function gemelasDeIcuConTraza(sb: SupabaseClient, sesiones: readonly SesionDeTp[]): Promise<Map<string, string> | null> {
  const gemelas = new Map<string, string>();
  if (sesiones.length === 0) return gemelas;
  const atletas = [...new Set(sesiones.map((s) => s.athlete_id))];
  const dias = sesiones.map((s) => s.workout_day).sort();
  const vivas = await leerTodas<FilaIntervals>((desde, hasta) =>
    sb
      .from("intervals_activities")
      .select("id, athlete_id, start_date_local, type, moving_time_s")
      .in("athlete_id", atletas)
      .gte("start_date_local", `${dias[0]}T00:00:00`)
      .lte("start_date_local", `${dias[dias.length - 1]}T23:59:59.999`)
      .order("id")
      .range(desde, hasta),
  );
  if (vivas.error) {
    console.error("[segmentos] gemelas de intervals.icu", vivas.error.message);
    return null;
  }
  const pareja = new Map<string, string>();
  for (const atleta of atletas) {
    const suyas = vivas.filas.filter((v) => v.athlete_id === atleta);
    if (suyas.length === 0) continue;
    const casadas = emparejarTp(suyas.map((v) => ({ intervals: v, tp: null })), sesiones.filter((s) => s.athlete_id === atleta));
    for (const [tpId, i] of casadas) if (i != null) pareja.set(tpId, suyas[i].id);
  }
  if (pareja.size === 0) return gemelas;
  const conTraza = new Set<string>();
  for (const trozo of enTrozos([...new Set(pareja.values())])) {
    const { data, error } = await sb.from("actividad_trazas").select("actividad_id").in("actividad_id", trozo);
    if (error) {
      console.error("[segmentos] trazas de las gemelas", error.message);
      return null;
    }
    for (const f of data ?? []) conTraza.add(f.actividad_id as string);
  }
  for (const [tpId, icuId] of pareja) if (conTraza.has(icuId)) gemelas.set(tpId, icuId);
  return gemelas;
}

/**
 * Lo que hace falta de cada actividad para medirla, por su id; `null` si no se
 * pudo leer. Las que no salen en el mapa no se pueden medir (quien llama no
 * las ve, o no existen). Una `tp-…` sin detalle guardado sale sin `inicio`:
 * sus pasos no se pueden fechar y no se guardan.
 */
export async function leerActividadesParaMedir(supabase: ClienteActividades, ids: readonly string[]): Promise<Map<string, ActividadParaMedir> | null> {
  const actividades = new Map<string, ActividadParaMedir>();
  if (ids.length === 0) return actividades;
  const sb = supabase as unknown as SupabaseClient;
  const deTp = ids.filter(esIdTp);
  const deIcu = ids.filter((id) => !esIdTp(id));

  for (const trozo of enTrozos(deIcu)) {
    const { data, error } = await sb.from("intervals_activities").select("id, type, trainer, start_date, start_date_local, name, distance_m").in("id", trozo);
    if (error) {
      console.error("[segmentos] actividades para medir", error.message);
      return null;
    }
    for (const f of data ?? []) {
      actividades.set(f.id, {
        id: f.id,
        tipo: f.type ?? null,
        rodillo: f.trainer ?? null,
        inicio: f.start_date ?? f.start_date_local ?? null,
        nombre: f.name ?? null,
        dia: f.start_date_local ? String(f.start_date_local).slice(0, 10) : null,
        distanciaM: metros(f.distance_m),
      });
    }
  }
  if (deTp.length === 0) return actividades;

  const sesiones = await sesionesDeTp(sb, deTp);
  if (!sesiones) return null;
  const instantes = new Map<string, string>();
  for (const trozo of enTrozos(sesiones.map((s) => s.id))) {
    const { data, error } = await sb.from("trainingpeaks_detalle").select("actividad_id, instante:detalle->salida->>instante").in("actividad_id", trozo);
    if (error) {
      console.error("[segmentos] comienzo de las sesiones de TrainingPeaks", error.message);
      return null;
    }
    for (const f of (data ?? []) as unknown as Array<{ actividad_id: string; instante: string | null }>) {
      if (typeof f.instante === "string" && Number.isFinite(Date.parse(f.instante))) instantes.set(f.actividad_id, f.instante);
    }
  }
  const gemelas = await gemelasDeIcuConTraza(sb, sesiones);
  if (!gemelas) return null;
  for (const s of sesiones) {
    actividades.set(s.id, {
      id: s.id,
      tipo: s.sport_type ?? null,
      rodillo: false,
      inicio: instantes.get(s.id) ?? null,
      nombre: s.name ?? null,
      dia: s.workout_day,
      distanciaM: metros(s.distance_m),
      eclipsadaPor: gemelas.get(s.id) ?? null,
    });
  }
  return actividades;
}

/** Una salida de la que se puede cortar un segmento: de bici o carrera al aire libre y con su traza guardada. */
export interface SalidaConRecorrido {
  /** El id de la fuente de su traza (`i…` o `tp-…`): el de `actividad_trazas`. */
  id: string;
  athleteId: string;
  nombre: string;
  /** El día local de la salida (`AAAA-MM-DD`). */
  dia: string;
  deporte: DeporteDeSegmento;
  distanciaM: number | null;
}

/**
 * Las últimas salidas de bici y carrera al aire libre CON traza guardada, de
 * la más reciente a la más antigua: las de un atleta (`athleteId`) o las de
 * todos los que quien llama ve (la RLS: el atleta, las suyas; el entrenador,
 * las de sus atletas). `null` si no se pudo leer.
 *
 * Mira las `seMiran` últimas actividades de CADA fuente y enseña `cuantas`. Lo
 * de cada una (deporte, día, nombre, distancia) lo da
 * `leerActividadesParaMedir`, y con ello la regla de las dos fuentes: una
 * sesión de TrainingPeaks cuya gemela de intervals.icu tiene traza no sale —
 * sale la de icu, que es la que se mide (aunque no estuviera entre las últimas
 * de icu que se miraron). SOLO LEE.
 */
export async function leerSalidasConRecorrido(
  supabase: ClienteActividades,
  de: { athleteId?: string; seMiran: number; cuantas: number },
): Promise<SalidaConRecorrido[] | null> {
  const sb = supabase as unknown as SupabaseClient;
  // Solo el id de las últimas de cada fuente; `start_date_local` está en las dos (en TrainingPeaks es su día).
  const ultimas = (tabla: "intervals_activities" | "trainingpeaks_activities") => {
    const q = sb.from(tabla).select("id");
    return (de.athleteId ? q.eq("athlete_id", de.athleteId) : q).order("start_date_local", { ascending: false }).order("id").limit(de.seMiran);
  };
  const [icu, tp] = await Promise.all([ultimas("intervals_activities"), ultimas("trainingpeaks_activities")]);
  if (icu.error || tp.error) {
    console.error("[segmentos] salidas con recorrido", (icu.error ?? tp.error)?.message);
    return null;
  }
  const candidatas = [...(icu.data ?? []), ...(tp.data ?? [])].map((f) => f.id as string);

  // Cuáles tienen su traza guardada, y de qué atleta es cada una.
  const atletaDe = new Map<string, string>();
  const trazas = await Promise.all(enTrozos(candidatas).map((trozo) => sb.from("actividad_trazas").select("actividad_id, athlete_id").in("actividad_id", trozo)));
  for (const t of trazas) {
    if (t.error) {
      console.error("[segmentos] salidas con recorrido: trazas", t.error.message);
      return null;
    }
    for (const f of t.data ?? []) atletaDe.set(f.actividad_id as string, f.athlete_id as string);
  }
  const actividades = await leerActividadesParaMedir(supabase, [...atletaDe.keys()]);
  if (!actividades) return null;

  // La gemela de icu de una sesión eclipsada puede no estar entre las últimas que se miraron: se trae (su traza existe).
  const faltan = new Map<string, string>();
  for (const [id, a] of actividades) {
    const atleta = atletaDe.get(id);
    if (a.eclipsadaPor && atleta && !atletaDe.has(a.eclipsadaPor)) faltan.set(a.eclipsadaPor, atleta);
  }
  if (faltan.size > 0) {
    const gemelas = await leerActividadesParaMedir(supabase, [...faltan.keys()]);
    if (!gemelas) return null;
    for (const [id, a] of gemelas) {
      actividades.set(id, a);
      atletaDe.set(id, faltan.get(id)!);
    }
  }

  const salidas: Array<{ salida: SalidaConRecorrido; inicio: number }> = [];
  for (const [id, a] of actividades) {
    const athleteId = atletaDe.get(id);
    const deporte = a.eclipsadaPor ? null : deporteDeLaActividad(a);
    if (!deporte || !athleteId || !a.dia) continue;
    const inicio = a.inicio ? Date.parse(a.inicio) : NaN;
    salidas.push({ salida: { id, athleteId, nombre: a.nombre ?? "Actividad", dia: a.dia, deporte, distanciaM: a.distanciaM ?? null }, inicio: Number.isFinite(inicio) ? inicio : 0 });
  }
  salidas.sort((a, b) => (a.salida.dia < b.salida.dia ? 1 : a.salida.dia > b.salida.dia ? -1 : b.inicio - a.inicio || (a.salida.id < b.salida.id ? -1 : 1)));
  return salidas.slice(0, de.cuantas).map((s) => s.salida);
}

/** Un paso como lo guarda `segmento_pasos_reemplazar`. */
export type PasoParaGuardar = PasoDetectado & { inicio_at: string };

/** Los pasos del detector con el instante en que empezó cada uno; lista vacía si la actividad no tiene comienzo. */
export function pasosParaGuardar(pasos: readonly PasoDetectado[], inicio: string | null): PasoParaGuardar[] {
  const t0 = inicio ? Date.parse(inicio) : NaN;
  if (!Number.isFinite(t0)) return [];
  return pasos.map((p) => ({ ...p, inicio_at: new Date(t0 + p.t_inicio_s * 1000).toISOString() }));
}

/**
 * Los pasos de la actividad por el segmento, o `null` si no le toca (otro
 * deporte, o su caja no lo contiene). Una sesión de TrainingPeaks cuya gemela
 * de intervals.icu tiene traza no deja ninguno (lista vacía: los que tuviera
 * se quitan). Si la actividad es aquella de la que se cortó el segmento, el
 * detector sabe desde qué metro (`segmento.corte`): ese paso se queda siempre.
 */
export function pasosDeLaActividad(segmento: SegmentoConForma, actividad: ActividadParaMedir, traza: TrazaResumida): PasoParaGuardar[] | null {
  if (deporteDeLaActividad(actividad) !== segmento.deporte) return null;
  if (!cajaContiene(traza.caja, segmento.caja, segmento.toleranciaM)) return null;
  if (actividad.eclipsadaPor) return [];
  const ancla = segmento.corte && segmento.corte.actividadId === actividad.id ? segmento.corte.desdeM : null;
  return pasosParaGuardar(detectarPasos(segmento, traza, PARAMETROS_DE_DETECCION, ancla), actividad.inicio);
}

/** Deja en la base los pasos (también «ninguno») de una actividad por un segmento. Cuántos quedan; `null` si no se pudo. */
async function reemplazarPasos(supabase: ClienteActividades, segmentoId: string, actividadId: string, pasos: readonly PasoParaGuardar[]): Promise<number | null> {
  const { data, error } = await (supabase as unknown as SupabaseClient).rpc("segmento_pasos_reemplazar", {
    p_segmento_id: segmentoId,
    p_actividad_id: actividadId,
    p_pasos: pasos,
  });
  if (error) {
    console.error("[segmentos] guardar pasos", segmentoId, actividadId, error.message);
    return null;
  }
  return typeof data === "number" && data >= 0 ? data : null;
}

/**
 * Mide UNA traza contra UN segmento y deja en la base lo que salga (también
 * «ninguno»: una actividad que ya no pasa pierde sus pasos). Devuelve cuántos
 * pasos quedan; `null` si no le tocaba o no se pudo guardar.
 */
export async function medirYGuardar(
  supabase: ClienteActividades,
  segmento: SegmentoConForma,
  actividad: ActividadParaMedir,
  traza: TrazaResumida,
): Promise<number | null> {
  const pasos = pasosDeLaActividad(segmento, actividad, traza);
  if (!pasos) return null;
  return reemplazarPasos(supabase, segmento.id, actividad.id, pasos);
}

type FilaLeida = Pick<FilaDeTraza, "actividad_id" | "athlete_id" | "version" | "polilinea" | "canales" | "min_lat" | "min_lon" | "max_lat" | "max_lon">;

/**
 * Las sesiones de TrainingPeaks CON traza guardada que son la misma salida que
 * alguna de estas actividades de intervals.icu (cuya traza acaba de llegar):
 * sus pasos sobran. Lista vacía si no hay ninguna o no se pudo leer.
 */
async function gemelasDeTpConTraza(sb: SupabaseClient, athleteId: string, deIcu: ReadonlyArray<{ id: string; dia: string }>): Promise<string[]> {
  const nuevas = new Set(deIcu.map((a) => a.id));
  const dias = deIcu.map((a) => a.dia).sort();
  if (dias.length === 0) return [];
  const { data, error } = await sb
    .from("trainingpeaks_activities")
    .select("id")
    .eq("athlete_id", athleteId)
    .gte("workout_day", dias[0])
    .lte("workout_day", dias[dias.length - 1])
    .limit(1000);
  if (error || !data || data.length === 0) return [];
  const conTraza: string[] = [];
  for (const trozo of enTrozos(data.map((f) => f.id as string))) {
    const t = await sb.from("actividad_trazas").select("actividad_id").in("actividad_id", trozo);
    if (t.error) return [];
    for (const f of t.data ?? []) conTraza.push(f.actividad_id as string);
  }
  if (conTraza.length === 0) return [];
  const sesiones = await sesionesDeTp(sb, conTraza);
  const gemelas = sesiones ? await gemelasDeIcuConTraza(sb, sesiones) : null;
  return gemelas ? [...gemelas].filter(([, icuId]) => nuevas.has(icuId)).map(([tpId]) => tpId) : [];
}

/**
 * Unas trazas de UN atleta que se acaban de guardar (una al abrir una
 * actividad; decenas en cada llamada de la importación de TrainingPeaks)
 * contra los segmentos que le tocan. Devuelve cuántos pasos dejó. Nunca lanza.
 */
export async function medirTrazasRecienGuardadas(supabase: ClienteActividades, athleteId: string, filas: readonly Omit<FilaLeida, "athlete_id">[]): Promise<number> {
  const sb = supabase as unknown as SupabaseClient;
  try {
    if (filas.length === 0) return 0;
    // Los suyos y (si los ve quien llama) los de su entrenador; sin los archivados. Sin ninguno, acaba aquí.
    const s = await sb.from("segmentos").select(COLUMNAS_DE_SEGMENTO_CON_FORMA).is("archivado_at", null).or(`athlete_id.eq.${athleteId},coach_id.not.is.null`);
    if (s.error) {
      if (!esFaltaDeEsquema(s.error)) console.error("[segmentos] al llegar", s.error.message);
      return 0;
    }
    const segmentos = ((s.data ?? []) as unknown as FilaDeSegmento[]).map(segmentoConFormaDeFila).filter((x): x is SegmentoConForma => x !== null);
    if (segmentos.length === 0) return 0;

    const actividades = await leerActividadesParaMedir(supabase, filas.map((f) => f.actividad_id));
    if (!actividades) return 0;
    let pasos = 0;
    const deportes = new Set<DeporteDeSegmento>();
    for (const fila of filas) {
      const actividad = actividades.get(fila.actividad_id);
      const deporte = actividad ? deporteDeLaActividad(actividad) : null;
      const traza = deporte ? trazaDeLaFila(fila) : null;
      if (!actividad || !deporte || !traza) continue;
      deportes.add(deporte);
      for (const segmento of segmentos) {
        if (segmento.deporte !== deporte) continue;
        pasos += (await medirYGuardar(supabase, segmento, actividad, traza)) ?? 0;
      }
    }

    // Si lo que ha llegado es de intervals.icu, su gemela de TrainingPeaks deja de contar.
    const deIcu = filas.flatMap((f) => {
      const dia = esIdTp(f.actividad_id) ? null : actividades.get(f.actividad_id)?.dia;
      return dia ? [{ id: f.actividad_id, dia }] : [];
    });
    if (deIcu.length > 0) {
      for (const tpId of await gemelasDeTpConTraza(sb, athleteId, deIcu)) {
        for (const segmento of segmentos) if (deportes.has(segmento.deporte)) await reemplazarPasos(supabase, segmento.id, tpId, []);
      }
    }
    return pasos;
  } catch (e) {
    console.error("[segmentos] al llegar", e instanceof Error ? e.message : "error");
    return 0;
  }
}

/**
 * La actividad `actividadId`, cuya traza se acaba de guardar, contra los
 * segmentos de su atleta. Devuelve cuántos pasos dejó. Nunca lanza.
 */
export async function detectarAlLlegar(supabase: ClienteActividades, actividadId: string): Promise<number> {
  try {
    const t = await (supabase as unknown as SupabaseClient)
      .from("actividad_trazas")
      .select("actividad_id, athlete_id, version, polilinea, canales, min_lat, min_lon, max_lat, max_lon")
      .eq("actividad_id", actividadId)
      .maybeSingle();
    if (t.error || !t.data) return 0;
    const fila = t.data as FilaLeida;
    return await medirTrazasRecienGuardadas(supabase, fila.athlete_id, [fila]);
  } catch (e) {
    console.error("[segmentos] al llegar", actividadId, e instanceof Error ? e.message : "error");
    return 0;
  }
}
