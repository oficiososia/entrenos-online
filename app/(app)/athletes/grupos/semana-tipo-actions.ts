"use server";

/**
 * semana-tipo-actions.ts — las server actions de la tarjeta «Semana tipo» de
 * la pestaña Grupo (`components/grupos/semana-tipo-card.tsx`), FINAS:
 * autentican, validan el borde, delegan y revalidan la ficha del grupo. La
 * base (la de la temporada) en `lib/grupos/semana-tipo-del-grupo-queries.ts`;
 * la de un mesociclo (18-oct-2026) en `lib/grupos/por-mesociclo-queries.ts`.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { mensajeDeFormulario } from "@/lib/errores";
import { createClient } from "@/lib/supabase/server";
import {
  MAX_LONG_PINS_PER_DISCIPLINE,
  MAX_QUALITY_PINS_PER_DISCIPLINE,
  SLOT_KINDS,
  type DayPreferenceItem,
  type SlotKind,
} from "@/lib/periodization/day-preferences";
import { cambiarDiaDeLaSemanaTipo, type CambioDeLaSemanaTipo } from "@/lib/grupos/semana-tipo-del-grupo-queries";
import { DEPORTES_DE_LA_SEMANA_TIPO } from "@/lib/grupos/semana-tipo-del-grupo";
import {
  cambiarDiaDeLaSemanaTipoDelMesociclo,
  usarLaSemanaTipoDeLaTemporada,
  type CambioDeLaSemanaTipoDelMesociclo,
  type VueltaATemporada,
} from "@/lib/grupos/por-mesociclo-queries";

const pin = z.object({
  disciplineCode: z.enum(DEPORTES_DE_LA_SEMANA_TIPO),
  slotKind: z.enum(SLOT_KINDS),
  dayOfWeek: z.number().int().min(1).max(7),
});

const entrada = z.object({
  grupoId: z.string().uuid({ message: "ID inválido." }),
  planId: z.string().uuid({ message: "ID inválido." }),
  disciplina: z.enum(DEPORTES_DE_LA_SEMANA_TIPO),
  tipo: z.enum(SLOT_KINDS),
  dia: z.number().int().min(1).max(7),
  activar: z.boolean(),
  // Larga y calidad (hasta su máximo cada una) de tres deportes.
  propuesta: z
    .array(pin)
    .max(DEPORTES_DE_LA_SEMANA_TIPO.length * (MAX_LONG_PINS_PER_DISCIPLINE + MAX_QUALITY_PINS_PER_DISCIPLINE))
    .nullish(),
});

export async function cambiarDiaDeLaSemanaTipoAction(input: {
  grupoId: string;
  planId: string;
  disciplina: string;
  tipo: SlotKind;
  dia: number;
  activar: boolean;
  propuesta?: readonly DayPreferenceItem[] | null;
}): Promise<CambioDeLaSemanaTipo> {
  await requireUser();
  const parsed = entrada.safeParse(input);
  if (!parsed.success) return { ok: false, error: mensajeDeFormulario(parsed.error) };
  const supabase = await createClient();
  const r = await cambiarDiaDeLaSemanaTipo(supabase, parsed.data);
  if (r.ok) revalidatePath(`/athletes/grupos/${parsed.data.grupoId}`, "page");
  return r;
}

const delMesociclo = z.object({
  grupoId: z.string().uuid({ message: "ID inválido." }),
  planId: z.string().uuid({ message: "ID inválido." }),
  mesocicloId: z.string().uuid({ message: "ID inválido." }),
});

const gestoDelMesociclo = delMesociclo.extend({
  disciplina: z.enum(DEPORTES_DE_LA_SEMANA_TIPO),
  tipo: z.enum(SLOT_KINDS),
  dia: z.number().int().min(1).max(7),
  activar: z.boolean(),
});

/** El gesto de un chip en un MESOCICLO: al primer toque copia la de la temporada. */
export async function cambiarDiaDeLaSemanaTipoDelMesocicloAction(input: {
  grupoId: string;
  planId: string;
  mesocicloId: string;
  disciplina: string;
  tipo: SlotKind;
  dia: number;
  activar: boolean;
}): Promise<CambioDeLaSemanaTipoDelMesociclo> {
  await requireUser();
  const parsed = gestoDelMesociclo.safeParse(input);
  if (!parsed.success) return { ok: false, error: mensajeDeFormulario(parsed.error) };
  const supabase = await createClient();
  const r = await cambiarDiaDeLaSemanaTipoDelMesociclo(supabase, parsed.data);
  if (r.ok) revalidatePath(`/athletes/grupos/${parsed.data.grupoId}`, "page");
  return r;
}

/** «Usar la de la temporada»: el mesociclo vuelve a heredar. */
export async function usarLaSemanaTipoDeLaTemporadaAction(input: {
  grupoId: string;
  planId: string;
  mesocicloId: string;
}): Promise<VueltaATemporada> {
  await requireUser();
  const parsed = delMesociclo.safeParse(input);
  if (!parsed.success) return { ok: false, error: mensajeDeFormulario(parsed.error) };
  const supabase = await createClient();
  const r = await usarLaSemanaTipoDeLaTemporada(supabase, parsed.data);
  if (r.ok) revalidatePath(`/athletes/grupos/${parsed.data.grupoId}`, "page");
  return r;
}
