"use server";

/**
 * Acciones de la tarjeta de conexiones con intervals.icu.
 *
 * Finas a propósito (docs/ESTRUCTURA.md): auth, delegan en `lib/intervals/` y
 * devuelven un mensaje ya redactado. Ni una regla de negocio aquí.
 *
 * Refrescar es una acción del entrenador y no algo que pase solo al pintar la
 * ficha: su API tiene cuota por usuario y día, y una pantalla que se refresca
 * sola la gasta sin que nadie lo haya pedido.
 */

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth";
import { fetchIcuConnections } from "@/lib/intervals/connections";
import { resolveIcuCredential, SIN_CREDENCIAL_MENSAJE } from "@/lib/intervals/credentials";
import { disconnectIcu, fetchIcuLinkStatus, saveIcuPlatforms } from "@/lib/intervals/queries";
import { frasePorCadena } from "@/lib/intervals/platforms";

export interface ConexionesResult {
  ok: boolean;
  /** Listo para enseñar, siempre en cristiano. */
  message: string;
}

/**
 * Vuelve a preguntarle a intervals.icu qué plataformas tiene enlazadas este
 * atleta y guarda la respuesta.
 */
export async function refrescarConexionesIcu(
  athleteId: string,
): Promise<ConexionesResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "No autenticado." };

  const status = await fetchIcuLinkStatus(athleteId);
  if (status.readError) {
    return {
      ok: false,
      message: "No se pudo leer la ficha (fallo temporal). Inténtalo de nuevo.",
    };
  }
  if (!status.icuAthleteId) {
    return {
      ok: false,
      message:
        "Este atleta no tiene id de intervals.icu. Conecta su cuenta o escribe el id en su ficha.",
    };
  }

  const { credential } = await resolveIcuCredential(athleteId);
  if (!credential) return { ok: false, message: SIN_CREDENCIAL_MENSAJE };

  const result = await fetchIcuConnections({
    icuAthleteId: status.icuAthleteId,
    credential,
  });
  if (!result.ok) return { ok: false, message: result.message };

  const guardado = await saveIcuPlatforms(athleteId, result.data.flags);
  if (!guardado.ok) {
    return { ok: false, message: guardado.message ?? "No se pudo guardar." };
  }

  revalidatePath(`/athletes/${athleteId}`);

  return { ok: true, message: frasePorCadena(result.data.estado) };
}

/** Revoca el permiso OAuth del atleta por nuestro lado. */
export async function desconectarIcu(athleteId: string): Promise<ConexionesResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "No autenticado." };

  const result = await disconnectIcu(athleteId);
  if (!result.ok) {
    return { ok: false, message: result.message ?? "No se pudo desconectar." };
  }

  revalidatePath(`/athletes/${athleteId}`);
  return {
    ok: true,
    message:
      "Permiso retirado. Su id sigue en la ficha: puedes seguir publicándole con tu clave de entrenador.",
  };
}
