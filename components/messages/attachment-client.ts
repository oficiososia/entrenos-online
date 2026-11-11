/**
 * attachment-client.ts — lo que el NAVEGADOR hace con un adjunto: reducir la
 * foto, subir el fichero al bucket privado y pedir la URL firmada para verlo.
 *
 * Sube con el cliente de Supabase del navegador y la sesión del entrenador: la
 * policy de `storage.objects` (migración 20261101120000) ya limita la carpeta a
 * sus atletas, así que no hay endpoint intermedio que reenvíe los bytes. La
 * action del servidor solo ENLAZA el fichero a un mensaje y lo valida otra vez.
 *
 * Lo usan `channel-composer.tsx` (subir) y `message-attachment.tsx` (ver). La
 * lógica sin navegador —tipos, topes, rutas— está en `lib/messages/attachments.ts`.
 *
 * También la foto del CHAT DEL GRUPO (`components/grupos/chat/`): mismo
 * reducir-y-subir, a otro bucket privado (`grupo-adjuntos/<group_id>/chat/…`), por
 * eso subir, descartar y firmar aceptan el bucket (por defecto, el del chat).
 */

import { createClient } from "@/lib/supabase/client";
import {
  ATTACHMENT_BUCKET,
  ATTACHMENT_MAX_BYTES,
  buildAttachmentPath,
  fitWithin,
  normalizeAttachmentMime,
} from "@/lib/messages/attachments";

/** Cuánto vale una URL firmada de lectura: lo que dura mirar una conversación. */
const SIGNED_URL_SECONDS = 60 * 60;

/** Calidad del JPEG tras reducir: buena para una foto de técnica, ~200-400 KB a 1600 px. */
const JPEG_QUALITY = 0.85;

export interface PreparedFile {
  blob: Blob;
  /** MIME ya normalizado y de la lista del bucket. */
  mime: string;
}

/**
 * Reduce una foto a ~1600 px de lado largo y la re-codifica a JPEG.
 *
 * Re-codificar a JPEG hace tres cosas a la vez: el tamaño (una foto de 12 MP de
 * iPad pesa 3-5 MB), la ORIENTACIÓN (se aplica el EXIF al dibujar y el fichero
 * sale ya derecho) y el formato (un HEIC de iPad pasa a algo que se ve en
 * cualquier móvil). Si el navegador no sabe decodificar la imagen (HEIC en
 * Chrome) se sube el original, si cabe en el límite y es de la lista.
 */
export async function prepareImage(file: File): Promise<PreparedFile> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("sin canvas");
    // Fondo blanco: un PNG con transparencia pasa a JPEG, que no la tiene, y
    // sin esto el fondo saldría negro.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );
    if (!blob) throw new Error("sin blob");
    return { blob, mime: "image/jpeg" };
  } catch {
    const mime = normalizeAttachmentMime(file.type);
    if (mime && mime.startsWith("image/") && file.size <= ATTACHMENT_MAX_BYTES) {
      return { blob: file, mime };
    }
    throw new Error("No se ha podido leer la foto.");
  }
}

export type UploadResult =
  | { ok: true; path: string }
  | { ok: false; error: string };

/**
 * Sube un fichero a `<bucket>/<folder>/<uuid>.<ext>`: por defecto
 * `chat-adjuntos/<athleteId>/…`; el chat del grupo pasa `grupo-adjuntos` y `<grupo>/chat`.
 */
export async function uploadAttachment(
  folder: string,
  file: PreparedFile,
  bucket: string = ATTACHMENT_BUCKET,
): Promise<UploadResult> {
  const path = buildAttachmentPath(folder, crypto.randomUUID(), file.mime);
  if (!path) return { ok: false, error: "Ese tipo de fichero no se puede enviar." };

  const supabase = createClient();
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, file.blob, { contentType: file.mime, upsert: false });

  if (error) {
    console.error("[uploadAttachment]", error);
    return { ok: false, error: "No hemos podido subir el fichero." };
  }
  return { ok: true, path };
}

/** Borra un fichero recién subido cuyo mensaje no llegó a guardarse. Best-effort. */
export async function discardUploadedAttachment(path: string, bucket: string = ATTACHMENT_BUCKET): Promise<void> {
  try {
    await createClient().storage.from(bucket).remove([path]);
  } catch (error) {
    console.error("[discardUploadedAttachment]", error);
  }
}

/** URL de lectura de un adjunto (firmada, ~1 h), o `null` si no se pudo firmar. */
export async function signedAttachmentUrl(path: string, bucket: string = ATTACHMENT_BUCKET): Promise<string | null> {
  const { data, error } = await createClient()
    .storage.from(bucket)
    .createSignedUrl(path, SIGNED_URL_SECONDS);
  if (error || !data) {
    // `warn` y no `error`: el fallo YA se enseña («Foto no disponible» /
    // «No se puede mostrar el adjunto»). Como `console.error` encendía el «1 Issue» del
    // overlay de desarrollo (QA 9-nov) por un fichero que falta en Storage.
    console.warn("[signedAttachmentUrl]", error);
    return null;
  }
  return data.signedUrl;
}
