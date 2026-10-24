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
import { createClient } from "@/lib/supabase/server";
import { fetchIcuConnections } from "@/lib/intervals/connections";
import { resolveIcuCredential, SIN_CREDENCIAL_MENSAJE } from "@/lib/intervals/credentials";
import { disconnectIcu, fetchIcuLinkStatus, saveIcuPlatforms } from "@/lib/intervals/queries";
import { frasePorCadena } from "@/lib/intervals/platforms";
import { fetchIcuRoster } from "@/lib/intervals/roster";
import { buscarEnRosterIcu, mensajeDeEmparejado } from "@/lib/intervals/roster-match";
import { fraseDeLaTraida, traerActividadesDelAtleta } from "@/lib/intervals/traer-actividades";

export interface ConexionesResult {
  ok: boolean;
  /** Listo para enseñar, siempre en cristiano. */
  message: string;
  /**
   * Cuando no se ha podido emparejar por email pero SÍ hay atletas en su lista
   * de intervals.icu: se devuelven para que el entrenador elija.
   *
   * Existe porque el email no siempre coincide — en la ficha puede estar el de
   * contacto y en intervals.icu el personal, sin que ninguno de los dos esté
   * mal. Elegir de una lista de tres nombres es mejor que teclear un id, que es
   * lo que había antes.
   */
  candidatos?: Array<{ id: string; name: string | null; email: string | null }>;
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

/**
 * Busca al atleta en la lista de intervals.icu del entrenador y, si está, lo
 * enlaza solo.
 *
 * Sustituye al paso de pedirle el id y pegarlo a mano, que es de donde salían
 * los 404 raros: un id mal tecleado no falla al guardarlo, falla al publicar.
 * Y no necesita el alta de OAuth — `GET /athletes` va con la clave del
 * entrenador, que ya está.
 *
 * Lo único que sigue haciendo falta es que el atleta le haya aceptado como
 * entrenador DENTRO de intervals.icu; hasta entonces no aparece en la lista, y
 * eso es exactamente lo que dice el mensaje.
 */
export async function buscarAtletaEnIcu(athleteId: string): Promise<ConexionesResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "No autenticado." };

  const supabase = await createClient();
  const { data: athlete, error } = await supabase
    .from("athletes")
    .select("first_name, last_name, email, intervals_icu_athlete_id")
    .eq("id", athleteId)
    .maybeSingle();

  if (error) {
    console.error("[buscarAtletaEnIcu] athletes", error);
    return { ok: false, message: "No se pudo leer la ficha. Inténtalo de nuevo." };
  }
  if (!athlete) return { ok: false, message: "Atleta no encontrado." };

  const roster = await fetchIcuRoster();
  if (!roster.ok) return { ok: false, message: roster.message };

  const nombre = `${athlete.first_name} ${athlete.last_name}`.trim();
  const encontrado = buscarEnRosterIcu(athlete.email, roster.data);
  if (encontrado.estado !== "encontrado") {
    return {
      ok: false,
      message: mensajeDeEmparejado(encontrado, nombre),
      // Si hay gente en su lista, que elija en vez de quedarse a cuadros.
      candidatos: roster.data.length > 0 ? roster.data : undefined,
    };
  }

  const { error: updateError } = await supabase
    .from("athletes")
    .update({ intervals_icu_athlete_id: encontrado.entry.id })
    .eq("id", athleteId);

  if (updateError) {
    console.error("[buscarAtletaEnIcu] update", updateError);
    return { ok: false, message: "Se ha encontrado, pero no se ha podido guardar el id." };
  }

  revalidatePath(`/athletes/${athleteId}`);
  return { ok: true, message: mensajeDeEmparejado(encontrado, nombre) };
}

/**
 * Enlaza el atleta con una cuenta concreta de intervals.icu, elegida de la
 * lista del entrenador.
 *
 * Se comprueba que el id ESTÉ en su lista antes de guardarlo. Sin esa
 * comprobación esto sería el campo de texto de siempre con otra cara: un id
 * cualquiera se guardaría igual y el fallo aparecería después, al publicar.
 */
export async function enlazarCuentaIcu(
  athleteId: string,
  icuAthleteId: string,
): Promise<ConexionesResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "No autenticado." };

  const roster = await fetchIcuRoster();
  if (!roster.ok) return { ok: false, message: roster.message };

  const elegido = roster.data.find((a) => a.id === icuAthleteId);
  if (!elegido) {
    return {
      ok: false,
      message: "Esa cuenta ya no está en tu lista de intervals.icu. Vuelve a buscar.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("athletes")
    .update({ intervals_icu_athlete_id: elegido.id })
    .eq("id", athleteId);

  if (error) {
    console.error("[enlazarCuentaIcu] update", error);
    return { ok: false, message: "No se ha podido guardar el enlace." };
  }

  revalidatePath(`/athletes/${athleteId}`);
  return {
    ok: true,
    message: `Enlazado con ${elegido.name ?? elegido.id}. Ya puedes publicarle la semana.`,
  };
}

/**
 * Trae de intervals.icu lo que el atleta ha entrenado en los últimos 90 días y
 * lo guarda (`lib/intervals/traer-actividades.ts`): desde
 * ahí lo cuentan la carga, el PMC, la tabla «Carga» y el resumen de la semana.
 */
export async function traerActividadesIcu(athleteId: string): Promise<ConexionesResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "No autenticado." };

  const status = await fetchIcuLinkStatus(athleteId);
  if (status.readError) {
    return { ok: false, message: "No se pudo leer la ficha (fallo temporal). Inténtalo de nuevo." };
  }
  if (!status.icuAthleteId) {
    return { ok: false, message: "Este atleta no tiene id de intervals.icu. Busca su cuenta primero." };
  }

  const { credential } = await resolveIcuCredential(athleteId);
  if (!credential) return { ok: false, message: SIN_CREDENCIAL_MENSAJE };

  const supabase = await createClient();
  const resultado = await traerActividadesDelAtleta(
    { supabase },
    { athleteId, icuAthleteId: status.icuAthleteId, credential },
  );

  if (resultado.ok) {
    revalidatePath(`/athletes/${athleteId}`, "layout");
    revalidatePath("/periodization", "layout");
  }
  return { ok: resultado.ok, message: fraseDeLaTraida(resultado) };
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
