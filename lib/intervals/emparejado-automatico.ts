import "server-only";

/**
 * EL EMPAREJADO AUTOMÁTICO con intervals.icu: cuando un atleta añade al
 * entrenador en intervals.icu y éste le acepta, aparece en su lista
 * (`GET /api/v1/athletes`, `lib/intervals/roster.ts`) y la app escribe su id
 * en la ficha sola, sin que nadie lo teclee. Y en el mismo paso lee y guarda
 * sus plataformas (`GET /athlete/{id}/connections`), para que «¿le llega al
 * reloj?» tenga respuesta desde el primer momento.
 *
 * La regla de QUIÉN es quién es pura y única: `emparejarLote`
 * (`lib/intervals/roster-match.ts`) — correo igual, o nombre completo igual y
 * único; si hay duda, NO se empareja y el entrenador elige en la ficha.
 *
 * La llaman tres sitios, cada uno con su puerto a la base:
 *  - `app/api/atleta/emparejar/route.ts` — el «Ya lo he hecho» del paso
 *    «Añade a tu entrenador» de la app del atleta. EL CAMINO PRINCIPAL: le
 *    contesta en el acto. Sin sesión de entrenador → `puertoSinSesion`.
 *  - el cron diario (`pasadaDelCron`, `traida-automatica.ts`), antes de traer
 *    actividades: el respaldo para quien se quedó pendiente. → `puertoSinSesion`.
 *  - la ficha del atleta (`buscarAtletaEnIcu`, conexiones-actions.ts), con la
 *    sesión del entrenador → `puertoConSesion`.
 *
 * Siempre con la clave del entrenador: es lo único que lee esa lista.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import type { IcuCredential } from "@/lib/intervals/auth";
import { fetchIcuConnections } from "@/lib/intervals/connections";
import type { IcuErrorReason } from "@/lib/intervals/http";
import { relojDelAtleta, type IcuPlatformFlags, type RelojDelAtleta } from "@/lib/intervals/platforms";
import { saveIcuPlatforms } from "@/lib/intervals/queries";
import { fetchIcuRoster } from "@/lib/intervals/roster";
import {
  emparejarLote,
  type AtletaParaEmparejar,
  type EmparejadoIcu,
  type IcuRosterEntry,
} from "@/lib/intervals/roster-match";

/** Lo que el emparejado necesita de la base. */
export interface PuertoEmparejado {
  /** Nuestros atletas (con y sin id: los que tienen id dicen qué cuentas están cogidas). `null` = fallo. */
  leerAtletas(): Promise<AtletaParaEmparejar[] | null>;
  /** Escribe el id solo si la ficha sigue sin él. `true` = escrito. */
  enlazar(athleteId: string, icuAthleteId: string): Promise<boolean>;
  guardarPlataformas(athleteId: string, flags: IcuPlatformFlags): Promise<boolean>;
}

export type DesenlaceDelAtleta =
  | {
      athleteId: string;
      desenlace: "emparejado";
      entry: IcuRosterEntry;
      /** Sus plataformas recién leídas; `null` si no se pudieron leer. */
      flags: IcuPlatformFlags | null;
      plataformas: boolean;
    }
  | { athleteId: string; desenlace: "ya-emparejado" }
  /** Encajaba, pero otro llegó antes o la base no lo escribió. */
  | { athleteId: string; desenlace: "no-escrito" }
  | { athleteId: string; desenlace: "sin-emparejar"; resultado: Exclude<EmparejadoIcu, { estado: "encontrado" }> };

export type ResultadoEmparejado =
  /** `roster`: la lista leída (vacía si no hizo falta leerla), para que el entrenador elija si no hubo casamiento. */
  | { ok: true; atletas: DesenlaceDelAtleta[]; roster: IcuRosterEntry[] }
  | { ok: false; motivo: "base" }
  | { ok: false; motivo: "intervals"; reason: IcuErrorReason; mensaje: string; reintentarEnS?: number };

/**
 * Empareja a los pendientes (o solo a `soloAtleta`). Nunca lanza.
 *
 * Con `soloAtleta` se mira igualmente a TODOS para decidir (cuentas cogidas,
 * tocayos, dos fichas a la misma cuenta), pero solo se escribe la suya.
 */
export async function emparejarPendientes(input: {
  puerto: PuertoEmparejado;
  apiKey: string;
  soloAtleta?: string;
  fetchImpl?: typeof fetch;
}): Promise<ResultadoEmparejado> {
  const { puerto, apiKey, soloAtleta, fetchImpl } = input;
  try {
    const atletas = await puerto.leerAtletas();
    if (!atletas) return { ok: false, motivo: "base" };

    if (soloAtleta) {
      const el = atletas.find((a) => a.athleteId === soloAtleta);
      if (el?.icuAthleteId?.trim()) return { ok: true, atletas: [{ athleteId: soloAtleta, desenlace: "ya-emparejado" }], roster: [] };
    }
    const pendientes = atletas.filter((a) => !a.icuAthleteId?.trim());
    if (pendientes.length === 0 || (soloAtleta && !pendientes.some((a) => a.athleteId === soloAtleta))) {
      // Nada que buscar (o él no puede emparejarse solo, p. ej. una ficha de prueba): sin gastar cuota.
      return {
        ok: true,
        atletas: soloAtleta
          ? [{ athleteId: soloAtleta, desenlace: "sin-emparejar", resultado: { estado: "no-encontrado" } }]
          : [],
        roster: [],
      };
    }

    const roster = await fetchIcuRoster({ apiKey, fetchImpl });
    if (!roster.ok) {
      return {
        ok: false,
        motivo: "intervals",
        reason: roster.reason,
        mensaje: roster.message,
        ...(roster.retryAfterSeconds ? { reintentarEnS: roster.retryAfterSeconds } : {}),
      };
    }

    const credential: IcuCredential = { kind: "coach-key", apiKey };
    const salida: DesenlaceDelAtleta[] = [];
    for (const { athleteId, resultado } of emparejarLote(atletas, roster.data)) {
      if (soloAtleta && athleteId !== soloAtleta) continue;
      if (resultado.estado !== "encontrado") {
        salida.push({ athleteId, desenlace: "sin-emparejar", resultado });
        continue;
      }
      // Por nombre no se enlaza solo: el nombre lo escribe el atleta en su alta y,
      // con la clave global, un nombre copiado le daría las actividades de otro.
      // Queda como candidato para que lo confirme el entrenador.
      if (resultado.por === "nombre") {
        salida.push({ athleteId, desenlace: "sin-emparejar", resultado: { estado: "ambiguo", candidatos: [resultado.entry] } });
        continue;
      }
      const escrito = await puerto.enlazar(athleteId, resultado.entry.id);
      if (!escrito) {
        salida.push({ athleteId, desenlace: "no-escrito" });
        continue;
      }
      // Sus plataformas, ya: una petición más, y el «¿le llega al reloj?» deja de ser «nunca se miró».
      let plataformas = false;
      const con = await fetchIcuConnections({ icuAthleteId: resultado.entry.id, credential, fetchImpl });
      if (con.ok) plataformas = await puerto.guardarPlataformas(athleteId, con.data.flags);
      else console.error("[emparejado] plataformas", athleteId, con.reason);
      salida.push({
        athleteId,
        desenlace: "emparejado",
        entry: resultado.entry,
        flags: con.ok ? con.data.flags : null,
        plataformas,
      });
    }
    return { ok: true, atletas: salida, roster: roster.data };
  } catch (e) {
    console.error("[emparejado]", e instanceof Error ? e.message : "error desconocido");
    return { ok: false, motivo: "base" };
  }
}

/* ------------------------------------------- La respuesta al ATLETA */

/**
 * Lo que contesta `POST /api/atleta/emparejar` (contrato con la app del
 * atleta, `lib/intervals-icu/emparejar-con-entrenador.ts` de entrenos-atleta):
 *  - `emparejado` / `ya-emparejado`: su entrenador ya le ve. Con `reloj` si
 *    se pudieron leer sus plataformas.
 *  - `pendiente`: todavía no está en la lista del entrenador (no ha mandado la
 *    solicitud, o el entrenador no la ha aceptado).
 *  - `ambiguo`: está, pero no de forma inequívoca; lo termina el entrenador.
 *  - `limitado` / `error`.
 */
export type RespuestaEmparejarAtleta =
  | { resultado: "emparejado"; reloj?: RelojDelAtleta }
  | { resultado: "ya-emparejado" }
  | { resultado: "pendiente" }
  | { resultado: "ambiguo" }
  | { resultado: "limitado"; reintentarEnS?: number }
  | { resultado: "error" };

/** `ResultadoEmparejado` de UN atleta → lo que se le contesta. Pura. */
export function respuestaAlAtleta(r: ResultadoEmparejado, athleteId: string): RespuestaEmparejarAtleta {
  if (!r.ok) {
    if (r.motivo === "intervals" && r.reason === "rate-limited") {
      return { resultado: "limitado", ...(r.reintentarEnS ? { reintentarEnS: r.reintentarEnS } : {}) };
    }
    return { resultado: "error" };
  }
  const el = r.atletas.find((a) => a.athleteId === athleteId);
  if (!el) return { resultado: "pendiente" };
  switch (el.desenlace) {
    case "emparejado":
      return el.flags ? { resultado: "emparejado", reloj: relojDelAtleta(el.flags) } : { resultado: "emparejado" };
    case "ya-emparejado":
      return { resultado: "ya-emparejado" };
    case "no-escrito":
      return { resultado: "error" };
    case "sin-emparejar":
      return el.resultado.estado === "ambiguo" ? { resultado: "ambiguo" } : { resultado: "pendiente" };
  }
}

/* ------------------------------------------------------------- Puertos */

type Fila = {
  athlete_id?: string;
  id?: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  icu_athlete_id?: string | null;
  intervals_icu_athlete_id?: string | null;
};

function deFila(f: Fila): AtletaParaEmparejar {
  return {
    athleteId: String(f.athlete_id ?? f.id),
    firstName: f.first_name,
    lastName: f.last_name,
    email: f.email,
    icuAthleteId: (f.icu_athlete_id ?? f.intervals_icu_athlete_id)?.trim() || null,
  };
}

/**
 * Sin sesión: por las RPC con secreto de `20261025100000_icu_emparejado_automatico.sql`.
 * Los atletas de prueba (`is_test`) no salen como candidatos: nunca se emparejan solos.
 */
export function puertoSinSesion(supabase: Pick<SupabaseClient<Database>, "rpc">, secreto: string): PuertoEmparejado {
  return {
    async leerAtletas() {
      const { data, error } = await supabase.rpc("icu_emparejado_candidatos", { p_secret: secreto });
      if (error) {
        console.error("[emparejado] candidatos", error.message);
        return null;
      }
      return ((Array.isArray(data) ? data : []) as Fila[]).map(deFila);
    },
    async enlazar(athleteId, icuAthleteId) {
      const { data, error } = await supabase.rpc("icu_emparejado_enlazar", {
        p_secret: secreto,
        p_athlete_id: athleteId,
        p_icu_athlete_id: icuAthleteId,
      });
      if (error) console.error("[emparejado] enlazar", error.message);
      return !error && data === true;
    },
    async guardarPlataformas(athleteId, flags) {
      const { error } = await supabase.rpc("icu_emparejado_plataformas", {
        p_secret: secreto,
        p_athlete_id: athleteId,
        p_platforms: flags as unknown as Json,
      });
      if (error) console.error("[emparejado] plataformas", error.message);
      return !error;
    },
  };
}

/** Con la sesión del ENTRENADOR (la ficha): la RLS le deja ver y escribir solo a los suyos. */
export function puertoConSesion(supabase: SupabaseClient): PuertoEmparejado {
  return {
    async leerAtletas() {
      const { data, error } = await supabase
        .from("athletes")
        .select("id, first_name, last_name, email, intervals_icu_athlete_id");
      if (error) {
        console.error("[emparejado] athletes", error.message);
        return null;
      }
      return ((data ?? []) as Fila[]).map(deFila);
    },
    async enlazar(athleteId, icuAthleteId) {
      const { data, error } = await supabase
        .from("athletes")
        .update({ intervals_icu_athlete_id: icuAthleteId })
        .eq("id", athleteId)
        .or("intervals_icu_athlete_id.is.null,intervals_icu_athlete_id.eq.")
        .select("id");
      if (error) console.error("[emparejado] enlazar", error.message);
      return !error && Array.isArray(data) && data.length > 0;
    },
    async guardarPlataformas(athleteId, flags) {
      return (await saveIcuPlatforms(athleteId, flags, supabase)).ok;
    },
  };
}
