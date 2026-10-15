/**
 * GUARDAR LAS FILAS DE TRAININGPEAKS (F2b + F4a) — en la MISMA pasada escribe
 * lo HECHO en `trainingpeaks_activities` (la tercera fuente de
 * `lib/actividades/`) y lo PLANIFICADO en el corpus (`corpus_sesiones`, con
 * sus temporadas: `planificadas-core.ts`), de UN atleta, sellándolo todo con la
 * importación. Una fila puede ir a las dos tablas, a una o a ninguna.
 *
 * Lo llama la server action fina `guardarSesionesAction` (una llamada por
 * trozo de filas: un server action admite ~1 MB y el navegador parte las
 * filas en trozos), `cruceAction` (que lee las huellas ya guardadas para la
 * pasada en seco) y la pantalla de importación (qué estado tienen las tablas).
 * Recibe el cliente del entrenador: la RLS decide qué es suyo, nada salta RLS
 * ni usa service_role.
 *
 * ## Qué viaja y qué se vuelve a calcular en el servidor
 *
 * El navegador manda por fila solo `{ orden, crudo }`: las columnas del CSV
 * tal como las leyó y el orden de la fila entre las que comparten día, tipo y
 * título. TODO lo demás se vuelve a derivar aquí:
 *
 *   · la fila tipada (hecha/planificada) con `filaDeCrudo` — el mismo sitio que
 *     usa el navegador al leer el fichero;
 *   · las columnas con `columnasDeActividad` (unidades, ceros, deporte);
 *   · la huella con `construirHuella(idDelAtleta, fila, orden)` (la del corpus,
 *     con el seudónimo): el `orden` NO se renumera aquí (si un trozo solo lleva
 *     la 2.ª sesión del día la numeraría como 1.ª y chocaría con la huella de
 *     la 1.ª), pero el id del atleta es el REAL (en pantalla, para un atleta
 *     recién creado, la huella llevaba `linea:N`).
 *
 * Si de una fila solo falta lo planificado (lo hecho ya estaba), el navegador
 * manda solo sus 6 columnas planificadas (`soloLoPlanificado`) y aquí se lee
 * como planificada y nada más. Una fila de la que no sale ni una sesión hecha
 * ni un día planificado (Day Off, sin fecha, solo un título) se descarta y se
 * cuenta aparte; nunca se inventa.
 *
 * ## Lo ya importado NUNCA se pisa
 *
 * Antes de escribir lee las huellas que el atleta ya tiene (paginando con
 * `leerTodas`: PostgREST corta en 1.000 sin avisar) y las repetidas cuentan como
 * «ya estaban». Si aun así una inserción choca con el UNIQUE
 * (atleta, huella) —otra pestaña, un reintento que se cruza—, el 23505 no es un
 * error: relee las huellas y sigue con las que faltan (`insertar-sin-pisar.ts`).
 *
 * ## Cuando la base falla
 *
 * Cualquier fallo de lectura o de escritura (también el de una tabla que
 * desapareciera, o la del corpus si su migración no está aplicada) se dice con
 * el mensaje del registro de errores y para; nunca se traga ni se cuenta como
 * «0 sesiones guardadas».
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { leerTodas } from "@/lib/actividades/leer";
import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import { columnasDeActividad, soloLasColumnasFirmadas } from "./actividad-de-fila";
import { filaDeCrudo } from "./filas";
import { construirHuella } from "./huella";
import { errorDeImportaciones } from "./importaciones";
import { insertarSinPisar } from "./insertar-sin-pisar";
import { guardarPlanificadas, type PlanificadaAGuardar } from "./planificadas-core";
import { CUENTA_VACIA, type CuentaDeGuardado, type SesionAGuardar } from "./sesiones";

type Cliente = SupabaseClient<Database>;

export type { SesionAGuardar };

/** Lo que contesta una llamada; si falla, la cuenta es lo que SÍ llegó a escribirse (se puede deshacer). */
export type ResultadoGuardar = ({ ok: true } & CuentaDeGuardado) | ({ ok: false; error: string } & CuentaDeGuardado);

type ErrorPg = { code?: string | null; message?: string | null };

/* ------------------------------------------------------------------ */
/* Lectura: la tabla y las huellas                                     */
/* ------------------------------------------------------------------ */

/** Las huellas que `atletaId` ya tiene guardadas (todas las importaciones). */
export async function leerHuellas(
  supabase: Cliente,
  atletaId: string,
): Promise<{ ok: true; huellas: Set<string> } | { ok: false; error: ErrorPg }> {
  const r = await leerTodas<{ huella: string }>((desde, hasta) =>
    supabase
      .from("trainingpeaks_activities")
      .select("huella")
      .eq("athlete_id", atletaId)
      .order("huella", { ascending: true })
      .range(desde, hasta),
  );
  if (r.error) return { ok: false, error: r.error };
  return { ok: true, huellas: new Set(r.filas.map((f) => f.huella)) };
}

export type EstadoDeLaTablaDeSesiones = { estado: "ok" } | { estado: "error"; error: string };

/**
 * ¿Se pueden leer `trainingpeaks_activities` y el corpus (`corpus_sesiones`)?
 * Una lectura de una fila de cada. La página la usa para apagar «Importar» con
 * el motivo EXPLÍCITO si no, en vez de dejar que el entrenador descubra el
 * fallo al final.
 */
export async function estadoDeLaTablaDeSesiones(supabase: Cliente, coachId: string): Promise<EstadoDeLaTablaDeSesiones> {
  const [hechas, corpus] = await Promise.all([
    supabase.from("trainingpeaks_activities").select("id").limit(1),
    supabase.from("corpus_sesiones").select("id").limit(1),
  ]);
  const error = hechas.error ?? corpus.error;
  if (!error) return { estado: "ok" };
  return {
    estado: "error",
    error: registrarError("importacion_tp.sesiones.comprobar_tabla", error, {
      userId: coachId,
      queIntentaba: hechas.error
        ? "Comprobar que puedo guardar las sesiones de TrainingPeaks"
        : "Comprobar que puedo guardar los días planificados en el corpus",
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
  const cuenta: CuentaDeGuardado = { ...CUENTA_VACIA, temporadas: [] };
  const parar = (error: string): ResultadoGuardar => ({ ok: false, error, ...cuenta });

  // 1 y 2 · La importación es suya y sigue en pie, y el atleta es suyo.
  const mal = await comprobarDestino(supabase, coachId, importacionId, atletaId);
  if (mal) return parar(mal);

  // 3 · Lo que viene, vuelto a interpretar: su parte hecha y su parte
  //     planificada. Dos filas con la misma huella en la misma llamada son una
  //     (la primera).
  const preparadas: Preparada[] = [];
  const planificadas: PlanificadaAGuardar[] = [];
  const vistas = new Set<string>();
  for (const f of filas) {
    if (!Number.isInteger(f.orden) || f.orden < 1) {
      cuenta.descartadas++;
      continue;
    }
    const leida = filaDeCrudo(soloLasColumnasFirmadas(f.crudo));
    if (leida.tipo !== "fila") {
      cuenta.descartadas++;
      continue;
    }
    const { fila } = leida;
    const columnas = fila.hecho ? columnasDeActividad({ ...fila, hecho: fila.hecho }) : null;
    if (!columnas && !fila.planificado) {
      cuenta.descartadas++;
      continue;
    }
    if (fila.planificado) {
      // Solo lo planificado pasa al corpus: ni `crudo` ni `hecho` salen de aquí.
      const { dia, tipo, titulo, descripcion, planificado } = fila;
      planificadas.push({ fila: { dia, tipo, titulo, descripcion, planificado }, orden: f.orden });
    }
    if (!columnas) continue;
    const huella = construirHuella(atletaId, fila, f.orden);
    if (vistas.has(huella)) {
      cuenta.yaEstaban++;
      continue;
    }
    vistas.add(huella);
    preparadas.push({ huella, columnas });
  }

  // 4 · LO HECHO. Lo que el atleta ya tiene guardado no se pisa.
  if (preparadas.length > 0) {
    const leidas = await leerHuellas(supabase, atletaId);
    if (!leidas.ok) {
      return parar(
        registrarError("importacion_tp.sesiones.leer_huellas", leidas.error, {
          userId: coachId,
          queIntentaba: "Comprobar qué sesiones de TrainingPeaks tiene ya el atleta",
        }).mensaje,
      );
    }
    const nuevas = preparadas.filter((p) => !leidas.huellas.has(p.huella));
    cuenta.yaEstaban += preparadas.length - nuevas.length;

    const r = await insertarSinPisar(
      nuevas,
      (trozo) =>
        supabase.from("trainingpeaks_activities").insert(
          trozo.map((p) => ({ ...p.columnas, athlete_id: atletaId, importacion_id: importacionId, huella: p.huella })),
        ),
      () => leerHuellas(supabase, atletaId),
    );
    cuenta.guardadas += r.escritas.length;
    cuenta.yaEstaban += r.yaEstaban;
    if (r.fallo) {
      return parar(
        r.fallo.donde === "releer"
          ? registrarError("importacion_tp.sesiones.releer_huellas", r.fallo.error, {
              userId: coachId,
              queIntentaba: "Releer las sesiones del atleta tras un choque",
            }).mensaje
          : registrarError("importacion_tp.sesiones.insertar", r.fallo.error, {
              userId: coachId,
              queIntentaba: "Guardar las sesiones de TrainingPeaks",
            }).mensaje +
              (cuenta.guardadas > 0
                ? ` Ya se habían guardado ${cuenta.guardadas}: quedan en la importación y puedes deshacerla.`
                : ""),
      );
    }
  }

  // 5 · LO PLANIFICADO → corpus, con sus temporadas.
  if (planificadas.length > 0) {
    const p = await guardarPlanificadas(supabase, coachId, importacionId, atletaId, planificadas);
    cuenta.planificadas = p.guardadas;
    cuenta.planificadasYaEstaban = p.yaEstaban;
    cuenta.temporadas = p.temporadas;
    if (!p.ok) {
      return parar(
        cuenta.guardadas === 1
          ? `${p.error} La sesión hecha de este trozo sí se guardó: reintentar no la duplica.`
          : cuenta.guardadas > 1
            ? `${p.error} Las ${cuenta.guardadas} sesiones hechas de este trozo sí se guardaron: reintentar no las duplica.`
            : p.error,
      );
    }
  }

  return { ok: true, ...cuenta };
}
