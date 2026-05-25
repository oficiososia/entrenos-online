"use client";

import { createClient } from "@/lib/supabase/client";

/**
 * Resuelve la URL pública (cliente) de la foto de un atleta a partir de su
 * `photo_path`. El bucket es público, así que es síncrono.
 */
export function getAthletePhotoUrlClient(
  path: string | null,
): string | null {
  if (!path) return null;
  const supabase = createClient();
  const { data } = supabase.storage.from("athlete-photos").getPublicUrl(path);
  if (!data?.publicUrl) return null;
  return data.publicUrl;
}
