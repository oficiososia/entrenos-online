// ESPEJO de entrenos-atleta/lib/carga/lectura-de-picos.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA LECTURA DE LOS PICOS Y DE LAS ZONAS DE TRAININGPEAKS — lo que las DOS
 * apps leen de la base para pintar las curvas de picos (potencia de bici y
 * ritmo de carrera) y el tiempo en zonas de un atleta, con el cliente que le
 * pasen (el del entrenador o el del atleta: la RLS decide qué filas ve cada
 * uno; las dos tablas tienen política de lectura para el atleta).
 *
 *   · `leerParaPicos`: las actividades fundidas de un rango con sus streams y,
 *     de las sesiones de TrainingPeaks que no traen streams, lo agregado de su
 *     fichero .FIT (`trainingpeaks_mmp`: MMP y ritmo por distancia).
 *   · `leerAgregadosDeTrainingPeaks` / `leerMmpDeTrainingPeaks`: esa tabla,
 *     por trozos de ids.
 *   · `leerDatosDeTrainingPeaks`: la fila cruda (`datos`) de unas sesiones de
 *     TrainingPeaks, de donde salen sus minutos por zona (`cubosDeTp`).
 *
 * Sin `server-only`: no crea cliente, lo recibe. Lo llaman
 * `lib/carga/coach-queries.ts` y `lib/athletes/umbrales-por-temporada-queries.ts`
 * (entrenos-online) y `lib/actividades/cached-queries.ts` (entrenos-atleta).
 * Un fallo es `ok: false`, NUNCA unas curvas vacías.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { sportToDiscipline } from "@/lib/actividades/discipline";
import type { Actividad } from "@/lib/actividades/fusion";
import { esFaltaDeEsquema, leerActividades } from "@/lib/actividades/leer";
import { toMmpInputs } from "@/lib/actividades/curva-de-potencia";
import { leerMmpGuardada, type MmpGuardada } from "@/lib/actividades/mmp-guardada";
import { leerRitmoGuardado, type RitmoGuardado } from "@/lib/actividades/mejores-marcas";
import { ritmoDeActividad } from "./picos-de-carrera";

/** Ids por consulta a `trainingpeaks_mmp` (una URL con cientos de ids se pasa de largo). */
export const IDS_POR_CONSULTA_MMP = 100;

function enTrozos(ids: readonly string[]): string[][] {
  const trozos: string[][] = [];
  for (let i = 0; i < ids.length; i += IDS_POR_CONSULTA_MMP) trozos.push(ids.slice(i, i + IDS_POR_CONSULTA_MMP));
  return trozos;
}

/**
 * La MMP guardada (de su fichero .FIT) de las sesiones de TrainingPeaks
 * `ids`, por id. Si la tabla `trainingpeaks_mmp` no existe todavía (migración
 * 20261015150000 sin aplicar), no hay ninguna guardada: el mapa sale vacío y
 * la curva es la de siempre. Cualquier OTRO fallo es un error: una curva sin
 * la potencia de TrainingPeaks diría «sin potencia» de salidas que la tienen.
 */
export async function leerMmpDeTrainingPeaks(
  supabase: SupabaseClient,
  ids: readonly string[],
): Promise<{ ok: true; mmp: Map<string, MmpGuardada> } | { ok: false; error: string }> {
  const mmp = new Map<string, MmpGuardada>();
  const respuestas = await Promise.all(
    enTrozos(ids).map((trozo) => supabase.from("trainingpeaks_mmp").select("actividad_id, mmp").in("actividad_id", trozo)),
  );
  for (const r of respuestas) {
    if (r.error) {
      if (esFaltaDeEsquema(r.error)) {
        console.warn("[leerMmpDeTrainingPeaks] trainingpeaks_mmp sin la migración 20261015150000: va sin la potencia de TrainingPeaks.");
        return { ok: true, mmp: new Map() };
      }
      return { ok: false, error: r.error.message };
    }
    for (const fila of (r.data ?? []) as Array<{ actividad_id: string; mmp: unknown }>) {
      const m = leerMmpGuardada(fila.mmp);
      if (m) mmp.set(fila.actividad_id, m);
    }
  }
  return { ok: true, mmp };
}

/**
 * Lo agregado de los ficheros .FIT de las sesiones de TrainingPeaks `ids`: su
 * MMP (bici) y su ritmo por distancia (carrera; columna `ritmo`, migración
 * 20261021110000). Sin la tabla, nada guardado; sin la columna `ritmo`
 * (migración sin aplicar), solo la MMP. Cualquier OTRO fallo es un error.
 */
export async function leerAgregadosDeTrainingPeaks(
  supabase: SupabaseClient,
  ids: readonly string[],
): Promise<{ ok: true; mmp: Map<string, MmpGuardada>; ritmo: Map<string, RitmoGuardado> } | { ok: false; error: string }> {
  const mmp = new Map<string, MmpGuardada>();
  const ritmo = new Map<string, RitmoGuardado>();
  const trozos = enTrozos(ids);
  // Los trozos EN PARALELO: en serie, un histórico de mil sesiones eran diez
  // idas y vueltas seguidas a la base (medido el 21-oct: ~1,8 s de la pestaña).
  const leerTodos = (columnas: string) =>
    Promise.all(trozos.map((trozo) => supabase.from("trainingpeaks_mmp").select(columnas).in("actividad_id", trozo)));
  let respuestas = await leerTodos("actividad_id, mmp, ritmo");
  if (respuestas.some((r) => r.error?.code === "42703")) {
    console.warn("[leerParaPicos] trainingpeaks_mmp sin la columna `ritmo` (migración 20261021110000): la curva de carrera va sin los ficheros de TrainingPeaks.");
    respuestas = await leerTodos("actividad_id, mmp");
  }
  for (const r of respuestas) {
    if (r.error) {
      if (esFaltaDeEsquema(r.error)) {
        console.warn("[leerParaPicos] trainingpeaks_mmp sin la migración 20261015150000: los picos van sin los ficheros de TrainingPeaks.");
        return { ok: true, mmp: new Map(), ritmo: new Map() };
      }
      return { ok: false, error: r.error.message };
    }
  }
  for (const r of respuestas) {
    for (const fila of (r.data ?? []) as unknown as Array<{ actividad_id: string; mmp: unknown; ritmo?: unknown }>) {
      const m = leerMmpGuardada(fila.mmp);
      if (m) mmp.set(fila.actividad_id, m);
      const t = leerRitmoGuardado(fila.ritmo);
      if (t) ritmo.set(fila.actividad_id, t);
    }
  }
  return { ok: true, mmp, ritmo };
}

/** Lo que leen las curvas de picos: las actividades y lo agregado de los .FIT de TrainingPeaks. */
export type LecturaParaPicos =
  | { ok: true; acts: Actividad[]; mmpTp: Map<string, MmpGuardada>; ritmoTp: Map<string, RitmoGuardado> }
  | { ok: false; error: string };

/**
 * La lectura de los picos: las actividades de `[desde, hasta]` con sus streams
 * (`leerActividades` pagina: el histórico no se corta en mil filas) y lo
 * agregado de los .FIT de TrainingPeaks, solo de las sesiones que no traen
 * otra cosa. Un fallo es `ok: false`, NUNCA unas curvas vacías.
 */
export async function leerParaPicos(
  supabase: SupabaseClient,
  athleteId: string,
  desde: string | undefined,
  hasta: string | undefined,
): Promise<LecturaParaPicos> {
  const lectura = await leerActividades(supabase, {
    athleteIds: [athleteId],
    desde,
    hasta,
    detalle: ["streams"],
  });
  if (!lectura.ok) {
    console.error("[leerParaPicos]", lectura.error);
    return { ok: false, error: lectura.error };
  }

  const sinRitmoPropio = new Map<string, RitmoGuardado>();
  const idsTp = lectura.actividades.flatMap((a) => {
    if (!a.trainingpeaks_id) return [];
    const d = sportToDiscipline(a.sport_type);
    if (d === "ciclismo" && toMmpInputs([a]).length === 0) return [a.trainingpeaks_id];
    if (d === "carrera" && ritmoDeActividad(a, sinRitmoPropio) == null) return [a.trainingpeaks_id];
    return [];
  });
  let mmpTp = new Map<string, MmpGuardada>();
  let ritmoTp = new Map<string, RitmoGuardado>();
  if (idsTp.length > 0) {
    const r = await leerAgregadosDeTrainingPeaks(supabase, idsTp);
    if (!r.ok) {
      console.error("[leerParaPicos] trainingpeaks_mmp", r.error);
      return { ok: false, error: r.error };
    }
    mmpTp = r.mmp;
    ritmoTp = r.ritmo;
  }
  return { ok: true, acts: lectura.actividades, mmpTp, ritmoTp };
}

/**
 * La fila cruda (`datos`, las columnas del `workouts.csv`) de las sesiones de
 * TrainingPeaks `ids`, por id: de ahí salen sus minutos por zona
 * (`cubosDeTp`, `zonas-de-tp.ts`). Un fallo es `ok: false`.
 */
export async function leerDatosDeTrainingPeaks(
  supabase: SupabaseClient,
  ids: readonly string[],
): Promise<{ ok: true; datos: Map<string, unknown> } | { ok: false; error: string }> {
  const datos = new Map<string, unknown>();
  const respuestas = await Promise.all(
    enTrozos(ids).map((trozo) => supabase.from("trainingpeaks_activities").select("id, datos").in("id", trozo)),
  );
  for (const r of respuestas) {
    if (r.error) return { ok: false, error: r.error.message };
    for (const f of (r.data ?? []) as Array<{ id: string; datos: unknown }>) datos.set(f.id, f.datos);
  }
  return { ok: true, datos };
}
