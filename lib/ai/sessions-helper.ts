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
  /**
   * Nivel del atleta (1-10). Solo filtra las preparaciones de NATACIÓN, que es
   * donde el calentamiento tiene contenido técnico de carga y un N2 no puede
   * ejecutar con sentido lo que un N8 necesita. En bici y carrera se ignora a
   * propósito: su preparación es un ritual invariante.
   */
  levelN?: number | null;
  /** Nombre opcional para la sesión. Si no llega, se autogenera. */
  sessionName?: string | null;
}

/* -------------------------------------------------------------------------- */
/* Fallback texts (kind='free') por disciplina                                 */
/* -------------------------------------------------------------------------- */

/**
 * Respaldos para cuando el catálogo no tiene ninguna pieza de ese rol.
 *
 * Son los literales DOMINANTES del entrenador en 2025-26, no textos
 * inventados: los de antes contaban los progresivos en metros (`4×80m`) y él
 * los cuenta en segundos. Un respaldo que habla otro idioma es peor que no
 * tenerlo, porque nadie lo revisa.
 */
const FALLBACK_WARMUP: Record<CreateSessionInput["disciplineCode"], string> = {
  natacion: '4x100/15" Z1',
  ciclismo: "20' Z1",
  carrera: "20'Z1",
};

const FALLBACK_COOLDOWN: Record<CreateSessionInput["disciplineCode"], string> = {
  natacion: "200Z1",
  ciclismo: "5' Z1",
  carrera: "5' suaves",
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

/** Banda de tamaño que le toca a la PREPARACIÓN de una sesión de N segundos. */
function sizeBandForSession(targetSeconds: number): "corto" | "medio" | "largo" {
  if (targetSeconds <= 45 * 60) return "corto";
  if (targetSeconds <= 75 * 60) return "medio";
  return "largo";
}

/**
 * Elige una pieza del catálogo del entrenador para un rol concreto.
 *
 * Se selecciona por `piece_kind`, NO por `segment_kind`: preparación y
 * activación comparten segmento `warmup` (es el único valor que admite el
 * check), así que filtrar por ahí las mezclaba y devolvía una activación donde
 * tocaba una preparación.
 *
 * Cada rol tiene su criterio, y son distintos porque los datos lo son
 * (167 pares zona↔calentamiento del histórico, `historico-tpnalisis-zona-
 * calentamiento\`):
 *
 *  - `preparation` — por BANDA DE TAMAÑO. Es el único eje que los datos
 *    sostienen: escala con la duración de la sesión, no con la zona ni con el
 *    nivel (escalar por nivel además del tamaño es contar dos veces la misma
 *    variable, y produce al principiante con más calentamiento que serie).
 *  - `activation` — por FRECUENCIA HISTÓRICA. No tiene eje: la misma
 *    activación precede a Z5 y a Z8 sin variar. Lo que la cambia es la
 *    plantilla vigente 3-4 semanas, que todavía no modelamos; mientras tanto,
 *    la que más escribe es el default honesto.
 *  - `cooldown` — por duración, y a igualdad, por frecuencia.
 *
 * Devuelve `null` si no hay ninguna pieza de ese rol para esa disciplina.
 */
async function pickTemplateForSegment(
  disciplineId: number,
  pieceKind: "preparation" | "activation" | "cooldown",
  targetSeconds: number,
  levelN?: number | null,
): Promise<TemplatePick | null> {
  const supabase = await createClient();

  // 1) Piezas del catálogo (owner null) de esa disciplina y ese rol.
  const { data: tplSessions } = await supabase
    .from("workout_sessions")
    .select("id, total_duration_estimate_s, size_band, historical_uses, level_min, level_max")
    .eq("kind", "template")
    .is("owner_user_id", null)
    .eq("discipline_id", disciplineId)
    .eq("piece_kind", pieceKind);

  const sessions = tplSessions ?? [];
  if (sessions.length === 0) return null;

  // Nivel: una pieza sin rango sirve a cualquiera (bici, carrera y todas las
  // activaciones). Si el filtro deja el conjunto vacío no se descarta todo —
  // mejor una pieza suya de otro grupo que un respaldo genérico.
  const porNivel =
    levelN == null
      ? sessions
      : sessions.filter(
          (s) =>
            s.level_min == null ||
            s.level_max == null ||
            (levelN >= s.level_min && levelN <= s.level_max),
        );
  const base = porNivel.length > 0 ? porNivel : sessions;

  // La preparación se filtra además por banda de tamaño; misma regla de no
  // vaciar el conjunto.
  const banda = sizeBandForSession(targetSeconds);
  const candidatas =
    pieceKind === "preparation"
      ? (base.filter((s) => s.size_band === banda).length > 0
          ? base.filter((s) => s.size_band === banda)
          : base)
      : base;

  // 2) Segmentos de esas piezas.
  const sessionIds = candidatas.map((s) => s.id);
  const { data: segs } = await supabase
    .from("session_segments")
    .select("session_id, segment_kind, custom_description, duration_seconds, volume_meters")
    .in("session_id", sessionIds);

  const segments = segs ?? [];
  if (segments.length === 0) return null;

  // Join: map session_id -> total estimate
  const totalById = new Map<string, number | null>();
  const usosById = new Map<string, number>();
  for (const s of candidatas) {
    totalById.set(s.id, s.total_duration_estimate_s);
    usosById.set(s.id, s.historical_uses ?? 0);
  }

  // Ordenar por |total - target|, fallback a duration_seconds del segmento.
  type Scored = {
    pick: TemplatePick;
    score: number;
  };
  const scored: Scored[] = segments.map((seg) => {
    const total = totalById.get(seg.session_id);
    const reference = total ?? seg.duration_seconds ?? 0;
    // En la activación la duración no discrimina (la mayoría no la tiene
    // escrita: el entrenador no prescribe el descanso entre progresivos), así
    // que manda la frecuencia — negada para que ordene igual, de menor a mayor.
    const score =
      pieceKind === "activation"
        ? -(usosById.get(seg.session_id) ?? 0)
        : Math.abs(reference - targetSeconds);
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
  const { userId, disciplineCode, mainWorkoutId, durationTargetMinutes, levelN, sessionName } =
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
  // Tres piezas, no dos: el calentamiento del entrenador son DOS actos con
  // criterios distintos — preparación (soltar, escala con el tamaño) y
  // activación (los toques que preparan el trabajo). Su histórico las escribe
  // separadas y por eso el catálogo las guarda separadas.
  const [preparationPick, activationPick, cooldownPick] = await Promise.all([
    pickTemplateForSegment(disciplineId, "preparation", targetSecondsForTemplate, levelN),
    pickTemplateForSegment(disciplineId, "activation", targetSecondsForTemplate, levelN),
    pickTemplateForSegment(disciplineId, "cooldown", targetSecondsForTemplate, levelN),
  ]);

  // 1) Insertar la sesión
  const fallbackName =
    sessionName ??
    `Sesión ${disciplineCode} · ${new Date().toISOString().slice(0, 10)}`;

  const totalEstimate =
    (preparationPick?.segment.duration_seconds ?? 0) +
    (activationPick?.segment.duration_seconds ?? 0) +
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

  // Preparación — soltar. `segment_kind` va como "warmup" porque es el único
  // valor que admite el check; el rol fino vive en la pieza (`piece_kind`).
  if (preparationPick) {
    segmentsToInsert.push({
      session_id: sessionId,
      position: 1,
      segment_kind: "warmup",
      workout_id: null,
      custom_description: preparationPick.segment.custom_description,
      duration_seconds: preparationPick.segment.duration_seconds,
      volume_meters: preparationPick.segment.volume_meters,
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

  // Activación — los toques que preparan el trabajo. Puede no existir: en
  // Z1-Z2 no se pone, y en bici el 73% de sus sesiones no la lleva escrita.
  if (activationPick) {
    segmentsToInsert.push({
      session_id: sessionId,
      position: 2,
      segment_kind: "warmup",
      workout_id: null,
      custom_description: activationPick.segment.custom_description,
      duration_seconds: activationPick.segment.duration_seconds,
      volume_meters: activationPick.segment.volume_meters,
    });
  }

  // Main
  segmentsToInsert.push({
    session_id: sessionId,
    position: activationPick ? 3 : 2,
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
      position: activationPick ? 4 : 3,
      segment_kind: "cooldown",
      workout_id: null,
      custom_description: cooldownPick.segment.custom_description,
      duration_seconds: cooldownPick.segment.duration_seconds,
      volume_meters: cooldownPick.segment.volume_meters,
    });
  } else {
    segmentsToInsert.push({
      session_id: sessionId,
      position: activationPick ? 4 : 3,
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
