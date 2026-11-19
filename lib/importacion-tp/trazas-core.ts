/**
 * LOS RECORRIDOS DE LOS FICHEROS DE ENTRENO EN LA BASE — guardar la traza
 * resumida de cada .FIT de bici o carrera al aire libre en su sesión de
 * TrainingPeaks (`actividad_trazas`, con id `tp-<uuid>`), decir cuáles estaban
 * ya (para la pasada en seco), medirlas contra los segmentos y borrarlas al
 * deshacer. Diseño y medidas: `docs/specs/mis-rutas/REIMPORTAR-FIT-TP.md`.
 *
 * Va DESPUÉS del detalle (`detalles-core.ts`) y con la MISMA regla de casado
 * (`casarEntrenos`, uno a uno por día): por eso viajan TODOS los ficheros del
 * atleta de esos días, con traza o sin ella, en llamadas de días ENTEROS que
 * no pasan de `BYTES_DE_TRAZAS_POR_LLAMADA` (`entrenos.ts`).
 *
 * ## La hora de una traza `tp-…` vive en UN sitio: el detalle de su sesión
 *
 * `trainingpeaks_activities` no tiene hora (solo el día). El instante del
 * comienzo está en `trainingpeaks_detalle.detalle.salida.instante`, que sale
 * del mismo fichero y se guarda justo antes (por eso este paso va detrás). Una
 * traza SOLO se escribe si su sesión tiene detalle y su instante es el del
 * fichero (± `MARGEN_DEL_INSTANTE_MS`): así no hay una segunda copia de la
 * hora y un fichero que casa con la sesión hermana del mismo día no deja su
 * recorrido en ella. Lo que no cumple se cuenta (`sinSuHora`), no se escribe.
 * Un atleta importado antes de que existiera `trainingpeaks_detalle`
 * (25-oct-2026) gana su detalle al volver a soltar sus ZIP —el guardado del
 * detalle no pisa y añade lo que falta— y, en la misma importación, su traza.
 *
 * ## Solo bici y carrera al aire libre (decisión R4)
 *
 * El navegador ya solo manda traza de esos ficheros (`trazaDelFichero`); aquí
 * se vuelve a mirar con el deporte de la SESIÓN guardada
 * (`deporteDeLaActividad`), que es el que leerá quien mida
 * (`leerActividadesParaMedir`, `lib/segmentos/al-llegar.ts`).
 *
 * ## Lo ya guardado no se pisa, y se puede deshacer
 *
 * Una sesión con su traza cuenta como «ya estaba». Cada traza lleva el sello
 * de la importación que la guardó (`importacion_id`, migración
 * 20261119120000): deshacer la borra por él y, con ella, sus pasos (la clave
 * foránea de `segmento_pasos` es en cascada). SIN esa migración no se escribe
 * ninguna (no se podría deshacer) y se dice (`sinColumna`): la importación
 * sigue como antes.
 *
 * ## Medir, al guardar
 *
 * Las trazas nuevas de cada llamada se miden contra los segmentos del atleta
 * y de su entrenador (`medirTrazasRecienGuardadas`). Es accesorio: si falla,
 * las trazas quedan guardadas y «Buscar otra vez» las encuentra.
 *
 * Recibe el cliente del entrenador: la RLS decide qué es suyo. Lo llaman
 * `guardarTrazasAction`, `anteriores.ts` (contar) y `deshacer-core.ts`
 * (borrar). Qué sesiones tienen ya la suya lo lee `conTrazaGuardada`
 * (`entrenos-core.ts`, con las demás lecturas de la pasada en seco).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { esFaltaDeEsquema, type ClienteActividades } from "@/lib/actividades/leer";
import { TRAZA_RESUMIDA, trazaDeLaFila, type FilaDeTraza } from "@/lib/actividades/traza-resumida";
import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import { medirTrazasRecienGuardadas } from "@/lib/segmentos/al-llegar";
import { deporteDeLaActividad } from "@/lib/segmentos/detectar";
import { casarEntrenos } from "./casar-entrenos";
import { CUENTA_DE_TRAZAS_VACIA, type CuentaDeTrazas, type EntrenoConTraza, type ResultadoGuardarTrazas } from "./entrenos";
import { conTrazaGuardada, sesionesDelRango } from "./entrenos-core";
import { comprobarDestino } from "./sesiones-core";

type Cliente = SupabaseClient<Database>;
type ErrorPg = { code?: string | null; message?: string | null };

/** Lo que el instante del fichero puede llevarse con el del detalle guardado y seguir siendo el mismo fichero. */
export const MARGEN_DEL_INSTANTE_MS = 2_000;

const IDS_POR_CONSULTA = 100;
/** Trazas por INSERT: cada una son ~11 KB (hasta ~46). */
const FILAS_POR_INSERT = 10;

/** `actividad_trazas` aún no está en los tipos generados. */
const sinTipos = (supabase: Cliente) => supabase as unknown as SupabaseClient;

/** El instante (ms) del detalle guardado de cada sesión; las que no tienen detalle (o no dice la hora) no salen. */
async function instantesDelDetalle(supabase: Cliente, ids: readonly string[]): Promise<{ ok: true; instantes: Map<string, number> } | { ok: false; error: ErrorPg }> {
  const instantes = new Map<string, number>();
  for (let i = 0; i < ids.length; i += IDS_POR_CONSULTA) {
    const { data, error } = await sinTipos(supabase)
      .from("trainingpeaks_detalle")
      .select("actividad_id, instante:detalle->salida->>instante")
      .in("actividad_id", ids.slice(i, i + IDS_POR_CONSULTA));
    if (error) {
      if (esFaltaDeEsquema(error)) return { ok: true, instantes };
      return { ok: false, error };
    }
    for (const f of (data ?? []) as unknown as Array<{ actividad_id: string; instante: string | null }>) {
      const t = typeof f.instante === "string" ? Date.parse(f.instante) : NaN;
      if (Number.isFinite(t)) instantes.set(f.actividad_id, t);
    }
  }
  return { ok: true, instantes };
}

export async function guardarTrazas(
  supabase: Cliente,
  coachId: string,
  importacionId: string,
  atletaId: string,
  entrenos: readonly EntrenoConTraza[],
): Promise<ResultadoGuardarTrazas> {
  const cuenta: CuentaDeTrazas = { ...CUENTA_DE_TRAZAS_VACIA };
  if (!entrenos.some((e) => e.traza)) return { ok: true, sinColumna: false, ...cuenta };
  const fallo = (evento: string, error: unknown, queIntentaba: string): ResultadoGuardarTrazas => ({
    ok: false,
    error: registrarError(evento, error, { userId: coachId, queIntentaba }).mensaje + (cuenta.guardadas > 0 ? ` Ya se habían guardado ${cuenta.guardadas}.` : ""),
  });

  const mal = await comprobarDestino(supabase, coachId, importacionId, atletaId);
  if (mal) return { ok: false, error: mal };

  // El casado, aquí: la misma regla que la potencia y el detalle.
  const dias = entrenos.map((e) => e.dia).sort();
  const s = await sesionesDelRango(supabase, atletaId, dias[0], dias[dias.length - 1]);
  if (!s.ok) return fallo("importacion_tp.trazas.leer_sesiones", s.error, "Leer las sesiones de TrainingPeaks con las que casar los recorridos");
  const casados = casarEntrenos(entrenos, s.sesiones);
  const deporteDe = new Map(s.sesiones.map((x) => [x.id, x.deporte]));
  const candidatas = entrenos.flatMap((e, i) => {
    const id = casados[i];
    // Solo lo que se mide: bici y carrera (la traza solo viaja de ficheros al aire libre).
    return id && e.traza && deporteDeLaActividad({ tipo: deporteDe.get(id), rodillo: false }) ? [{ id, inicioMs: e.inicioMs, traza: e.traza }] : [];
  });
  if (candidatas.length === 0) return { ok: true, sinColumna: false, ...cuenta };

  const ya = await conTrazaGuardada(supabase, candidatas.map((c) => c.id));
  if (!ya.ok) return fallo("importacion_tp.trazas.leer_guardadas", ya.error, "Comprobar qué sesiones tienen ya su recorrido guardado");
  if (ya.sinColumna) {
    console.warn("[importacion_tp.trazas] actividad_trazas sin `importacion_id` (migración 20261119120000): los recorridos no se guardan.");
    return { ok: true, sinColumna: true, ...cuenta };
  }
  const nuevas = candidatas.filter((c) => !ya.con.has(c.id));
  cuenta.yaEstaban = candidatas.length - nuevas.length;
  if (nuevas.length === 0) return { ok: true, sinColumna: false, ...cuenta };

  // La hora: la del detalle guardado de la sesión tiene que ser la de este fichero.
  const det = await instantesDelDetalle(supabase, nuevas.map((c) => c.id));
  if (!det.ok) return fallo("importacion_tp.trazas.leer_detalle", det.error, "Leer la hora de comienzo guardada de las sesiones");
  const filas: Array<FilaDeTraza & { importacion_id: string }> = [];
  for (const c of nuevas) {
    const instante = det.instantes.get(c.id);
    const valida = c.traza.version === TRAZA_RESUMIDA.version && trazaDeLaFila(c.traza) !== null;
    if (instante == null || Math.abs(instante - c.inicioMs) > MARGEN_DEL_INSTANTE_MS || !valida) {
      cuenta.sinSuHora++;
      continue;
    }
    filas.push({
      actividad_id: c.id,
      athlete_id: atletaId,
      importacion_id: importacionId,
      version: c.traza.version,
      polilinea: c.traza.polilinea,
      canales: c.traza.canales,
      min_lat: c.traza.min_lat,
      min_lon: c.traza.min_lon,
      max_lat: c.traza.max_lat,
      max_lon: c.traza.max_lon,
    });
  }

  const guardadas: FilaDeTraza[] = [];
  for (let i = 0; i < filas.length; i += FILAS_POR_INSERT) {
    const trozo = filas.slice(i, i + FILAS_POR_INSERT);
    const { data, error } = await sinTipos(supabase).from("actividad_trazas").upsert(trozo, { onConflict: "actividad_id", ignoreDuplicates: true }).select("actividad_id");
    if (error) {
      if (esFaltaDeEsquema(error)) return { ok: true, sinColumna: true, ...cuenta };
      return fallo("importacion_tp.trazas.insertar", error, "Guardar los recorridos de los ficheros de entreno");
    }
    const escritas = new Set((data ?? []).map((f) => String(f.actividad_id)));
    cuenta.guardadas += escritas.size;
    cuenta.yaEstaban += trozo.length - escritas.size;
    guardadas.push(...trozo.filter((f) => escritas.has(f.actividad_id)));
  }

  // Medir lo recién guardado contra sus segmentos. Accesorio: nunca tumba el guardado.
  if (guardadas.length > 0) cuenta.pasos = await medirTrazasRecienGuardadas(supabase as unknown as ClienteActividades, atletaId, guardadas);
  return { ok: true, sinColumna: false, ...cuenta };
}

/** Cuántas trazas guardó ESTA importación (por su sello). Sin la columna, ninguna. */
export async function contarTrazas(supabase: Cliente, importacionId: string): Promise<{ ok: true; n: number } | { ok: false; error: ErrorPg }> {
  const { count, error } = await sinTipos(supabase).from("actividad_trazas").select("actividad_id", { count: "exact", head: true }).eq("importacion_id", importacionId);
  if (error) return esFaltaDeEsquema(error) ? { ok: true, n: 0 } : { ok: false, error };
  return { ok: true, n: count ?? 0 };
}

/**
 * Deshacer: las trazas que guardó esta importación (por SU sello) y, además,
 * las de las sesiones que ella guardó y otra importación completó con su
 * recorrido (`deSesiones`: sin esto quedarían huérfanas, porque
 * `actividad_trazas` no cuelga de la sesión). Con cada traza se van sus pasos
 * (cascada). NUNCA toca una traza de intervals.icu: no llevan sello y sus ids
 * no son `tp-…`. `borradas` es lo que había con su sello menos lo que queda.
 */
export async function borrarTrazas(
  supabase: Cliente,
  coachId: string,
  importacionId: string,
  deSesiones: readonly string[] = [],
): Promise<{ ok: true; borradas: number } | { ok: false; error: string }> {
  const fallo = (evento: string, error: unknown, queIntentaba: string) => ({
    ok: false as const,
    error: registrarError(evento, error, { userId: coachId, queIntentaba }).mensaje,
  });
  const sb = sinTipos(supabase);

  const antes = await contarTrazas(supabase, importacionId);
  if (!antes.ok) return fallo("importacion_tp.deshacer.contar_trazas", antes.error, "Contar los recorridos de la importación");
  if (antes.n > 0) {
    const { error } = await sb.from("actividad_trazas").delete().eq("importacion_id", importacionId);
    if (error && !esFaltaDeEsquema(error)) return fallo("importacion_tp.deshacer.borrar_trazas", error, "Borrar los recorridos de la importación");
    const despues = await contarTrazas(supabase, importacionId);
    if (!despues.ok) return fallo("importacion_tp.deshacer.recontar_trazas", despues.error, "Comprobar que se han borrado los recorridos");
    if (despues.n > 0) {
      return { ok: false, error: `No he podido borrar ${despues.n.toLocaleString("es-ES")} de los ${antes.n.toLocaleString("es-ES")} recorridos de esta importación (puede ser un permiso).` };
    }
  }

  const sesiones = deSesiones.filter((id) => id.startsWith("tp-"));
  for (let i = 0; i < sesiones.length; i += IDS_POR_CONSULTA) {
    const { error } = await sb.from("actividad_trazas").delete().in("actividad_id", sesiones.slice(i, i + IDS_POR_CONSULTA));
    if (error && !esFaltaDeEsquema(error)) return fallo("importacion_tp.deshacer.borrar_trazas_de_sesiones", error, "Borrar los recorridos de las sesiones de la importación");
  }
  return { ok: true, borradas: antes.n };
}
