/**
 * goal-event-form.ts — Lectura y validación del FORMULARIO de una carrera
 * objetivo (A/B/C), puras. Una sola regla para las dos dueñas de una carrera:
 * el atleta (`lib/periodization/goal-events-actions.ts`) y el grupo
 * (`lib/grupos/grupos-escritura.ts`). Viven aquí porque un fichero
 * `"use server"` solo puede exportar funciones async.
 */

import { DEPORTES_EVENTO, DISTANCIAS_EVENTO } from "./vocabulario-modalidad";

export const PRIORITIES = new Set(["A", "B", "C"]);
// Los vocabularios del evento viven en UN sitio (vocabulario-modalidad.ts);
// aquí solo se envuelven en `Set` para la validación del formulario.
export const SPORTS: ReadonlySet<string> = new Set(DEPORTES_EVENTO);
export const DISTANCES: ReadonlySet<string> = new Set(DISTANCIAS_EVENTO);


export interface GoalEventInput {
  name: string;
  event_date: string;
  priority: string;
  sport: string | null;
  distance: string | null;
  notes: string | null;
  periodization_id: string | null;
  /** CTL objetivo en la fecha del evento (Fase 1 copiloto de individualizacion). */
  target_ctl: number | null;
  /** TSB objetivo el dia del evento. Default +20 (D-G/D-D). */
  tsb_target_race_day: number;
}

export function readGoalEventForm(formData: FormData): GoalEventInput {
  const trim = (v: FormDataEntryValue | null): string | null => {
    if (v == null) return null;
    const s = String(v).trim();
    return s.length === 0 ? null : s;
  };

  const parseNumOrNull = (v: FormDataEntryValue | null): number | null => {
    const s = trim(v);
    if (s == null) return null;
    const n = Number.parseFloat(s.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  };

  const tsbRaw = trim(formData.get("tsb_target_race_day"));
  const tsbParsed =
    tsbRaw != null ? Number.parseFloat(tsbRaw.replace(",", ".")) : NaN;

  return {
    name: String(formData.get("name") ?? "").trim(),
    event_date: String(formData.get("event_date") ?? "").trim(),
    priority: String(formData.get("priority") ?? "").trim(),
    sport: trim(formData.get("sport")),
    distance: trim(formData.get("distance")),
    notes: trim(formData.get("notes")),
    periodization_id: trim(formData.get("periodization_id")),
    target_ctl: parseNumOrNull(formData.get("target_ctl")),
    tsb_target_race_day: Number.isFinite(tsbParsed) ? tsbParsed : 20,
  };
}

export function validateGoalEvent(input: GoalEventInput): string | null {
  if (input.name.length === 0) return "El nombre del evento es obligatorio.";
  if (input.name.length > 200) return "Nombre demasiado largo (máx. 200).";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.event_date)) {
    return "La fecha del evento es obligatoria.";
  }
  if (!PRIORITIES.has(input.priority)) {
    return "Prioridad inválida (debe ser A, B o C).";
  }
  if (input.sport != null && !SPORTS.has(input.sport)) {
    return "Deporte inválido.";
  }
  if (input.distance != null && !DISTANCES.has(input.distance)) {
    return "Distancia inválida.";
  }
  if (input.target_ctl != null && (input.target_ctl < 0 || input.target_ctl > 300)) {
    return "El CTL objetivo no es válido.";
  }
  if (input.tsb_target_race_day < -100 || input.tsb_target_race_day > 100) {
    return "El TSB objetivo no es válido.";
  }
  return null;
}
