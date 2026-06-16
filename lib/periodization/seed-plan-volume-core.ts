/**
 * seed-plan-volume-core.ts — Seeds microcycle_plan_volume (planned_sessions_count
 * + planned_duration_s) for every week of a periodization, deterministically,
 * when the coach accepts the macro (the hybrid resolver's "rule" half; the
 * AI/coach refine afterwards).
 *
 * Resolves, per microcycle: the plan phase (from its mesocycle), then both
 *   • FREQUENCY — sessions/discipline (resolveWeeklySessionsByDiscipline), and
 *   • HOURS — duration/discipline (resolveDisciplineHours): the weekly-hours
 *     budget (athletes.weekly_hours_target) split by the %-time table per phase,
 * each scaled by the microcycle type factor. Fills only NULL columns so it never
 * clobbers coach edits (also backfills duration on sessions-only rows).
 *
 * No `server-only`, no revalidate: takes a Supabase-like client so the macro
 * accept (SSR client) and the integration harness (service-role) both drive it.
 */

import {
  resolveWeeklySessionsByDiscipline,
  resolveDisciplineHours,
  planPhaseFromTrainingPhaseCode,
  isRunningDistance,
  type EventDistance,
  type Discipline,
  type Modality,
} from "./discipline-volume";

// Same load factors as the foto-fill engine (per-week intensity of the type).
const MICROCYCLE_TYPE_FACTORS: Record<string, number> = {
  AJUSTE: 0.8,
  CARGA: 1.0,
  IMPACTO: 1.1,
  REC: 0.5,
  RECU: 0.4,
};

const DISCIPLINES: Discipline[] = ["natacion", "ciclismo", "carrera"];

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export type SeedPlanVolumeResult =
  | { ok: true; seededMicrocycles: number; rows: number }
  | { ok: false; error: string };

/** Per-discipline weakest-link: the single strictly-lowest discipline, else null. */
async function resolveWeakestDiscipline(
  supabase: SupabaseLike,
  athleteId: string,
): Promise<Discipline | null> {
  const { data: adl } = await supabase
    .from("athlete_discipline_levels")
    .select("discipline_id, level_id")
    .eq("athlete_id", athleteId);
  const rows = (adl ?? []) as Array<{ discipline_id: number; level_id: number }>;
  if (rows.length < 2) return null;

  const { data: levels } = await supabase
    .from("athlete_levels")
    .select("id, n")
    .in("id", rows.map((r) => r.level_id));
  const nById = new Map<number, number>(
    ((levels ?? []) as Array<{ id: number; n: number }>).map((l) => [l.id, l.n]),
  );
  const { data: discs } = await supabase.from("disciplines").select("id, code");
  const codeById = new Map<number, string>(
    ((discs ?? []) as Array<{ id: number; code: string }>).map((d) => [d.id, d.code]),
  );

  const byCode: Record<string, number> = {};
  for (const r of rows) {
    const code = codeById.get(r.discipline_id);
    const n = nById.get(r.level_id);
    if (code && typeof n === "number" && (DISCIPLINES as string[]).includes(code)) {
      byCode[code] = n;
    }
  }
  const entries = Object.entries(byCode);
  if (entries.length < 2) return null;
  const minN = Math.min(...entries.map(([, n]) => n));
  const maxN = Math.max(...entries.map(([, n]) => n));
  const weakest = entries.filter(([, n]) => n === minN);
  if (weakest.length === 1 && minN < maxN) return weakest[0]![0] as Discipline;
  return null;
}

export async function seedPlanVolumeCore(
  supabase: SupabaseLike,
  periodizationId: string,
): Promise<SeedPlanVolumeResult> {
  // 1. Periodization → athlete.
  const { data: perio } = await supabase
    .from("periodizations")
    .select("id, athlete_id")
    .eq("id", periodizationId)
    .maybeSingle();
  if (!perio) return { ok: false, error: "Periodización no encontrada." };
  const athleteId = (perio as { athlete_id: string }).athlete_id;

  // 2. Resolve athlete context: level (weakest-link), event distance, modality, limiter.
  const levelN = await resolveLevelNInline(supabase, athleteId);

  const { data: events } = await supabase
    .from("athlete_goal_events")
    .select("distance, periodization_id")
    .eq("athlete_id", athleteId);
  const evRows = (events ?? []) as Array<{ distance: string | null; periodization_id: string | null }>;
  const linked = evRows.find((e) => e.periodization_id === periodizationId) ?? evRows[0] ?? null;
  const distance = (linked?.distance ?? "custom") as EventDistance;
  const modality: Modality = isRunningDistance(distance) ? "running" : "triathlon";
  const weakest = modality === "triathlon" ? await resolveWeakestDiscipline(supabase, athleteId) : null;

  // Weekly-hours budget: the athlete's own target drives the HOURS dimension
  // (never derived from level; resolveDisciplineHours falls back by tier if null).
  const { data: ath } = await supabase
    .from("athletes")
    .select("weekly_hours_target")
    .eq("id", athleteId)
    .maybeSingle();
  const weeklyHours = (ath as { weekly_hours_target: number | null } | null)?.weekly_hours_target ?? null;

  // 3. Mesocycles (phase) → microcycles.
  const { data: mesos } = await supabase
    .from("mesocycles")
    .select("id, phase_id")
    .eq("periodization_id", periodizationId);
  const mesoRows = (mesos ?? []) as Array<{ id: string; phase_id: number }>;
  if (mesoRows.length === 0) return { ok: false, error: "La periodización no tiene mesociclos." };
  const mesoIds = mesoRows.map((m) => m.id);

  const { data: phases } = await supabase.from("training_phases").select("id, code");
  const phaseCodeById = new Map<number, string>(
    ((phases ?? []) as Array<{ id: number; code: string }>).map((p) => [p.id, p.code]),
  );
  const phaseByMeso = new Map(
    mesoRows.map((m) => [m.id, planPhaseFromTrainingPhaseCode(phaseCodeById.get(m.phase_id))] as const),
  );

  const { data: discs } = await supabase.from("disciplines").select("id, code");
  const discIdByCode = new Map<string, number>(
    ((discs ?? []) as Array<{ id: number; code: string }>).map((d) => [d.code, d.id]),
  );

  const { data: micros } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id, microcycle_type")
    .in("mesocycle_id", mesoIds);
  const microRows = (micros ?? []) as Array<{ id: string; mesocycle_id: string; microcycle_type: string | null }>;
  if (microRows.length === 0) return { ok: false, error: "La periodización no tiene microciclos." };
  const microIds = microRows.map((m) => m.id);

  // 4. Fill-empty (per column): remember existing rows' sessions + duration so we
  // fill only NULL columns and never clobber coach edits (also backfills duration
  // on rows that were seeded with sessions only, before the hours dimension).
  const { data: existing } = await supabase
    .from("microcycle_plan_volume")
    .select("microcycle_id, discipline_id, planned_sessions_count, planned_duration_s")
    .in("microcycle_id", microIds);
  const existingByKey = new Map<string, { sessions: number | null; duration: number | null }>();
  for (const r of (existing ?? []) as Array<{
    microcycle_id: string;
    discipline_id: number;
    planned_sessions_count: number | null;
    planned_duration_s: number | null;
  }>) {
    existingByKey.set(`${r.microcycle_id}|${r.discipline_id}`, {
      sessions: r.planned_sessions_count,
      duration: r.planned_duration_s,
    });
  }

  // 5. Resolve per microcycle (phase × type factor) → rows.
  //    FREQUENCY: planned_sessions_count (sessions resolver).
  //    HOURS:     planned_duration_s = weekly_hours × %time[disc][phase] × factor.
  const now = new Date().toISOString();
  const rows: Array<{
    microcycle_id: string;
    discipline_id: number;
    planned_sessions_count: number | null;
    planned_duration_s: number | null;
    updated_at: string;
  }> = [];
  const seeded = new Set<string>();
  for (const mc of microRows) {
    const phase = phaseByMeso.get(mc.mesocycle_id) ?? "base";
    const factor =
      mc.microcycle_type != null ? (MICROCYCLE_TYPE_FACTORS[mc.microcycle_type] ?? 1.0) : 1.0;
    const sessions = resolveWeeklySessionsByDiscipline({
      modality,
      distance,
      phase,
      level_n: levelN,
      weakest_discipline: weakest,
    });
    const hours = resolveDisciplineHours({
      modality,
      distance,
      phase,
      weekly_hours: weeklyHours,
      level_n: levelN,
      micro_type_factor: factor,
    });

    for (const disc of DISCIPLINES) {
      const discId = discIdByCode.get(disc);
      if (discId == null) continue;
      const scaledSessions = Math.max(0, Math.round(sessions[disc] * factor));
      const durationS = Math.max(0, Math.round(hours[disc] * 3600));
      if (scaledSessions <= 0 && durationS <= 0) continue;

      const ex = existingByKey.get(`${mc.id}|${discId}`);
      if (ex) {
        // Row exists: fill only NULL columns (carry coach values forward).
        const needSessions = ex.sessions == null && scaledSessions > 0;
        const needDuration = ex.duration == null && durationS > 0;
        if (!needSessions && !needDuration) continue;
        rows.push({
          microcycle_id: mc.id,
          discipline_id: discId,
          planned_sessions_count: ex.sessions ?? (scaledSessions > 0 ? scaledSessions : null),
          planned_duration_s: ex.duration ?? (durationS > 0 ? durationS : null),
          updated_at: now,
        });
      } else {
        rows.push({
          microcycle_id: mc.id,
          discipline_id: discId,
          planned_sessions_count: scaledSessions > 0 ? scaledSessions : null,
          planned_duration_s: durationS > 0 ? durationS : null,
          updated_at: now,
        });
      }
      seeded.add(mc.id);
    }
  }

  if (rows.length > 0) {
    const { error } = await supabase
      .from("microcycle_plan_volume")
      .upsert(rows, { onConflict: "microcycle_id,discipline_id" });
    if (error) return { ok: false, error: error.message };
  }

  return { ok: true, seededMicrocycles: seeded.size, rows: rows.length };
}

/** Inline weakest-link level resolver (avoids importing the server-only wrapper). */
async function resolveLevelNInline(supabase: SupabaseLike, athleteId: string): Promise<number> {
  const { data: adl } = await supabase
    .from("athlete_discipline_levels")
    .select("level_id")
    .eq("athlete_id", athleteId);
  const rows = (adl ?? []) as Array<{ level_id: number }>;
  if (rows.length === 0) return 5;
  const { data: levels } = await supabase
    .from("athlete_levels")
    .select("id, n")
    .in("id", rows.map((r) => r.level_id));
  const ns = ((levels ?? []) as Array<{ id: number; n: number }>)
    .map((l) => l.n)
    .filter((n) => typeof n === "number" && Number.isFinite(n));
  return ns.length > 0 ? Math.min(...ns) : 5;
}
