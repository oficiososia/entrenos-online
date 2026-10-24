/**
 * NOTE: Subset of `entrenos-atleta/lib/actividades/zones.ts` — only the types
 * needed by `match.ts`. See note in `discipline.ts` re: cross-repo duplication.
 */

export interface ZoneRange {
  min: number;
  max: number;
}

export interface ZoneBucket extends ZoneRange {
  /** Segundos pasados en la zona. */
  time: number;
}
