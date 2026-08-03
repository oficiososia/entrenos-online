/**
 * schemas.ts — validación zod del canal coach<->atleta.
 *
 * Vive en el DOMINIO (no en `lib/schemas.ts`) porque `lib/messages/` es un
 * dominio nuevo y `docs/ESTRUCTURA.md` manda agrupar por dominio: el schema, el
 * tipo, las queries y las mutaciones del canal se leen juntos.
 *
 * Los topes son los MISMOS que el CHECK de la tabla y que la validación de la
 * RPC del atleta (`MESSAGE_BODY_MAX`) — la app rechaza por la misma razón por
 * la que rechazaría la BD, no por una regla paralela que pueda divergir.
 */

import { z } from "zod";

import { MESSAGE_BODY_MAX, MESSAGE_BODY_MIN } from "@/lib/messages/types";

/** Cuerpo del mensaje: recortado ANTES de medir (igual que `btrim` en la RPC). */
export const messageBodySchema = z
  .string()
  .trim()
  .min(MESSAGE_BODY_MIN, "Escribe un mensaje.")
  .max(MESSAGE_BODY_MAX, `El mensaje no puede pasar de ${MESSAGE_BODY_MAX} caracteres.`);

/**
 * Alta de mensaje. `assignment_id` es nullable EN EL SCHEMA (el modelo lo
 * soporta desde F0), pero en F0 las dos superficies de escritura lo exigen:
 * la RPC del atleta rechaza el ancla NULL y la action del coach ancla siempre
 * a la asignación del sheet. F2 = relajar esa comprobación, no tocar esto.
 */
export const coachMessageCreateSchema = z.object({
  athlete_id: z.string().uuid(),
  assignment_id: z.string().uuid().nullable(),
  body: messageBodySchema,
});

export type CoachMessageCreateInput = z.infer<typeof coachMessageCreateSchema>;

/** Marcar leído un hilo. Misma coordenada que `ThreadKey`. */
export const markThreadReadSchema = z.object({
  athlete_id: z.string().uuid(),
  assignment_id: z.string().uuid().nullable(),
});

export type MarkThreadReadInput = z.infer<typeof markThreadReadSchema>;

/** Primer mensaje de error de un ZodError, para devolverlo tal cual al toast. */
export function firstMessageIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Datos inválidos.";
}
