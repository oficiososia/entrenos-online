"use server";

/**
 * mini-semana-actions.ts — las server actions de la MINI SEMANA de un bloque
 * (el panel bajo la tabla del mapa,
 * `components/periodization/mapa-temporada/mini-semana-del-bloque.tsx`), FINAS:
 * autentican, validan el borde con zod y delegan en
 * `lib/periodization/mini-semana-queries.ts`. Valen para el plan de un grupo y
 * el de un atleta: la RLS del bloque (`fn_mesocycle_managed_by_coach`) decide
 * quién puede, y la consulta comprueba que el bloque es de ese plan. Sin
 * `revalidatePath`: el panel guarda su estado (optimista, con reversión) y
 * re-pintar la página entera a cada toque no aporta nada.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { mensajeDeFormulario } from "@/lib/errores";
import { createClient } from "@/lib/supabase/server";
import { VALID_ZONE_CODES } from "@/lib/library/types";
import {
  CARACTERES_DE_SESION,
  DISCIPLINAS_DE_LA_MINI_SEMANA,
  DURACION_MAXIMA_S,
  NOTA_MAXIMA,
  TIPOS_DE_SESION,
  type SesionTipo,
} from "@/lib/periodization/mini-semana";
import {
  guardarMiniSemana,
  usarLaSemanaTipoDeLaTemporada,
  type MiniSemanaGuardada,
  type VueltaALaTemporada,
} from "@/lib/periodization/mini-semana-queries";

const delBloque = z.object({
  planId: z.string().uuid({ message: "ID inválido." }),
  mesocicloId: z.string().uuid({ message: "ID inválido." }),
});

const sesion = z.object({
  id: z.string().uuid({ message: "ID inválido." }),
  dia: z.number().int().min(1).max(7),
  orden: z.number().int().min(0).max(99),
  disciplina: z.enum(DISCIPLINAS_DE_LA_MINI_SEMANA),
  tipo: z.enum(TIPOS_DE_SESION),
  zonas: z.array(z.enum(VALID_ZONE_CODES as [string, ...string[]])).max(8),
  caracter: z.enum(CARACTERES_DE_SESION).nullable(),
  duracionS: z.number().int().positive().max(DURACION_MAXIMA_S).nullable(),
  nota: z.string().max(NOTA_MAXIMA).nullable(),
});

const guardar = delBloque.extend({ sesiones: z.array(sesion).max(60) });

/** Guarda la mini semana ENTERA del bloque tras un gesto (la deja como propia). */
export async function guardarMiniSemanaAction(input: {
  planId: string;
  mesocicloId: string;
  sesiones: SesionTipo[];
}): Promise<MiniSemanaGuardada> {
  await requireCoach();
  const parsed = guardar.safeParse(input);
  if (!parsed.success) return { ok: false, error: mensajeDeFormulario(parsed.error) };
  const supabase = await createClient();
  return guardarMiniSemana(supabase, parsed.data as { planId: string; mesocicloId: string; sesiones: SesionTipo[] });
}

/** «Temporada»: el bloque deja su mini semana y vuelve a la semana tipo de la temporada. */
export async function usarLaSemanaTipoDeLaTemporadaAction(input: { planId: string; mesocicloId: string }): Promise<VueltaALaTemporada> {
  await requireCoach();
  const parsed = delBloque.safeParse(input);
  if (!parsed.success) return { ok: false, error: mensajeDeFormulario(parsed.error) };
  const supabase = await createClient();
  return usarLaSemanaTipoDeLaTemporada(supabase, parsed.data);
}
