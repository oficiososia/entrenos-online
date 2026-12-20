"use server";

/**
 * reloj-actions.ts — el reloj de la Temporada del atleta (fase 9): su estado
 * para la cabecera («En el reloj hasta el 3 ene»), «Enviar ahora» y el ajuste
 * «Semanas por delante». Fino: auth + lee + delega en
 * `lib/publish/envio-continuo.ts` (la orquestación) y
 * `lib/temporada/reloj-queries.ts` (BD y puertos).
 *
 * Al leer el estado también deja PREPARADO en la cola lo compuesto, para que
 * el cron (`app/api/cron/reloj/route.ts`) lo mande sin sesión.
 *
 * Lo llama `components/temporada/estado-del-reloj.tsx`.
 */

import { revalidatePath } from "next/cache";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchPeriodizationById } from "@/lib/periodization/queries";
import { fetchIcuLinkStatus } from "@/lib/intervals/queries";
import { resolveIcuCredential } from "@/lib/intervals/credentials";
import { hoyEnMadrid } from "@/lib/periodization/utils";
import { relojDelPlan } from "@/lib/publish/envio-continuo";
import { fraseDelReloj, semanasPorDelante, semanasValidas } from "@/lib/temporada/reloj";
import { guardarSemanasPorDelante, leerSemanasPorDelante, puertosDelPlan } from "@/lib/temporada/reloj-queries";

export type EstadoDelRelojResult =
  | {
      ok: true;
      frase: string;
      conectado: boolean;
      /** Semanas efectivas (1–8) y si el ajuste se puede guardar (la columna existe). */
      semanas: number;
      ajustable: boolean;
      porEnviar: number;
      enviadas: number;
      fallidas: number;
    }
  | { ok: false; message: string };

async function elReloj(periodizationId: string, enviar: boolean): Promise<EstadoDelRelojResult> {
  await requireCoach();
  const supabase = await createClient();
  let plan;
  try {
    plan = await fetchPeriodizationById(periodizationId);
  } catch (err) {
    console.error("[reloj] fetchPeriodizationById", err);
    return { ok: false, message: "No se pudo leer el plan. Inténtalo de nuevo en unos segundos." };
  }
  if (!plan) return { ok: false, message: "Plan no encontrado." };

  const ajuste = await leerSemanasPorDelante(supabase, periodizationId);
  const semanas = semanasPorDelante(ajuste.semanas);
  const base = { semanas, ajustable: ajuste.disponible, porEnviar: 0, enviadas: 0, fallidas: 0 };

  const icu = await fetchIcuLinkStatus(plan.athlete.id);
  const { credential } = icu.icuAthleteId ? await resolveIcuCredential(plan.athlete.id) : { credential: null };
  if (!icu.icuAthleteId || !credential) {
    return { ok: true, frase: fraseDelReloj({ tipo: "sin_conexion" }), conectado: false, ...base };
  }

  const hoy = hoyEnMadrid();
  const r = await relojDelPlan(puertosDelPlan({ supabase, plan, hoy, icuAthleteId: icu.icuAthleteId, credential }), {
    hoy,
    semanas,
    enviar,
  });
  if (!r.ok) return { ok: false, message: r.message };
  return {
    ok: true,
    frase: r.frase,
    conectado: true,
    ...base,
    porEnviar: r.porEnviar,
    enviadas: r.enviadas,
    fallidas: r.fallidas,
  };
}

/** El estado de la cabecera. No manda nada a intervals.icu (solo lee). */
export async function leerElReloj(periodizationId: string): Promise<EstadoDelRelojResult> {
  await requireCoach();
  return elReloj(periodizationId, false);
}

/** «Enviar ahora»: manda lo del horizonte que falta o cambió. Idempotente. */
export async function enviarElRelojAhora(periodizationId: string): Promise<EstadoDelRelojResult> {
  await requireCoach();
  return elReloj(periodizationId, true);
}

/** «Semanas por delante» (1–8). */
export async function guardarSemanasDelReloj(
  periodizationId: string,
  semanas: number,
): Promise<{ ok: true } | { ok: false; message: string }> {
  await requireCoach();
  if (!semanasValidas(semanas)) return { ok: false, message: "Elige entre 1 y 8 semanas." };
  const r = await guardarSemanasPorDelante(await createClient(), periodizationId, semanas);
  if (r.ok) {
    revalidatePath("/temporada/atleta/[id]", "page");
    return { ok: true };
  }
  if (r.motivo === "sin_columna") return { ok: false, message: "Aún no se puede cambiar: falta actualizar la base de datos." };
  if (r.motivo === "no_encontrado") return { ok: false, message: "Plan no encontrado." };
  return { ok: false, message: "No se pudo guardar. Inténtalo de nuevo." };
}
