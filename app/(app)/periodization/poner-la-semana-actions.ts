"use server";

/**
 * poner-la-semana-actions.ts — las server actions de «PONER LA SEMANA» (el
 * botón del panel de la mini semana de un bloque,
 * `components/periodization/mapa-temporada/mini-semana-del-bloque.tsx`),
 * FINAS: autentican, validan el borde con zod y delegan en
 * `lib/periodization/poner-la-semana-queries.ts`. Valen para el plan de un
 * grupo (escriben huecos) y el de un atleta (escriben asignaciones): lo decide
 * el plan, y la RLS decide quién puede. Nada se escribe sin su clic y sin
 * haber visto el resumen (`firma`). En un grupo, lo puesto (y su deshacer)
 * llega solo a sus atletas (`aplicarCambiosDelGrupoTrasEscribir`, fase 4).
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { mensajeDeFormulario } from "@/lib/errores";
import { createClient } from "@/lib/supabase/server";
import { decisionesPorLesionSchema, type DecisionPorLesion } from "@/lib/athletes/lesiones/por-lesion";
import { aplicarCambiosDelGrupoTrasEscribir } from "@/lib/grupos/plan-del-grupo-escritura";
import {
  deshacerPonerLaSemana,
  ponerLaSemana,
  previsualizarPonerLaSemana,
  semanasDelBloque,
  type PrevisualizacionDePoner,
  type Resultado,
  type SemanaParaPoner,
  type SemanaPuesta,
} from "@/lib/periodization/poner-la-semana-queries";

const UUID = z.string().uuid({ message: "ID inválido." });

const delBloque = z.object({ planId: UUID, mesocicloId: UUID });
const peticion = delBloque.extend({
  microcycleId: UUID,
  elecciones: z
    .array(z.object({ sesionId: UUID, workoutId: z.number().int().positive() }))
    .max(80)
    .optional(),
  repetir: z.boolean().optional(),
  porLesion: decisionesPorLesionSchema,
});
const poner = peticion.extend({ firma: z.string().max(20_000) });
const deshacer = z.object({
  destino: z.enum(["grupo", "atleta"]),
  ids: z.array(UUID).max(80),
  ajustes: z.array(UUID).max(80).optional(),
});

/** Las semanas del bloque, para elegir cuál se pone. */
export async function semanasParaPonerAction(input: { planId: string; mesocicloId: string }): Promise<Resultado<SemanaParaPoner[]>> {
  await requireCoach();
  const parsed = delBloque.safeParse(input);
  if (!parsed.success) return { ok: false, error: mensajeDeFormulario(parsed.error) };
  return semanasDelBloque(await createClient(), parsed.data);
}

/** El resumen de lo que se pondría en esa semana. **No escribe.** */
export async function previsualizarPonerLaSemanaAction(input: {
  planId: string;
  mesocicloId: string;
  microcycleId: string;
  elecciones?: Array<{ sesionId: string; workoutId: number }>;
  repetir?: boolean;
  porLesion?: Record<string, DecisionPorLesion>;
}): Promise<Resultado<PrevisualizacionDePoner>> {
  await requireCoach();
  const parsed = peticion.safeParse(input);
  if (!parsed.success) return { ok: false, error: mensajeDeFormulario(parsed.error) };
  return previsualizarPonerLaSemana(await createClient(), parsed.data);
}

/** Pone la semana (la misma que enseñó el resumen: si cambió, lo dice y no escribe). */
export async function ponerLaSemanaAction(input: {
  planId: string;
  mesocicloId: string;
  microcycleId: string;
  elecciones?: Array<{ sesionId: string; workoutId: number }>;
  repetir?: boolean;
  porLesion?: Record<string, DecisionPorLesion>;
  firma: string;
}): Promise<Resultado<SemanaPuesta>> {
  await requireCoach();
  const parsed = poner.safeParse(input);
  if (!parsed.success) return { ok: false, error: mensajeDeFormulario(parsed.error) };
  const supabase = await createClient();
  const r = await ponerLaSemana(supabase, parsed.data);
  if (!r.ok) return r;
  if (r.data.destino === "grupo") await aplicarCambiosDelGrupoTrasEscribir(supabase, parsed.data.planId);
  alRefrescar(parsed.data.planId);
  return r;
}

/** Deshace lo que acaba de poner. */
export async function deshacerPonerLaSemanaAction(input: {
  planId: string;
  destino: "grupo" | "atleta";
  ids: string[];
  ajustes?: string[];
}): Promise<Resultado<{ quitadas: number }>> {
  await requireCoach();
  const parsed = deshacer.extend({ planId: UUID }).safeParse(input);
  if (!parsed.success) return { ok: false, error: mensajeDeFormulario(parsed.error) };
  const supabase = await createClient();
  const r = await deshacerPonerLaSemana(supabase, parsed.data);
  if (!r.ok) return r;
  if (parsed.data.destino === "grupo") await aplicarCambiosDelGrupoTrasEscribir(supabase, parsed.data.planId);
  alRefrescar(parsed.data.planId);
  return r;
}

function alRefrescar(planId: string) {
  revalidatePath(`/periodization/${planId}`, "page");
  revalidatePath("/athletes/grupos/[id]", "page");
  revalidatePath("/temporada/atleta/[id]", "page");
  revalidatePath("/temporada/grupo/[id]", "page");
}
