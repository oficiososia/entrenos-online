"use server";

/**
 * propose-actions.ts — el lado "PROPONE" de las capacidades que hasta hoy solo
 * se podían pedir por chat.
 *
 * Contrato Modo B, igual que las tools del copiloto: estas actions LEEN y
 * CALCULAN, pero NO ESCRIBEN NADA. Devuelven exactamente la misma forma de
 * propuesta que consumen las cards (`GlobalVolumeAdjustCard`,
 * `InverseToggleCard`, `FotoProposalCard`), así que la pantalla enseña el
 * antes→después con números y el coach confirma. La ESCRITURA sigue siendo la
 * de siempre, sin duplicar: `applyGlobalVolumeAdjustment`,
 * `setPeriodizationInverse` y `upsertMicrocycleZoneTargets` (foto-actions.ts).
 *
 * Capa fina a propósito (canon del repo: `app/` solo enruta): auth + validación
 * + delegar en `lib/periodization/propuestas-de-plan.ts`, que es donde vive la
 * lógica y donde está el test.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  esFormaDeZona,
  leerCapacidadesDelPlan,
  proponerFormaDeZonas,
  proponerInversa,
  proponerVolumenGlobal,
  type CapacidadesDelPlan,
  type PropuestaDeFormaDeZonas,
  type PropuestaDeInversa,
  type PropuestaDeVolumenGlobal,
} from "@/lib/periodization/propuestas-de-plan";

const UUID = z.string().uuid({ message: "ID de plan inválido." });
const FECHA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "Fecha inválida.");
const FASE = z.enum(["base", "build", "peak", "race"]);

/**
 * Una excepción inesperada dentro de una server action llega al cliente como una
 * promesa que revienta con un mensaje genérico —o, peor, que no se resuelve
 * nunca— y la pantalla se queda en «cargando…» para siempre. Aquí se convierte
 * en un `{ ok: false, error }` que la barra SÍ puede enseñar.
 *
 * Los throws de control de flujo de Next (`redirect()`, `notFound()`) llevan un
 * `digest` propio y se dejan pasar: si la sesión ha caducado, el coach tiene que
 * acabar en el login, no leyendo un error dentro de una barra de herramientas.
 */
function esControlDeFlujoDeNext(e: unknown): boolean {
  const digest = (e as { digest?: unknown } | null)?.digest;
  return (
    typeof digest === "string" &&
    /^NEXT_(REDIRECT|NOT_FOUND|HTTP_ERROR)/u.test(digest)
  );
}

async function conFalloVisible<T>(
  etiqueta: string,
  fn: () => Promise<T>,
): Promise<T | { ok: false; error: string }> {
  try {
    return await fn();
  } catch (e) {
    if (esControlDeFlujoDeNext(e)) throw e;
    console.error(`[${etiqueta}]`, e);
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

export type ResultadoDePropuesta<T> =
  { ok: true; propuesta: T } | { ok: false; error: string };

/* -------------------------------------------------------------------------- */
/* Qué se puede hacer hoy con este plan                                       */
/* -------------------------------------------------------------------------- */

/**
 * Lo llama la página (servidor) ANTES de pintar los controles, para que ninguno
 * se ofrezca sabiendo ya que no puede funcionar. Ante un fallo devuelve el
 * fallo: la barra enseña que la consulta falló, no un "no hay nada que hacer".
 */
export async function fetchCapacidadesDelPlan(
  periodizationId: string,
): Promise<
  { ok: true; capacidades: CapacidadesDelPlan } | { ok: false; error: string }
> {
  return conFalloVisible("fetchCapacidadesDelPlan", async () => {
    await requireCoach();
    const id = UUID.safeParse(periodizationId);
    if (!id.success) return { ok: false, error: "ID de plan inválido." };

    const supabase = await createClient();
    const r = await leerCapacidadesDelPlan(supabase, id.data);
    return r.ok
      ? { ok: true, capacidades: r.valor }
      : { ok: false, error: r.error };
  });
}

/* -------------------------------------------------------------------------- */
/* 1) Volumen global                                                          */
/* -------------------------------------------------------------------------- */

const entradaDeVolumen = z
  .object({
    periodizationId: UUID,
    alcance: z.enum(["remaining_weeks", "phase", "date_range"]),
    deltaPct: z
      .number()
      .min(-60, "No se puede bajar más de un 60% de una vez.")
      .max(60, "No se puede subir más de un 60% de una vez.")
      .refine((v) => v !== 0, "Elige cuánto quieres subir o bajar."),
    fase: FASE.nullish(),
    desde: FECHA.nullish(),
    hasta: FECHA.nullish(),
    disciplineCode: z.enum(["natacion", "ciclismo", "carrera"]).nullish(),
  })
  .refine((v) => v.alcance !== "phase" || v.fase != null, {
    message: "Elige la fase a la que se aplica.",
  })
  .refine(
    (v) => v.alcance !== "date_range" || (v.desde != null && v.hasta != null),
    {
      message: "Elige las fechas de inicio y fin.",
    },
  );

export async function proposeGlobalVolume(
  input: z.input<typeof entradaDeVolumen>,
): Promise<ResultadoDePropuesta<PropuestaDeVolumenGlobal>> {
  return conFalloVisible("proposeGlobalVolume", async () => {
    await requireCoach();
    const parsed = entradaDeVolumen.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Datos inválidos.",
      };
    }

    const supabase = await createClient();
    const r = await proponerVolumenGlobal(
      supabase,
      parsed.data.periodizationId,
      {
        alcance: parsed.data.alcance,
        deltaPct: parsed.data.deltaPct,
        fase: parsed.data.fase ?? null,
        desde: parsed.data.desde ?? null,
        hasta: parsed.data.hasta ?? null,
        disciplineCode: parsed.data.disciplineCode ?? null,
      },
    );
    return r.ok
      ? { ok: true, propuesta: r.valor }
      : { ok: false, error: r.error };
  });
}

/* -------------------------------------------------------------------------- */
/* 2) Periodización inversa                                                   */
/* -------------------------------------------------------------------------- */

export async function proposeInverse(input: {
  periodizationId: string;
  activar: boolean;
}): Promise<ResultadoDePropuesta<PropuestaDeInversa>> {
  return conFalloVisible("proposeInverse", async () => {
    await requireCoach();
    const id = UUID.safeParse(input.periodizationId);
    if (!id.success) return { ok: false, error: "ID de plan inválido." };
    if (typeof input.activar !== "boolean") {
      return { ok: false, error: "Hay que decir si se activa o se desactiva." };
    }

    const supabase = await createClient();
    const r = await proponerInversa(supabase, id.data, input.activar);
    return r.ok
      ? { ok: true, propuesta: r.valor }
      : { ok: false, error: r.error };
  });
}

/* -------------------------------------------------------------------------- */
/* 3) Forma del % de zona                                                     */
/* -------------------------------------------------------------------------- */

export async function proposeZoneShape(input: {
  periodizationId: string;
  forma: string;
  fase?: string | null;
  fuerza?: number;
}): Promise<ResultadoDePropuesta<PropuestaDeFormaDeZonas>> {
  return conFalloVisible("proposeZoneShape", async () => {
    await requireCoach();
    const id = UUID.safeParse(input.periodizationId);
    if (!id.success) return { ok: false, error: "ID de plan inválido." };
    if (!esFormaDeZona(input.forma)) {
      return { ok: false, error: "Esa forma de reparto no existe." };
    }

    let fase: "base" | "build" | "peak" | "race" | null = null;
    if (input.fase != null && input.fase !== "") {
      const f = FASE.safeParse(input.fase);
      if (!f.success) return { ok: false, error: "Esa fase no existe." };
      fase = f.data;
    }

    const fuerzaCheck = z
      .number()
      .min(0)
      .max(1)
      .optional()
      .safeParse(input.fuerza);
    if (!fuerzaCheck.success) {
      return {
        ok: false,
        error: "La fuerza del ajuste tiene que estar entre 0 y 1.",
      };
    }

    const supabase = await createClient();
    const r = await proponerFormaDeZonas(supabase, id.data, {
      forma: input.forma,
      fase,
      fuerza: fuerzaCheck.data,
    });
    return r.ok
      ? { ok: true, propuesta: r.valor }
      : { ok: false, error: r.error };
  });
}
