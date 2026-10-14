/**
 * GUARDAR LAS SESIONES HECHAS (F2b) — escribe en `trainingpeaks_activities`, la
 * tercera fuente de `lib/actividades/`, las sesiones hechas de los ficheros de
 * TrainingPeaks de UN atleta, sellándolas con la importación.
 *
 * Lo llama la server action fina `guardarSesionesAction` (una llamada por
 * trozo de filas: un server action admite ~1 MB y el navegador parte las
 * sesiones en trozos), `cruceAction` (que lee las huellas ya guardadas para la
 * pasada en seco) y la pantalla de importación (qué estado tiene la tabla).
 * Recibe el cliente del entrenador: la RLS decide qué es suyo, nada salta RLS
 * ni usa service_role.
 *
 * ## Qué viaja y qué se vuelve a calcular en el servidor
 *
 * El navegador manda por sesión solo `{ orden, crudo }`: las columnas del CSV
 * tal como las leyó y el orden de la fila entre las que comparten día, tipo y
 * título. TODO lo demás se vuelve a derivar aquí:
 *
 *   · la fila tipada (hecha/planificada) con `filaDeCrudo` — el mismo sitio que
 *     usa el navegador al leer el fichero;
 *   · las columnas con `columnasDeActividad` (unidades, ceros, deporte);
 *   · la huella con `construirHuella(idDelAtleta, fila, orden)`: el `orden` NO se
 *     renumera aquí (si un trozo solo lleva la 2.ª sesión del día la numeraría
 *     como 1.ª y chocaría con la huella de la 1.ª), pero el id del atleta es el
 *     REAL (en pantalla, para un atleta recién creado, la huella llevaba
 *     `linea:N`).
 *
 * Una fila que no es una sesión hecha (planificada, sin duración, Day Off) se
 * descarta y se cuenta aparte; nunca se inventa.
 *
 * ## Lo ya importado NUNCA se pisa
 *
 * Antes de escribir lee las huellas que el atleta ya tiene (paginando con
 * `leerTodas`: PostgREST corta en 1.000 sin avisar) y las repetidas cuentan como
 * «ya estaban». Si aun así una inserción choca con el UNIQUE
 * (atleta, huella) —otra pestaña, un reintento que se cruza—, el 23505 no es un
 * error: relee las huellas y sigue con las que faltan.
 *
 * ## Sin la migración
 *
 * `trainingpeaks_activities` la crea `20261014140000_actividades_trainingpeaks.sql`
 * (la aplica el dueño). Sin ella: error EXPLÍCITO con su nombre, nunca «0
 * sesiones guardadas».
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { esFaltaDeEsquema, leerTodas } from "@/lib/actividades/leer";
import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import { columnasDeActividad, soloLasColumnasFirmadas } from "./actividad-de-fila";
import { filaDeCrudo } from "./filas";
import { construirHuella } from "./huella";
import { errorDeImportaciones } from "./importaciones";
import type { SesionAGuardar } from "./sesiones";

type Cliente = SupabaseClient<Database>;

export const MIGRACION_SESIONES = "20261014140000_actividades_trainingpeaks.sql";

export const MENSAJE_FALTA_LA_TABLA_DE_SESIONES =
  `Falta aplicar la migración ${MIGRACION_SESIONES} en la base de datos: sin ella no puedo guardar las sesiones de TrainingPeaks. No se ha guardado nada.`;

/** Filas por INSERT (el tope del que pide el encargo: un INSERT de miles de filas se acerca al timeout). */
const FILAS_POR_INSERT = 500;

/** Cuántas veces se relee y se reintenta tras un 23505 antes de rendirse. */
const REINTENTOS_POR_CHOQUE = 3;

export type { SesionAGuardar };

export type ResultadoGuardar =
  | {
      ok: true;
      /** Sesiones nuevas que se han escrito. */
      guardadas: number;
      /** Ya estaban de antes (otra importación o un reintento): no se pisan. */
      yaEstaban: number;
      /** Filas que no eran una sesión hecha y no se guardaron. */
      descartadas: number;
    }
  | {
      ok: false;
      error: string;
      /** Lo que SÍ llegó a escribirse antes de fallar (se puede deshacer). */
      guardadas: number;
      yaEstaban: number;
      descartadas: number;
    };

function trozos<T>(xs: readonly T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

type ErrorPg = { code?: string | null; message?: string | null };

/* ------------------------------------------------------------------ */
/* Lectura: la tabla y las huellas                                     */
/* ------------------------------------------------------------------ */

/**
 * Las huellas que `atletaId` ya tiene guardadas (todas las importaciones).
 * `faltaTabla`: la migración no está aplicada (no hay nada guardado, y nada
 * que guardar todavía).
 */
export async function leerHuellas(
  supabase: Cliente,
  atletaId: string,
): Promise<{ ok: true; huellas: Set<string> } | { ok: false; faltaTabla: boolean; error: ErrorPg }> {
  const r = await leerTodas<{ huella: string }>((desde, hasta) =>
    supabase
      .from("trainingpeaks_activities")
      .select("huella")
      .eq("athlete_id", atletaId)
      .order("huella", { ascending: true })
      .range(desde, hasta),
  );
  if (r.error) return { ok: false, faltaTabla: esFaltaDeEsquema(r.error), error: r.error };
  return { ok: true, huellas: new Set(r.filas.map((f) => f.huella)) };
}

export type EstadoDeLaTablaDeSesiones =
  | { estado: "ok" }
  | { estado: "falta_migracion" }
  | { estado: "error"; error: string };

/**
 * ¿Existe `trainingpeaks_activities`? Una lectura de una fila. La página la usa
 * para apagar «Importar» con el motivo EXPLÍCITO (la migración, con su nombre)
 * en vez de dejar que el entrenador descubra el fallo al final.
 */
export async function estadoDeLaTablaDeSesiones(supabase: Cliente, coachId: string): Promise<EstadoDeLaTablaDeSesiones> {
  const { error } = await supabase.from("trainingpeaks_activities").select("id").limit(1);
  if (!error) return { estado: "ok" };
  if (esFaltaDeEsquema(error)) return { estado: "falta_migracion" };
  return {
    estado: "error",
    error: registrarError("importacion_tp.sesiones.comprobar_tabla", error, {
      userId: coachId,
      queIntentaba: "Comprobar que puedo guardar las sesiones de TrainingPeaks",
    }).mensaje,
  };
}

/* ------------------------------------------------------------------ */
/* Guardar                                                             */
/* ------------------------------------------------------------------ */

/**
 * ¿La importación es del entrenador y sigue en pie, y el atleta es suyo? `null`
 * si todo está en orden; si no, el motivo en palabras del entrenador. Lo
 * comparten guardar y calcular la carga: las dos escriben en nombre del
 * entrenador y las dos tienen que parar igual ante un id ajeno.
 */
export async function comprobarDestino(
  supabase: Cliente,
  coachId: string,
  importacionId: string,
  atletaId: string,
): Promise<string | null> {
  const { data: imp, error: errImp } = await supabase
    .from("tp_importaciones")
    .select("id, coach_id, deshecha_at")
    .eq("id", importacionId)
    .maybeSingle();
  if (errImp) {
    return errorDeImportaciones("importacion_tp.sesiones.leer_importacion", errImp, {
      coachId,
      queIntentaba: "Comprobar la importación antes de guardar sesiones",
    });
  }
  // La RLS ya filtra por entrenador; la comprobación explícita es la segunda llave.
  if (!imp || imp.coach_id !== coachId) {
    return "No encuentro esa importación. Puede que ya no sea tuya o que se haya borrado.";
  }
  if (imp.deshecha_at) return "Esa importación ya está deshecha: no se le pueden añadir sesiones.";

  const { data: atleta, error: errAtleta } = await supabase
    .from("athletes")
    .select("id")
    .eq("id", atletaId)
    .eq("coach_id", coachId)
    .maybeSingle();
  if (errAtleta) {
    return registrarError("importacion_tp.sesiones.leer_atleta", errAtleta, {
      userId: coachId,
      queIntentaba: "Comprobar el atleta antes de guardar sus sesiones",
    }).mensaje;
  }
  if (!atleta) return "No encuentro a ese atleta entre los tuyos.";
  return null;
}

interface Preparada {
  huella: string;
  columnas: NonNullable<ReturnType<typeof columnasDeActividad>>;
}

export async function guardarSesiones(
  supabase: Cliente,
  coachId: string,
  importacionId: string,
  atletaId: string,
  filas: readonly SesionAGuardar[],
): Promise<ResultadoGuardar> {
  const cuenta = { guardadas: 0, yaEstaban: 0, descartadas: 0 };
  const parar = (error: string): ResultadoGuardar => ({ ok: false, error, ...cuenta });

  // 1 y 2 · La importación es suya y sigue en pie, y el atleta es suyo.
  const mal = await comprobarDestino(supabase, coachId, importacionId, atletaId);
  if (mal) return parar(mal);

  // 3 · Lo que viene, vuelto a interpretar. Dos filas con la misma huella en la
  //     misma llamada son una (la primera).
  const preparadas: Preparada[] = [];
  const vistas = new Set<string>();
  for (const f of filas) {
    if (!Number.isInteger(f.orden) || f.orden < 1) {
      cuenta.descartadas++;
      continue;
    }
    const leida = filaDeCrudo(soloLasColumnasFirmadas(f.crudo));
    if (leida.tipo !== "fila" || !leida.fila.hecho) {
      cuenta.descartadas++;
      continue;
    }
    const columnas = columnasDeActividad({ ...leida.fila, hecho: leida.fila.hecho });
    if (!columnas) {
      cuenta.descartadas++;
      continue;
    }
    const huella = construirHuella(atletaId, leida.fila, f.orden);
    if (vistas.has(huella)) {
      cuenta.yaEstaban++;
      continue;
    }
    vistas.add(huella);
    preparadas.push({ huella, columnas });
  }

  // 4 · Lo que el atleta ya tiene guardado no se pisa.
  const leidas = await leerHuellas(supabase, atletaId);
  if (!leidas.ok) {
    if (leidas.faltaTabla) return parar(MENSAJE_FALTA_LA_TABLA_DE_SESIONES);
    return parar(
      registrarError("importacion_tp.sesiones.leer_huellas", leidas.error, {
        userId: coachId,
        queIntentaba: "Comprobar qué sesiones de TrainingPeaks tiene ya el atleta",
      }).mensaje,
    );
  }
  let huellas = leidas.huellas;
  const nuevas = preparadas.filter((p) => !huellas.has(p.huella));
  cuenta.yaEstaban += preparadas.length - nuevas.length;

  // 5 · Escribir por trozos.
  for (const trozo of trozos(nuevas, FILAS_POR_INSERT)) {
    let pendientes = trozo;
    for (let intento = 0; pendientes.length > 0; intento++) {
      const { error } = await supabase.from("trainingpeaks_activities").insert(
        pendientes.map((p) => ({
          ...p.columnas,
          athlete_id: atletaId,
          importacion_id: importacionId,
          huella: p.huella,
        })),
      );
      if (!error) {
        cuenta.guardadas += pendientes.length;
        pendientes = [];
        break;
      }
      if (esFaltaDeEsquema(error)) return parar(MENSAJE_FALTA_LA_TABLA_DE_SESIONES);
      if (error.code === "23505" && intento < REINTENTOS_POR_CHOQUE) {
        // Una carrera (otra pestaña, un reintento cruzado): no es un fallo. Un
        // INSERT es atómico, así que no entró ninguna; se mira qué hay ya y se
        // sigue con lo que falte.
        const otra = await leerHuellas(supabase, atletaId);
        if (!otra.ok) {
          return parar(
            registrarError("importacion_tp.sesiones.releer_huellas", otra.error, {
              userId: coachId,
              queIntentaba: "Releer las sesiones del atleta tras un choque",
            }).mensaje,
          );
        }
        huellas = otra.huellas;
        const faltan = pendientes.filter((p) => !huellas.has(p.huella));
        cuenta.yaEstaban += pendientes.length - faltan.length;
        pendientes = faltan;
        continue;
      }
      return parar(
        registrarError("importacion_tp.sesiones.insertar", error, {
          userId: coachId,
          queIntentaba: "Guardar las sesiones de TrainingPeaks",
        }).mensaje +
          (cuenta.guardadas > 0
            ? ` Ya se habían guardado ${cuenta.guardadas}: quedan en la importación y puedes deshacerla.`
            : ""),
      );
    }
  }

  return { ok: true, ...cuenta };
}
