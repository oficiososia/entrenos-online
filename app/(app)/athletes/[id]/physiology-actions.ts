"use server";

/**
 * Server actions de la FC del atleta (`athlete_physiology.threshold_hr` y
 * `max_hr`): la edición a mano de la fila FC (`upsertAthleteHeartRates`) y el
 * botón «Usar» de la FC del histórico (`usarFcDelHistorico`). Finas: validan y
 * delegan en `guardarFc` (`lib/athletes/guardar-fc-core.ts`), el único camino
 * de escritura de la FC — upsert parcial, historial y recálculo del TSS.
 *
 * Existen aparte de `upsertAthleteThreshold` (athletes/actions.ts) porque el
 * resto de la fila de `athlete_physiology` lo alimenta ese espejo de
 * `athlete_thresholds`.
 *
 * Las llaman components/athletes/athlete-thresholds-card.tsx y
 * components/athletes/fc-del-historico.tsx.
 */

import { revalidatePath } from "next/cache";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { guardarFc, type ResultadoGuardarFc, type ValoresFc } from "@/lib/athletes/guardar-fc-core";
import { comprobarVigenteDesde, hoyUtc } from "@/lib/athletes/umbrales-con-fecha";

export type ResultadoFc = ResultadoGuardarFc;

/**
 * Entero en lpm entre 30 y 260, o `null`; y «desde» un día que no sea futuro.
 * Devuelve el error, o `null` si vale.
 */
function validar(valores: ValoresFc, vigenteDesde: string | null | undefined): string | null {
  const fechaMala = comprobarVigenteDesde(vigenteDesde, hoyUtc());
  if (fechaMala) return fechaMala;
  for (const [label, value] of [
    ["FC umbral", valores.thresholdHr],
    ["FC máxima", valores.maxHr],
  ] as const) {
    if (value == null) continue;
    if (!Number.isInteger(value) || value < 30 || value > 260) {
      return `${label} no válida. Usa un entero entre 30 y 260 lpm.`;
    }
  }
  return null;
}

function revalidar(athleteId: string): void {
  // La ficha entera: su cabecera y todas sus pestañas (PMC, Carga…).
  revalidatePath(`/athletes/${athleteId}`, "layout");
}

/**
 * Guarda la FC umbral / FC máxima que el entrenador teclea. `null` vacía el
 * campo (la FC no tiene otro alimentador en la app del entrenador). Si cambia
 * la FC umbral, recalcula el TSS de todas sus actividades.
 */
export async function upsertAthleteHeartRates(input: {
  athleteId: string;
  thresholdHr: number | null;
  maxHr: number | null;
  /** Desde qué día vale (YYYY-MM-DD). Ausente = hoy. */
  vigenteDesde?: string | null;
}): Promise<ResultadoFc> {
  const valores = { thresholdHr: input.thresholdHr, maxHr: input.maxHr };
  const invalido = validar(valores, input.vigenteDesde);
  if (invalido) return { ok: false, error: invalido };

  const user = await requireCoach();
  const supabase = await createClient();
  const r = await guardarFc(supabase, {
    athleteId: input.athleteId,
    userId: user.id,
    valores,
    modo: "escribir",
    vigenteDesde: input.vigenteDesde,
  });
  if (r.ok) revalidar(input.athleteId);
  return r;
}

/**
 * «Usar» la FC del histórico: guarda SOLO los campos que siguen vacíos (nunca
 * pisa: lo comprueba `guardarFc` contra lo guardado ahora), lo anota en el
 * historial de la ficha y recalcula el TSS.
 */
export async function usarFcDelHistorico(input: {
  athleteId: string;
  thresholdHr: number | null;
  maxHr: number | null;
  /** Desde qué día vale (YYYY-MM-DD). Ausente = hoy. */
  vigenteDesde?: string | null;
}): Promise<ResultadoFc> {
  const valores = { thresholdHr: input.thresholdHr, maxHr: input.maxHr };
  if (valores.thresholdHr == null && valores.maxHr == null) {
    return { ok: false, error: "No hay FC del histórico que usar." };
  }
  const invalido = validar(valores, input.vigenteDesde);
  if (invalido) return { ok: false, error: invalido };

  const user = await requireCoach();
  const supabase = await createClient();
  const r = await guardarFc(supabase, {
    athleteId: input.athleteId,
    userId: user.id,
    valores,
    modo: "solo-vacios",
    vigenteDesde: input.vigenteDesde,
  });
  if (r.ok) revalidar(input.athleteId);
  return r;
}
