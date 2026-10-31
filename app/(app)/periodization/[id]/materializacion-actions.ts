"use server";

/**
 * materializacion-actions.ts — el horizonte AVISA al abrir el plan y solo
 * ESCRIBE cuando el entrenador pulsa «Rellenar» (Funciona-3: «que avise
 * automático, pero que no se haga automático sin aviso»).
 *
 *  · `semanasDelHorizontePorRellenar` — SOLO LEE. La llamaba el aviso de
 *    semanas vacías de la pantalla del plan, retirada el 15-oct-2026: HOY NO
 *    TIENE LLAMANTE. El horizonte está apagado (variable sin poner y 0 planes
 *    con `horizonte_activo`); si se enciende, su aviso necesita sitio en la
 *    temporada del atleta.
 *  · `rellenarSemanasDelHorizonte` — ESCRIBE, a petición, solo las semanas que
 *    él vio y que sigan vacías, con la guarda de las semanas del entrenador del
 *    motor y registrado para «Deshacer» (lotes-deshacer.ts).
 *
 * Acciones finas: el porqué (incluido por qué esto no es un cron) está en
 * lib/periodization/materializacion-automatica.ts.
 *
 * SE QUEDAN SIN LLAMANTE A PROPÓSITO (revisado el 16-oct-2026): son la única
 * entrada de una función con interruptor —`MOTOR_HORIZONTE_MATERIALIZACION`,
 * lib/periodization/doctrina-horizonte.ts—. Con él encendido el motor solo
 * escribe las semanas del horizonte y alguien tiene que rellenar las que
 * llegan: estas dos. Encenderlo exige antes darle sitio al aviso.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  detectarSemanasDelHorizonte,
  materializarSemanasDelHorizonte,
} from "@/lib/periodization/materializacion-automatica";
import { conLote } from "@/lib/periodization/lotes-deshacer";

const UUID = z.string().uuid({ message: "ID inválido." });

/** Lo que el aviso necesita. Nunca un error: ante un fallo, «nada que avisar». */
export interface SemanasDelHorizonte {
  ids: string[];
  weekStarts: string[];
}

const NADA: SemanasDelHorizonte = { ids: [], weekStarts: [] };

/**
 * Qué semanas del horizonte están vacías y por rellenar. **NO ESCRIBE.**
 * NUNCA LANZA: el plan ya está pintado y un fallo aquí solo quita el aviso.
 */
export async function semanasDelHorizontePorRellenar(
  periodizationId: string,
): Promise<SemanasDelHorizonte> {
  try {
    await requireCoach();
    const idCheck = UUID.safeParse(periodizationId);
    if (!idCheck.success) return NADA;
    const supabase = await createClient();
    const r = await detectarSemanasDelHorizonte(supabase, idCheck.data);
    return { ids: r.ids, weekStarts: r.weekStarts };
  } catch (err) {
    console.error("[semanasDelHorizontePorRellenar]", err);
    return NADA;
  }
}

export type RellenarHorizonteResult =
  | { ok: true; weekStarts: string[]; created: number; loteId: string | null }
  | { ok: false; error: string };

/** Rellena, a petición suya, las semanas del horizonte que vio en el aviso. */
export async function rellenarSemanasDelHorizonte(
  periodizationId: string,
  semanaIds: readonly string[],
): Promise<RellenarHorizonteResult> {
  const { id: coachId } = await requireCoach();
  const idCheck = UUID.safeParse(periodizationId);
  if (!idCheck.success) return { ok: false, error: "Plan no válido." };
  const ids = z.array(UUID).min(1).max(12).safeParse([...semanaIds]);
  if (!ids.success) return { ok: false, error: "Semanas no válidas." };

  const supabase = await createClient();
  const { resultado: r, loteId } = await conLote(
    supabase,
    { periodizationId: idCheck.data, tipo: "horizonte" },
    () => materializarSemanasDelHorizonte(supabase, idCheck.data, coachId, { soloEstas: ids.data }),
  );
  if (r.motivo === "error") return { ok: false, error: "No he podido rellenar esas semanas." };
  if (r.materializadas.length > 0) revalidatePath(`/periodization/${idCheck.data}`, "page");
  return { ok: true, weekStarts: r.weekStarts, created: r.created, loteId };
}
