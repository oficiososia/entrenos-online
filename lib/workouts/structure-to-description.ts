/**
 * structure-to-description — PURE helper (no server-only).
 *
 * Converts a `proposed_workout_structure` (the new IA blocks format) and
 * `proposed_workout_meta` into a short human-readable Spanish description.
 *
 * This is used:
 *  - In `acceptAsCustom` server action to build `custom_description`.
 *  - In `NewWorkoutSuggestionCard` to preview the structure in text form.
 *
 * Block schema (as produced by generate-week-v2 AI):
 * ```
 * { duration_s, zone_code, discipline_code, repeats?, notes? }
 * ```
 *
 * Meta schema:
 * ```
 * { discipline_code, primary_zone, level_n, objective_code, tags: [], total_duration_s }
 * ```
 */

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export interface ProposedBlock {
  duration_s: number;
  zone_code?: string | null;
  discipline_code?: string | null;
  repeats?: number | null;
  notes?: string | null;
}

export interface ProposedMeta {
  discipline_code?: string | null;
  primary_zone?: string | null;
  level_n?: number | null;
  objective_code?: string | null;
  tags?: string[] | null;
  total_duration_s?: number | null;
  name?: string | null;
}

export interface ProposedWorkoutStructure {
  name?: string | null;
  description?: string | null;
  blocks?: ProposedBlock[] | null;
  total_duration_s?: number | null;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Segundos → duración corta en castellano (`1'30"`).
 *
 * OJO: lo que sale de aquí se PERSISTE en
 * `workout_assignments.custom_description` y se vuelve a leer. No es prosa de
 * pantalla: cambiar su forma cambia datos ya guardados.
 *
 * Uno de los NUEVE «segundos → texto» del repo; el índice de los nueve, y
 * por qué NO se fusionan, está en `lib/format.ts`.
 */
export function formatDurationShort(seconds: number): string {
  if (seconds <= 0) return "0\"";
  const s = Math.round(seconds);
  const min = Math.floor(s / 60);
  const sec = s % 60;
  if (min === 0) return `${sec}"`;
  if (sec === 0) return `${min}'`;
  return `${min}'${sec}"`;
}

/** Returns a short label for the zone code. */
function zoneLabel(code: string | null | undefined): string {
  if (!code) return "";
  // Already a zone code like Z4, Z1, etc.
  if (/^Z[1-8]$/.test(code)) return code;
  return code;
}

/** Formats a single block into a short description token. */
function blockToToken(block: ProposedBlock): string {
  const dur = formatDurationShort(block.duration_s);
  const zone = zoneLabel(block.zone_code);
  const reps = block.repeats && block.repeats > 1 ? `${block.repeats}x` : "";
  const base = `${reps}${dur}${zone ? ` ${zone}` : ""}`;
  if (block.notes) return `${base} (${block.notes})`;
  return base;
}

/* -------------------------------------------------------------------------- */
/* Main export                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Converts a proposed workout structure + meta into a compact Spanish
 * description. Format example:
 *   "3x10' Z4 con 5' Z1 recovery — Natación, Z4, 45', Objetivo: umbral"
 *
 * Falls back gracefully when blocks or meta fields are missing.
 */
export function structureToDescription(
  structure: ProposedWorkoutStructure | null | undefined,
  meta: ProposedMeta | null | undefined,
): string {
  const parts: string[] = [];

  // 1. Blocks summary
  const blocks = structure?.blocks;
  if (blocks && blocks.length > 0) {
    // Group consecutive same-zone blocks for conciseness
    const blockTokens = blocks.map(blockToToken);
    parts.push(blockTokens.join(" + "));
  } else if (structure?.description) {
    parts.push(structure.description);
  } else if (structure?.name) {
    parts.push(structure.name);
  }

  // 2. Meta summary
  const metaParts: string[] = [];

  const discCode = meta?.discipline_code ?? structure?.name ?? null;
  if (discCode && discCode !== "null") {
    const DISC_LABELS: Record<string, string> = {
      natacion: "Nat",
      ciclismo: "Cic",
      carrera: "Car",
    };
    metaParts.push(DISC_LABELS[discCode] ?? discCode);
  }

  const primaryZone = meta?.primary_zone;
  if (primaryZone) metaParts.push(primaryZone);

  const totalDur =
    meta?.total_duration_s ?? structure?.total_duration_s ?? null;
  if (totalDur && totalDur > 0) {
    metaParts.push(formatDurationShort(totalDur));
  }

  if (meta?.objective_code) {
    metaParts.push(`Obj: ${meta.objective_code}`);
  }

  if (metaParts.length > 0) {
    parts.push(`— ${metaParts.join(", ")}`);
  }

  if (parts.length === 0) return "Workout personalizado";
  return parts.join(" ");
}

/**
 * Returns a multi-line description suitable as `custom_description` for a
 * `workout_assignments` row. More verbose than `structureToDescription`.
 */
export function structureToCustomDescription(
  structure: ProposedWorkoutStructure | null | undefined,
  meta: ProposedMeta | null | undefined,
): string {
  const lines: string[] = [];

  // Title line
  const name = meta?.name ?? structure?.name;
  if (name) lines.push(name);

  // Blocks
  const blocks = structure?.blocks;
  if (blocks && blocks.length > 0) {
    lines.push(blocks.map(blockToToken).join(" + "));
  } else if (structure?.description) {
    lines.push(structure.description);
  }

  // Meta line
  const metaParts: string[] = [];
  const discCode = meta?.discipline_code;
  if (discCode) {
    const DISC_LABELS: Record<string, string> = {
      natacion: "Natación",
      ciclismo: "Ciclismo",
      carrera: "Carrera",
    };
    metaParts.push(DISC_LABELS[discCode] ?? discCode);
  }
  if (meta?.primary_zone) metaParts.push(meta.primary_zone);
  const totalDur =
    meta?.total_duration_s ?? structure?.total_duration_s ?? null;
  if (totalDur && totalDur > 0)
    metaParts.push(`${Math.round(totalDur / 60)} min`);
  if (meta?.objective_code) metaParts.push(meta.objective_code);
  if (meta?.tags && meta.tags.length > 0) metaParts.push(meta.tags.join(", "));

  if (metaParts.length > 0) lines.push(metaParts.join(" · "));

  if (lines.length === 0) return "Workout personalizado generado por IA";
  return lines.join("\n");
}
