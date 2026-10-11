/**
 * `backfillTssForAthlete`: recalcula y guarda el TSS y el IF de las actividades
 * de un atleta que aún no lo tienen.
 *
 * Lo llama `app/api/coach/recompute-tss/[athleteId]/route.ts`.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { computeTSS, type ActivityForTss } from "./metrics";
import { getAthleteThresholds } from "./metrics-sql";

type SC = SupabaseClient<Database>;

export interface BackfillResult {
  updated: number;
  skipped: number;
  /** Actividades sin base utilizable (basis = "none"). */
  unscored: number;
  /**
   * Actividades cuyo UPDATE no llegó a tocar ninguna fila. Casi siempre son
   * permisos, no datos — ver el comentario de `backfillTssForAthlete`.
   */
  blocked: number;
}

interface ActivityRow {
  id: number;
  sport_type: string | null;
  moving_time_s: number | null;
  distance_m: number | null;
  average_heartrate: number | null;
  weighted_average_watts: number | null;
  average_watts: number | null;
  suffer_score: number | null;
}

const SELECT_COLS =
  "id, sport_type, moving_time_s, distance_m, average_heartrate, " +
  "weighted_average_watts, average_watts, suffer_score";

/**
 * Recalcula y persiste TSS/IF de las actividades de `athleteId` que aún no
 * tengan TSS. Devuelve el balance (actualizadas / saltadas / sin base /
 * bloqueadas).
 *
 * Si `forceAll` es `true`, recalcula también las que ya tenían TSS
 * (útil cuando el atleta acaba de cambiar sus umbrales).
 *
 * OJO con `blocked` — aquí vivía un fallo mudo que dejó la cadena
 * Strava → TSS → CTL → PMC muerta durante semanas. Cuando RLS deja un UPDATE
 * en cero filas, PostgREST NO devuelve error: responde 204. Comprobar solo
 * `error` hacía que esta función contara como "actualizada" cada fila que en
 * realidad no se escribió, y la pantalla del atleta felicitaba por un
 * recálculo que nunca ocurrió. Por eso el UPDATE lleva `.select("id")`: si la
 * respuesta viene vacía, la fila no se tocó y se cuenta aparte. Siempre que
 * `blocked` sea > 0 el problema es de permisos (política RLS de UPDATE o
 * grant de columna sobre `strava_activities`), no de los datos del atleta.
 */
export async function backfillTssForAthlete(
  supabase: SC,
  athleteId: string,
  options: { forceAll?: boolean } = {},
): Promise<BackfillResult> {
  const thresholds = await getAthleteThresholds(supabase, athleteId);

  let q = supabase
    .from("strava_activities")
    .select(SELECT_COLS)
    .eq("athlete_id", athleteId);
  if (!options.forceAll) q = q.is("tss", null);

  const { data, error } = await q;
  if (error) {
    console.error("[metrics-backfill]", error);
    return { updated: 0, skipped: 0, unscored: 0, blocked: 0 };
  }

  const rows = (data ?? []) as unknown as ActivityRow[];
  let updated = 0;
  let skipped = 0;
  let unscored = 0;
  let blocked = 0;

  // Fase 1 — cálculo puro, sin tocar la red. Cada fila sale con su TSS listo o
  // se contabiliza como "sin base" aquí mismo.
  const jobs: { id: number; tss: number; ifFactor: number | null }[] = [];
  for (const r of rows) {
    const input: ActivityForTss = {
      sportType: r.sport_type,
      movingTimeS: r.moving_time_s,
      distanceM: r.distance_m != null ? Number(r.distance_m) : null,
      averageHeartrate: r.average_heartrate,
      weightedAverageWatts: r.weighted_average_watts,
      averageWatts: r.average_watts,
      sufferScore: r.suffer_score,
    };
    const result = computeTSS(input, thresholds);
    if (result.tss == null) {
      unscored++;
      skipped++;
      continue;
    }
    jobs.push({ id: r.id, tss: result.tss, ifFactor: result.ifFactor });
  }

  // Fase 2 — los UPDATE, en tandas (traído de entrenos-atleta, 413be85).
  //
  // Cada actividad necesita su propio UPDATE (el TSS es distinto en cada fila,
  // no hay forma de expresarlo con un solo `where`), pero NO necesitan ir en
  // serie: son independientes entre sí y ninguna lee lo que escribe otra.
  // Encadenadas con `await`, un atleta con 54 actividades pagaba 54 viajes de
  // ida y vuelta seguidos — y con `forceAll` (lo que ocurre justo después de
  // que el atleta cambie sus umbrales en /zonas) son TODAS, cada vez.
  //
  // El tope de concurrencia existe para no abrir 54 conexiones a la vez contra
  // el pooler de Supabase: 8 en vuelo es suficiente para que el tiempo lo
  // marque la latencia y no la suma, sin convertir un guardado en una tormenta.
  const CONCURRENCY = 8;
  type UpdateOutcome = { id: number; touched: number; error: unknown };
  const outcomes: UpdateOutcome[] = [];
  for (let i = 0; i < jobs.length; i += CONCURRENCY) {
    const batch = jobs.slice(i, i + CONCURRENCY);
    const settled = await Promise.all(
      batch.map(async (j) => {
        const { data: touched, error: upErr } = await supabase
          .from("strava_activities")
          .update({ tss: j.tss, if_factor: j.ifFactor })
          .eq("id", j.id)
          .select("id");
        return { id: j.id, touched: touched?.length ?? 0, error: upErr };
      }),
    );
    outcomes.push(...settled);
  }

  // Fase 3 — el recuento se hace EN ORDEN, sobre los resultados ya resueltos.
  // Así los contadores y —sobre todo— el aviso de `blocked`, que se emite una
  // sola vez y nombra una actividad concreta, salen igual que cuando esto era
  // un bucle secuencial. El paralelismo cambia cuándo viajan las peticiones,
  // no qué se cuenta ni qué se registra.
  for (const o of outcomes) {
    if (o.error) {
      console.error("[metrics-backfill] update", o.id, o.error);
      skipped++;
    } else if (o.touched === 0) {
      // Se avisa una sola vez: la causa es sistémica, no de esta fila, y si no
      // el log se llena con una línea por actividad.
      if (blocked === 0) {
        console.error(
          `[metrics-backfill] el UPDATE de tss/if_factor no tocó ninguna fila (actividad ${o.id}, atleta ${athleteId}). ` +
            "PostgREST no da error porque RLS devuelve 204 con cero filas: nada de lo calculado se está guardando. " +
            "Revisa la política de UPDATE y el grant de columna de strava_activities.",
        );
      }
      blocked++;
      skipped++;
    } else {
      updated++;
    }
  }

  return { updated, skipped, unscored, blocked };
}
