import "server-only";

/**
 * Lee cómo va la importación de intervals.icu de los atletas DEL entrenador que
 * pregunta. La regla está en `estado-de-la-traida.ts` (puro); aquí solo se leen
 * los datos. Lo llaman el layout (el número junto a «Ajustes»), Inicio (el
 * aviso) y Ajustes › Integraciones (la lista): memoizado, una lectura por página.
 *
 * SOLO LOS SUYOS: la función de la base filtra por `coach_id = auth.uid()` y la
 * lista de atletas lleva además su `coach_id` escrito, porque la RLS también
 * deja ver los del club a su responsable y todos al super admin.
 *
 * Sin la migración 20261228100000 se pregunta atleta a atleta (`icu_status`) y
 * solo se sabe quién no ha dado su permiso. Nunca lanza: si no se puede leer,
 * `null`, y quien pinta no dice que todo va bien.
 */

import { cache } from "react";
import { cookies } from "next/headers";

import type { SupabaseClient } from "@supabase/supabase-js";

import { esSuperAdmin, getCurrentUser } from "@/lib/auth";
import {
  avisoDeImportacion,
  COOKIE_AVISO_OCULTO,
  DIAS_DE_COSTUMBRE,
  estadoDelAtleta,
  hayQueMirarSuCostumbre,
  ordenarEstados,
  sinLoOculto,
  type AtletaConectado,
  type AvisoDeImportacion,
  type EstadoDelAtleta,
} from "@/lib/intervals/estado-de-la-traida";
import { altaOauthHecha } from "@/lib/intervals/oauth";
import { esResultadoDeTraida } from "@/lib/intervals/resultado-de-la-traida";
import { hoyEnMadrid, shiftIso } from "@/lib/periodization/utils";
import { createClient } from "@/lib/supabase/server";

export interface ImportacionDeMisAtletas {
  /** Los que tienen intervals.icu enlazado. */
  estados: EstadoDelAtleta[];
  /** Los que no lo tienen: a esos no se les importa nada, y no es un fallo. */
  sinEnlazar: string[];
  /** ¿Está Nexo dada de alta en intervals.icu? */
  registroHecho: boolean;
}

interface FilaDeEstado {
  athlete_id: string;
  tiene_permiso: boolean;
  resultado: string | null;
  comprobado_en: string | null;
  desde: string | null;
  funciona_desde: string | null;
  ultima_ok_en: string | null;
  ultima_actividad: string | null;
}

/** El origen de lo que el atleta sube a mano desde su app: no llegó de intervals.icu. */
const SUBIDA_A_MANO = "NEXO_FIT";
const PAGINA = 1000;

const faltaLaFuncion = (e: { code?: string | null }) => e.code === "PGRST202" || e.code === "42883";

/** Sin la migración: el permiso y la última actividad, atleta a atleta. */
async function leerSinLaMigracion(supabase: SupabaseClient, ids: readonly string[]): Promise<FilaDeEstado[] | null> {
  const filas = await Promise.all(
    ids.map(async (id): Promise<FilaDeEstado | null> => {
      const [estado, ultima] = await Promise.all([
        supabase.rpc("icu_status", { p_athlete_id: id }),
        supabase
          .from("intervals_activities")
          .select("start_date_local")
          .eq("athlete_id", id)
          .or(`source.is.null,source.neq.${SUBIDA_A_MANO}`)
          .order("start_date_local", { ascending: false })
          .limit(1),
      ]);
      if (estado.error || ultima.error) {
        console.error("[importacion.estado] sin migración", id, (estado.error ?? ultima.error)!.message);
        return null;
      }
      const fila = (Array.isArray(estado.data) ? estado.data[0] : null) as { has_token?: boolean } | null;
      return {
        athlete_id: id,
        tiene_permiso: fila?.has_token === true,
        resultado: null,
        comprobado_en: null,
        desde: null,
        funciona_desde: null,
        ultima_ok_en: null,
        ultima_actividad: (ultima.data as Array<{ start_date_local: string }>)[0]?.start_date_local ?? null,
      };
    }),
  );
  return filas.some((f) => f === null) ? null : (filas as FilaDeEstado[]);
}

/** Todas las páginas de una consulta (PostgREST corta en mil sin avisar). `null` si falla. */
async function todas<T>(que: string, pagina: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[] | null> {
  const out: T[] = [];
  for (let i = 0; ; i += PAGINA) {
    const { data, error } = await pagina(i, i + PAGINA - 1);
    if (error) {
      console.error(`[importacion.estado] ${que}`, error.message);
      return null;
    }
    const filas = (data ?? []) as T[];
    out.push(...filas);
    if (filas.length < PAGINA) return out;
  }
}

/** Sus días con actividad y los que dio por hechos él, para los que llevan días callados. */
async function leerCostumbre(
  supabase: SupabaseClient,
  ids: readonly string[],
  hoy: string,
): Promise<Map<string, { con: string[]; aMano: string[] }>> {
  const out = new Map(ids.map((id) => [id, { con: [] as string[], aMano: [] as string[] }]));
  if (ids.length === 0) return out;
  const desde = shiftIso(hoy, -DIAS_DE_COSTUMBRE);
  type Hecha = { scheduled_date: string; microcycles: { mesocycles: { periodizations: { athlete_id: string } } } };
  const [actividades, hechas] = await Promise.all([
    todas<{ athlete_id: string; start_date_local: string; source: string | null }>("actividades", (a, b) =>
      supabase
        .from("intervals_activities")
        .select("athlete_id, start_date_local, source")
        .in("athlete_id", ids)
        .gte("start_date_local", desde)
        .order("id")
        .range(a, b),
    ),
    todas<Hecha>("hechas", (a, b) =>
      supabase
        .from("workout_assignments")
        .select("scheduled_date, microcycles!inner(mesocycles!inner(periodizations!inner(athlete_id)))")
        .in("microcycles.mesocycles.periodizations.athlete_id", ids)
        // Solo lo que marcó ÉL: lo que marca el entrenador no prueba que entrenara.
        .eq("status", "completed")
        .eq("completed_by", "athlete")
        .gte("scheduled_date", desde)
        .order("id")
        .range(a, b),
    ),
  ]);
  // Si una falla no hay costumbre que valga: sin prueba, no se avisa.
  if (!actividades || !hechas) return out;
  for (const f of actividades) {
    const suyo = out.get(f.athlete_id);
    (f.source === SUBIDA_A_MANO ? suyo?.aMano : suyo?.con)?.push(f.start_date_local.slice(0, 10));
  }
  for (const f of hechas) out.get(f.microcycles.mesocycles.periodizations.athlete_id)?.aMano.push(f.scheduled_date);
  return out;
}

export async function leerImportacion(
  supabase: SupabaseClient,
  coachId: string,
  hoy: string = hoyEnMadrid(),
): Promise<ImportacionDeMisAtletas | null> {
  try {
    const [atletas, rpc] = await Promise.all([
      supabase
        .from("athletes")
        .select("id, first_name, last_name, intervals_icu_athlete_id")
        .eq("coach_id", coachId)
        .eq("is_active", true)
        .eq("is_test", false)
        .order("first_name"),
      supabase.rpc("icu_estado_de_mis_atletas"),
    ]);
    if (atletas.error) {
      console.error("[importacion.estado] atletas", atletas.error.message);
      return null;
    }
    const fichas = (atletas.data ?? []) as Array<{ id: string; first_name: string; last_name: string | null; intervals_icu_athlete_id: string | null }>;
    const nombre = (f: { first_name: string; last_name: string | null }) => `${f.first_name} ${f.last_name ?? ""}`.trim();
    const enlazados = fichas.filter((f) => f.intervals_icu_athlete_id?.trim());

    let filas: FilaDeEstado[] | null;
    if (!rpc.error) filas = (rpc.data ?? []) as FilaDeEstado[];
    else if (faltaLaFuncion(rpc.error)) filas = await leerSinLaMigracion(supabase, enlazados.map((f) => f.id));
    else {
      console.error("[importacion.estado] icu_estado_de_mis_atletas", rpc.error.message);
      filas = null;
    }
    if (!filas) return null;

    const porId = new Map(filas.map((f) => [f.athlete_id, f]));
    const conectados = enlazados.flatMap((ficha): AtletaConectado[] => {
      const f = porId.get(ficha.id);
      if (!f) return [];
      return [
        {
          athleteId: ficha.id,
          nombre: nombre(ficha),
          tienePermiso: f.tiene_permiso,
          ultima:
            esResultadoDeTraida(f.resultado) && f.comprobado_en && f.desde
              ? { resultado: f.resultado, comprobadoEn: f.comprobado_en, desde: f.desde, funcionaDesde: f.funciona_desde, ultimaOkEn: f.ultima_ok_en }
              : null,
          ultimaActividad: f.ultima_actividad?.slice(0, 10) ?? null,
        },
      ];
    });

    const costumbre = await leerCostumbre(supabase, conectados.filter((a) => hayQueMirarSuCostumbre(a, hoy)).map((a) => a.athleteId), hoy);
    return {
      estados: ordenarEstados(
        conectados.map((a) => {
          const c = costumbre.get(a.athleteId);
          return estadoDelAtleta({ ...a, diasConActividad: c?.con, diasEntrenadosAMano: c?.aMano }, hoy);
        }),
      ),
      sinEnlazar: fichas.filter((f) => !f.intervals_icu_athlete_id?.trim()).map(nombre),
      // Si ya hay alguien con permiso, el alta existe aunque a esta app le falte la variable.
      registroHecho: altaOauthHecha() || conectados.some((a) => a.tienePermiso),
    };
  } catch (e) {
    console.error("[importacion.estado]", e instanceof Error ? e.message : "error");
    return null;
  }
}

/** La del entrenador con sesión, una vez por página. */
export const leerImportacionDeMisAtletas = cache(async (): Promise<ImportacionDeMisAtletas | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  return leerImportacion((await createClient()) as unknown as SupabaseClient, user.id);
});

/** El aviso que toca enseñar ahora, ya sin lo que ocultó. */
export const leerAvisoDeImportacion = cache(async (): Promise<AvisoDeImportacion | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  // Quién administra Nexo solo cambia el texto mientras falta el registro.
  const [lectura, administra] = await Promise.all([leerImportacionDeMisAtletas(), altaOauthHecha() ? false : esSuperAdmin()]);
  if (!lectura) return null;
  const aviso = avisoDeImportacion(lectura.estados, lectura.registroHecho, administra);
  return aviso ? sinLoOculto(aviso, (await cookies()).get(COOKIE_AVISO_OCULTO)?.value, user.id) : null;
});
