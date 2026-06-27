import type { Json } from "@/lib/database.types";

export interface ChatStoredMessage {
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  tool_calls: Json | null;
  created_at: string;
  /** Agente que generó el mensaje (orquestador → subagentes con nombre). */
  agent_id?: string | null;
  agent_name?: string | null;
  /** Citas RAG persistidas que respaldan la respuesta (columna ai_messages.citations). */
  citations?: Json | null;
}

/**
 * Structure expected by the chat tool render for `propose_assignment`. This
 * matches the `output` of the corresponding tool defined in `lib/ai/tools.ts`.
 */
export interface ProposeAssignmentOutput {
  proposed: {
    microcycle_id: string;
    scheduled_date: string;
    workout_id: number;
    reason: string | null;
  };
  workout: {
    id: number;
    description: string;
    variation_index: number;
    discipline: string | null;
    zone: string | null;
    objective: string | null;
    level: number | null;
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
  };
}

export interface SearchWorkoutsOutput {
  workouts: Array<{
    id: number;
    description: string;
    discipline: string;
    zone: string;
    objective: string;
    level: number;
    variation_index: number;
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
  }>;
  total?: number;
  error?: string;
}
