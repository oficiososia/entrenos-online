import "server-only";

/**
 * reloj-queries.ts — lo que el reloj de la Temporada (fase 9) lee y escribe
 * CON la sesión del entrenador: el ajuste «Semanas por delante»
 * (`periodizations.horizonte_semanas`), la cola del cron (`reloj_preparados`)
 * y los puertos de `relojDelPlan` (`lib/publish/envio-continuo.ts`) para un
 * plan, montados sobre el MISMO compositor que «Al reloj»
 * (`lib/publish/eventos-de-la-semana.ts`).
 *
 * FAIL-SOFT: sin la columna (42703/PGRST204) el ajuste se lee como «el de la
 * app» (2) y no se guarda; sin la tabla (42P01/PGRST205) la cola no se
 * escribe. Todo lo demás sigue igual que hoy.
 *
 * Lo llama `app/(app)/temporada/reloj-actions.ts`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { isMissingColumnError, isMissingRelationError } from "@/lib/errores-de-esquema";
import type { PeriodizationDetail } from "@/lib/periodization/queries";
import type { IcuCredential } from "@/lib/intervals/auth";
import { eventosDeLaSemana, LesionesIlegibles } from "@/lib/publish/eventos-de-la-semana";
import { leerEventosDeIcu, publishWeekToIcu } from "@/lib/publish/icu-client";
import type { IcuEvent } from "@/lib/publish/icu-payload";
import type { PuertosDelPlan } from "@/lib/publish/envio-continuo";
import { diaDelEvento, semanasDelReloj, semanasValidas, type VentanaDelReloj } from "./reloj";

type Error_ = { code?: string; message?: string } | null | undefined;

/** `periodizations.horizonte_semanas` del plan. null = sin ajuste, o la columna aún no existe. */
export async function leerSemanasPorDelante(
  supabase: SupabaseClient,
  periodizationId: string,
): Promise<{ semanas: number | null; disponible: boolean }> {
  const { data, error } = await supabase
    .from("periodizations")
    .select("horizonte_semanas")
    .eq("id", periodizationId)
    .maybeSingle();
  if (error) {
    if (!isMissingColumnError(error as never)) console.error("[reloj] horizonte_semanas", error.message);
    return { semanas: null, disponible: !isMissingColumnError(error as never) };
  }
  const v = (data as { horizonte_semanas?: number | null } | null)?.horizonte_semanas ?? null;
  return { semanas: semanasValidas(v) ? v : null, disponible: true };
}

/** Guarda el ajuste. `sin_columna` = la migración aún no está aplicada. */
export async function guardarSemanasPorDelante(
  supabase: SupabaseClient,
  periodizationId: string,
  semanas: number,
): Promise<{ ok: true } | { ok: false; motivo: "sin_columna" | "error" | "no_encontrado" }> {
  if (!semanasValidas(semanas)) return { ok: false, motivo: "error" };
  const { data, error } = await supabase
    .from("periodizations")
    .update({ horizonte_semanas: semanas } as never)
    .eq("id", periodizationId)
    .select("id");
  if (error) {
    if (isMissingColumnError(error as never)) return { ok: false, motivo: "sin_columna" };
    console.error("[reloj] guardar horizonte_semanas", error.message);
    return { ok: false, motivo: "error" };
  }
  return (data ?? []).length > 0 ? { ok: true } : { ok: false, motivo: "no_encontrado" };
}

/** Sin la tabla de la cola: no se escribe, en silencio. */
function faltaLaCola(error: Error_): boolean {
  return isMissingRelationError(error as never) || error?.code === "PGRST205";
}

/**
 * Deja lo compuesto en la cola del cron: lo nuevo o cambiado se (re)prepara
 * sin marca de mandado; lo que ya está en intervals.icu tal cual se marca
 * mandado; lo que ya no está en el plan (en esos días) se quita. Lo de antes
 * de hoy no se toca. Nunca lanza.
 *
 * Lo que se cambie DESPUÉS por otra puerta (la ficha, el grupo, el copiloto)
 * no lo re-prepara nadie: lo invalida la base (trigger
 * `reloj_invalidar_por_asignacion` de la 20261220170000, B9), que borra de la
 * cola lo de ese plan desde el día cambiado; vuelve al abrir la Temporada.
 */
export async function prepararEnLaCola(
  supabase: SupabaseClient,
  periodizationId: string,
  events: readonly IcuEvent[],
  v: VentanaDelReloj,
  enIcu: ReadonlySet<string>,
): Promise<void> {
  try {
    const { data, error } = await supabase
      .from("reloj_preparados" as never)
      .select("external_id, evento, enviado_en")
      .eq("periodization_id", periodizationId)
      .gte("fecha", v.desde)
      .lte("fecha", v.hasta);
    if (error) {
      if (!faltaLaCola(error)) console.error("[reloj] leer la cola", error.message);
      return;
    }
    const antes = new Map(
      ((data ?? []) as Array<{ external_id: string; evento: unknown; enviado_en: string | null }>).map((f) => [f.external_id, f]),
    );
    const ahora = new Date().toISOString();
    const filas = events.flatMap((e) => {
      const previa = antes.get(e.external_id);
      const igual = previa && JSON.stringify(previa.evento) === JSON.stringify(e);
      const yaEnIcu = enIcu.has(e.external_id);
      if (igual && (previa!.enviado_en || !yaEnIcu)) return [];
      return [
        {
          periodization_id: periodizationId,
          external_id: e.external_id,
          fecha: diaDelEvento(e),
          evento: e,
          ...(igual ? {} : { preparado_en: ahora }),
          enviado_en: yaEnIcu ? ahora : null,
        },
      ];
    });
    if (filas.length > 0) {
      const r = await supabase.from("reloj_preparados" as never).upsert(filas as never, { onConflict: "periodization_id,external_id" });
      if (r.error && !faltaLaCola(r.error)) console.error("[reloj] preparar", r.error.message);
    }
    const quedan = new Set(events.map((e) => e.external_id));
    const sobran = [...antes.keys()].filter((id) => !quedan.has(id));
    if (sobran.length > 0) {
      const r = await supabase
        .from("reloj_preparados" as never)
        .delete()
        .eq("periodization_id", periodizationId)
        .in("external_id", sobran);
      if (r.error && !faltaLaCola(r.error)) console.error("[reloj] quitar de la cola", r.error.message);
    }
  } catch (err) {
    console.error("[reloj] cola", err);
  }
}

/**
 * Los puertos de `relojDelPlan` para un plan ya leído (con su RLS) y su
 * enlace con intervals.icu.
 */
export function puertosDelPlan(input: {
  supabase: SupabaseClient;
  plan: PeriodizationDetail;
  hoy: string;
  icuAthleteId: string;
  credential: IcuCredential;
}): PuertosDelPlan {
  const { supabase, plan, hoy, icuAthleteId, credential } = input;
  return {
    async componer(semanas) {
      if ((plan.data_issues ?? []).length > 0) {
        return { ok: false, message: "No se pudo leer el plan entero: no mando nada a medias." };
      }
      const conFase = plan.mesocycles.flatMap((m) => m.microcycles.map((mc) => ({ ...mc, fase: m.phase?.name ?? null })));
      const events: IcuEvent[] = [];
      let fallidas = 0;
      const diasFallidos: string[] = [];
      try {
        for (const mc of semanasDelReloj(conFase, hoy, semanas)) {
          const r = await eventosDeLaSemana(supabase, mc.assignments, mc.fase, { athleteId: plan.athlete.id, quien: "entrenador" });
          events.push(...r.events);
          fallidas += Object.keys(r.fallidas).length;
          for (const a of mc.assignments) if (r.fallidas[a.id]) diasFallidos.push(a.scheduled_date);
        }
      } catch (err) {
        if (err instanceof LesionesIlegibles) return { ok: false, message: err.message };
        throw err;
      }
      return { ok: true, events, fallidas, diasFallidos };
    },
    async leer(v) {
      const r = await leerEventosDeIcu({ athleteId: icuAthleteId, oldest: v.desde, newest: v.hasta, credential });
      return r.ok ? { ok: true, eventos: r.eventos } : { ok: false, message: r.message };
    },
    async publicar(events) {
      const r = await publishWeekToIcu({ athleteId: icuAthleteId, events, credential });
      return r.ok ? { ok: true, eventos: r.eventos } : { ok: false, message: r.message };
    },
    preparar: (events, v, enIcu) => prepararEnLaCola(supabase, plan.id, events, v, enIcu),
  };
}
