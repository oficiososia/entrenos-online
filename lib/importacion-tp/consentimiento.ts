/**
 * EL CONSENTIMIENTO DE LA IMPORTACIÓN — el texto que el entrenador acepta y su
 * versión.
 *
 * La FC, el RPE, las sensaciones y los comentarios de un atleta son datos de
 * salud (RGPD art. 9). Quien tiene la relación con el atleta, y por tanto su
 * consentimiento, es el entrenador; la app trata los datos por cuenta suya y
 * deja ESCRITO que él lo declaró (spec §3.5): fecha, quién (la fila de
 * `tp_importaciones` es suya) y la versión del texto que aceptó. Si este texto
 * cambia, `CONSENTIMIENTO_VERSION` cambia con él: así se sabe qué aceptó cada
 * importación.
 *
 * Lo lee la pantalla (la casilla obligatoria de arriba del paso 3) y
 * `aplicar-core.ts` (que rechaza una versión que no es la vigente: el texto
 * que se le enseñó no es el que se guardaría). Puro.
 */

/** Sube la fecha cada vez que cambie `CONSENTIMIENTO_TEXTO`. */
export const CONSENTIMIENTO_VERSION = "2026-10-14";

export const CONSENTIMIENTO_TEXTO =
  "Tengo el consentimiento de estos atletas para importar su histórico de TrainingPeaks, incluidos pulso, RPE, sensaciones y comentarios.";
