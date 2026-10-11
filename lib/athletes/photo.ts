/**
 * Construye la URL pública de la foto de un atleta (bucket `athlete-photos`).
 *
 * Su único consumidor es `lib/athletes/queries.ts` (y su test); está en fichero
 * propio porque solo depende del cliente de Storage, no de las queries de
 * atletas.
 */
import "server-only";

import { createClient } from "@/lib/supabase/server";

/**
 * Resuelve la URL pública de la foto de un atleta a partir de su `photo_path`
 * en el bucket `athlete-photos`. Devuelve `null` si no hay foto.
 *
 * NOTA: el bucket es público, así que `getPublicUrl` no hace petición de red:
 * solo construye la URL. Aun así expongo la firma como async porque depende del
 * cliente de Supabase del servidor.
 */
export async function getAthletePhotoUrl(
  path: string | null,
): Promise<string | null> {
  if (!path) return null;
  const supabase = await createClient();
  const { data } = supabase.storage.from("athlete-photos").getPublicUrl(path);
  if (!data?.publicUrl) return null;
  return data.publicUrl;
}
