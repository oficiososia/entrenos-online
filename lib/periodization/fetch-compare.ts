/**
 * Capa fina de I/O de la vista de comparación entre atletas (`fetchCompareTable`): reúne las fotos de cada
 * periodización y las agrega con compare-core.ts.
 * Lo llama app/(app)/periodization/comparar/page.tsx.
 */
import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import "server-only";

import { createClient } from "@/lib/supabase/server";
import { fetchPeriodizationFotoWithClient, type SupabaseLike } from "./fetch-foto-core";
import {
  buildCompareTable,
  type CompareAthleteInput,
  type CompareOmitido,
  type CompareTableResult,
} from "./compare-core";

/**
 * fetch-compare.ts: server wrapper (thin I/O) para la vista de varianza
 * multi-atleta (Fase 7, cierre). La lógica de agregación pura vive en
 * `compare-core.ts` (testeada ahí); aquí solo se resuelven las queries de
 * Supabase por cada periodización solicitada, reutilizando
 * `fetchPeriodizationFotoWithClient` (la MISMA fuente que alimenta la foto
 * individual: sin divergencia de datos entre las dos vistas).
 *
 * RLS ya restringe `periodizations`/`athletes` al coach dueño (mismo
 * mecanismo que el resto de queries server-side); no se añade lógica de
 * autorización extra aquí más allá de lo que la policy de Supabase impone.
 */

interface AthleteLimiterRow {
  id: string;
  performance_limiter_swim: string | null;
  performance_limiter_bike: string | null;
  performance_limiter_run: string | null;
}

/** Resuelve la disciplina limitante declarada (o null si "none"/sin declarar). */
function resolveLimiter(row: AthleteLimiterRow | null): string | null {
  if (!row) return null;
  if (row.performance_limiter_swim && row.performance_limiter_swim !== "none") return `natación (${row.performance_limiter_swim})`;
  if (row.performance_limiter_bike && row.performance_limiter_bike !== "none") return `ciclismo (${row.performance_limiter_bike})`;
  if (row.performance_limiter_run && row.performance_limiter_run !== "none") return `carrera (${row.performance_limiter_run})`;
  return null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchCompareTable(periodizationIds: string[]): Promise<CompareTableResult> {
  if (periodizationIds.length === 0) {
    return { rows: [], group_averages: {
      emphasis_z2_build_pct: null,
      horas_run_avg: null,
      horas_bike_avg: null,
      horas_swim_avg: null,
      target_ctl: null,
      ramp_rate_avg: null,
    } };
  }

  const supabase = await createClient();
  const supabaseLike = supabase as unknown as SupabaseLike;

  // 1. Foto completa por periodización (reutiliza el mismo fetcher que la vista individual).
  //
  // `fetchPeriodizationFotoWithClient` ahora PROPAGA los errores reales de su
  // consulta fundacional (Q1a/b/c: 57014 timeout, conexión...) en vez de
  // tragarlos como `null` indistinguible de "no existe" (bugfix: la Foto
  // individual dejaba caer ese `null` en un mensaje textual "Aún no hay
  // foto", mintiendo sobre un plan con datos reales — ver fetch-foto-core.ts).
  // La vista individual deja que esa excepción suba hasta
  // `app/(app)/error.tsx`; esta vista MULTI-atleta prefiere seguir
  // degradando por periodización (mismo criterio que el `if (!foto) continue`
  // de más abajo) antes que tirar la comparativa ENTERA por un fallo
  // transitorio en un solo atleta.
  // Un id que ni es un uuid no existe: no se pregunta a la BD (daría 22P02, que
  // no es «no existe» sino un fallo). Un error REAL de lectura se anota como
  // «fallo» para que la pantalla lo diga y no lo pinte como «no hay datos».
  const omitidos: CompareOmitido[] = [];
  const fotos = await Promise.all(
    periodizationIds.map(async (id) => {
      if (!UUID_RE.test(id)) {
        omitidos.push({ id, motivo: "no_encontrado" });
        return null;
      }
      try {
        const foto = await fetchPeriodizationFotoWithClient(supabaseLike, id);
        if (!foto) omitidos.push({ id, motivo: "no_encontrado" });
        return foto;
      } catch (err) {
        console.error(`[fetchCompareTable] fetchPeriodizationFotoWithClient(${id})`, err);
        omitidos.push({ id, motivo: "fallo" });
        return null;
      }
    }),
  );

  const inputs: CompareAthleteInput[] = [];
  for (let i = 0; i < periodizationIds.length; i += 1) {
    const foto = fotos[i];
    if (!foto) continue; // periodización inexistente o sin acceso (RLS): se omite, no rompe la vista.

    const athleteId = foto.periodization.athlete.id;

    const [limiterRes, goalEventRes] = await Promise.all([
      supabase
        .from("athletes")
        .select("id, performance_limiter_swim, performance_limiter_bike, performance_limiter_run")
        .eq("id", athleteId)
        .maybeSingle(),
      // Las carreras que CUENTAN (las de su grupo ∪ las suyas).
      leerObjetivosEfectivos(supabase, athleteId, "target_ctl, periodization_id, priority"),
    ]);

    const limiterRow = (limiterRes.data ?? null) as AthleteLimiterRow | null;
    const goalEvents = (goalEventRes.data ?? []) as Array<{
      target_ctl: number | null;
      periodization_id: string | null;
      priority: string;
    }>;
    // El evento vinculado a ESTA periodización si existe; si no, el primer A.
    const linkedEvent =
      goalEvents.find((e) => e.periodization_id === periodizationIds[i]) ??
      goalEvents.find((e) => e.priority === "A") ??
      null;

    inputs.push({
      periodization_id: periodizationIds[i]!,
      athlete_id: athleteId,
      athlete_name: `${foto.periodization.athlete.first_name} ${foto.periodization.athlete.last_name}`.trim(),
      limiter: resolveLimiter(limiterRow),
      target_ctl: linkedEvent?.target_ctl ?? null,
      foto,
    });
  }

  return { ...buildCompareTable(inputs), omitidos };
}
