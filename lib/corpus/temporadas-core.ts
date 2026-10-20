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
 * ## El corte
 *
 * El de `temporadaDe` (lib/importacion-tp/temporada.ts, `CORTE_DE_TEMPORADA`,
 * hoy el 1-nov): el corte vive allí y en ningún otro sitio. Una temporada es
 * una fila por (perfil, primer día): `desde`/`hasta` salen de `temporadaDe`.
 *
 * Las temporadas de un perfil se leen por SOLAPE con los días tocados, no por
 * su primer día: así una fila guardada con otro corte (las del 1-jul, antes
 * del 20-oct) no se queda fuera. Y si al crear una temporada ya hay otra
 * guardada que la PISA con otras fechas (otro corte), se para y se dice: dos
 * temporadas solapadas del mismo atleta no se crean en silencio; antes hay
 * que recalcular las guardadas (SQL en `docs/importar-trainingpeaks.md`).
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
import { temporadaDe, type Temporada } from "@/lib/importacion-tp/temporada";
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

/** Las temporadas distintas de unos días, por su primer día. Pura. */
export function temporadasDeLosDias(dias: Iterable<string>): Map<string, Temporada> {
  const out = new Map<string, Temporada>();
  for (const d of dias) {
    const t = temporadaDe(d);
    if (!out.has(t.inicio)) out.set(t.inicio, t);
  }
  return out;
}

/**
 * Las temporadas guardadas del perfil que contienen alguno de `dias`, sea cual
 * sea el corte con que se guardaron (por solape, no por su primer día). Un
 * perfil tiene pocas (una por año): se acota por el rango y se filtra aquí.
 */
async function leerTemporadasQueTocan(
  supabase: Cliente,
  perfilId: string,
  dias: readonly string[],
): Promise<{ ok: true; filas: TemporadaGuardada[] } | { ok: false; error: ErrorPg }> {
  if (dias.length === 0) return { ok: true, filas: [] };
  const ordenados = [...dias].sort();
  const primero = ordenados[0]!;
  const ultimo = ordenados[ordenados.length - 1]!;
  const { data, error } = await supabase
    .from("corpus_temporadas")
    .select("id, desde, hasta, estado, generado_at, perfil_entonces")
    .eq("perfil_id", perfilId)
    .lte("desde", ultimo)
    .gte("hasta", primero);
  if (error) return { ok: false, error };
  const filas = ((data ?? []) as TemporadaGuardada[]).filter((t) => ordenados.some((d) => d >= t.desde && d <= t.hasta));
  return { ok: true, filas };
}

/** ¿Se pisan dos rangos de días (incluidos los extremos)? */
const sePisan = (a: { desde: string; hasta: string }, b: { inicio: string; fin: string }) => a.desde <= b.fin && b.inicio <= a.hasta;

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

interface Choque {
  nueva: Temporada;
  guardada: TemporadaGuardada;
}

/** La primera temporada por crear que pisa una guardada con otras fechas; `null` si ninguna. */
function choqueDeCorte(faltan: readonly Temporada[], guardadas: readonly TemporadaGuardada[]): Choque | null {
  for (const nueva of faltan) {
    const guardada = guardadas.find((g) => sePisan(g, nueva));
    if (guardada) return { nueva, guardada };
  }
  return null;
}

/** Lo que se dice (y se anota) cuando una temporada nueva pisaría una guardada con otro corte. */
function avisarDelChoque({ nueva, guardada }: Choque, coachId: string, perfilId: string): string {
  const mensaje =
    `Este atleta ya tiene en el corpus la temporada ${guardada.desde} → ${guardada.hasta}, cortada con otra fecha, ` +
    `y la de ${nueva.inicio} → ${nueva.fin} la pisaría. Antes de importar más días planificados suyos hay que ` +
    "recalcular sus temporadas guardadas con el corte de hoy (docs/importar-trainingpeaks.md, «Temporadas ya guardadas»).";
  registrarError("corpus.temporadas.otro_corte", { message: mensaje }, {
    userId: coachId,
    queIntentaba: "Crear las temporadas del atleta en el corpus",
    contexto: { perfil_id: perfilId, guardada: `${guardada.desde}..${guardada.hasta}`, nueva: `${nueva.inicio}..${nueva.fin}` },
  });
  return mensaje;
}

/** Las temporadas por crear de unos días, y las guardadas que los tocan (o tocan esas temporadas). */
async function leerLoQueHayYLoQueFalta(
  supabase: Cliente,
  perfilId: string,
  dias: readonly string[],
): Promise<{ ok: true; tocadas: Map<string, Temporada>; ya: TemporadaGuardada[]; faltan: Temporada[] } | { ok: false; error: ErrorPg }> {
  const tocadas = temporadasDeLosDias(dias);
  if (tocadas.size === 0) return { ok: true, tocadas, ya: [], faltan: [] };
  const rangos = [...tocadas.values()].flatMap((t) => [t.inicio, t.fin]);
  const leidas = await leerTemporadasQueTocan(supabase, perfilId, [...dias, ...rangos]);
  if (!leidas.ok) return leidas;
  const desdes = new Set(leidas.filas.map((t) => t.desde));
  return { ok: true, tocadas, ya: leidas.filas, faltan: [...tocadas.values()].filter((t) => !desdes.has(t.inicio)) };
}

/**
 * ANTES de guardar días planificados: ¿alguna de sus temporadas pisaría una
 * guardada con otro corte? Así el aviso llega sin haber escrito nada del
 * corpus (lo llama `planificadas-core.ts`). `asegurarTemporadas` lo vuelve a
 * comprobar al crear.
 */
export async function comprobarQueNoPisan(
  supabase: Cliente,
  coachId: string,
  perfilId: string,
  dias: Iterable<string>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const r = await leerLoQueHayYLoQueFalta(supabase, perfilId, [...new Set(dias)]);
  if (!r.ok) {
    return {
      ok: false,
      error: registrarError("corpus.temporadas.leer", r.error, {
        userId: coachId,
        queIntentaba: "Leer las temporadas del atleta en el corpus",
      }).mensaje,
    };
  }
  const choque = choqueDeCorte(r.faltan, r.ya);
  return choque ? { ok: false, error: avisarDelChoque(choque, coachId, perfilId) } : { ok: true };
}

export type ResultadoTemporadas =
  | {
      ok: true;
      /** Temporadas nuevas. */
      creadas: number;
      /** Temporadas generadas cuyo resumen se ha quedado viejo y vuelven a «pendiente». */
      aPendiente: number;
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

  const r = await leerLoQueHayYLoQueFalta(supabase, perfilId, [...new Set(dias)]);
  if (!r.ok) return fallo("corpus.temporadas.leer", r.error, "Leer las temporadas del atleta en el corpus");
  if (r.tocadas.size === 0) return { ok: true, creadas: 0, aPendiente: 0 };
  const { ya: guardadas, faltan } = r;

  // Una que falta y que PISA una guardada con otras fechas (otro corte): no se crea en silencio.
  const choque = choqueDeCorte(faltan, guardadas);
  if (choque) return { ok: false, error: avisarDelChoque(choque, coachId, perfilId) };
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

  return { ok: true, creadas, aPendiente: viejas.length };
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
