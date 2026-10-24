/**
 * EL GUARDADO DE LA FC del atleta (`athlete_physiology.threshold_hr` y
 * `max_hr`) por el entrenador: el ÚNICO camino, lo use la edición a mano de la
 * ficha o el botón «Usar» de la FC del histórico. Hace tres cosas:
 *
 * 1. **Upsert PARCIAL**: solo las dos columnas de FC. El resto de la fila
 *    (FTP, ritmo, CSS) lo alimenta `upsertAthleteThreshold` como espejo de
 *    `athlete_thresholds`; un guardado de fila completa lo pisaría.
 * 2. **Historial**: cada valor nuevo queda en `athlete_field_history` con
 *    `updated_by_role = 'coach'` (la policy `afh_coach_all` deja insertar al
 *    entrenador del atleta). Vaciar un campo NO deja fila: `new_value` es
 *    NOT NULL. Si el historial falla, la FC ya está guardada: se registra y se
 *    dice, no se deshace.
 * 3. **Recalcula el TSS** si cambió la FC UMBRAL (es el denominador del hrTSS,
 *    `lib/actividades/metrics.ts`). La FC máxima no entra en ninguna fórmula de
 *    TSS: si solo cambia ella, no se recalcula nada. Antes guardar la FC desde
 *    la ficha no recalculaba y había que pulsar «Recalcular TSS».
 * 4. **Con fecha** (2026-10-16): el cambio deja su foto en el historial de
 *    umbrales (lo hace la base sola) y cada actividad se recalcula con la FC
 *    de SU día. `vigenteDesde` (por defecto hoy) adelanta la foto al día del
 *    test (`fecharUmbral`, solo las columnas que cambian).
 *
 * Dos modos: `escribir` (lo que el entrenador teclea; `null` vacía) y
 * `solo-vacios` («Usar» la FC del histórico: NUNCA pisa un valor guardado, y lo
 * comprueba aquí, en el servidor, contra lo que hay AHORA — la ficha pudo
 * cambiar entre que se pintó la propuesta y se pulsó).
 *
 * Recibe el cliente. Lo llaman las actions de `app/(app)/athletes/[id]/physiology-actions.ts`.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import { recalcularTssDelAtleta } from "./recalcular-tss";
import type { TssRecalculo } from "./threshold-sync";
import { mensajeSinFechar } from "./umbrales-con-fecha";
import { fecharUmbral } from "./umbrales-con-fecha-core";

export interface ValoresFc {
  thresholdHr: number | null;
  maxHr: number | null;
}

export type ModoGuardarFc = "escribir" | "solo-vacios";

export type ResultadoGuardarFc =
  | {
      ok: true;
      /** Lo que queda guardado. */
      guardado: ValoresFc;
      tss: TssRecalculo;
      /** `false` = la FC se guardó pero el historial no se pudo anotar. */
      historialAnotado: boolean;
    }
  | { ok: false; error: string };

const COLUMNA: Record<keyof ValoresFc, "threshold_hr" | "max_hr"> = {
  thresholdHr: "threshold_hr",
  maxHr: "max_hr",
};

const vacio = (v: number | null): boolean => v == null || v <= 0;

export async function guardarFc(
  supabase: SupabaseClient<Database>,
  input: {
    athleteId: string;
    userId: string;
    valores: ValoresFc;
    modo: ModoGuardarFc;
    /** Desde qué día vale (YYYY-MM-DD, ya validado). Ausente = hoy. */
    vigenteDesde?: string | null;
    /** `false` = no recalcular el TSS (lo hará quien llama, una vez, al final). Por defecto sí. */
    recalcular?: boolean;
  },
): Promise<ResultadoGuardarFc> {
  const { athleteId, userId, valores, modo, vigenteDesde } = input;

  // RLS solo deja ver los atletas del entrenador: si no sale, no es suyo. Y lo
  // guardado hace falta para no pisar, para el historial y para saber si
  // cambia el TSS: sin poder leerlo no se escribe a ciegas.
  const [atletaRes, fisioRes] = await Promise.all([
    supabase.from("athletes").select("id").eq("id", athleteId).maybeSingle(),
    supabase
      .from("athlete_physiology")
      .select("threshold_hr, max_hr")
      .eq("athlete_id", athleteId)
      .maybeSingle(),
  ]);
  if (atletaRes.error || fisioRes.error) {
    console.error("[guardarFc:lectura]", atletaRes.error ?? fisioRes.error);
    return { ok: false, error: "No hemos podido leer la FC que tiene guardada." };
  }
  if (!atletaRes.data) return { ok: false, error: "Atleta no encontrado o sin permiso." };

  const antes: ValoresFc = {
    thresholdHr: fisioRes.data?.threshold_hr ?? null,
    maxHr: fisioRes.data?.max_hr ?? null,
  };

  let despues: ValoresFc;
  if (modo === "escribir") {
    despues = { ...valores };
  } else {
    despues = {
      thresholdHr: vacio(antes.thresholdHr) && valores.thresholdHr != null ? valores.thresholdHr : antes.thresholdHr,
      maxHr: vacio(antes.maxHr) && valores.maxHr != null ? valores.maxHr : antes.maxHr,
    };
    if (despues.thresholdHr === antes.thresholdHr && despues.maxHr === antes.maxHr) {
      return { ok: false, error: "La FC ya está puesta en la ficha: no se pisa." };
    }
    if (despues.thresholdHr != null && despues.maxHr != null && despues.thresholdHr >= despues.maxHr) {
      return { ok: false, error: "La FC umbral quedaría por encima de la máxima: no se guarda." };
    }
  }

  const cambiados = (Object.keys(COLUMNA) as Array<keyof ValoresFc>).filter((k) => despues[k] !== antes[k]);
  if (cambiados.length === 0) {
    return {
      ok: true,
      guardado: antes,
      tss: { estado: "sin_cambio", motivo: "la FC no ha cambiado." },
      historialAnotado: true,
    };
  }

  const { error } = await supabase.from("athlete_physiology").upsert(
    {
      athlete_id: athleteId,
      threshold_hr: despues.thresholdHr,
      max_hr: despues.maxHr,
      updated_at: new Date().toISOString(),
      updated_by: userId,
    },
    { onConflict: "athlete_id" },
  );
  if (error) {
    console.error("[guardarFc:upsert]", error);
    return { ok: false, error: "No hemos podido guardar la FC." };
  }

  // El historial: una fila por valor nuevo (vaciar no deja fila: NOT NULL).
  const filas = cambiados
    .filter((k) => despues[k] != null)
    .map((k) => ({
      athlete_id: athleteId,
      field_name: COLUMNA[k],
      old_value: antes[k],
      new_value: despues[k] as number,
      updated_by: userId,
      updated_by_role: "coach",
    }));
  let historialAnotado = true;
  if (filas.length > 0) {
    const { error: errHist } = await supabase.from("athlete_field_history").insert(filas);
    if (errHist) {
      historialAnotado = false;
      registrarError("atletas.historial_fc", errHist, { userId, contexto: { athleteId, campos: cambiados } });
    }
  }

  const fechada = await fecharUmbral(
    supabase,
    athleteId,
    vigenteDesde,
    cambiados.map((k) => COLUMNA[k]),
  );
  if (!fechada.ok) {
    return { ok: false, error: mensajeSinFechar("La FC", vigenteDesde as string) };
  }

  const tss: TssRecalculo = input.recalcular === false
    ? { estado: "sin_cambio", motivo: "el recálculo lo hace quien guarda, al final." }
    : cambiados.includes("thresholdHr")
    ? await recalcularTssDelAtleta(supabase, athleteId, "guardarFc")
    : { estado: "sin_cambio", motivo: "la FC máxima no entra en el TSS." };

  return { ok: true, guardado: despues, tss, historialAnotado };
}
