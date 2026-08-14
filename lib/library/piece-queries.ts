import "server-only";

import { createClient } from "@/lib/supabase/server";

import {
  readPieceProvenance,
  type PieceProvenance,
} from "@/lib/library/piece-provenance";
import { isSwimRole, type SwimRole } from "@/lib/library/piece-series-order";

/**
 * LA PIEZA CON SUS N SERIES — lectura de la ficha `/library/piezas/[sessionId]`.
 *
 * POR QUÉ UNA SOLA RUTA PARA LAS CUATRO PESTAÑAS: Calentamientos, Vueltas a la
 * calma, Sesiones y Transiciones pintan tarjetas de la MISMA tabla
 * (`workout_sessions`), con el mismo hijo (`session_segments` ordenado por
 * `position`). Lo que cambia entre pestañas es cómo se FILTRA la lista, no qué
 * es cada fila. Por eso no hay cuatro rutas de detalle: hay una, y la etiqueta
 * de arriba sale de `piece_kind`.
 *
 * NO se toca `lib/library/queries.ts` (fichero grande, en curso por otro
 * trabajo) — este módulo es aditivo y solo lo consume la ficha nueva.
 *
 * QUÉ NO ENTRA AQUÍ: `workout_blocks`. Un bloque principal ya tiene su ficha
 * (`/library/blocks/[blockId]`, otra tabla, id numérico) y su propio banco de
 * trabajo. Esta ruta es para las piezas que viven en `workout_sessions`.
 */

/** Valores del CHECK `workout_sessions_piece_kind_check`. */
export type PieceKindCode =
  | "warmup"
  | "preparation"
  | "activation"
  | "main_block"
  | "cooldown"
  | "transition"
  | "full_session";

/** Valores del CHECK `session_segments_segment_kind_check`. */
export type SegmentKindCode =
  | "warmup"
  | "main"
  | "cooldown"
  | "transition"
  | "free";

export const PIECE_KIND_LABELS: Record<PieceKindCode, string> = {
  warmup: "Calentamiento",
  preparation: "Preparación",
  activation: "Activación",
  main_block: "Bloque principal",
  cooldown: "Vuelta a la calma",
  transition: "Transición",
  full_session: "Sesión completa",
};

export const SEGMENT_KIND_LABELS: Record<SegmentKindCode, string> = {
  warmup: "Calentamiento",
  main: "Principal",
  cooldown: "Vuelta a la calma",
  transition: "Transición",
  free: "Libre",
};

export function asPieceKind(v: string | null | undefined): PieceKindCode | null {
  return v != null && v in PIECE_KIND_LABELS ? (v as PieceKindCode) : null;
}

export function asSegmentKind(
  v: string | null | undefined,
): SegmentKindCode | null {
  return v != null && v in SEGMENT_KIND_LABELS ? (v as SegmentKindCode) : null;
}

export interface PieceSeries {
  /** `session_segments.id` (uuid). */
  id: string;
  position: number;
  segmentKind: SegmentKindCode;
  /** Notación de la serie. `null` solo cuando la serie referencia un `workout`. */
  text: string | null;
  durationSeconds: number | null;
  volumeMeters: number | null;
  notes: string | null;
  swimRole: SwimRole | null;
  /**
   * Cuando la serie NO es texto libre sino una referencia a un entreno del
   * catálogo (`session_segments.workout_id`). Su notación es del entreno, no de
   * la serie: se enseña, pero no se reescribe desde aquí.
   */
  workout: { id: number; description: string | null } | null;
}

export interface PieceDetail {
  id: string;
  name: string;
  /** `session` | `template`. */
  kind: string;
  pieceKind: PieceKindCode | null;
  notes: string | null;
  disciplineCode: string | null;
  disciplineName: string | null;
  totalDurationEstimateS: number | null;
  historicalUses: number | null;
  sizeBand: string | null;
  levelMin: number | null;
  levelMax: number | null;
  /** `true` cuando `owner_user_id IS NULL`: seed del sistema, RLS impide escribir. */
  isCanonical: boolean;
  /** `true` solo si el usuario actual es el dueño (RLS deja UPDATE/DELETE). */
  isEditable: boolean;
  provenance: PieceProvenance;
  series: PieceSeries[];
  /** Suma de `volume_meters` de las series que lo declaran. `null` si ninguna. */
  totalVolumeMeters: number | null;
  /** Suma de `duration_seconds` de las series que lo declaran. `null` si ninguna. */
  totalDurationSeconds: number | null;
  /** Bloques del catálogo que usan esta pieza como calentamiento/vuelta por defecto. */
  usedByBlocks: Array<{ id: number; role: "warmup" | "cooldown" }>;
}

type Embed<T> = T | T[] | null;
function pick<T>(e: Embed<T> | undefined): T | null {
  if (e === null || e === undefined) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

/**
 * Carga una pieza con TODAS sus series, en orden. Devuelve `null` cuando no
 * existe o RLS no la deja ver (la page llama a `notFound()`).
 *
 * `currentUserId` decide `isEditable`: la escritura de `session_segments` está
 * gobernada por `fn_session_owned_by_user(session_id)`, así que una pieza
 * canónica (owner NULL) es de SOLO LECTURA por política de base de datos, no
 * por decisión de la interfaz. Las 51 piezas de varias series de hoy son todas
 * canónicas — de ahí el botón de duplicar.
 */
export async function fetchPieceDetail(
  sessionId: string,
  currentUserId: string,
): Promise<PieceDetail | null> {
  const supabase = await createClient();

  const { data: session, error } = await supabase
    .from("workout_sessions")
    .select(
      [
        "id",
        "name",
        "kind",
        "piece_kind",
        "notes",
        "owner_user_id",
        "total_duration_estimate_s",
        "historical_uses",
        "size_band",
        "level_min",
        "level_max",
        "disciplines(code, name)",
      ].join(", "),
    )
    .eq("id", sessionId)
    .maybeSingle();

  if (error) {
    console.error("[fetchPieceDetail] session:", error);
    return null;
  }
  if (!session) return null;

  const s = session as unknown as {
    id: string;
    name: string;
    kind: string;
    piece_kind: string | null;
    notes: string | null;
    owner_user_id: string | null;
    total_duration_estimate_s: number | null;
    historical_uses: number | null;
    size_band: string | null;
    level_min: number | null;
    level_max: number | null;
    disciplines: Embed<{ code: string; name: string }>;
  };

  const [segsRes, warmupUseRes, cooldownUseRes] = await Promise.all([
    supabase
      .from("session_segments")
      .select(
        "id, position, segment_kind, custom_description, duration_seconds, volume_meters, notes, swim_role, workout_id, workouts(id, description)",
      )
      .eq("session_id", sessionId)
      .order("position", { ascending: true }),
    // Dónde se usa: sin esto, borrar o reordenar series sería a ciegas.
    supabase
      .from("workout_blocks")
      .select("id")
      .eq("default_warmup_session_id", sessionId),
    supabase
      .from("workout_blocks")
      .select("id")
      .eq("default_cooldown_session_id", sessionId),
  ]);

  if (segsRes.error) {
    console.error("[fetchPieceDetail] segments:", segsRes.error);
    return null;
  }

  type SegRow = {
    id: string;
    position: number;
    segment_kind: string;
    custom_description: string | null;
    duration_seconds: number | null;
    volume_meters: number | null;
    notes: string | null;
    swim_role: string | null;
    workout_id: number | null;
    workouts: Embed<{ id: number; description: string | null }>;
  };

  const series: PieceSeries[] = ((segsRes.data ?? []) as unknown as SegRow[])
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((row) => {
      const w = pick(row.workouts);
      return {
        id: row.id,
        position: row.position,
        segmentKind: asSegmentKind(row.segment_kind) ?? "free",
        text: row.custom_description,
        durationSeconds: row.duration_seconds,
        volumeMeters: row.volume_meters,
        notes: row.notes,
        swimRole: isSwimRole(row.swim_role) ? row.swim_role : null,
        workout: w ? { id: w.id, description: w.description } : null,
      };
    });

  const volumes = series
    .map((x) => x.volumeMeters)
    .filter((v): v is number => v != null);
  const durations = series
    .map((x) => x.durationSeconds)
    .filter((v): v is number => v != null);

  const disc = pick(s.disciplines);
  const isCanonical = s.owner_user_id === null;

  const usedByBlocks: PieceDetail["usedByBlocks"] = [
    ...((warmupUseRes.data ?? []) as Array<{ id: number }>).map((b) => ({
      id: b.id,
      role: "warmup" as const,
    })),
    ...((cooldownUseRes.data ?? []) as Array<{ id: number }>).map((b) => ({
      id: b.id,
      role: "cooldown" as const,
    })),
  ];

  return {
    id: s.id,
    name: s.name,
    kind: s.kind,
    pieceKind: asPieceKind(s.piece_kind),
    notes: s.notes,
    disciplineCode: disc?.code ?? null,
    disciplineName: disc?.name ?? null,
    totalDurationEstimateS: s.total_duration_estimate_s,
    historicalUses: s.historical_uses,
    sizeBand: s.size_band,
    levelMin: s.level_min,
    levelMax: s.level_max,
    isCanonical,
    isEditable: s.owner_user_id === currentUserId,
    provenance: readPieceProvenance(s.notes, s.historical_uses),
    series,
    totalVolumeMeters:
      volumes.length > 0 ? volumes.reduce((a, b) => a + b, 0) : null,
    totalDurationSeconds:
      durations.length > 0 ? durations.reduce((a, b) => a + b, 0) : null,
    usedByBlocks,
  };
}

/**
 * Nombre de la pieza para la migaja de pan del layout — SELECT mínimo, mismo
 * patrón que `fetchBlockDisplayName` para `/library/blocks/[blockId]`.
 */
export async function fetchPieceName(sessionId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workout_sessions")
    .select("name")
    .eq("id", sessionId)
    .maybeSingle();
  if (error || !data) return null;
  return data.name;
}
