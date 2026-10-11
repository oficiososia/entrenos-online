/**
 * Esquemas zod de ids de propuestas y lotes de IA, y topes de los barridos de
 * plan. Está en la carpeta `lib/schemas/`, distinta del fichero
 * `lib/schemas.ts` (acceso, atletas, periodizaciones, asignaciones y perfil).
 *
 * Lo llaman `app/(app)/chat/proposals-actions.ts` y los componentes
 * `components/chat/proposal-card.tsx` y `components/chat/proposal-batch-card.tsx`.
 */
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

/* -------------------------------------------------------------------------- */
/* Barrido a nivel de PLAN ("Aceptar/Rechazar todo el plan")                  */
/* -------------------------------------------------------------------------- */

/** Tope de lotes por barrido de plan: ~1 lote por semana generada; un plan
 * anual ronda 52 semanas — 100 deja holgura sin abrir la puerta a abusos. */
export const MAX_PLAN_BATCH_SWEEP = 100;

/** Tope de propuestas por rechazo masivo (~100 lotes × ~7 propuestas/semana). */
export const MAX_PLAN_PROPOSAL_SWEEP = 800;

export const batchIdListSchema = z
  .array(batchIdSchema)
  .min(1, "Sin lotes que procesar")
  .max(MAX_PLAN_BATCH_SWEEP, "Demasiados lotes en un solo barrido");

export const proposalIdListSchema = z
  .array(proposalIdSchema)
  .min(1, "Sin propuestas que procesar")
  .max(MAX_PLAN_PROPOSAL_SWEEP, "Demasiadas propuestas en un solo barrido");

/** Ventana de deshacer tras aceptar (en segundos). */
export const UNDO_WINDOW_SECONDS = 60;
