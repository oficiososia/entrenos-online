/**
 * LO PLANIFICADO → CORPUS (F4a) — guarda en `corpus_sesiones` lo planificado de
 * las filas de TrainingPeaks de UN atleta, sellado con la importación, crea sus
 * temporadas y, al deshacer, lo borra por sello.
 *
 * Lo llaman `sesiones-core.ts` (en la MISMA pasada que lo hecho: una fila
 * puede ir a las dos tablas), `deshacer-core.ts` y `cruce-core.ts` (las huellas
 * que el atleta ya tiene, para la pasada en seco). Recibe el cliente del
 * entrenador: la RLS (solo el entrenador que lo importó) decide; nada salta RLS.
 *
 * ## Qué se guarda: las 6 columnas, nada más
 *
 * De cada fila con `planificado` (`filaDeCrudo`, la misma frontera que la CHECK
 * `corpus_sesiones_es_planificada`): `workout_day ← dia`, `tipo ← tipo`,
 * `titulo ← titulo`, `descripcion ← descripcion` (sin tocar),
 * `duracion_planificada_h`, `distancia_planificada_m`. NUNCA comentarios, RPE,
 * sensación ni nada ejecutado: no hay columna para eso y aquí no se lee.
 *
 * ## La huella lleva el SEUDÓNIMO
 *
 * `construirHuella(perfilId, fila, orden)`: el mismo formato y el MISMO `orden`
 * que la sesión hecha de esa fila, con el seudónimo donde aquella lleva el id
 * del atleta (la CHECK `corpus_sesiones_huella_del_perfil` niega cualquier
 * otra cosa). Antes de escribir se asegura el seudónimo (`asegurarPerfil`).
 * Para la pasada en seco, `huellasPlanificadasDelAtleta` las devuelve con el id
 * del atleta delante, que es como las calcula la pantalla: el seudónimo no
 * viaja al navegador.
 *
 * ## Lo ya guardado NUNCA se pisa
 *
 * Se leen las huellas del perfil con la lectura única de `corpus_sesiones`
 * (`leerSesionesDelPerfil`, paginada: PostgREST corta en 1.000 sin avisar);
 * las repetidas cuentan como «ya estaban», y un 23505 por carrera también
 * (`insertar-sin-pisar.ts`).
 *
 * ## Las temporadas
 *
 * Lo planificado es una LÍNEA CONTINUA por atleta: las filas cuelgan del
 * perfil y de su día, no de una temporada, y la temporada es solo un rango
 * para resumir. Nada aquí se para por el corte de temporada. Tras escribir,
 * `asegurarTemporadas` (lib/corpus/temporadas-core.ts) con los días de TODAS
 * las filas planificadas de la llamada —las nuevas y las que ya estaban—: el
 * día que cae en una temporada guardada (con el corte que sea) es de esa; el
 * que no, de la del corte de hoy recortada para no pisar ninguna; y devuelve a
 * pendiente las que tenían un resumen que ya no está al día.
 *
 * ## Deshacer
 *
 * Borra por `importacion_id`, perfil a perfil (cuenta antes y después: la RLS
 * puede dejar un DELETE en cero filas sin error); la fila de la importación NO
 * se borra, así que la cascada no salta y esto es lo que borra. Después, por
 * perfil, las temporadas que contienen los días borrados, sea cual sea su
 * corte (`ajustarTemporadasTrasBorrar`) y, si el
 * perfil se queda sin nada, se olvida (`olvidarPerfilSiVacio`).
 *
 * ## Cuando la base falla
 *
 * Cualquier fallo (también el de una tabla que no exista: la migración
 * 20261015090000 sin aplicar) es un error dicho y anotado en el registro, y
 * para; nunca «no hay corpus» ni «0 días guardados».
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { leerTodas } from "@/lib/actividades/leer";
import { asegurarPerfil, olvidarPerfilSiVacio, perfilDelAtleta } from "@/lib/corpus/perfil";
import { leerSesionesDelPerfil } from "@/lib/corpus/sesiones";
import { ajustarTemporadasTrasBorrar, asegurarTemporadas } from "@/lib/corpus/temporadas-core";
import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import type { FilaTp, Planificado } from "./filas";
import { construirHuella } from "./huella";
import { insertarSinPisar } from "./insertar-sin-pisar";
import { temporadaDe } from "./temporada";

type Cliente = SupabaseClient<Database>;
type ErrorPg = { code?: string | null; message?: string | null };

/** Una fila con su parte planificada y el orden que fija su huella. */
export interface PlanificadaAGuardar {
  fila: Pick<FilaTp, "dia" | "tipo" | "titulo" | "descripcion"> & { planificado: Planificado };
  orden: number;
}

/* ------------------------------------------------------------------ */
/* Las huellas                                                          */
/* ------------------------------------------------------------------ */

/** Las huellas que el perfil ya tiene en el corpus (todas las importaciones). */
async function leerHuellasDelPerfil(
  supabase: Cliente,
  perfilId: string,
): Promise<{ ok: true; huellas: Set<string> } | { ok: false; error: ErrorPg }> {
  const r = await leerSesionesDelPerfil<{ huella: string }>(supabase, perfilId, "huella");
  if (r.error) return { ok: false, error: r.error };
  return { ok: true, huellas: new Set(r.filas.map((f) => f.huella)) };
}

/**
 * Las huellas de lo planificado que `atletaId` ya tiene en el corpus, con el id
 * del atleta en lugar del seudónimo (como las calcula la pantalla). Vacío si
 * aún no tiene seudónimo.
 */
export async function huellasPlanificadasDelAtleta(
  supabase: Cliente,
  atletaId: string,
): Promise<{ ok: true; huellas: Set<string> } | { ok: false; error: ErrorPg }> {
  const perfil = await perfilDelAtleta(supabase, atletaId);
  if (!perfil.ok) return perfil;
  if (!perfil.perfilId) return { ok: true, huellas: new Set() };
  const r = await leerHuellasDelPerfil(supabase, perfil.perfilId);
  if (!r.ok) return r;
  const prefijo = `${perfil.perfilId}|`;
  const huellas = new Set<string>();
  for (const h of r.huellas) if (h.startsWith(prefijo)) huellas.add(`${atletaId}|${h.slice(prefijo.length)}`);
  return { ok: true, huellas };
}

/* ------------------------------------------------------------------ */
/* Guardar                                                             */
/* ------------------------------------------------------------------ */

export type ResultadoPlanificadas =
  | {
      ok: true;
      guardadas: number;
      yaEstaban: number;
      /** Las temporadas (su primer día guardado, con el corte que tengan) que han recibido días nuevos. */
      temporadas: string[];
    }
  | { ok: false; error: string; guardadas: number; yaEstaban: number; temporadas: string[] };

/**
 * Guarda lo planificado de `filas` (de UN atleta) bajo la importación. Quien
 * llama ya ha comprobado que la importación y el atleta son del entrenador
 * (`comprobarDestino`).
 */
export async function guardarPlanificadas(
  supabase: Cliente,
  coachId: string,
  importacionId: string,
  atletaId: string,
  filas: readonly PlanificadaAGuardar[],
): Promise<ResultadoPlanificadas> {
  const cuenta = { guardadas: 0, yaEstaban: 0, temporadas: [] as string[] };
  const parar = (error: string): ResultadoPlanificadas => ({ ok: false, error, ...cuenta });
  if (filas.length === 0) return { ok: true, ...cuenta };

  const perfil = await asegurarPerfil(supabase, coachId, atletaId);
  if (!perfil.ok) return parar(perfil.error);
  const perfilId = perfil.perfilId;

  // Dos filas con la misma huella en la misma llamada son una (la primera).
  const preparadas: Array<{ huella: string; dia: string; insertar: Database["public"]["Tables"]["corpus_sesiones"]["Insert"] }> = [];
  const vistas = new Set<string>();
  for (const { fila, orden } of filas) {
    const huella = construirHuella(perfilId, fila, orden);
    if (vistas.has(huella)) {
      cuenta.yaEstaban++;
      continue;
    }
    vistas.add(huella);
    preparadas.push({
      huella,
      dia: fila.dia,
      // Las 6 columnas, la huella y el sello. Ni una más.
      insertar: {
        perfil_id: perfilId,
        importacion_id: importacionId,
        huella,
        workout_day: fila.dia,
        tipo: fila.tipo,
        titulo: fila.titulo,
        descripcion: fila.descripcion,
        duracion_planificada_h: fila.planificado.duracionH,
        distancia_planificada_m: fila.planificado.distanciaM,
      },
    });
  }

  const leidas = await leerHuellasDelPerfil(supabase, perfilId);
  if (!leidas.ok) {
    return parar(
      registrarError("importacion_tp.planificadas.leer_huellas", leidas.error, {
        userId: coachId,
        queIntentaba: "Comprobar qué días planificados tiene ya el atleta en el corpus",
      }).mensaje,
    );
  }
  const nuevas = preparadas.filter((p) => !leidas.huellas.has(p.huella));
  cuenta.yaEstaban += preparadas.length - nuevas.length;

  const r = await insertarSinPisar(
    nuevas,
    (trozo) => supabase.from("corpus_sesiones").insert(trozo.map((p) => p.insertar)),
    () => leerHuellasDelPerfil(supabase, perfilId),
  );
  cuenta.guardadas += r.escritas.length;
  cuenta.yaEstaban += r.yaEstaban;
  cuenta.temporadas = [...new Set(r.escritas.map((p) => temporadaDe(p.dia).inicio))].sort();
  if (r.fallo) {
    return parar(
      registrarError(
        r.fallo.donde === "releer" ? "importacion_tp.planificadas.releer_huellas" : "importacion_tp.planificadas.insertar",
        r.fallo.error,
        { userId: coachId, queIntentaba: "Guardar los días planificados en el corpus" },
      ).mensaje +
        (cuenta.guardadas === 1
          ? " Ya se había guardado 1 día planificado: queda en la importación y puedes deshacerla."
          : cuenta.guardadas > 1
            ? ` Ya se habían guardado ${cuenta.guardadas} días planificados: quedan en la importación y puedes deshacerla.`
            : ""),
    );
  }

  const t = await asegurarTemporadas(
    supabase,
    coachId,
    perfilId,
    atletaId,
    preparadas.map((p) => p.dia),
  );
  if (!t.ok) return parar(t.error);
  // Las temporadas de verdad de las que cuelgan los días nuevos (guardadas con su corte, o recién creadas).
  cuenta.temporadas = t.rangos
    .filter((g) => r.escritas.some((p) => p.dia >= g.desde && p.dia <= g.hasta))
    .map((g) => g.desde);

  return { ok: true, ...cuenta };
}

/* ------------------------------------------------------------------ */
/* Deshacer                                                            */
/* ------------------------------------------------------------------ */

async function contarDeLaImportacion(
  supabase: Cliente,
  importacionId: string,
): Promise<{ ok: true; n: number } | { ok: false; error: ErrorPg }> {
  const { count, error } = await supabase
    .from("corpus_sesiones")
    .select("id", { count: "exact", head: true })
    .eq("importacion_id", importacionId);
  if (error) return { ok: false, error };
  return { ok: true, n: count ?? 0 };
}

export type ResultadoBorrarPlanificadas =
  | {
      ok: true;
      /** Días planificados borrados. */
      borradas: number;
      /** Temporadas que se quedaron sin sesiones y se han borrado. */
      temporadasBorradas: number;
      /** Seudónimos que se quedaron vacíos y se han olvidado. */
      perfilesOlvidados: number;
    }
  | { ok: false; error: string };

/** Borra lo planificado que guardó la importación (ver la cabecera, «Deshacer»). */
export async function borrarPlanificadas(
  supabase: Cliente,
  coachId: string,
  importacionId: string,
): Promise<ResultadoBorrarPlanificadas> {
  const fallo = (evento: string, error: unknown, queIntentaba: string) => ({
    ok: false as const,
    error: registrarError(evento, error, { userId: coachId, queIntentaba }).mensaje,
  });

  // De qué perfiles y qué temporadas (una fila por día planificado: se pagina).
  const filas = await leerTodas<{ perfil_id: string; workout_day: string }>((desde, hasta) =>
    supabase
      .from("corpus_sesiones")
      .select("perfil_id, workout_day")
      .eq("importacion_id", importacionId)
      .order("id", { ascending: true })
      .range(desde, hasta),
  );
  if (filas.error) {
    return fallo("importacion_tp.deshacer.leer_planificadas", filas.error, "Comprobar qué días planificados guardó la importación");
  }
  // perfil → días borrados (las temporadas se buscan por solape: también las de otro corte).
  const tocadas = new Map<string, Set<string>>();
  for (const f of filas.filas) {
    const dias = tocadas.get(f.perfil_id) ?? new Set<string>();
    dias.add(f.workout_day);
    tocadas.set(f.perfil_id, dias);
  }
  if (tocadas.size === 0) return { ok: true, borradas: 0, temporadasBorradas: 0, perfilesOlvidados: 0 };

  const antes = await contarDeLaImportacion(supabase, importacionId);
  if (!antes.ok) return fallo("importacion_tp.deshacer.contar_planificadas", antes.error, "Contar los días planificados de la importación");

  for (const perfilId of tocadas.keys()) {
    const { error } = await supabase
      .from("corpus_sesiones")
      .delete()
      .eq("importacion_id", importacionId)
      .eq("perfil_id", perfilId);
    if (error) return fallo("importacion_tp.deshacer.borrar_planificadas", error, "Borrar los días planificados de la importación");
  }

  const despues = await contarDeLaImportacion(supabase, importacionId);
  if (!despues.ok) {
    return fallo("importacion_tp.deshacer.recontar_planificadas", despues.error, "Comprobar que se han borrado los días planificados");
  }
  if (despues.n > 0) {
    return {
      ok: false,
      error: `No he podido borrar ${despues.n.toLocaleString("es-ES")} de los ${antes.n.toLocaleString("es-ES")} días planificados de esta importación (puede ser un permiso). Se han borrado ${(antes.n - despues.n).toLocaleString("es-ES")}.`,
    };
  }

  let temporadasBorradas = 0;
  let perfilesOlvidados = 0;
  for (const [perfilId, dias] of tocadas) {
    const t = await ajustarTemporadasTrasBorrar(supabase, perfilId, dias);
    if (!t.ok) return fallo(t.evento, t.error, "Ajustar las temporadas del corpus tras borrar sus días planificados");
    temporadasBorradas += t.borradas;
    const o = await olvidarPerfilSiVacio(supabase, perfilId);
    if (!o.ok) return fallo("corpus.perfil.olvidar", o.error, "Olvidar el seudónimo de un atleta que se quedó sin corpus");
    if (o.olvidado) perfilesOlvidados++;
  }

  return { ok: true, borradas: antes.n, temporadasBorradas, perfilesOlvidados };
}
