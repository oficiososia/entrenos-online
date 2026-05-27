import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { SegmentKind } from "@/lib/sessions/types";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export interface SegmentSummary {
  position: number;
  kind: SegmentKind;
  description: string;
  duration_seconds: number | null;
  duration_minutes: number | null;
  workout_id: number | null;
}

export interface CreateSessionResult {
  session_id: string;
  total_duration_seconds: number;
  segments: SegmentSummary[];
}

export interface CreateSessionInput {
  userId: string;
  disciplineCode: "natacion" | "ciclismo" | "carrera";
  mainWorkoutId: number;
  durationTargetMinutes?: number | null;
  /** Nombre opcional para la sesión. Si no llega, se autogenera. */
  sessionName?: string | null;
}

/* -------------------------------------------------------------------------- */
/* Fallback texts (kind='free') por disciplina                                 */
/* -------------------------------------------------------------------------- */

const FALLBACK_WARMUP: Record<CreateSessionInput["disciplineCode"], string> = {
  natacion: "200m suave + 4×50m progresivos",
  ciclismo: "10' Z1 progresivo",
  carrera: "8' Z1 + movilidad + 4×80m progresivos",
};

const FALLBACK_COOLDOWN: Record<CreateSessionInput["disciplineCode"], string> = {
  natacion: "200m suave (50 espalda / 50 crol alternos)",
  ciclismo: "5-8' Z1 espinning suave",
  carrera: "5' caminar + movilidad articular",
};

/* -------------------------------------------------------------------------- */
/* Bucket de duración para preferir plantillas                                 */
/* -------------------------------------------------------------------------- */

type DurationBucket = "corto" | "medio" | "largo";

function bucketFor(durationMinutes: number | null | undefined): DurationBucket {
  if (durationMinutes == null) return "medio";
  if (durationMinutes <= 45) return "corto";
  if (durationMinutes <= 75) return "medio";
  return "largo";
}

/** Centro aproximado en segundos para cada bucket. Usado como referencia abs(). */
function bucketCenterSeconds(b: DurationBucket): number {
  switch (b) {
    case "corto":
      return 30 * 60;
    case "medio":
      return 60 * 60;
    case "largo":
      return 90 * 60;
  }
}

/* -------------------------------------------------------------------------- */
/* Helpers internos                                                            */
/* -------------------------------------------------------------------------- */

async function disciplineIdFromCode(code: string): Promise<number | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", code)
    .maybeSingle();
  return data?.id ?? null;
}

interface TemplatePick {
  session_id: string;
  segment: {
    custom_description: string | null;
    duration_seconds: number | null;
    volume_meters: number | null;
  };
}

/**
 * Busca la plantilla del sistema más cercana al `targetSeconds` para una
 * disciplina y tipo de segmento. Devuelve `null` si no hay plantillas.
 */
async function pickTemplateForSegment(
  disciplineId: number,
  kind: "warmup" | "cooldown",
  targetSeconds: number,
): Promise<TemplatePick | null> {
  const supabase = await createClient();

  // 1) Sesiones plantilla (owner null) de esa disciplina.
  const { data: tplSessions } = await supabase
    .from("workout_sessions")
    .select("id, total_duration_estimate_s")
    .eq("kind", "template")
    .is("owner_user_id", null)
    .eq("discipline_id", disciplineId);

  const sessions = tplSessions ?? [];
  if (sessions.length === 0) return null;

  // 2) Segmentos de esas sesiones, del kind solicitado.
  const sessionIds = sessions.map((s) => s.id);
  const { data: segs } = await supabase
    .from("session_segments")
    .select("session_id, segment_kind, custom_description, duration_seconds, volume_meters")
    .in("session_id", sessionIds)
    .eq("segment_kind", kind);

  const segments = segs ?? [];
  if (segments.length === 0) return null;

  // Join: map session_id -> total estimate
  const totalById = new Map<string, number | null>();
  for (const s of sessions) totalById.set(s.id, s.total_duration_estimate_s);

  // Ordenar por |total - target|, fallback a duration_seconds del segmento.
  type Scored = {
    pick: TemplatePick;
    score: number;
  };
  const scored: Scored[] = segments.map((seg) => {
    const total = totalById.get(seg.session_id);
    const reference = total ?? seg.duration_seconds ?? 0;
    const score = Math.abs(reference - targetSeconds);
    return {
      pick: {
        session_id: seg.session_id,
        segment: {
          custom_description: seg.custom_description,
          duration_seconds: seg.duration_seconds,
          volume_meters: seg.volume_meters,
        },
      },
      score,
    };
  });
  scored.sort((a, b) => a.score - b.score);
  return scored[0]?.pick ?? null;
}

/* -------------------------------------------------------------------------- */
/* Main workout context (para insertar el segmento `main`)                     */
/* -------------------------------------------------------------------------- */

interface MainWorkoutCtx {
  workout_id: number;
  description: string;
  duration_seconds: number | null;
  volume_meters: number | null;
}

async function fetchMainWorkoutCtx(workoutId: number): Promise<MainWorkoutCtx | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("workouts")
    .select(
      `id, description,
       workout_blocks (
         target_duration_seconds, target_volume_meters
       )`,
    )
    .eq("id", workoutId)
    .maybeSingle();
  if (!data) return null;
  const block = data.workout_blocks as unknown as {
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
  } | null;
  return {
    workout_id: data.id,
    description: data.description,
    duration_seconds: block?.target_duration_seconds ?? null,
    volume_meters: block?.target_volume_meters ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Crea una `workout_sessions` (kind='session') para el coach actual con tres
 * segmentos: warmup (plantilla o fallback) → main (workout_id) → cooldown
 * (plantilla o fallback). La heurística de selección de plantilla usa el
 * bucket de duración del main + cercanía abs() al centro del bucket.
 *
 * Si no hay plantillas para la disciplina/tipo, inserta un segmento `kind='free'`
 * con un texto autogenerado.
 *
 * El nombre por defecto se compone como "Sesión <disciplina> <hh:mm>".
 */
export async function createSessionFromMain(
  input: CreateSessionInput,
): Promise<CreateSessionResult> {
  const { userId, disciplineCode, mainWorkoutId, durationTargetMinutes, sessionName } =
    input;

  const supabase = await createClient();

  const disciplineId = await disciplineIdFromCode(disciplineCode);
  if (!disciplineId) {
    throw new Error(`Disciplina desconocida: ${disciplineCode}`);
  }

  const main = await fetchMainWorkoutCtx(mainWorkoutId);
  if (!main) {
    throw new Error(`Workout main no encontrado: id=${mainWorkoutId}`);
  }

  const mainMinutes =
    main.duration_seconds != null ? Math.round(main.duration_seconds / 60) : null;
  const targetMinutes = durationTargetMinutes ?? mainMinutes ?? 60;
  const bucket = bucketFor(targetMinutes);
  const targetSecondsForTemplate = bucketCenterSeconds(bucket);

  // Selección de plantillas warmup + cooldown en paralelo.
  const [warmupPick, cooldownPick] = await Promise.all([
    pickTemplateForSegment(disciplineId, "warmup", targetSecondsForTemplate),
    pickTemplateForSegment(disciplineId, "cooldown", targetSecondsForTemplate),
  ]);

  // 1) Insertar la sesión
  const fallbackName =
    sessionName ??
    `Sesión ${disciplineCode} · ${new Date().toISOString().slice(0, 10)}`;

  const totalEstimate =
    (warmupPick?.segment.duration_seconds ?? 0) +
    (main.duration_seconds ?? 0) +
    (cooldownPick?.segment.duration_seconds ?? 0);

  const { data: inserted, error: insertSessErr } = await supabase
    .from("workout_sessions")
    .insert({
      name: fallbackName,
      discipline_id: disciplineId,
      owner_user_id: userId,
      kind: "session",
      total_duration_estimate_s: totalEstimate > 0 ? totalEstimate : null,
    })
    .select("id")
    .single();

  if (insertSessErr || !inserted) {
    throw new Error(
      `No se pudo crear la sesión: ${insertSessErr?.message ?? "desconocido"}`,
    );
  }
  const sessionId = inserted.id;

  // 2) Construir los segmentos
  const segmentsToInsert: Array<{
    session_id: string;
    position: number;
    segment_kind: SegmentKind;
    workout_id: number | null;
    custom_description: string | null;
    duration_seconds: number | null;
    volume_meters: number | null;
  }> = [];

  // Warmup
  if (warmupPick) {
    segmentsToInsert.push({
      session_id: sessionId,
      position: 1,
      segment_kind: "warmup",
      workout_id: null,
      custom_description: warmupPick.segment.custom_description,
      duration_seconds: warmupPick.segment.duration_seconds,
      volume_meters: warmupPick.segment.volume_meters,
    });
  } else {
    segmentsToInsert.push({
      session_id: sessionId,
      position: 1,
      segment_kind: "free",
      workout_id: null,
      custom_description: FALLBACK_WARMUP[disciplineCode],
      duration_seconds: null,
      volume_meters: null,
    });
  }

  // Main
  segmentsToInsert.push({
    session_id: sessionId,
    position: 2,
    segment_kind: "main",
    workout_id: main.workout_id,
    custom_description: null,
    duration_seconds: main.duration_seconds,
    volume_meters: main.volume_meters,
  });

  // Cooldown
  if (cooldownPick) {
    segmentsToInsert.push({
      session_id: sessionId,
      position: 3,
      segment_kind: "cooldown",
      workout_id: null,
      custom_description: cooldownPick.segment.custom_description,
      duration_seconds: cooldownPick.segment.duration_seconds,
      volume_meters: cooldownPick.segment.volume_meters,
    });
  } else {
    segmentsToInsert.push({
      session_id: sessionId,
      position: 3,
      segment_kind: "free",
      workout_id: null,
      custom_description: FALLBACK_COOLDOWN[disciplineCode],
      duration_seconds: null,
      volume_meters: null,
    });
  }

  const { error: segErr } = await supabase
    .from("session_segments")
    .insert(segmentsToInsert);

  if (segErr) {
    throw new Error(`No se pudieron crear los segmentos: ${segErr.message}`);
  }

  // 3) Devolver resumen
  const totalSeconds = segmentsToInsert.reduce(
    (acc, s) => acc + (s.duration_seconds ?? 0),
    0,
  );

  const segmentsSummary: SegmentSummary[] = segmentsToInsert.map((s) => ({
    position: s.position,
    kind: s.segment_kind,
    description:
      s.custom_description ??
      (s.segment_kind === "main" ? main.description : ""),
    duration_seconds: s.duration_seconds,
    duration_minutes:
      s.duration_seconds != null ? Math.round(s.duration_seconds / 60) : null,
    workout_id: s.workout_id,
  }));

  return {
    session_id: sessionId,
    total_duration_seconds: totalSeconds,
    segments: segmentsSummary,
  };
}
