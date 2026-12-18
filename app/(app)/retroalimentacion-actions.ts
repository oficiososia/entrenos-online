"use server";

/**
 * Las tres acciones COMPARTIDAS de la retroalimentación del entrenador (fase 1,
 * docs/ia/retroalimentacion-fase1.md §7). Viven en la raíz de `(app)` porque
 * las usan tarjetas de varias pantallas (chat del copiloto, biblioteca, grupos,
 * mensajes). Finas: validan el borde y delegan en
 * `lib/ai/retroalimentacion/registro-queries.ts`, que nunca lanza.
 *
 *  · `descartarPropuesta` — el «Descartar» de una propuesta ya registrada.
 *  · `ponerMotivoDelDescarte` — los botones opcionales de después
 *    (`components/ia/motivo-del-descarte.tsx`).
 *  · `registrarDecisionDelCopiloto` — las tarjetas del copiloto del chat: sus
 *    tools no tienen sesión por petición, así que la propuesta se registra
 *    cuando él decide, ya decidida. Su pedido en texto libre NO se guarda.
 *
 * Sin la tabla, todas devuelven `null`/`false` y la pantalla sigue igual.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { descartar, ponerMotivo, registrarDecision } from "@/lib/ai/retroalimentacion/registro-queries";
import { CODIGOS_DE_MOTIVO, MAX_MOTIVO } from "@/lib/ai/retroalimentacion/tipos";

const motivoSchema = z.object({
  codigo: z.enum(CODIGOS_DE_MOTIVO).nullable(),
  texto: z.string().max(MAX_MOTIVO).nullable().optional(),
});

const idSchema = z.string().uuid();

export async function descartarPropuesta(decisionId: string | null, motivo?: unknown): Promise<boolean> {
  await requireCoach();
  const id = idSchema.safeParse(decisionId);
  if (!id.success) return false;
  const m = motivo == null ? null : motivoSchema.safeParse(motivo);
  const supabase = await createClient();
  return descartar(supabase, id.data, m?.success ? m.data : null);
}

export async function ponerMotivoDelDescarte(decisionId: string, motivo: unknown): Promise<boolean> {
  await requireCoach();
  const id = idSchema.safeParse(decisionId);
  const m = motivoSchema.safeParse(motivo);
  if (!id.success || !m.success) return false;
  const supabase = await createClient();
  return ponerMotivo(supabase, id.data, m.data);
}

/** Tope de lo que viaja desde la tarjeta (el CHECK de la tabla corta en 16 KB). */
const MAX_JSON = 16_000;
const jsonAcotado = z.unknown().refine((v) => v == null || JSON.stringify(v).length <= MAX_JSON);

const decisionDelCopilotoSchema = z.object({
  punto: z.enum(["copiloto_biblioteca", "copiloto_natacion", "copiloto_calentamientos"]),
  desenlace: z.enum(["aceptada", "editada", "descartada"]),
  tarea: z.string().max(80).nullable().optional(),
  disciplina: z.string().max(20).nullable().optional(),
  athlete_id: z.string().uuid().nullable().optional(),
  fuente_tabla: z.string().max(40).nullable().optional(),
  fuente_id: z.string().max(80).nullable().optional(),
  propuesto: jsonAcotado,
  guardado: jsonAcotado.optional(),
});

export async function registrarDecisionDelCopiloto(input: unknown): Promise<string | null> {
  await requireCoach();
  const p = decisionDelCopilotoSchema.safeParse(input);
  if (!p.success || p.data.propuesto == null) return null;
  const supabase = await createClient();
  return registrarDecision(supabase, { ...p.data, propuesto: p.data.propuesto, guardado: p.data.guardado ?? undefined });
}
