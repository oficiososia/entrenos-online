/**
 * Maps the legacy `event_type` enum used in `periodizations` (Spanish short codes)
 * to the canonical `EventDistance` type used in `athlete_goal_events` and the AI engine.
 *
 * periodizations.event_type values: "iron" | "olimpico" | "medio" | "sprint" | "otro"
 * EventDistance values: "ironman" | "olympic" | "70.3" | "sprint" | ... | "custom"
 */

import type { EventDistance } from "@/lib/planning/event-windows";

export function eventTypeToDistance(eventType: string | null | undefined): EventDistance {
  switch (eventType) {
    case "iron":
      return "ironman";
    case "olimpico":
      return "olympic";
    case "medio":
      return "70.3";
    case "sprint":
      return "sprint";
    default:
      return "custom";
  }
}
