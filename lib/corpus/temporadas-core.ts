/**
 * LAS TEMPORADAS DEL CORPUS — crea las `corpus_temporadas` que salen de lo
 * planificado que se guarda, devuelve a `pendiente` las que ya tenían resumen
 * y reciben sesiones nuevas, y al deshacer borra las que se quedan vacías.
 * Y lo que vuelve a «pendiente» se escribe con UNAS constantes
 * (`VEREDICTO_PENDIENTE`, `A_PENDIENTE`) que comparten el resumen y el
 * veredicto: las tres columnas del veredicto se mueven juntas o la CHECK
 * `corpus_temporadas_veredicto_fechado` lo niega.
 *
 * Lo llaman `lib/importacion-tp/planificadas-core.ts` (al guardar y al
 * deshacer) y `lib/corpus/resumen-core.ts` (`caducarSiHaySesionesPosteriores`,
 * tras guardar un resumen). Recibe el cliente del entrenador: la RLS decide qué
 * es suyo.
 *
 * ## El corte, y la línea continua
 *
 * El histórico de un atleta es UNA LÍNEA CONTINUA de días (`corpus_sesiones`
 * cuelga del perfil y de su `workout_day`, sin clave hacia ninguna
 * temporada). Una temporada es solo un RANGO de fechas sobre esa línea, la
 * ventana que se resume; nunca una frontera que pare o parta datos (decisión
 * del entrenador, 20-oct-2026: «entenderlo todo como algo CONSTANTE»).
 *
 * Por eso, al recibir días (`temporadasPorCrear`, pura):
 *   · un día que ya cae en una temporada guardada, con el corte que sea (las
 *     del 1-jul de antes del 20-oct, las del 1-nov), es de ESA: no se crea
 *     nada;
 *   · un día que no cae en ninguna va a la temporada del corte de hoy
 *     (`temporadaDe`, `CORTE_DE_TEMPORADA`) RECORTADA para no pisar las
 *     guardadas: el trozo entre la guardada anterior y la siguiente.
 * Así ninguna temporada se solapa con otra, ningún día se queda sin la suya
 * y nada se para por el corte. Las guardadas no se recalculan ni se borran.
 *
 * Las temporadas de un perfil se leen por SOLAPE con el rango tocado, no por
 * su primer día.
 *
 * ## Crear sin pisar
 *
 * `insert … on conflict (perfil_id, desde) do nothing` (`upsert` con
 * `ignoreDuplicates`): un `upsert` que actualizase pediría UPDATE de
 * `perfil_id`, que la tabla no concede (42501). La nueva entra con la foto
 * ANÓNIMA de hoy (`perfil.ts`), `estado = pendiente` y `veredicto = pendiente`
 * (los valores por defecto de la tabla). Una que ya existía con la foto vacía
 * (`{}`) recibe la de hoy; una que ya la tenía NO se toca (puede haberla
 * corregido el entrenador).
 *
 * ## Un resumen viejo no se queda como bueno
 *
 * Si una temporada YA generada tiene sesiones guardadas DESPUÉS de su resumen
 * (`created_at > generado_at`), su resumen ya no describe lo que hay: vuelve,
 * en UN update, a `estado = pendiente`, `resumen = null` y el veredicto a
 * `pendiente` con `veredicto_at` nulo (las CHECK: el veredicto va sobre un
 * resumen generado, y fechado si no es pendiente). Se decide mirando los
 * DATOS, no «esta llamada ha insertado algo»: así un reintento tras un fallo a
 * medias (las sesiones entraron, la temporada no se tocó) lo arregla igual.
 * Para que la comparación valga, `generado_at` es el momento en que el resumen
 * LEYÓ las sesiones, no el de guardarlo (resumen-core), y al guardar se
 * aplica esta misma regla a la temporada recién generada: lo que entró
 * mientras el modelo escribía la deja en pendiente.
 *
 * ## Deshacer
 *
 * La temporada no lleva sello (puede salir de dos descargas). Tras borrar las
 * sesiones de una importación, de cada temporada que contiene alguno de sus
 * días (por solape: también las de otro corte): sin sesiones en
 * `[desde, hasta]` → se BORRA; con alguna → vuelve a `pendiente` como arriba.
 * Si se quedase una temporada vacía, el seudónimo no se olvidaría
 * (`olvidarPerfilSiVacio` cuenta temporadas).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import { etiquetaDeTemporada, temporadaDe, type Temporada } from "@/lib/importacion-tp/temporada";
import { comoJson, leerFotoAnonima, type PerfilEntonces } from "./perfil";

type Cliente = SupabaseClient<Database>;
type ErrorPg = { code?: string | null; message?: string | null };

/** El veredicto de vuelta a «pendiente»: sin texto y sin fecha (CHECK `…_veredicto_fechado`). */
export const VEREDICTO_PENDIENTE = {
  veredicto: "pendiente",
  veredicto_texto: null,
  veredicto_at: null,
} as const;

/** Lo que se escribe para devolver una temporada a «pendiente» (cumple todas las CHECK). */
export const A_PENDIENTE = {
  estado: "pendiente",
  resumen: null,
  error_mensaje: null,
  ...VEREDICTO_PENDIENTE,
} as const;

interface TemporadaGuardada {
  id: string;
  desde: string;
  hasta: string;
  estado: string;
  generado_at: string | null;
  perfil_entonces: unknown;
}

const esFotoVacia = (v: unknown) =>
  v === null || (typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length === 0);

/** Las temporadas distintas de unos días con el corte de hoy, por su primer día (sin mirar las guardadas). Pura. */
export function temporadasDeLosDias(dias: Iterable<string>): Map<string, Temporada> {
  const out = new Map<string, Temporada>();
  for (const d of dias) {
    const t = temporadaDe(d);
    if (!out.has(t.inicio)) out.set(t.inicio, t);
  }
  return out;
}

/** Un rango de días guardado (`desde`/`hasta` incluidos). */
export interface RangoGuardado {
  desde: string;
  hasta: string;
}

/** Un día más o menos, `AAAA-MM-DD`. */
function moverDia(dia: string, n: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const contiene = (t: RangoGuardado, dia: string) => dia >= t.desde && dia <= t.hasta;

/**
 * Las temporadas que hay que CREAR para que cada uno de `dias` tenga la suya
 * sin pisar las `guardadas` (ver la cabecera, «la línea continua»): por cada
 * día que no cae en ninguna guardada, la temporada del corte de hoy recortada
 * entre la guardada anterior y la siguiente. Una por primer día, en orden.
 * Pura.
 */
export function temporadasPorCrear(dias: Iterable<string>, guardadas: readonly RangoGuardado[]): Temporada[] {
  const out = new Map<string, Temporada>();
  for (const dia of new Set(dias)) {
    if (guardadas.some((g) => contiene(g, dia))) continue;
    if ([...out.values()].some((t) => dia >= t.inicio && dia <= t.fin)) continue;
    const natural = temporadaDe(dia);
    let inicio = natural.inicio;
    let fin = natural.fin;
    for (const g of guardadas) {
      if (g.hasta < dia && g.hasta >= inicio) inicio = moverDia(g.hasta, 1);
      if (g.desde > dia && g.desde <= fin) fin = moverDia(g.desde, -1);
    }
    out.set(inicio, { inicio, fin, etiqueta: etiquetaDeTemporada(inicio, fin) });
  }
  return [...out.values()].sort((a, b) => a.inicio.localeCompare(b.inicio));
}

/**
 * Las temporadas guardadas del perfil que se solapan con `[primero, ultimo]`,
 * sea cual sea el corte con que se guardaron. Un perfil tiene pocas (una por
 * año): se acota por el rango.
 */
async function leerTemporadasDelRango(
  supabase: Cliente,
  perfilId: string,
  primero: string,
  ultimo: string,
): Promise<{ ok: true; filas: TemporadaGuardada[] } | { ok: false; error: ErrorPg }> {
  const { data, error } = await supabase
    .from("corpus_temporadas")
    .select("id, desde, hasta, estado, generado_at, perfil_entonces")
    .eq("perfil_id", perfilId)
    .lte("desde", ultimo)
    .gte("hasta", primero);
  if (error) return { ok: false, error };
  return { ok: true, filas: (data ?? []) as TemporadaGuardada[] };
}

/** Las temporadas guardadas del perfil que contienen alguno de `dias` (por solape, con el corte que sea). */
async function leerTemporadasQueTocan(
  supabase: Cliente,
  perfilId: string,
  dias: readonly string[],
): Promise<{ ok: true; filas: TemporadaGuardada[] } | { ok: false; error: ErrorPg }> {
  if (dias.length === 0) return { ok: true, filas: [] };
  const ordenados = [...dias].sort();
  const r = await leerTemporadasDelRango(supabase, perfilId, ordenados[0]!, ordenados[ordenados.length - 1]!);
  if (!r.ok) return r;
  return { ok: true, filas: r.filas.filter((t) => ordenados.some((d) => contiene(t, d))) };
}

/** ¿Hay sesiones de la temporada guardadas DESPUÉS de su resumen? */
async function tieneSesionesPosteriores(
  supabase: Cliente,
  perfilId: string,
  t: Pick<TemporadaGuardada, "desde" | "hasta" | "generado_at">,
): Promise<{ ok: true; si: boolean } | { ok: false; error: ErrorPg }> {
  if (!t.generado_at) return { ok: true, si: false };
  const { count, error } = await supabase
    .from("corpus_sesiones")
    .select("id", { count: "exact", head: true })
    .eq("perfil_id", perfilId)
    .gte("workout_day", t.desde)
    .lte("workout_day", t.hasta)
    .gt("created_at", t.generado_at);
  if (error) return { ok: false, error };
  return { ok: true, si: (count ?? 0) > 0 };
}

/**
 * Las guardadas que contienen alguno de los días y las que faltan por crear.
 * Se lee UNA vez el rango entero de las temporadas naturales de los días: una
 * guardada que no contiene ningún día pero cae dentro de esa temporada natural
 * también recorta la nueva.
 */
async function leerLoQueHayYLoQueFalta(
  supabase: Cliente,
  perfilId: string,
  dias: readonly string[],
): Promise<{ ok: true; ya: TemporadaGuardada[]; faltan: Temporada[] } | { ok: false; error: ErrorPg }> {
  const naturales = [...temporadasDeLosDias(dias).values()];
  if (naturales.length === 0) return { ok: true, ya: [], faltan: [] };
  const primero = naturales.map((t) => t.inicio).sort()[0]!;
  const ultimo = naturales.map((t) => t.fin).sort().at(-1)!;
  const leidas = await leerTemporadasDelRango(supabase, perfilId, primero, ultimo);
  if (!leidas.ok) return leidas;
  return {
    ok: true,
    ya: leidas.filas.filter((t) => dias.some((d) => contiene(t, d))),
    faltan: temporadasPorCrear(dias, leidas.filas),
  };
}

export type ResultadoTemporadas =
  | {
      ok: true;
      /** Temporadas nuevas. */
      creadas: number;
      /** Temporadas generadas cuyo resumen se ha quedado viejo y vuelven a «pendiente». */
      aPendiente: number;
      /** Las temporadas (guardadas o recién creadas) de las que cuelgan los días, en orden. */
      rangos: RangoGuardado[];
    }
  | { ok: false; error: string };

/**
 * Las temporadas de los días que la llamada ha tocado (los nuevos y los que ya
 * estaban: así un reintento crea las que faltaran), del perfil `perfilId` de
 * `atletaId`.
 */
export async function asegurarTemporadas(
  supabase: Cliente,
  coachId: string,
  perfilId: string,
  atletaId: string,
  dias: Iterable<string>,
): Promise<ResultadoTemporadas> {
  const fallo = (evento: string, error: unknown, queIntentaba: string): ResultadoTemporadas => ({
    ok: false,
    error: registrarError(evento, error, { userId: coachId, queIntentaba }).mensaje,
  });

  const lista = [...new Set(dias)];
  if (lista.length === 0) return { ok: true, creadas: 0, aPendiente: 0, rangos: [] };
  const r = await leerLoQueHayYLoQueFalta(supabase, perfilId, lista);
  if (!r.ok) return fallo("corpus.temporadas.leer", r.error, "Leer las temporadas del atleta en el corpus");
  const { ya: guardadas, faltan } = r;

  const sinFoto = guardadas.filter((t) => esFotoVacia(t.perfil_entonces));

  // La foto de hoy, solo si hace falta.
  let foto: PerfilEntonces | null = null;
  if (faltan.length > 0 || sinFoto.length > 0) {
    const leida = await leerFotoAnonima(supabase, atletaId);
    if (!leida.ok) return fallo("corpus.temporadas.leer_foto", leida.error, "Leer el perfil del atleta para sus temporadas");
    foto = leida.foto;
  }

  let creadas = 0;
  if (faltan.length > 0) {
    const { data, error } = await supabase
      .from("corpus_temporadas")
      .upsert(
        faltan.map((t) => ({ perfil_id: perfilId, desde: t.inicio, hasta: t.fin, perfil_entonces: comoJson(foto!) })),
        { onConflict: "perfil_id,desde", ignoreDuplicates: true },
      )
      .select("id");
    if (error) return fallo("corpus.temporadas.crear", error, "Crear las temporadas del atleta en el corpus");
    creadas = (data ?? []).length;
  }

  if (sinFoto.length > 0) {
    const { error } = await supabase
      .from("corpus_temporadas")
      .update({ perfil_entonces: comoJson(foto!) })
      .in(
        "id",
        sinFoto.map((t) => t.id),
      );
    if (error) return fallo("corpus.temporadas.foto", error, "Poner el perfil del atleta en sus temporadas");
  }

  // Las que tenían resumen y ahora tienen sesiones posteriores a él.
  const viejas: string[] = [];
  for (const t of guardadas) {
    if (t.estado !== "generado") continue;
    const p = await tieneSesionesPosteriores(supabase, perfilId, t);
    if (!p.ok) return fallo("corpus.temporadas.comprobar_resumen", p.error, "Comprobar si el resumen de una temporada sigue al día");
    if (p.si) viejas.push(t.id);
  }
  if (viejas.length > 0) {
    const { error } = await supabase.from("corpus_temporadas").update(A_PENDIENTE).in("id", viejas);
    if (error) return fallo("corpus.temporadas.a_pendiente", error, "Marcar como pendiente el resumen de una temporada con sesiones nuevas");
  }

  const rangos = [
    ...guardadas.map((t) => ({ desde: t.desde, hasta: t.hasta })),
    ...faltan.map((t) => ({ desde: t.inicio, hasta: t.fin })),
  ].sort((a, b) => a.desde.localeCompare(b.desde));
  return { ok: true, creadas, aPendiente: viejas.length, rangos };
}

/**
 * La regla de arriba («un resumen viejo no se queda como bueno») para UNA
 * temporada recién generada: si tiene sesiones guardadas después de
 * `generado_at` —entraron mientras el modelo escribía—, vuelve a pendiente.
 * Solo si sigue generada (el filtro): no pisa nada que haya cambiado entre tanto.
 */
export async function caducarSiHaySesionesPosteriores(
  supabase: Cliente,
  perfilId: string,
  t: { id: string; desde: string; hasta: string; generado_at: string },
): Promise<{ ok: true; caducada: boolean } | { ok: false; error: ErrorPg }> {
  const p = await tieneSesionesPosteriores(supabase, perfilId, t);
  if (!p.ok) return p;
  if (!p.si) return { ok: true, caducada: false };
  const { error } = await supabase.from("corpus_temporadas").update(A_PENDIENTE).eq("id", t.id).eq("estado", "generado");
  if (error) return { ok: false, error };
  return { ok: true, caducada: true };
}

export type ResultadoTrasBorrar =
  | { ok: true; borradas: number; aPendiente: number }
  | { ok: false; error: ErrorPg; evento: string };

/**
 * Tras borrar sesiones del perfil de los días `dias`: de cada temporada
 * guardada que contiene alguno (por solape, sea cual sea su corte), la que se
 * queda sin sesiones se borra; la que conserva alguna y no estaba pendiente,
 * vuelve a pendiente (su resumen describía lo que ya no hay).
 */
export async function ajustarTemporadasTrasBorrar(
  supabase: Cliente,
  perfilId: string,
  dias: Iterable<string>,
): Promise<ResultadoTrasBorrar> {
  const lista = [...new Set(dias)];
  const ya = await leerTemporadasQueTocan(supabase, perfilId, lista);
  if (!ya.ok) return { ok: false, error: ya.error, evento: "corpus.temporadas.leer" };

  const vacias: string[] = [];
  const aPendiente: string[] = [];
  for (const t of ya.filas) {
    const { count, error } = await supabase
      .from("corpus_sesiones")
      .select("id", { count: "exact", head: true })
      .eq("perfil_id", perfilId)
      .gte("workout_day", t.desde)
      .lte("workout_day", t.hasta);
    if (error) return { ok: false, error, evento: "corpus.temporadas.contar_sesiones" };
    if ((count ?? 0) === 0) vacias.push(t.id);
    else if (t.estado !== "pendiente") aPendiente.push(t.id);
  }

  let borradas = 0;
  if (vacias.length > 0) {
    const { data, error } = await supabase.from("corpus_temporadas").delete().in("id", vacias).select("id");
    if (error) return { ok: false, error, evento: "corpus.temporadas.borrar" };
    borradas = (data ?? []).length;
  }
  if (aPendiente.length > 0) {
    const { error } = await supabase.from("corpus_temporadas").update(A_PENDIENTE).in("id", aPendiente);
    if (error) return { ok: false, error, evento: "corpus.temporadas.a_pendiente" };
  }
  return { ok: true, borradas, aPendiente: aPendiente.length };
}
