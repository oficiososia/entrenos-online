/**
 * attachments.ts — el ADJUNTO (foto o audio) de un mensaje del canal, y su
 * lógica PURA.
 *
 * Qué es un adjunto aquí: un fichero en el bucket PRIVADO `chat-adjuntos`
 * (`<athlete_id>/<uuid>.<ext>`) y cinco columnas en `coach_athlete_messages`
 * (`attachment_*`, migración 20261101120000). Los límites de este fichero son
 * los MISMOS que los del bucket y los del CHECK de la tabla — un solo sitio que
 * cambiar de este lado, y la BD rechaza igual si alguien se salta la app.
 *
 * Es puro a propósito (sin `server-only`, sin Supabase): lo importan la action
 * (validación zod en servidor), el compositor y la burbuja (navegador) y los
 * avisos Web Push (`lib/push/`).
 */

export type AttachmentKind = "image" | "audio";

/** Nombre del bucket de Storage. */
export const ATTACHMENT_BUCKET = "chat-adjuntos";

/** Tope por fichero — el `file_size_limit` del bucket y el CHECK de la tabla. */
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Tope de duración de una grabación (la UI corta ahí; la BD admite hasta 600 s). */
export const AUDIO_MAX_SECONDS = 5 * 60;

/** Lado largo al que se reduce una foto en el navegador antes de subirla. */
export const IMAGE_MAX_SIDE_PX = 1600;

export const IMAGE_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
] as const;

export const AUDIO_MIMES = [
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/ogg",
  "audio/aac",
] as const;

/** La lista cerrada del bucket (y del CHECK de la tabla). */
export const ATTACHMENT_MIMES = [...IMAGE_MIMES, ...AUDIO_MIMES] as const;

const EXTENSION_BY_MIME: Record<(typeof ATTACHMENT_MIMES)[number], string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "audio/aac": "aac",
};

/** Un adjunto ya guardado en una fila del canal. */
export interface MessageAttachment {
  path: string;
  kind: AttachmentKind;
  mime: string;
  bytes: number;
  /** Solo audio; informativa. */
  durationS: number | null;
}

/**
 * Normaliza un MIME que el navegador puede devolver con parámetros
 * (`audio/webm;codecs=opus` en Chrome, `audio/mp4;codecs=mp4a.40.2` en Safari)
 * a la forma que acepta el bucket. `null` si no es de la lista.
 */
export function normalizeAttachmentMime(raw: string): string | null {
  const base = raw.split(";")[0]?.trim().toLowerCase() ?? "";
  // Algunos navegadores etiquetan el AAC de iOS como `audio/x-m4a`.
  const aliased = base === "audio/x-m4a" ? "audio/mp4" : base;
  return (ATTACHMENT_MIMES as readonly string[]).includes(aliased) ? aliased : null;
}

/** ¿Es un MIME de la lista cerrada? (ya normalizado) */
export function isAllowedAttachmentMime(mime: string): boolean {
  return (ATTACHMENT_MIMES as readonly string[]).includes(mime);
}

/** El tipo de adjunto que corresponde a un MIME de la lista, o `null`. */
export function attachmentKindForMime(mime: string): AttachmentKind | null {
  if ((IMAGE_MIMES as readonly string[]).includes(mime)) return "image";
  if ((AUDIO_MIMES as readonly string[]).includes(mime)) return "audio";
  return null;
}

/** Extensión del fichero para un MIME de la lista (sin punto). */
export function extensionForMime(mime: string): string | null {
  return (EXTENSION_BY_MIME as Record<string, string>)[mime] ?? null;
}

/** Ruta del objeto: `<athlete_id>/<uuid>.<ext>`. `null` si el MIME no es de la lista. */
export function buildAttachmentPath(
  athleteId: string,
  fileId: string,
  mime: string,
): string | null {
  const ext = extensionForMime(mime);
  return ext ? `${athleteId}/${fileId}.${ext}` : null;
}

/**
 * ¿Está el path dentro de la carpeta de ESTE atleta, con la forma que genera
 * `buildAttachmentPath`? Es la misma frontera que imponen el CHECK de la tabla
 * y las policies de storage, comprobada también en la action para devolver un
 * error legible en vez de un 23514.
 */
export function isPathInAthleteFolder(path: string, athleteId: string): boolean {
  if (path.length > 200) return false;
  const [folder, file, ...rest] = path.split("/");
  if (folder !== athleteId || !file || rest.length > 0) return false;
  return /^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/.test(file);
}

/** Lo que se enseña donde no cabe el adjunto (lista de la bandeja, avisos). */
export function attachmentLabel(kind: AttachmentKind): string {
  return kind === "image" ? "📷 Foto" : "🎤 Audio";
}

/** "1:05" — duración de un audio para la burbuja y el grabador. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Mensaje de error legible para un fichero que no se puede adjuntar, o `null`
 * si vale. Se usa antes de subir, para no gastar ancho de banda en algo que el
 * bucket va a rechazar.
 */
export function attachmentProblem(file: {
  mime: string;
  bytes: number;
}): string | null {
  if (!isAllowedAttachmentMime(file.mime)) return "Ese tipo de fichero no se puede enviar.";
  if (file.bytes <= 0) return "El fichero está vacío.";
  if (file.bytes > ATTACHMENT_MAX_BYTES) return "Pesa más de 10 MB.";
  return null;
}

/**
 * Tamaño al que reducir una imagen para que su lado largo no pase de `max`,
 * conservando la proporción. Nunca agranda: una foto pequeña se queda como está.
 */
export function fitWithin(
  width: number,
  height: number,
  max = IMAGE_MAX_SIDE_PX,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max || longest <= 0) return { width, height };
  const scale = max / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * El formato de grabación que va a usar el navegador: el primero de la lista
 * que `MediaRecorder` soporte. Safari/iPad graba `audio/mp4`; Chrome y Firefox,
 * `audio/webm` (o `ogg`). El orden pone `mp4` primero porque es el formato que
 * reproduce cualquier móvil; `webm` depende de la versión del navegador del
 * atleta (no verificado aquí).
 * Devuelve el MIME ya normalizado (sin `;codecs=`) y el que hay que pasar a
 * `MediaRecorder` (con codecs si hacen falta), o `null` si no graba nada.
 */
export function pickRecorderMime(
  isSupported: (type: string) => boolean,
): { recorderType: string; mime: string } | null {
  const candidates = [
    "audio/mp4",
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
  ];
  for (const type of candidates) {
    if (!isSupported(type)) continue;
    const mime = normalizeAttachmentMime(type);
    if (mime) return { recorderType: type, mime };
  }
  return null;
}
