/**
 * Pure helpers for classifying library pieces (warmup / main_block / cooldown)
 * and for inferring auto-tags from their structure + kind.
 *
 * This module has no side effects and no server imports — it is safe to import
 * from both server and client contexts as well as Vitest unit tests.
 */

export type PieceKind =
  | "warmup"
  | "main_block"
  | "cooldown"
  | "transition"
  | "full_session";

export interface IntervalBlock {
  /** e.g. 4 */
  reps: number;
  /** duration in seconds (or null when only volume is specified) */
  duration_s: number | null;
  /** volume in meters (or null when only duration is specified) */
  volume_m: number | null;
  /** e.g. "Z4", "Z5" */
  zone: string;
}

export interface WorkoutStructure {
  /** Ordered interval blocks. May be empty for free-text sessions. */
  blocks: IntervalBlock[];
  /** Free-text description (always optional). */
  description?: string;
}

/** All valid tag codes used across the system. */
export type TagCode =
  | "aerobico_bajo"
  | "alta_intensidad"
  | "mantenimiento"
  | "neuromuscular"
  | "recuperacion"
  | "tempo"
  | "umbral"
  | "vo2max"
  | "continuo"
  | "escalera"
  | "intervalos_series"
  | "long"
  | "piramidal"
  | "progresivo"
  | "capacidad_lactato"
  | "fuerza_resistencia"
  | "resistencia_especifica"
  | "velocidad_maxima"
  | "aguas_abiertas"
  | "brick"
  | "cuesta"
  | "drill_tecnica"
  | "llano"
  | "piscina"
  | "pista"
  | "rodillo";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function highestZone(blocks: IntervalBlock[]): number {
  let max = 0;
  for (const b of blocks) {
    const m = b.zone.match(/^Z(\d+)$/u);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

function totalReps(blocks: IntervalBlock[]): number {
  return blocks.reduce((sum, b) => sum + b.reps, 0);
}

function hasProgressiveZones(blocks: IntervalBlock[]): boolean {
  if (blocks.length < 2) return false;
  const nums = blocks
    .map((b) => {
      const m = b.zone.match(/^Z(\d+)$/u);
      return m ? Number(m[1]) : null;
    })
    .filter((n): n is number => n !== null);
  if (nums.length < 2) return false;
  for (let i = 1; i < nums.length; i++) {
    if (nums[i] <= nums[i - 1]) return false;
  }
  return true;
}

function hasPyramidalZones(blocks: IntervalBlock[]): boolean {
  if (blocks.length < 3) return false;
  const nums = blocks
    .map((b) => {
      const m = b.zone.match(/^Z(\d+)$/u);
      return m ? Number(m[1]) : null;
    })
    .filter((n): n is number => n !== null);
  if (nums.length < 3) return false;
  const peak = Math.floor(nums.length / 2);
  for (let i = 1; i <= peak; i++) {
    if (nums[i] < nums[i - 1]) return false;
  }
  for (let i = peak + 1; i < nums.length; i++) {
    if (nums[i] > nums[i - 1]) return false;
  }
  return true;
}

/* -------------------------------------------------------------------------- */
/* inferPieceTags                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Given a piece kind and its workout structure, returns a deduplicated array of
 * tag codes that should be auto-applied to the piece.
 *
 * Rules are intentionally conservative — only high-confidence tags are emitted.
 * The coach can always add more tags manually.
 */
export function inferPieceTags(
  structure: WorkoutStructure,
  kind: PieceKind,
): TagCode[] {
  const tags = new Set<TagCode>();
  const blocks = structure.blocks ?? [];
  const maxZone = highestZone(blocks);
  const desc = (structure.description ?? "").toLowerCase();

  /* ---------------------------------------------------------------------- */
  /* Kind-specific base tags                                                  */
  /* ---------------------------------------------------------------------- */
  if (kind === "warmup" || kind === "cooldown") {
    tags.add("aerobico_bajo");

    // Drill detection: block with "drill" in description OR kind is warmup with drill hint.
    const hasDrills =
      desc.includes("drill") ||
      desc.includes("técnica") ||
      desc.includes("tecnica") ||
      desc.includes("estilo") ||
      desc.includes("ejercicio");
    if (hasDrills) {
      tags.add("drill_tecnica");
    }

    // Progressive warmup (Z1→Z2 or rising zone blocks).
    if (hasProgressiveZones(blocks)) {
      tags.add("progresivo");
    }

    // Cooldown → always recovery.
    if (kind === "cooldown") {
      tags.add("recuperacion");
    }
  }

  if (kind === "transition") {
    tags.add("aerobico_bajo");
  }

  if (kind === "main_block") {
    /* ------------------------------------------------------------------ */
    /* Physiological tags based on zone                                    */
    /* ------------------------------------------------------------------ */
    if (maxZone <= 2) {
      tags.add("aerobico_bajo");
    } else if (maxZone === 3) {
      tags.add("tempo");
    } else if (maxZone === 4) {
      tags.add("umbral");
    } else if (maxZone === 5) {
      tags.add("vo2max");
    } else if (maxZone >= 6) {
      tags.add("alta_intensidad");
    }

    /* ------------------------------------------------------------------ */
    /* Structure tags                                                       */
    /* ------------------------------------------------------------------ */
    if (blocks.length === 1 && blocks[0].reps === 1) {
      // Single continuous effort.
      tags.add("continuo");
    } else if (blocks.length >= 2) {
      if (hasPyramidalZones(blocks)) {
        tags.add("piramidal");
      } else if (hasProgressiveZones(blocks)) {
        tags.add("progresivo");
      }
    }

    // Series / intervals when multiple reps or multiple blocks.
    const reps = totalReps(blocks);
    if (reps > 1) {
      tags.add("intervalos_series");
    }

    // Long sessions: >60 min total or >3000m total.
    const totalDurS = blocks.reduce(
      (sum, b) => sum + (b.duration_s ?? 0) * b.reps,
      0,
    );
    const totalVolM = blocks.reduce(
      (sum, b) => sum + (b.volume_m ?? 0) * b.reps,
      0,
    );
    if (totalDurS > 3600 || totalVolM > 3000) {
      tags.add("long");
    }

    /* ------------------------------------------------------------------ */
    /* Text hints in description                                            */
    /* ------------------------------------------------------------------ */
    if (desc.includes("fuerza") || desc.includes("force")) {
      tags.add("fuerza_resistencia");
    }
    if (desc.includes("sprint") || desc.includes("velocidad máxima") || desc.includes("velocidad maxima")) {
      tags.add("velocidad_maxima");
    }
    if (desc.includes("drill") || desc.includes("técnica") || desc.includes("tecnica")) {
      tags.add("drill_tecnica");
    }
    if (desc.includes("rodillo")) {
      tags.add("rodillo");
    }
    if (desc.includes("piscina")) {
      tags.add("piscina");
    }
    if (desc.includes("cuesta") || desc.includes("subida")) {
      tags.add("cuesta");
    }
  }

  if (kind === "full_session") {
    /* Legacy full sessions get minimal tags based on zone and structure */
    if (maxZone <= 2) {
      tags.add("aerobico_bajo");
    } else if (maxZone === 4) {
      tags.add("umbral");
    } else if (maxZone >= 5) {
      tags.add("alta_intensidad");
    }

    const reps = totalReps(blocks);
    if (reps > 1) {
      tags.add("intervalos_series");
    }
  }

  return Array.from(tags);
}
