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

import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MIMES,
  attachmentKindForMime,
} from "@/lib/messages/attachments";
import { MESSAGE_BODY_MAX, MESSAGE_BODY_MIN } from "@/lib/messages/types";

/** Cuerpo del mensaje: recortado ANTES de medir (igual que `btrim` en la RPC). */
export const messageBodySchema = z
  .string()
  .trim()
  .min(MESSAGE_BODY_MIN, "Escribe un mensaje.")
  .max(MESSAGE_BODY_MAX, `El mensaje no puede pasar de ${MESSAGE_BODY_MAX} caracteres.`);

/**
 * Cuerpo de un mensaje CON adjunto: el texto es opcional (un audio o una foto
 * hablan solos), pero si viene respeta el mismo tope. Es la otra mitad del CHECK
 * de la tabla (`body` vacío solo si hay adjunto).
 */
export const attachmentCaptionSchema = z
  .string()
  .trim()
  .max(MESSAGE_BODY_MAX, `El mensaje no puede pasar de ${MESSAGE_BODY_MAX} caracteres.`);

/**
 * El adjunto que el navegador ya subió al bucket y ahora pide enlazar a un
 * mensaje. Se valida en servidor con las mismas reglas del bucket y del CHECK de
 * la tabla; que el `path` esté dentro de la carpeta del atleta es una
 * comprobación aparte (`isPathInAthleteFolder`), porque depende del atleta.
 */
export const messageAttachmentSchema = z
  .object({
    path: z.string().min(1).max(200),
    kind: z.enum(["image", "audio"]),
    mime: z.enum(ATTACHMENT_MIMES, "Ese tipo de fichero no se puede enviar."),
    bytes: z
      .number()
      .int()
      .min(1, "El fichero está vacío.")
      .max(ATTACHMENT_MAX_BYTES, "Pesa más de 10 MB."),
    durationS: z.number().int().min(0).max(600).nullable().optional(),
  })
  .refine((a) => attachmentKindForMime(a.mime) === a.kind, {
    message: "El tipo de fichero no coincide.",
  })
  .refine((a) => a.kind === "audio" || a.durationS == null, {
    message: "Solo un audio lleva duración.",
  });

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

/**
 * Difusión: un aviso a VARIOS atletas.
 *
 * `min(1)` porque un aviso sin destinatarios no es un caso vacío legítimo sino
 * un error de la UI (el botón debería estar deshabilitado). El tope de 200 es
 * un cinturón contra el envío accidental a toda la base: el roster real son
 * decenas, así que nunca se roza en uso normal, pero acota el peor caso de un
 * bucle de N inserts.
 */
export const broadcastCreateSchema = z.object({
  athlete_ids: z
    .array(z.string().uuid())
    .min(1, "Elige al menos un atleta.")
    .max(200, "Demasiados destinatarios para un solo aviso."),
  body: messageBodySchema,
});

/** Marcar leído un hilo. Misma coordenada que `ThreadKey`. */
export const markThreadReadSchema = z.object({
  athlete_id: z.string().uuid(),
  assignment_id: z.string().uuid().nullable(),
});

/** Primer mensaje de error de un ZodError, para devolverlo tal cual al toast. */
export function firstMessageIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Datos inválidos.";
}
