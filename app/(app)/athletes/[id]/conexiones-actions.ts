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

import { getCurrentCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchIcuConnections } from "@/lib/intervals/connections";
import { coachApiKey, resolveIcuCredential, SIN_CREDENCIAL_MENSAJE } from "@/lib/intervals/credentials";
import { emparejarPendientes, puertoConSesion } from "@/lib/intervals/emparejado-automatico";
import { disconnectIcu, fetchIcuLinkStatus, saveIcuPlatforms } from "@/lib/intervals/queries";
import { frasePorCadena } from "@/lib/intervals/platforms";
import { fetchIcuRoster } from "@/lib/intervals/roster";
import { mensajeDeEmparejado } from "@/lib/intervals/roster-match";
import { fraseDeLaTraida, traerActividadesDelAtleta } from "@/lib/intervals/traer-actividades";
import { refrescarTemporada } from "@/lib/temporada/refrescar";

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
  const user = await getCurrentCoach();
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
 * Busca al atleta en la lista de intervals.icu del entrenador y, si el
 * casamiento es inequívoco (correo igual, o nombre completo igual y único), lo
 * enlaza solo y guarda sus plataformas. La regla y el guardado son los mismos
 * que usan el «Ya lo he hecho» del atleta y el cron:
 * `lib/intervals/emparejado-automatico.ts`.
 *
 * Lo llama el botón «Buscar su cuenta» y, sin pulsar nada, la tarjeta al abrir
 * la ficha de un atleta que sigue sin id (`silencioso` en el cliente).
 *
 * Lo único que sigue haciendo falta es que el atleta le haya añadido como
 * entrenador DENTRO de intervals.icu y él lo haya aceptado; hasta entonces no
 * aparece en la lista, y eso es exactamente lo que dice el mensaje.
 */
export async function buscarAtletaEnIcu(athleteId: string): Promise<ConexionesResult> {
  const user = await getCurrentCoach();
  if (!user) return { ok: false, message: "No autenticado." };

  const apiKey = coachApiKey();
  if (!apiKey) {
    return {
      ok: false,
      message:
        "Falta tu clave de intervals.icu (INTERVALS_ICU_API_KEY). Se genera en su web, en Ajustes → Developer Settings.",
    };
  }

  const supabase = await createClient();
  const { data: athlete, error } = await supabase
    .from("athletes")
    .select("first_name, last_name")
    .eq("id", athleteId)
    .maybeSingle();
  if (error) {
    console.error("[buscarAtletaEnIcu] athletes", error);
    return { ok: false, message: "No se pudo leer la ficha. Inténtalo de nuevo." };
  }
  if (!athlete) return { ok: false, message: "Atleta no encontrado." };
  const nombre = `${athlete.first_name} ${athlete.last_name}`.trim();

  const r = await emparejarPendientes({ puerto: puertoConSesion(supabase), apiKey, soloAtleta: athleteId });
  if (!r.ok) {
    return {
      ok: false,
      message: r.motivo === "intervals" ? r.mensaje : "No se pudo leer la ficha. Inténtalo de nuevo.",
    };
  }

  const el = r.atletas.find((a) => a.athleteId === athleteId);
  if (el?.desenlace === "emparejado") {
    revalidatePath(`/athletes/${athleteId}`);
    return { ok: true, message: mensajeDeEmparejado({ estado: "encontrado", entry: el.entry, por: "email" }, nombre) };
  }
  if (el?.desenlace === "ya-emparejado") {
    revalidatePath(`/athletes/${athleteId}`);
    return { ok: true, message: "Ya estaba enlazado con intervals.icu." };
  }
  if (el?.desenlace === "no-escrito") {
    return { ok: false, message: "Se ha encontrado, pero no se ha podido guardar el id. Inténtalo de nuevo." };
  }
  return {
    ok: false,
    message: mensajeDeEmparejado(el?.desenlace === "sin-emparejar" ? el.resultado : { estado: "no-encontrado" }, nombre),
    // Si hay gente en su lista, que elija en vez de quedarse a cuadros.
    candidatos: r.roster.length > 0 ? r.roster : undefined,
  };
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
  const user = await getCurrentCoach();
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

  // Sus plataformas, en el mismo paso que el enlace (como el emparejado automático).
  const key = coachApiKey();
  if (key) {
    const con = await fetchIcuConnections({ icuAthleteId: elegido.id, credential: { kind: "coach-key", apiKey: key } });
    if (con.ok) await saveIcuPlatforms(athleteId, con.data.flags);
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
  const user = await getCurrentCoach();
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
    refrescarTemporada();
  }
  return { ok: resultado.ok, message: fraseDeLaTraida(resultado) };
}

/** Revoca el permiso OAuth del atleta por nuestro lado. */
export async function desconectarIcu(athleteId: string): Promise<ConexionesResult> {
  const user = await getCurrentCoach();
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
