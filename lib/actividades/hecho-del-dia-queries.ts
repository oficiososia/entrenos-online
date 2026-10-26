import "server-only";

/**
 * hecho-del-dia-queries.ts — las dos lecturas de `hecho-del-dia.ts`. Es el
 * mismo fichero en las dos apps (entrenos-atleta lo copia literal, cabecera
 * ESPEJO idéntico).
 *
 *  · `tramoConDatos`: el TRAMO CON DATOS de un atleta, su primera y su última
 *    actividad, de cualquier fuente (`intervals_activities` y
 *    `trainingpeaks_activities`). Lo usa `hayDatoDelDia` para no pintar en
 *    rojo lo que no sabemos. Cuatro lecturas de UNA fila (la más antigua y la
 *    más reciente de cada tabla). `undefined` = alguna falló: quien llama no
 *    cambia nada (pinta como antes). Lo llaman, en entrenos-atleta,
 *    `lib/athlete/queries.ts` y `lib/athlete/calendar.ts`.
 *  · `leerSesionesMarcadas`: las sesiones HECHAS (`status = 'completed'`) de
 *    varios atletas en una ventana, con su deporte y lo planificado (duración,
 *    distancia y TSS que mandan). Quien llama se queda con las (b) cruzándolas
 *    con sus actividades (`marcadasSinDatos`) y las cuenta como lo planificado
 *    (`actividadSegunLoPlanificado`). Pagina (`leerTodas`): un corte sería una
 *    carga falsa. Lo llaman `leerCargaDeAtletas` (metrics-sql.ts) y, en
 *    entrenos-online, la tabla de volúmenes y lo hecho de las semanas.
 */

import { leerTodas, type ClienteActividades } from "@/lib/actividades/leer";
import type { SesionMarcadaConPlan, TramoConDatos } from "@/lib/actividades/hecho-del-dia";
import { disciplinaDelLibre } from "@/lib/periodization/disciplina-del-libre";
import type { DisciplineCode } from "@/lib/workouts/stringify";

export async function tramoConDatos(
  supabase: ClienteActividades,
  athleteId: string,
): Promise<TramoConDatos | null | undefined> {
  const una = (tabla: "intervals_activities" | "trainingpeaks_activities", ascending: boolean) =>
    supabase
      .from(tabla)
      .select("start_date_local")
      .eq("athlete_id", athleteId)
      .not("start_date_local", "is", null)
      .order("start_date_local", { ascending })
      .limit(1);
  try {
    const rs = await Promise.all([
      una("intervals_activities", true),
      una("intervals_activities", false),
      una("trainingpeaks_activities", true),
      una("trainingpeaks_activities", false),
    ]);
    const fallo = rs.find((r) => r.error);
    if (fallo) {
      console.error("[tramoConDatos]", fallo.error?.message);
      return undefined;
    }
    const fechas = rs
      .map((r) => (r.data?.[0] as { start_date_local?: string | null } | undefined)?.start_date_local)
      .filter((f): f is string => typeof f === "string" && f.length >= 10)
      .map((f) => f.slice(0, 10))
      .sort();
    if (fechas.length === 0) return null;
    return { primera: fechas[0]!, ultima: fechas[fechas.length - 1]! };
  } catch (e) {
    console.error("[tramoConDatos]", e instanceof Error ? e.message : e);
    return undefined;
  }
}

type Embebido<T> = T | T[] | null | undefined;
const uno = <T,>(v: Embebido<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

interface FilaMarcada {
  id: string;
  scheduled_date: string;
  status: string;
  planned_duration_s: number | string | null;
  planned_distance_m: number | string | null;
  planned_tss: number | string | null;
  custom_description: string | null;
  workouts: Embebido<{
    workout_blocks: Embebido<{
      target_duration_seconds: number | null;
      target_volume_meters: number | string | null;
      disciplines: Embebido<{ code: string | null }>;
    }>;
  }>;
  workout_sessions: Embebido<{ disciplines: Embebido<{ code: string | null }> }>;
  strength_session_items: Array<{ ord: number | null }> | null;
  microcycles: Embebido<{
    mesocycles: Embebido<{ periodizations: Embebido<{ athlete_id: string }> }>;
  }>;
}

const DE_RESISTENCIA: readonly string[] = ["natacion", "ciclismo", "carrera"];
const num = (v: number | string | null | undefined): number | null => {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** El deporte de una sesión leída: la del entreno, la de la sesión o la cabecera del Libre. */
function deporteDeLaFila(f: FilaMarcada): { disciplina: DisciplineCode | null; esFuerza: boolean } {
  const w = uno(f.workouts);
  const codigo =
    uno(uno(w?.workout_blocks)?.disciplines)?.code ??
    uno(uno(f.workout_sessions)?.disciplines)?.code ??
    (!w && !uno(f.workout_sessions) ? disciplinaDelLibre(f.custom_description) : null);
  const esFuerza = codigo === "gimnasio" || (f.strength_session_items?.length ?? 0) > 0;
  return { disciplina: !esFuerza && codigo && DE_RESISTENCIA.includes(codigo) ? (codigo as DisciplineCode) : null, esFuerza };
}

export async function leerSesionesMarcadas(
  supabase: ClienteActividades,
  athleteIds: readonly string[],
  ventana: { desde?: string | null; hasta?: string | null } = {},
): Promise<{ ok: true; porAtleta: Map<string, SesionMarcadaConPlan[]> } | { ok: false; error: string }> {
  const porAtleta = new Map<string, SesionMarcadaConPlan[]>();
  if (athleteIds.length === 0) return { ok: true, porAtleta };
  const r = await leerTodas<FilaMarcada>((desde, hasta) => {
    let q = supabase
      .from("workout_assignments")
      .select(
        `id, scheduled_date, status, planned_duration_s, planned_distance_m, planned_tss, custom_description,
         workouts ( workout_blocks ( target_duration_seconds, target_volume_meters, disciplines ( code ) ) ),
         workout_sessions!workout_assignments_session_id_fkey ( disciplines ( code ) ),
         strength_session_items ( ord ),
         microcycles!inner ( mesocycles!inner ( periodizations!inner ( athlete_id ) ) )`,
      )
      .in("microcycles.mesocycles.periodizations.athlete_id", [...athleteIds])
      .eq("status", "completed");
    if (ventana.desde) q = q.gte("scheduled_date", ventana.desde);
    if (ventana.hasta) q = q.lte("scheduled_date", ventana.hasta);
    return q.order("scheduled_date", { ascending: true }).order("id", { ascending: true }).range(desde, hasta);
  });
  if (r.error) return { ok: false, error: r.error.message };
  for (const f of r.filas) {
    const atleta = uno(uno(uno(f.microcycles)?.mesocycles)?.periodizations)?.athlete_id;
    if (!atleta) continue;
    const bloque = uno(uno(f.workouts)?.workout_blocks);
    const suyas = porAtleta.get(atleta) ?? [];
    suyas.push({
      id: f.id,
      fecha: f.scheduled_date,
      status: f.status,
      ...deporteDeLaFila(f),
      // Lo de la fila manda sobre lo del bloque (`medidaPlanificada`, planificado-y-hecho.ts).
      duracionS: num(f.planned_duration_s) ?? num(bloque?.target_duration_seconds),
      metros: num(f.planned_distance_m) ?? num(bloque?.target_volume_meters),
      tss: f.planned_tss == null ? null : Number(f.planned_tss),
    });
    porAtleta.set(atleta, suyas);
  }
  return { ok: true, porAtleta };
}
