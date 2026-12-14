/**
 * EL VOCABULARIO DE LOS PAPELES DE UNA PIEZA Y DE UN SEGMENTO: códigos de la BD
 * y sus etiquetas en español. Puro (sin BD), para que también lo usen los
 * componentes de cliente. Lo reexporta `lib/library/piece-queries.ts` (ficha de
 * la pieza) y lo lee la tarjeta de propuesta del copiloto
 * (`components/chat/library-write-proposal-card.tsx`).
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
