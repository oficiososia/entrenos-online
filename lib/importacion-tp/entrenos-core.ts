/**
 * LA POTENCIA DE LOS FICHEROS DE ENTRENO EN LA BASE (F5) — guardar la MMP de
 * cada fichero .FIT en su sesión de TrainingPeaks (`trainingpeaks_mmp`,
 * migración 20261015150000), leer qué sesiones la tienen ya (para la pasada en
 * seco) y borrarla al deshacer.
 *
 * Lo llaman la server action fina `guardarEntrenosAction` (guardar), el cruce
 * de la pasada en seco (`cruce-core.ts`, leer), `deshacer-core.ts` (borrar) y
 * «Importaciones anteriores» (`anteriores.ts`, contar por sello con
 * `contarPotencias`, el MISMO recuento con que deshacer dice cuántas quitó).
 * Recibe el cliente del entrenador: la RLS decide qué es suyo; nada salta RLS.
 *
 * ## Qué llega y qué se vuelve a decidir aquí
 *
 * El navegador lee los .FIT (no viajan: cientos de MB) y manda de cada uno solo
 * `{ dia, deporte, duracionS, mmp }` (`EntrenoAEnviar`). El casado se HACE AQUÍ
 * otra vez, con `casarEntrenos` (la misma regla que la pasada en seco) contra
 * las sesiones que el atleta tiene GUARDADAS en esos días: el navegador no
 * dice a qué sesión va cada fichero. Por eso se manda la potencia DESPUÉS de
 * guardar las sesiones del CSV, y se mandan TODOS los ficheros del atleta, con
 * o sin potencia (el reparto es uno a uno: un fichero sin potencia también
 * ocupa su sesión).
 *
 * ## Lo ya guardado NUNCA se pisa
 *
 * Una sesión con su MMP ya guardada (de esta importación o de otra) cuenta
 * como «ya estaba». Si un INSERT choca con la clave (otra pestaña, un
 * reintento), se relee y sigue (`insertar-sin-pisar.ts`, el mismo bucle que lo
 * hecho y lo planificado). Cada MMP lleva el sello de la importación que la
 * guardó, que puede no ser el de su sesión: deshacer la borra por él.
 *
 * ## Cuando la base falla
 *
 * Cualquier fallo de lectura o escritura (también el de la tabla que falta si
 * la migración no está aplicada) se dice con el mensaje del registro de
 * errores y para; nunca «0 guardadas». La única excepción es BORRAR al
 * deshacer: si la tabla no existe, esa importación no pudo guardar nada en ella.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { esFaltaDeEsquema, leerTodas } from "@/lib/actividades/leer";
import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import type { MmpGuardada } from "@/lib/strava/mmp-guardada";
import { casarEntrenos, type SesionACasar } from "./casar-entrenos";
import { CUENTA_DE_ENTRENOS_VACIA, type CuentaDeEntrenos, type ResultadoGuardarEntrenos } from "./entrenos";
import { insertarSinPisar } from "./insertar-sin-pisar";
import type { EntrenoAEnviar, SesionGuardada } from "./pasada-entrenos";
import { comprobarDestino } from "./sesiones-core";

type Cliente = SupabaseClient<Database>;
type ErrorPg = { code?: string | null; message?: string | null };

/** Ids por consulta a `trainingpeaks_mmp` (una URL con cientos de ids se pasa de largo). */
const IDS_POR_CONSULTA = 100;

/* ------------------------------------------------------------------ */
/* Leer                                                                */
/* ------------------------------------------------------------------ */

/** Las sesiones de TrainingPeaks de un atleta entre dos días (incluidos), paginando. */
async function sesionesDelRango(
  supabase: Cliente,
  atletaId: string,
  desde: string,
  hasta: string,
): Promise<{ ok: true; sesiones: Array<SesionACasar & { huella: string }> } | { ok: false; error: ErrorPg }> {
  const r = await leerTodas<{ id: string; huella: string; workout_day: string; sport_type: string | null; moving_time_s: number | null }>(
    (d, h) =>
      supabase
        .from("trainingpeaks_activities")
        .select("id, huella, workout_day, sport_type, moving_time_s")
        .eq("athlete_id", atletaId)
        .gte("workout_day", desde)
        .lte("workout_day", hasta)
        .order("id", { ascending: true })
        .range(d, h),
  );
  if (r.error) return { ok: false, error: r.error };
  return {
    ok: true,
    sesiones: r.filas.map((f) => ({
      id: f.id,
      huella: f.huella,
      dia: String(f.workout_day).slice(0, 10),
      deporte: f.sport_type,
      duracionS: f.moving_time_s,
    })),
  };
}

/** De estas sesiones, las que ya tienen su MMP guardada. */
export async function conPotenciaGuardada(
  supabase: Cliente,
  ids: readonly string[],
): Promise<{ ok: true; huellas: Set<string> } | { ok: false; error: ErrorPg }> {
  const con = new Set<string>();
  for (let i = 0; i < ids.length; i += IDS_POR_CONSULTA) {
    const { data, error } = await supabase
      .from("trainingpeaks_mmp")
      .select("actividad_id")
      .in("actividad_id", ids.slice(i, i + IDS_POR_CONSULTA));
    if (error) return { ok: false, error };
    for (const f of data ?? []) con.add(f.actividad_id);
  }
  // `huellas` porque es lo que pide `insertarSinPisar`: aquí la «huella» es el id de la sesión.
  return { ok: true, huellas: con };
}

/**
 * Las sesiones de TrainingPeaks del atleta en el rango y si ya tienen su MMP:
 * lo que la pasada en seco necesita para casar los ficheros. Un fallo (también
 * la tabla `trainingpeaks_mmp` sin crear) es un error: sin saber qué está ya
 * guardado, la pasada no puede decir qué entraría.
 */
export async function leerSesionesParaEntrenos(
  supabase: Cliente,
  atletaId: string,
  desde: string,
  hasta: string,
): Promise<{ ok: true; sesiones: SesionGuardada[] } | { ok: false; error: ErrorPg }> {
  const s = await sesionesDelRango(supabase, atletaId, desde, hasta);
  if (!s.ok) return s;
  const con = await conPotenciaGuardada(
    supabase,
    s.sesiones.map((x) => x.id),
  );
  if (!con.ok) return con;
  // Hacia la pantalla, la sesión se identifica por su HUELLA (la que calcula ella para las del CSV).
  return {
    ok: true,
    sesiones: s.sesiones.map((x) => ({ id: x.huella, huella: x.huella, dia: x.dia, deporte: x.deporte, duracionS: x.duracionS, conPotencia: con.huellas.has(x.id) })),
  };
}

/* ------------------------------------------------------------------ */
/* Guardar                                                             */
/* ------------------------------------------------------------------ */

export async function guardarEntrenos(
  supabase: Cliente,
  coachId: string,
  importacionId: string,
  atletaId: string,
  entrenos: ReadonlyArray<EntrenoAEnviar & { mmp: MmpGuardada | null }>,
): Promise<ResultadoGuardarEntrenos> {
  const cuenta: CuentaDeEntrenos = { ...CUENTA_DE_ENTRENOS_VACIA };
  const parar = (error: string): ResultadoGuardarEntrenos => ({ ok: false, error, ...cuenta });
  if (entrenos.length === 0) return { ok: true, ...cuenta };

  // 1 · La importación es suya y sigue en pie, y el atleta es suyo.
  const mal = await comprobarDestino(supabase, coachId, importacionId, atletaId);
  if (mal) return parar(mal);

  // 2 · Sus sesiones guardadas de esos días.
  const dias = entrenos.map((e) => e.dia).sort();
  const s = await sesionesDelRango(supabase, atletaId, dias[0], dias[dias.length - 1]);
  if (!s.ok) {
    return parar(
      registrarError("importacion_tp.entrenos.leer_sesiones", s.error, {
        userId: coachId,
        queIntentaba: "Leer las sesiones de TrainingPeaks con las que casar los ficheros de entreno",
      }).mensaje,
    );
  }

  // 3 · El casado, aquí: la misma regla que la pasada en seco.
  const casados = casarEntrenos(entrenos, s.sesiones);
  const conMmp: Array<{ huella: string; mmp: MmpGuardada }> = [];
  entrenos.forEach((e, i) => {
    const id = casados[i];
    if (id == null) {
      cuenta.sinCasar++;
      return;
    }
    cuenta.casan++;
    if (e.mmp) conMmp.push({ huella: id, mmp: e.mmp });
    else cuenta.sinPotencia++;
  });
  if (conMmp.length === 0) return { ok: true, ...cuenta };

  // 4 · Lo que ya tiene su MMP no se pisa.
  const ids = conMmp.map((c) => c.huella);
  const ya = await conPotenciaGuardada(supabase, ids);
  if (!ya.ok) {
    return parar(
      registrarError("importacion_tp.entrenos.leer_mmp", ya.error, {
        userId: coachId,
        queIntentaba: "Comprobar qué sesiones tienen ya su potencia guardada",
      }).mensaje,
    );
  }
  const nuevas = conMmp.filter((c) => !ya.huellas.has(c.huella));
  cuenta.yaEstaban += conMmp.length - nuevas.length;

  const r = await insertarSinPisar(
    nuevas,
    (trozo) =>
      supabase
        .from("trainingpeaks_mmp")
        .insert(trozo.map((c) => ({ actividad_id: c.huella, importacion_id: importacionId, mmp: c.mmp }))),
    () => conPotenciaGuardada(supabase, ids),
  );
  cuenta.guardadas += r.escritas.length;
  cuenta.yaEstaban += r.yaEstaban;
  if (r.fallo) {
    return parar(
      registrarError(
        r.fallo.donde === "releer" ? "importacion_tp.entrenos.releer_mmp" : "importacion_tp.entrenos.insertar",
        r.fallo.error,
        {
          userId: coachId,
          queIntentaba: "Guardar la potencia de los ficheros de entreno",
        },
      ).mensaje + (cuenta.guardadas > 0 ? ` Ya se habían guardado ${cuenta.guardadas}: quedan en la importación y puedes deshacerla.` : ""),
    );
  }
  return { ok: true, ...cuenta };
}

/* ------------------------------------------------------------------ */
/* Contar y deshacer                                                   */
/* ------------------------------------------------------------------ */

/**
 * De cuántas sesiones guardó la potencia ESTA importación: sus MMP por SU
 * sello. Es un recuento (`head`, sin traer filas), así que no le afecta el
 * corte de 1.000 filas de PostgREST. El error se devuelve tal cual: cada
 * llamador decide qué decir (nunca un 0 en su lugar).
 */
export async function contarPotencias(
  supabase: Cliente,
  importacionId: string,
): Promise<{ ok: true; n: number } | { ok: false; error: ErrorPg }> {
  const { count, error } = await supabase
    .from("trainingpeaks_mmp")
    .select("actividad_id", { count: "exact", head: true })
    .eq("importacion_id", importacionId);
  if (error) return { ok: false, error };
  return { ok: true, n: count ?? 0 };
}

/**
 * Borra las MMP que guardó la importación (por SU sello: la sesión puede ser
 * de otra importación y se queda). `borradas` es lo que había antes menos lo
 * que queda. Sin la tabla (migración sin aplicar), la importación no pudo
 * guardar nada en ella: 0, sin error.
 */
export async function borrarPotencias(
  supabase: Cliente,
  coachId: string,
  importacionId: string,
): Promise<{ ok: true; borradas: number } | { ok: false; error: string }> {
  const fallo = (evento: string, error: unknown, queIntentaba: string) => ({
    ok: false as const,
    error: registrarError(evento, error, { userId: coachId, queIntentaba }).mensaje,
  });

  const antes = await contarPotencias(supabase, importacionId);
  if (!antes.ok) {
    if (esFaltaDeEsquema(antes.error)) return { ok: true, borradas: 0 };
    return fallo("importacion_tp.deshacer.contar_mmp", antes.error, "Contar la potencia de los ficheros de entreno de la importación");
  }
  if (antes.n === 0) return { ok: true, borradas: 0 };

  const { error } = await supabase.from("trainingpeaks_mmp").delete().eq("importacion_id", importacionId);
  if (error) return fallo("importacion_tp.deshacer.borrar_mmp", error, "Borrar la potencia de los ficheros de entreno de la importación");

  const despues = await contarPotencias(supabase, importacionId);
  if (!despues.ok) return fallo("importacion_tp.deshacer.recontar_mmp", despues.error, "Comprobar que se ha borrado la potencia de los ficheros de entreno");
  if (despues.n > 0) {
    return {
      ok: false,
      error: `No he podido borrar la potencia de ${despues.n.toLocaleString("es-ES")} de las ${antes.n.toLocaleString("es-ES")} sesiones de esta importación (puede ser un permiso).`,
    };
  }
  return { ok: true, borradas: antes.n };
}
