/**
 * `backfillTssForAthlete`: recalcula y guarda el TSS y el IF de las actividades
 * de un atleta que aún no lo tienen.
 *
 * Lo llaman `app/api/coach/recompute-tss/[athleteId]/route.ts` y las actions
 * de umbrales del entrenador; en la app del atleta, su recálculo y la traída
 * de intervals.icu.
 *
 * Las salidas que solo están en TrainingPeaks van con la NP de su .FIT si se
 * guardó (`leerNpDeTrainingPeaks`); sin ella, con la potencia media.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { entradaTss, type Actividad } from "@/lib/actividades/fusion";
import {
  esFaltaDeEsquema,
  leerActividades,
} from "@/lib/actividades/leer";
import { sportToDiscipline } from "./discipline";
import { computeTSS } from "./metrics";
import { getUmbralesPorFecha } from "./metrics-sql";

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

/** Un UPDATE de TSS pendiente, sobre la fila representante de una actividad. */
interface Trabajo {
  /** Id canónico de la actividad. */
  id: string;
  tabla: "strava_activities" | "intervals_activities" | "trainingpeaks_activities";
  filaId: number | string;
  tss: number;
  ifFactor: number | null;
}

/**
 * En qué fila se guarda el TSS de una actividad: la de Strava si la tiene; si
 * no, la de intervals.icu; si no, la de TrainingPeaks (que solo va sola cuando
 * ninguna fuente viva es su gemela). Es la fila REPRESENTANTE de `fusion.ts`.
 *
 * Una actividad fundida con una fuente viva NUNCA guarda su TSS en la fila de
 * TrainingPeaks, y por eso «Deshacer» una importación (que borra esas filas)
 * no se lleva ningún TSS que cuente en el CTL.
 */
function destinoDelTss(a: Actividad): Pick<Trabajo, "tabla" | "filaId"> | null {
  if (a.strava_id != null) return { tabla: "strava_activities", filaId: a.strava_id };
  if (a.intervals_id != null) return { tabla: "intervals_activities", filaId: a.intervals_id };
  if (a.trainingpeaks_id != null) return { tabla: "trainingpeaks_activities", filaId: a.trainingpeaks_id };
  return null;
}

/** Ids por consulta a `trainingpeaks_mmp` (una URL con cientos de ids se pasa de largo). */
const IDS_POR_CONSULTA_NP = 100;

/**
 * LA NP DE LAS SALIDAS QUE SOLO ESTÁN EN TRAININGPEAKS (migración
 * 20261021100000). Su CSV no trae potencia normalizada, solo la media; la NP
 * sale del .FIT al importarlo y se guarda con su MMP (`trainingpeaks_mmp.np_watts`).
 * Sin ella, el TSS de bici iba con la media: medido el 20-oct-2026, un −20 %
 * (VI mediano ≈ 1,1). `lib/actividades/` (espejo) no la lee: la lee esto, solo
 * para las salidas cuya fila representante es la de TrainingPeaks y que no
 * traen NP de otra fuente.
 *
 * Sin la columna o sin la tabla (migración sin aplicar): ninguna NP, como
 * antes. Cualquier otro fallo es `ok: false`: recalcular con la media
 * pisaría el TSS bueno con uno peor.
 */
export async function leerNpDeTrainingPeaks(
  supabase: SC,
  ids: readonly string[],
): Promise<{ ok: true; np: Map<string, number> } | { ok: false; error: string }> {
  const np = new Map<string, number>();
  for (let i = 0; i < ids.length; i += IDS_POR_CONSULTA_NP) {
    const { data, error } = await supabase
      .from("trainingpeaks_mmp")
      .select("actividad_id, np_watts")
      .in("actividad_id", ids.slice(i, i + IDS_POR_CONSULTA_NP));
    if (error) {
      if (esFaltaDeEsquema(error)) return { ok: true, np: new Map() };
      return { ok: false, error: error.message };
    }
    for (const f of (data ?? []) as Array<{ actividad_id: string; np_watts: number | string | null }>) {
      const v = Number(f.np_watts);
      if (f.np_watts != null && Number.isFinite(v) && v > 0) np.set(f.actividad_id, v);
    }
  }
  return { ok: true, np };
}

/**
 * Recalcula y persiste TSS/IF de las ACTIVIDADES de `athleteId` (de cualquier
 * fuente, ya fundidas: `lib/actividades/`) que aún no tengan TSS propio.
 * Devuelve el balance (actualizadas / saltadas / sin base / bloqueadas).
 *
 * El TSS se calcula sobre la actividad FUNDIDA (si el pulso solo llega por
 * intervals.icu, el hrTSS sale igual) y se guarda en su fila REPRESENTANTE:
 * la de Strava si la tiene; si no, la de intervals.icu (columna `tss` de la
 * migración 20261013100000 — sin ella, esas filas cuentan como saltadas y su
 * TSS se toma al leer de la carga de intervals.icu); si no, la de
 * TrainingPeaks (`trainingpeaks_activities.tss`).
 *
 * CADA ACTIVIDAD CON LOS UMBRALES DE SU DÍA (2026-10-16): el del día local de
 * `start_date_local` en el historial de fotos (`getUmbralesPorFecha`,
 * migración 20261016150000). Una carrera hecha con 3:40 sigue con 3:40 aunque
 * hoy el umbral sea 3:35: cambiar un umbral ya no reescribe el CTL pasado. Sin
 * historial (tabla ausente o vacía), los umbrales actuales para todo, como
 * antes; si el historial no se puede leer, no se recalcula nada.
 *
 * Si `forceAll` es `true`, recalcula también las que ya tenían TSS
 * (útil cuando el atleta acaba de cambiar sus umbrales: cada una toma los de
 * su día). `desde` (ISO) acota a las que empezaron desde esa fecha.
 *
 * `soloFuente: "trainingpeaks"` limita el recálculo a las actividades cuya fila
 * REPRESENTANTE es la de TrainingPeaks (las que van solas, sin gemela de Strava
 * ni de intervals.icu). Lo usa el importador de TrainingPeaks tras guardar un
 * histórico: así NUNCA escribe TSS en una fila viva que no lo tenía, porque ese
 * TSS sobreviviría a «Deshacer» y el CTL no volvería exacto. Sin la opción, todo
 * como siempre.
 *
 * OJO con `blocked` — aquí vivía un fallo mudo que dejó la cadena
 * Strava → TSS → CTL → PMC muerta durante semanas. Cuando RLS deja un UPDATE
 * en cero filas, PostgREST NO devuelve error: responde 204. Comprobar solo
 * `error` hacía que esta función contara como "actualizada" cada fila que en
 * realidad no se escribió, y la pantalla del atleta felicitaba por un
 * recálculo que nunca ocurrió. Por eso el UPDATE lleva `.select("id")`: si la
 * respuesta viene vacía, la fila no se tocó y se cuenta aparte. Siempre que
 * `blocked` sea > 0 el problema es de permisos (política RLS de UPDATE o
 * grant de columna sobre la tabla de la fuente), no de los datos del atleta.
 */
export async function backfillTssForAthlete(
  supabase: SC,
  athleteId: string,
  options: { forceAll?: boolean; desde?: string; soloFuente?: "trainingpeaks" } = {},
): Promise<BackfillResult> {
  const [umbralesDelDia, lectura] = await Promise.all([
    getUmbralesPorFecha(supabase, athleteId),
    leerActividades(supabase, {
      athleteIds: [athleteId],
      desde: options.desde,
    }),
  ]);
  if (!lectura.ok) {
    console.error("[metrics-backfill]", lectura.error);
    return { updated: 0, skipped: 0, unscored: 0, blocked: 0 };
  }
  if (!umbralesDelDia) {
    console.error("[metrics-backfill] sin el historial de umbrales no se recalcula: el pasado saldría con los de hoy");
    return { updated: 0, skipped: 0, unscored: 0, blocked: 0 };
  }

  const candidatas = options.forceAll
    ? lectura.actividades
    : lectura.actividades.filter((a) => a.tss_procedencia !== "propio");
  const actividades =
    options.soloFuente === "trainingpeaks"
      ? candidatas.filter((a) => destinoDelTss(a)?.tabla === "trainingpeaks_activities")
      : candidatas;
  let updated = 0;
  let skipped = 0;
  let unscored = 0;
  let blocked = 0;

  // La NP de las salidas que solo están en TrainingPeaks (su CSV no la trae).
  const sinNp = actividades.flatMap((a) =>
    a.trainingpeaks_id &&
    destinoDelTss(a)?.tabla === "trainingpeaks_activities" &&
    sportToDiscipline(a.sport_type) === "ciclismo" &&
    a.weighted_average_watts == null
      ? [a.trainingpeaks_id]
      : [],
  );
  const np = sinNp.length > 0 ? await leerNpDeTrainingPeaks(supabase, sinNp) : { ok: true as const, np: new Map<string, number>() };
  if (!np.ok) {
    console.error("[metrics-backfill] trainingpeaks_mmp.np_watts", np.error);
    return { updated: 0, skipped: 0, unscored: 0, blocked: 0 };
  }
  const conNp = (a: Actividad): Actividad => {
    const v = a.trainingpeaks_id ? np.np.get(a.trainingpeaks_id) : undefined;
    return v != null && a.weighted_average_watts == null ? { ...a, weighted_average_watts: v } : a;
  };

  // Fase 1 — cálculo puro, sin tocar la red. Cada actividad sale con su TSS
  // listo o se contabiliza como "sin base" aquí mismo.
  const jobs: Trabajo[] = [];
  for (const a of actividades) {
    const result = computeTSS(entradaTss(conNp(a)), umbralesDelDia(a.start_date_local.slice(0, 10)));
    if (result.tss == null) {
      unscored++;
      skipped++;
      continue;
    }
    const destino = destinoDelTss(a);
    if (!destino) {
      // No puede pasar (una actividad siempre tiene alguna fila); si pasara, no
      // es un permiso denegado: no se cuenta como `blocked`.
      skipped++;
      continue;
    }
    jobs.push({
      id: a.id,
      ...destino,
      tss: result.tss,
      ifFactor: result.ifFactor,
    });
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
  type UpdateOutcome = { id: string; touched: number; error: { code?: string } | null };
  const outcomes: UpdateOutcome[] = [];
  for (let i = 0; i < jobs.length; i += CONCURRENCY) {
    const batch = jobs.slice(i, i + CONCURRENCY);
    const settled = await Promise.all(
      batch.map(async (j) => {
        const { data: touched, error: upErr } = await supabase
          .from(j.tabla)
          .update({ tss: j.tss, if_factor: j.ifFactor })
          .eq("id", j.filaId)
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
  let sinMigracion = 0;
  for (const o of outcomes) {
    if (o.error && esFaltaDeEsquema(o.error)) {
      // Fila de intervals.icu sin la columna `tss` (migración sin aplicar):
      // no es un fallo, su TSS se toma al leer de la carga de intervals.icu.
      sinMigracion++;
      skipped++;
    } else if (o.error) {
      console.error("[metrics-backfill] update", o.id, o.error);
      skipped++;
    } else if (o.touched === 0) {
      // Se avisa una sola vez: la causa es sistémica, no de esta fila, y si no
      // el log se llena con una línea por actividad.
      if (blocked === 0) {
        console.error(
          `[metrics-backfill] el UPDATE de tss/if_factor no tocó ninguna fila (actividad ${o.id}, atleta ${athleteId}). ` +
            "PostgREST no da error porque RLS devuelve 204 con cero filas: nada de lo calculado se está guardando. " +
            "Revisa la política de UPDATE y el grant de columna de la tabla de la fuente.",
        );
      }
      blocked++;
      skipped++;
    } else {
      updated++;
    }
  }

  if (sinMigracion > 0) {
    console.warn(
      `[metrics-backfill] ${sinMigracion} actividades solo de intervals.icu sin columna tss ` +
        "(migración 20261013100000 sin aplicar): cuentan con la carga de intervals.icu.",
    );
  }

  return { updated, skipped, unscored, blocked };
}
