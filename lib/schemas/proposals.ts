import { z } from "zod";

/**
 * Schemas para las server actions de propuestas de IA.
 *
 * Las propuestas viven en `ai_workout_proposals`. Una propuesta se acepta
 * (crea un `workout_assignment` real), se rechaza, o se deshace dentro de
 * los 60 segundos posteriores a la aceptación.
 */

export const proposalIdSchema = z.string().uuid("ID de propuesta no válido");
export const batchIdSchema = z.string().uuid("ID de batch no válido");

export type ProposalId = z.infer<typeof proposalIdSchema>;
export type BatchId = z.infer<typeof batchIdSchema>;

/** Ventana de deshacer tras aceptar (en segundos). */
export const UNDO_WINDOW_SECONDS = 60;
