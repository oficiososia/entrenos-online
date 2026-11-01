/**
 * La URL de la foto de un atleta (bucket PRIVADO `athlete-photos`): FIRMADA y
 * con caducidad, como los adjuntos del chat. Ruta del objeto:
 * `<coach_id>/<athlete_id>/avatar.<ext>`.
 *
 * Hasta el 1-nov-2026 el bucket era público y aquí se construía la URL pública
 * (sin petición de red, sin caducidad: cualquiera con el enlace veía la cara del
 * atleta para siempre). Decisión RGPD del responsable: bucket privado
 * (20261101190000_fotos_de_atleta_privadas.sql) y URL firmada, que exige la
 * policy de lectura `athlete_photos_read` (20261101180000).
 *
 * Lo llaman `lib/athletes/queries.ts` (ficha y listado) y
 * `lib/athletes/roster-queries.ts` (el roster); firman en LOTE con
 * `firmarFotosDeAtletas`: una petición para toda la lista, no una por atleta.
 * Si la firma falla, no hay foto (el avatar cae a las iniciales): nunca se
 * vuelve a la URL pública.
 */
import "server-only";

import { createClient } from "@/lib/supabase/server";

export const BUCKET_FOTOS = "athlete-photos";

/** Cuánto vive una URL firmada de foto (segundos). Las páginas son dinámicas: se refirma en cada carga. */
export const SEGUNDOS_URL_FOTO = 60 * 60;

/** La forma mínima del cliente de Storage que usa la firma. */
export interface ClienteDeFotos {
  storage: {
    from(bucket: string): {
      createSignedUrls(
        paths: string[],
        expiresIn: number,
      ): PromiseLike<{
        data: Array<{ path: string | null; signedUrl: string | null; error: string | null }> | null;
        error: { message: string } | null;
      }>;
    };
  };
}

/**
 * Firma de una vez las fotos de una lista de atletas. Devuelve `ruta → URL`;
 * las rutas nulas, repetidas o que no se pudieron firmar no salen.
 */
export async function firmarFotosDeAtletas(
  cliente: ClienteDeFotos,
  paths: ReadonlyArray<string | null | undefined>,
): Promise<Map<string, string>> {
  const unicas = [...new Set(paths.filter((p): p is string => typeof p === "string" && p.length > 0))];
  const urls = new Map<string, string>();
  if (unicas.length === 0) return urls;
  try {
    const { data, error } = await cliente.storage.from(BUCKET_FOTOS).createSignedUrls(unicas, SEGUNDOS_URL_FOTO);
    if (error || !data) {
      console.error("[firmarFotosDeAtletas]", error?.message);
      return urls;
    }
    for (const f of data) {
      if (f.path && f.signedUrl && !f.error) urls.set(f.path, f.signedUrl);
    }
  } catch (e) {
    console.error("[firmarFotosDeAtletas]", e);
  }
  return urls;
}

/** La URL firmada de UNA foto, o `null` si no hay foto o no se pudo firmar. */
export async function getAthletePhotoUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const supabase = await createClient();
  return (await firmarFotosDeAtletas(supabase, [path])).get(path) ?? null;
}
