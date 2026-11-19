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
 * `{ dia, deporte, duracionS, mmp, np, ritmo }` (`EntrenoAEnviar`). El casado se HACE AQUÍ
 * otra vez, con `casarEntrenos` (la misma regla que la pasada en seco) contra
 * las sesiones que el atleta tiene GUARDADAS en esos días: el navegador no
 * dice a qué sesión va cada fichero. Por eso se manda la potencia DESPUÉS de
 * guardar las sesiones del CSV, y se mandan TODOS los ficheros del atleta, con
 * o sin potencia (el reparto es uno a uno: un fichero sin potencia también
 * ocupa su sesión).
 *
 * ## La NP, con la MMP (migración 20261021100000)
 *
 * Con la MMP viaja la potencia normalizada del fichero (`np`): el TSS de bici
 * la pide y el CSV no la trae. Va en la misma fila (`np_watts`). Sin la
 * columna (migración sin aplicar), la MMP se guarda igual, sin NP.
 *
 * ## El ritmo de las carreras (migración 20261021110000)
 *
 * De una carrera viaja además su mejor tiempo por distancia (`ritmo`), en la
 * misma fila: una carrera sin potenciómetro entra SOLO con su ritmo (`mmp`
 * null). Sin la migración, la fila va sin ritmo y la carrera sin MMP no entra.
 *
 * ## Completar al volver a dar el ZIP — el único UPDATE
 *
 * Una sesión que ya tenía su fila COMPLETA lo que le falta y el fichero trae:
 * la NP solo donde está vacía, el ritmo donde está vacío o es de una cuenta
 * vieja (lo único que se sustituye: es una cuenta del fichero, no un dato de
 * nadie), y la MMP AMPLIADA con las duraciones que le faltan (las de antes del
 * 20-oct acaban en 1 h; las que tenía no cambian). Ver `completarLoQueFalta`.
 *
 * ## Lo ya guardado NUNCA se pisa
 *
 * Una sesión con su MMP ya guardada (de esta importación o de otra) cuenta
 * como «ya estaba» (y solo se le completa lo que le falta, ver arriba). Si un INSERT choca con la clave (otra pestaña, un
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
import { leerMmpGuardada, type MmpGuardada } from "@/lib/actividades/mmp-guardada";
import { leerRitmoGuardado, type RitmoGuardado } from "@/lib/actividades/mejores-marcas";
import { casarEntrenos, type SesionACasar } from "./casar-entrenos";
import { CUENTA_DE_ENTRENOS_VACIA, type CuentaDeEntrenos, type ResultadoGuardarEntrenos } from "./entrenos";
import { insertarSinPisar, type ResultadoInsertar } from "./insertar-sin-pisar";
import { mmpQueCorrige, npQueCorrige, npValida, ritmoQueCorrige, type EntrenoAEnviar, type SesionGuardada } from "./pasada-entrenos";
import { comprobarDestino } from "./sesiones-core";

type Cliente = SupabaseClient<Database>;
type ErrorPg = { code?: string | null; message?: string | null };

/** Ids por consulta a `trainingpeaks_mmp` (una URL con cientos de ids se pasa de largo). */
const IDS_POR_CONSULTA = 100;

/* ------------------------------------------------------------------ */
/* Leer                                                                */
/* ------------------------------------------------------------------ */

/** Las sesiones de TrainingPeaks de un atleta entre dos días (incluidos), paginando. */
export async function sesionesDelRango(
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
 * De estas sesiones (`tp-…`), las que ya tienen su traza guardada, y si la
 * tabla puede llevar el sello de la importación (`sinColumna`: falta la
 * migración 20261119120000, o la tabla entera).
 */
export async function conTrazaGuardada(
  supabase: Cliente,
  ids: readonly string[],
): Promise<{ ok: true; con: Set<string>; sinColumna: boolean } | { ok: false; error: ErrorPg }> {
  const con = new Set<string>();
  // `actividad_trazas` aún no está en los tipos generados.
  const sb = supabase as unknown as SupabaseClient;
  // La columna del sello se pregunta UNA vez, sin traer filas.
  const sello = await sb.from("actividad_trazas").select("importacion_id").limit(1);
  if (sello.error && !esFaltaDeEsquema(sello.error)) return { ok: false, error: sello.error };
  const sinColumna = !!sello.error;
  for (let i = 0; i < ids.length; i += IDS_POR_CONSULTA) {
    const { data, error } = await sb.from("actividad_trazas").select("actividad_id").in("actividad_id", ids.slice(i, i + IDS_POR_CONSULTA));
    if (error) {
      // Sin la tabla (migración 20261118110000 sin aplicar), ninguna la tiene.
      if (esFaltaDeEsquema(error)) return { ok: true, con, sinColumna: true };
      return { ok: false, error };
    }
    for (const f of data ?? []) con.add(String(f.actividad_id));
  }
  return { ok: true, con, sinColumna };
}

/**
 * De estas sesiones, las que ya tienen su fila de potencia y qué tiene cada una
 * (su NP, si el ritmo está vacío, su MMP y su ritmo): con eso la pasada anticipa
 * qué completará o corregirá el ZIP. Sin las columnas opcionales (migración sin
 * aplicar) se lee sin ellas: la NP queda «no se sabe» (`undefined`) y el ritmo
 * no se da por vacío, porque no se podrían escribir.
 */
async function detalleGuardado(
  supabase: Cliente,
  ids: readonly string[],
): Promise<
  | { ok: true; filas: Map<string, { npGuardada: number | null | undefined; ritmoVacio: boolean; mmp: MmpGuardada | null; ritmoGuardado: RitmoGuardado | null }> }
  | { ok: false; error: ErrorPg }
> {
  const filas = new Map<string, { npGuardada: number | null | undefined; ritmoVacio: boolean; mmp: MmpGuardada | null; ritmoGuardado: RitmoGuardado | null }>();
  let leerNp = true;
  let leerRitmo = true;
  for (let i = 0; i < ids.length; i += IDS_POR_CONSULTA) {
    const trozo = ids.slice(i, i + IDS_POR_CONSULTA);
    const pedir = () =>
      supabase
        .from("trainingpeaks_mmp")
        .select(["actividad_id", "mmp", ...(leerNp ? ["np_watts"] : []), ...(leerRitmo ? ["ritmo"] : [])].join(", "))
        .in("actividad_id", trozo);
    let { data, error } = await pedir();
    if (error && esFaltaDeEsquema(error) && (leerNp || leerRitmo)) {
      leerNp = false;
      leerRitmo = false;
      ({ data, error } = await pedir());
    }
    if (error) return { ok: false, error };
    for (const f of (data ?? []) as unknown as Array<Record<string, unknown>>) {
      filas.set(String(f.actividad_id), {
        npGuardada: leerNp ? npValida(f.np_watts) : undefined,
        ritmoVacio: leerRitmo && f.ritmo == null,
        mmp: leerMmpGuardada(f.mmp),
        ritmoGuardado: leerRitmo ? leerRitmoGuardado(f.ritmo) : null,
      });
    }
  }
  return { ok: true, filas };
}

/**
 * Las sesiones de TrainingPeaks del atleta en el rango, si ya tienen su MMP y
 * si ya tienen su recorrido (`conTraza`; `recorridosSinMigracion` = falta la
 * migración 20261119120000 y la importación no podrá guardar ninguno):
 * lo que la pasada en seco necesita para casar los ficheros. Un fallo (también
 * la tabla `trainingpeaks_mmp` sin crear) es un error: sin saber qué está ya
 * guardado, la pasada no puede decir qué entraría.
 */
export async function leerSesionesParaEntrenos(
  supabase: Cliente,
  atletaId: string,
  desde: string,
  hasta: string,
): Promise<{ ok: true; sesiones: SesionGuardada[]; recorridosSinMigracion: boolean } | { ok: false; error: ErrorPg }> {
  const s = await sesionesDelRango(supabase, atletaId, desde, hasta);
  if (!s.ok) return s;
  const ids = s.sesiones.map((x) => x.id);
  const det = await detalleGuardado(supabase, ids);
  if (!det.ok) return det;
  // Cuáles tienen ya su recorrido (la traza resumida) y si se pueden guardar más (`trazas-core.ts`).
  const trazas = await conTrazaGuardada(supabase, ids);
  if (!trazas.ok) return trazas;
  // Hacia la pantalla, la sesión se identifica por su HUELLA (la que calcula ella para las del CSV).
  return {
    ok: true,
    recorridosSinMigracion: trazas.sinColumna,
    sesiones: s.sesiones.map((x) => {
      const g = det.filas.get(x.id);
      return {
        id: x.huella,
        huella: x.huella,
        dia: x.dia,
        deporte: x.deporte,
        duracionS: x.duracionS,
        conPotencia: g !== undefined,
        conTraza: trazas.con.has(x.id),
        // Lo que tiene su fila: con esto la pasada anticipa «se completarán N».
        ...(g
          ? {
              ...(g.npGuardada !== undefined ? { npGuardada: g.npGuardada } : {}),
              ritmoVacio: g.ritmoVacio,
              mmpGuardada: g.mmp,
              ritmoGuardado: g.ritmoGuardado,
            }
          : {}),
      };
    }),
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
  entrenos: ReadonlyArray<EntrenoAEnviar & { mmp: MmpGuardada | null; ritmo?: RitmoGuardado | null }>,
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

  // 3 · El casado, aquí: la misma regla que la pasada en seco. Entra lo que
  //     trae potencia o, una carrera, su ritmo (una carrera sin potenciómetro
  //     no tiene MMP, pero su ritmo también es de la curva).
  const casados = casarEntrenos(entrenos, s.sesiones);
  const conDatos: AGuardar[] = [];
  entrenos.forEach((e, i) => {
    const id = casados[i];
    if (id == null) {
      cuenta.sinCasar++;
      return;
    }
    cuenta.casan++;
    const ritmo = e.ritmo ?? null;
    if (e.mmp || ritmo) conDatos.push({ huella: id, mmp: e.mmp, np: e.mmp ? npValida(e.np) : null, ritmo });
    else cuenta.sinPotencia++;
  });
  if (conDatos.length === 0) return { ok: true, ...cuenta };

  // 4 · Lo que ya tiene su fila no se inserta otra vez (se completa o corrige en el paso 5).
  const ids = conDatos.map((c) => c.huella);
  const ya = await conPotenciaGuardada(supabase, ids);
  if (!ya.ok) {
    return parar(
      registrarError("importacion_tp.entrenos.leer_mmp", ya.error, {
        userId: coachId,
        queIntentaba: "Comprobar qué sesiones tienen ya su potencia guardada",
      }).mensaje,
    );
  }
  const nuevas = conDatos.filter((c) => !ya.huellas.has(c.huella));
  cuenta.yaEstaban += conDatos.length - nuevas.length;

  // Las columnas que pueden faltar si su migración no está aplicada: el ritmo
  // (20261021110000) y la NP (20261021100000). Sin ellas la fila va sin ese
  // dato —la MMP nunca deja de guardarse por esto—, y una carrera que solo
  // trae ritmo no entra (sin la migración, `mmp` sigue siendo obligatoria).
  let conColumnaRitmo = true;
  let conColumnaNp = true;
  // Cada columna opcional viaja solo si alguna fila del trozo la trae (una
  // salida de bici no pregunta por el ritmo).
  const filas = (trozo: readonly AGuardar[]): FilaMmp[] => {
    const conNp = conColumnaNp && trozo.some((c) => c.np != null);
    const conRitmo = conColumnaRitmo && trozo.some((c) => c.ritmo != null);
    return trozo.map((c) => ({
      actividad_id: c.huella,
      importacion_id: importacionId,
      mmp: c.mmp,
      ...(conNp ? { np_watts: c.np } : {}),
      ...(conRitmo ? { ritmo: c.ritmo } : {}),
    }));
  };
  // Las que traen MMP, primero: ellas averiguan qué columnas hay. El error de
  // la columna que falta la nombra («Could not find the 'ritmo' column…»).
  const insertarConMmp = async (trozo: AGuardar[]) => {
    for (;;) {
      const r = await supabase.from("trainingpeaks_mmp").insert(filas(trozo));
      if (!r.error || !esFaltaDeEsquema(r.error)) return r;
      const texto = r.error.message ?? "";
      const quitarRitmo = conColumnaRitmo && (texto.includes("ritmo") || !texto.includes("np_watts") || !conColumnaNp);
      if (quitarRitmo) {
        console.warn("[importacion_tp.entrenos] trainingpeaks_mmp sin `ritmo` (migración 20261021110000): la MMP se guarda sin ritmo.");
        conColumnaRitmo = false;
      } else if (conColumnaNp) {
        console.warn("[importacion_tp.entrenos] trainingpeaks_mmp sin np_watts (migración 20261021100000): la MMP se guarda sin NP.");
        conColumnaNp = false;
      } else return r;
    }
  };
  const releer = () => conPotenciaGuardada(supabase, ids);
  const r = await insertarSinPisar(
    nuevas.filter((c) => c.mmp),
    insertarConMmp,
    releer,
  );
  cuenta.guardadas += r.escritas.length;
  cuenta.yaEstaban += r.yaEstaban;

  // Las carreras que solo traen ritmo (`mmp` null): solo con la migración del ritmo.
  const soloRitmo = nuevas.filter((c) => !c.mmp);
  const sinMigracionDelRitmo = (e: ErrorPg) => esFaltaDeEsquema(e) || e.code === "23502";
  let r2: ResultadoInsertar<AGuardar> = { escritas: [], yaEstaban: 0, fallo: null };
  if (!r.fallo && conColumnaRitmo && soloRitmo.length > 0) {
    r2 = await insertarSinPisar(soloRitmo, (trozo) => supabase.from("trainingpeaks_mmp").insert(filas(trozo)), releer);
    if (r2.fallo && r2.fallo.donde === "insertar" && sinMigracionDelRitmo(r2.fallo.error)) {
      console.warn("[importacion_tp.entrenos] trainingpeaks_mmp sin la migración 20261021110000: las carreras sin potencia no guardan su ritmo.");
      conColumnaRitmo = false;
      r2 = { ...r2, fallo: null };
    }
    cuenta.guardadas += r2.escritas.length;
    cuenta.yaEstaban += r2.yaEstaban;
  }
  // Sin la columna, las carreras que solo traían ritmo no tienen dónde: cuentan como sin potencia.
  if (!r.fallo && !conColumnaRitmo) cuenta.sinPotencia += soloRitmo.length - r2.escritas.length - r2.yaEstaban;
  const fallo = r.fallo ?? r2.fallo;
  if (fallo) {
    return parar(
      registrarError(
        fallo.donde === "releer" ? "importacion_tp.entrenos.releer_mmp" : "importacion_tp.entrenos.insertar",
        fallo.error,
        {
          userId: coachId,
          queIntentaba: "Guardar la potencia de los ficheros de entreno",
        },
      ).mensaje + (cuenta.guardadas > 0 ? ` Ya se habían guardado ${cuenta.guardadas}: quedan en la importación y puedes deshacerla.` : ""),
    );
  }

  // 5 · Completar o corregir lo que el fichero da distinto a las que ya tenían su fila (`completarLoQueFalta`).
  const completado = await completarLoQueFalta(
    supabase,
    conDatos.filter((c) => ya.huellas.has(c.huella)),
    { np: conColumnaNp, ritmo: conColumnaRitmo },
  );
  // Las que se completan dejan de contar como «ya estaban»: esa cifra es solo de las que no necesitaban nada.
  cuenta.completadas = completado.completadas;
  cuenta.yaEstaban -= completado.completadas;
  if (completado.fallo) {
    return parar(
      registrarError(completado.fallo.evento, completado.fallo.error, {
        userId: coachId,
        queIntentaba: completado.fallo.queIntentaba,
      }).mensaje,
    );
  }
  return { ok: true, ...cuenta };
}

/** Lo que se guarda de un fichero casado con su sesión. */
interface AGuardar {
  huella: string;
  mmp: MmpGuardada | null;
  np: number | null;
  ritmo: RitmoGuardado | null;
}

type FilaMmp = Database["public"]["Tables"]["trainingpeaks_mmp"]["Insert"];

/** Concurrencia de los UPDATE de completar (uno por sesión: cada una lleva lo suyo). */
const UPDATES_A_LA_VEZ = 8;

/** Un UPDATE de completar: la sesión a la que va y la consulta ya montada. */
interface Completar {
  huella: string;
  run: () => PromiseLike<{ error: ErrorPg | null }>;
}

/**
 * Los UPDATE, de `UPDATES_A_LA_VEZ` en `UPDATES_A_LA_VEZ`. Devuelve las sesiones
 * a las que SÍ se les escribió algo y el primer error de verdad (los que se
 * ignoran —columna o permiso que faltan— ni cuentan ni paran).
 */
async function enTandas(
  items: readonly Completar[],
  deVerdad: (e: ErrorPg | null) => ErrorPg | null,
): Promise<{ hechas: Set<string>; error: ErrorPg | null }> {
  const hechas = new Set<string>();
  for (let i = 0; i < items.length; i += UPDATES_A_LA_VEZ) {
    const trozo = items.slice(i, i + UPDATES_A_LA_VEZ);
    const r = await Promise.all(trozo.map((x) => x.run()));
    const error = r.map((x) => deVerdad(x.error)).find(Boolean) ?? null;
    if (error) return { hechas, error };
    r.forEach((x, j) => {
      if (!x.error) hechas.add(trozo[j].huella);
    });
  }
  return { hechas, error: null };
}

/**
 * COMPLETAR o CORREGIR, en las sesiones que ya tenían su fila, lo que el
 * fichero trae — el único UPDATE de la tabla:
 *
 *   · la NP, donde está vacía o difiere de la del fichero (`npQueCorrige`)
 *     (`grant update (np_watts)`, migración 20261021100000);
 *   · el ritmo, donde `ritmo` es null o donde difiere del que sale del
 *     fichero (`ritmoQueCorrige`) (`grant update (ritmo)`, migración
 *     20261021110000);
 *   · la MMP, donde difiere de la del fichero, SUSTITUIDA entera
 *     (`mmpQueCorrige`) (`grant update (mmp)`, migración 20261021110000).
 *
 * Las tres son una cuenta sobre el MISMO fichero y nadie las escribe a mano:
 * una guardada distinta es de una cuenta vieja (26-oct-2026: la MMP y la NP de
 * antes contaban cada muestra de la «grabación inteligente» como 1 s).
 *
 * Primero LEE cómo está cada fila y solo escribe donde el fichero añade algo:
 * así sabe a cuántas sesiones completó (`completadas`) en vez de contar UPDATE
 * que no tocaron ninguna fila.
 *
 * Sin la columna o sin su permiso (42501: la migración sin aplicar), ese dato
 * no se completa y lo demás sí: no es un error. Devuelve el primer error de
 * verdad, con su evento para el registro.
 */
async function completarLoQueFalta(
  supabase: Cliente,
  sesiones: readonly AGuardar[],
  columnas: { np: boolean; ritmo: boolean },
): Promise<{ completadas: number; fallo: { evento: string; error: ErrorPg; queIntentaba: string } | null }> {
  const deVerdad = (e: ErrorPg | null) => (e && !esFaltaDeEsquema(e) && e.code !== "42501" ? e : null);
  if (sesiones.length === 0) return { completadas: 0, fallo: null };

  // Cómo está cada fila ahora (sin las columnas que su migración aún no creó).
  const guardadas = new Map<string, { mmp: MmpGuardada | null; npGuardada: number | null | undefined; ritmoVacio: boolean; ritmoGuardado: RitmoGuardado | null }>();
  let leerNp = columnas.np;
  let leerRitmo = columnas.ritmo;
  for (let i = 0; i < sesiones.length; i += IDS_POR_CONSULTA) {
    const ids = sesiones.slice(i, i + IDS_POR_CONSULTA).map((s) => s.huella);
    const pedir = () =>
      supabase
        .from("trainingpeaks_mmp")
        .select(["actividad_id", "mmp", ...(leerNp ? ["np_watts"] : []), ...(leerRitmo ? ["ritmo"] : [])].join(", "))
        .in("actividad_id", ids);
    let { data, error } = await pedir();
    if (error && esFaltaDeEsquema(error) && (leerNp || leerRitmo)) {
      // Una columna opcional sin crear: se lee sin ellas y esos datos no se completan.
      leerNp = false;
      leerRitmo = false;
      ({ data, error } = await pedir());
    }
    if (error) {
      return {
        completadas: 0,
        fallo: {
          evento: "importacion_tp.entrenos.leer_mmp_guardada",
          error,
          queIntentaba: "Leer la potencia ya guardada de las sesiones para completarla",
        },
      };
    }
    for (const f of (data ?? []) as unknown as Array<Record<string, unknown>>) {
      guardadas.set(String(f.actividad_id), {
        mmp: leerMmpGuardada(f.mmp),
        npGuardada: leerNp ? npValida(f.np_watts) : undefined,
        ritmoVacio: leerRitmo && f.ritmo == null,
        ritmoGuardado: leerRitmo ? leerRitmoGuardado(f.ritmo) : null,
      });
    }
  }

  const pendientes = sesiones.flatMap((s) => {
    const g = guardadas.get(s.huella);
    if (!g) return []; // su fila desapareció entre la lectura y ahora: nada que completar
    return [{
      s,
      npCorrige: npQueCorrige(g.npGuardada, s.np),
      ritmoVacio: s.ritmo != null && g.ritmoVacio,
      ritmoCorrige: ritmoQueCorrige(g.ritmoGuardado, s.ritmo),
      mmp: mmpQueCorrige(g.mmp, s.mmp),
    }];
  });
  const tabla = () => supabase.from("trainingpeaks_mmp");

  // El `.is("ritmo", null)` de completar el ritmo sigue puesto: si otra
  // pestaña llegó antes, no se pisa. Lo que CORRIGE no lo lleva: sustituye.
  const tandas: Array<{ items: Completar[]; evento: string; queIntentaba: string }> = [
    {
      // NP vacía o distinta de la del fichero (`npQueCorrige`): la de antes del
      // 26-oct contaba cada muestra de la «grabación inteligente» como 1 s.
      items: pendientes
        .filter((p) => p.npCorrige)
        .map((p) => ({ huella: p.s.huella, run: () => tabla().update({ np_watts: p.s.np }).eq("actividad_id", p.s.huella) })),
      evento: "importacion_tp.entrenos.corregir_np",
      queIntentaba: "Completar o corregir la potencia normalizada de las sesiones que ya tenían su potencia guardada",
    },
    {
      items: pendientes
        .filter((p) => p.ritmoVacio)
        .map((p) => ({ huella: p.s.huella, run: () => tabla().update({ ritmo: p.s.ritmo }).eq("actividad_id", p.s.huella).is("ritmo", null) })),
      evento: "importacion_tp.entrenos.completar_ritmo",
      queIntentaba: "Completar el ritmo de las carreras que ya tenían su fila guardada",
    },
    {
      // El ritmo guardado difiere del que sale del fichero: es de una cuenta
      // vieja (la de antes del arreglo de la «grabación inteligente», 25-oct,
      // medía una carrera de 19 km como ~5 km y, en las mismas distancias,
      // otro tramo). El recalculado lo SUSTITUYE entero (`ritmoQueCorrige`).
      items: pendientes
        .filter((p) => p.ritmoCorrige)
        .map((p) => ({ huella: p.s.huella, run: () => tabla().update({ ritmo: p.s.ritmo }).eq("actividad_id", p.s.huella) })),
      evento: "importacion_tp.entrenos.corregir_ritmo",
      queIntentaba: "Corregir el ritmo de las carreras guardado con una cuenta vieja",
    },
    {
      items: pendientes
        .filter((p) => p.mmp)
        .map((p) => ({ huella: p.s.huella, run: () => tabla().update({ mmp: p.mmp }).eq("actividad_id", p.s.huella) })),
      evento: "importacion_tp.entrenos.corregir_mmp",
      queIntentaba: "Completar o corregir la potencia por duración de las sesiones que ya la tenían guardada",
    },
  ];

  const completadas = new Set<string>();
  for (const t of tandas) {
    const r = await enTandas(t.items, deVerdad);
    for (const h of r.hechas) completadas.add(h);
    if (r.error) return { completadas: completadas.size, fallo: { evento: t.evento, error: r.error, queIntentaba: t.queIntentaba } };
  }
  return { completadas: completadas.size, fallo: null };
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
