/**
 * Canonical lists of athlete fields editable by coach and/or athlete.
 *
 * Used by bidirectional fill flow (BD.x) — both coach (in athletes/[id]) and
 * athlete (in /perfil) write the same `athletes` row, and every change is
 * tracked in `athlete_field_history` with the role that performed it.
 */

/** Lista canónica de campos del atleta editables por coach Y atleta. */
export const ATHLETE_EDITABLE_FIELDS = [
  "modality",
  "includes_gym",
  "weekly_hours_target",
  "min_weekly_hours",
  "max_weekly_hours",
  "recovery_cycle_weeks",
  "available_days",
  "birthdate",
] as const

export type AthleteEditableField = (typeof ATHLETE_EDITABLE_FIELDS)[number]

/**
 * Campos SOLO editables por coach (no por atleta). Las notas privadas NO pasan por
 * aquí: este camino deja el texto en `athlete_field_history`, que el atleta lee.
 * Se guardan con `saveCoachNotes` (lib/athletes/notas-privadas.ts).
 *
 * `equipment_profile` (material y entorno, JSONB) entra aquí y no en la lista
 * compartida por la misma razón que las lesiones: son datos que RECORTAN el
 * plan (los días de piscina deciden dónde cae el nado), así que manda el
 * entrenador — ver `docs/specs/ficha-deportiva-adaptador/spec.md` §2.3.
 */
export const ATHLETE_COACH_ONLY_FIELDS = [
  "equipment_profile",
] as const

/** True si `field` puede ser editado por el atleta (no solo por el coach). */
export function isEditableByAthlete(
  field: string,
): field is AthleteEditableField {
  return (ATHLETE_EDITABLE_FIELDS as readonly string[]).includes(field)
}
