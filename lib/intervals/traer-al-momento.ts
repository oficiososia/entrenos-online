import "server-only";

/**
 * TRAER AL MOMENTO lo que un atleta ha entrenado, sin esperar al cron: la
 * MISMA traída por atleta que el cron (`traerDelAtletaSinSesion`,
 * `traida-automatica.ts`), con el mismo emparejado (`emparejarPendientes`) y el
 * mismo casado con su sesión del plan (lo hace la base al guardar: el trigger
 * `intervals_activities_auto_match` y el «hecho» de `sincronizar_hecho`). Aquí
 * solo se añade lo que el cron no necesita: quién pregunta y el límite.
 *
 * Por qué: el 26-oct Gonzalo corrió a las 10:44 y el entrenador vio su
 * entreno «Planificado» con «Hecho —» todo el día, porque la traída solo corría
 * en el cron diario (y el webhook espera el alta OAuth de intervals.icu).
 *
 * Quién lo llama:
 *  · la app del ENTRENADOR, en segundo plano al abrir la ficha (y con ella el
 *    plan, que es una pestaña suya) o la semana del grupo, y con el botón
 *    «Traer» de la cabecera del plan (`app/(app)/athletes/[id]/traer-al-momento-actions.ts`);
 *  · la app del ATLETA, al abrir «Hoy» y al pulsar «Marcar hecho»
 *    (`app/api/atleta/traer/route.ts`).
 *
 * `cliente` es la sesión de quien pregunta (la del entrenador o el JWT del
 * atleta): con ella se lee la ficha —si la RLS no se la deja ver, no se trae
 * nada—, lo ya guardado y su token de intervals.icu (`resolveIcuCredential`:
 * el del atleta si lo dio, si no la clave del entrenador). Se GUARDA por las
 * RPC con secreto, como el cron, para que valga igual desde las dos apps.
 *
 * El límite (`icu_traida_al_momento`, migración 20261026150000): una traída
 * cada `MINUTOS_ENTRE_TRAIDAS` por atleta, y a mano una por minuto. Sin la
 * migración cae a la memoria de la instancia. Nunca lanza.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import type { IcuCredential } from "@/lib/intervals/auth";
import { coachApiKey, resolveIcuCredential } from "@/lib/intervals/credentials";
import { emparejarPendientes, puertoSinSesion } from "@/lib/intervals/emparejado-automatico";
import { traerDelAtletaSinSesion } from "@/lib/intervals/traida-automatica";
import { ventanaDeDias } from "@/lib/intervals/traer-actividades";
import { clienteSinSesion } from "@/lib/supabase/sin-sesion";

/** Entre dos traídas solas (abrir una pantalla) del mismo atleta. */
export const MINUTOS_ENTRE_TRAIDAS = 15;
/** Entre dos traídas a mano (el botón «Traer», «Marcar hecho»): que no se pueda machacar su API. */
export const SEGUNDOS_ENTRE_TRAIDAS_A_MANO = 60;
/** Días hacia atrás: hoy, y lo que se subió tarde. El cron cubre la semana. */
export const DIAS_AL_MOMENTO = 3;
/** Atletas por petición, como mucho (la semana de un grupo). */
export const ATLETAS_POR_PETICION = 40;

export type ResultadoAlMomento =
  | { estado: "traidas"; recibidas: number; guardadas: number; /** Las que no estaban. */ nuevas: number }
  /** Se le trajo hace menos del límite: no se pregunta. */
  | { estado: "al-dia" }
  /** Sin id de intervals.icu y sin casamiento en la lista del entrenador. */
  | { estado: "sin-emparejar" }
  /** A esta app le falta el secreto de la base o no hay credencial. */
  | { estado: "sin-configurar" }
  | { estado: "error"; motivo: string };

type ClienteSinSesion = Pick<SupabaseClient<Database>, "rpc">;

export interface DepsAlMomento {
  /** La sesión de quien pregunta (entrenador o atleta). */
  cliente: SupabaseClient;
  /** El cliente sin sesión, para las RPC con secreto. */
  sinSesion: ClienteSinSesion;
  secreto: string | null;
  /** La clave del entrenador (`INTERVALS_ICU_API_KEY`), para emparejar. */
  apiKey: string | null;
  /** La credencial para traer; por defecto, `resolveIcuCredential`. */
  resolverCredencial: (athleteId: string) => Promise<IcuCredential | null>;
  ahora?: Date;
  fetchImpl?: typeof fetch;
  /** Inyectables para los tests. */
  emparejar?: typeof emparejarPendientes;
  traer?: typeof traerDelAtletaSinSesion;
}

/** Las piezas de verdad, con la sesión de quien pregunta. */
export function depsDelServidor(cliente: SupabaseClient): DepsAlMomento {
  return {
    cliente,
    sinSesion: clienteSinSesion(),
    secreto: process.env.ICU_TRAIDA_DB_SECRET?.trim() || null,
    apiKey: coachApiKey(),
    resolverCredencial: async (athleteId) => (await resolveIcuCredential(athleteId, cliente)).credential,
  };
}

/* -------------------------------------------------------------- El límite */

/** El límite cuando la base no lo tiene (sin la migración): por instancia. */
export const turnosEnMemoria = new Map<string, number>();

/** ¿Se le puede traer ya? Puro sobre el mapa que se le pase. */
export function turnoEnMemoria(mapa: Map<string, number>, athleteId: string, segundos: number, ahoraMs: number): boolean {
  const ultima = mapa.get(athleteId);
  if (ultima != null && ahoraMs - ultima < segundos * 1000) return false;
  mapa.set(athleteId, ahoraMs);
  if (mapa.size > 5000) {
    for (const [k, t] of mapa) if (ahoraMs - t > MINUTOS_ENTRE_TRAIDAS * 60_000) mapa.delete(k);
  }
  return true;
}

/** ¿El error es que la función de la migración aún no existe? Puro. */
export function faltaLaFuncion(error: { code?: string | null; message?: string | null }): boolean {
  return error.code === "PGRST202" || error.code === "42883" || /icu_traida_al_momento/.test(error.message ?? "");
}

async function tomarTurno(deps: DepsAlMomento, secreto: string, athleteId: string, segundos: number): Promise<boolean> {
  const ahoraMs = (deps.ahora ?? new Date()).getTime();
  const { data, error } = await deps.sinSesion.rpc("icu_traida_al_momento", {
    p_secret: secreto,
    p_athlete_id: athleteId,
    p_segundos: segundos,
  });
  if (!error) return data === true;
  if (!faltaLaFuncion(error)) console.error("[icu.al-momento] turno", error.message);
  // Sin la migración (o con la base caída): el límite de esta instancia.
  return turnoEnMemoria(turnosEnMemoria, athleteId, segundos, ahoraMs);
}

/* --------------------------------------------------------------- La traída */

/**
 * Trae al momento lo de UN atleta. `aMano`: lo pidió alguien pulsando.
 * `emparejar` (sí por defecto): si aún no tiene id, buscarle en la lista del
 * entrenador; la semana del grupo no lo hace (sería leer la lista una vez por
 * cada atleta sin enlazar). Nunca lanza.
 */
export async function traerAlMomento(
  deps: DepsAlMomento,
  input: { athleteId: string; aMano?: boolean; emparejar?: boolean },
): Promise<ResultadoAlMomento> {
  const { athleteId } = input;
  try {
    if (!deps.secreto) return { estado: "sin-configurar" };

    // La ficha, con la sesión de quien pregunta: si no la ve, no es suya.
    const { data: ficha, error } = await deps.cliente
      .from("athletes")
      .select("id, intervals_icu_athlete_id")
      .eq("id", athleteId)
      .maybeSingle();
    if (error) return { estado: "error", motivo: `base: ${error.message}` };
    if (!ficha) return { estado: "error", motivo: "atleta no visible" };

    const segundos = input.aMano ? SEGUNDOS_ENTRE_TRAIDAS_A_MANO : MINUTOS_ENTRE_TRAIDAS * 60;
    if (!(await tomarTurno(deps, deps.secreto, athleteId, segundos))) return { estado: "al-dia" };

    // Emparejar, si aún no lo está (la misma regla que el cron y el «Ya lo he hecho» del alta).
    let icuAthleteId = (ficha as { intervals_icu_athlete_id: string | null }).intervals_icu_athlete_id?.trim() || null;
    if (!icuAthleteId) {
      if (!deps.apiKey || input.emparejar === false) return { estado: "sin-emparejar" };
      const emp = await (deps.emparejar ?? emparejarPendientes)({
        puerto: puertoSinSesion(deps.sinSesion, deps.secreto),
        apiKey: deps.apiKey,
        soloAtleta: athleteId,
        fetchImpl: deps.fetchImpl,
      });
      const el = emp.ok ? emp.atletas.find((a) => a.athleteId === athleteId) : undefined;
      if (el?.desenlace !== "emparejado") return { estado: "sin-emparejar" };
      icuAthleteId = el.entry.id;
    }

    const credential = await deps.resolverCredencial(athleteId);
    if (!credential) return { estado: "sin-configurar" };

    // Lo que ya estaba en la ventana: lo nuevo es lo que no estaba.
    const hoy = deps.ahora ?? new Date();
    const ventana = ventanaDeDias(hoy, DIAS_AL_MOMENTO);
    const previas = await deps.cliente
      .from("intervals_activities")
      .select("id")
      .eq("athlete_id", athleteId)
      .gte("start_date_local", ventana.oldest);
    const conocidas = previas.error ? null : new Set(((previas.data ?? []) as Array<{ id: string }>).map((f) => f.id));

    const r = await (deps.traer ?? traerDelAtletaSinSesion)({
      supabase: deps.sinSesion,
      secreto: deps.secreto,
      athleteId,
      icuAthleteId,
      credential,
      dias: DIAS_AL_MOMENTO,
      hoy,
      fetchImpl: deps.fetchImpl,
    });
    if (!r.ok) return { estado: "error", motivo: r.motivo };
    return {
      estado: "traidas",
      recibidas: r.recibidas,
      guardadas: r.guardadas,
      nuevas: conocidas ? r.ids.filter((id) => !conocidas.has(id)).length : r.guardadas,
    };
  } catch (e) {
    return { estado: "error", motivo: e instanceof Error ? e.message : "error desconocido" };
  }
}

/** Varios atletas (la semana del grupo), de pocos en pocos. Nunca lanza. */
export async function traerAlMomentoVarios(
  deps: DepsAlMomento,
  input: { athleteIds: readonly string[]; aMano?: boolean; emparejar?: boolean },
): Promise<Array<{ athleteId: string } & ResultadoAlMomento>> {
  const ids = [...new Set(input.athleteIds)].slice(0, ATLETAS_POR_PETICION);
  const out: Array<{ athleteId: string } & ResultadoAlMomento> = [];
  // De tres en tres: la cuota de su API es por usuario y día; así no se dispara.
  for (let i = 0; i < ids.length; i += 3) {
    const tanda = await Promise.all(
      ids.slice(i, i + 3).map(async (athleteId) => ({ athleteId, ...(await traerAlMomento(deps, { athleteId, aMano: input.aMano, emparejar: input.emparejar })) })),
    );
    out.push(...tanda);
  }
  return out;
}

/** Cuántas actividades nuevas entraron en total. Pura. */
export function nuevasEnTotal(rs: readonly ResultadoAlMomento[]): number {
  return rs.reduce((n, r) => n + (r.estado === "traidas" ? r.nuevas : 0), 0);
}

/** La frase para el botón «Traer». Pura. */
export function fraseAlMomento(r: ResultadoAlMomento): string {
  switch (r.estado) {
    case "traidas":
      if (r.nuevas > 0) return `${r.nuevas} ${r.nuevas === 1 ? "actividad nueva" : "actividades nuevas"} de intervals.icu.`;
      return r.recibidas > 0 ? "Ya estaba todo: nada nuevo en intervals.icu." : "intervals.icu no tiene actividades suyas de estos días.";
    case "al-dia":
      return "Se acaba de traer: prueba dentro de un minuto.";
    case "sin-emparejar":
      return "Todavía no está enlazado con intervals.icu.";
    case "sin-configurar":
      return "No hay forma de hablar con intervals.icu desde aquí (falta la clave o el secreto).";
    case "error":
      return "No se ha podido traer de intervals.icu. Inténtalo de nuevo.";
  }
}
