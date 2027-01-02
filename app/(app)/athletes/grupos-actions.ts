"use server";

/**
 * Server actions de los GRUPOS de atletas, finas: autentican, delegan en
 * `lib/grupos/grupos-escritura.ts` y revalidan las pantallas que pintan la
 * herencia (vista de atletas, ficha del grupo, fichas de los atletas
 * afectados). Las llaman los componentes de `components/grupos/` y la ficha
 * del atleta (excepciones).
 */

import { revalidatePath } from "next/cache";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  actualizarCarreraDeGrupo,
  actualizarGrupo,
  borrarCarreraDeGrupo,
  borrarGrupo,
  crearCarreraDeGrupo,
  crearGrupo,
  fijarExcepcion,
  guardarHerenciaDelGrupo,
  moverAtletas,
  restaurarPertenencias,
  type Resultado,
  type ResultadoCon,
} from "@/lib/grupos/grupos-escritura";
import { esCampoDeExcepcion, type HerenciaCruda, type PertenenciaCruda } from "@/lib/grupos/grupos";
import { guardarTecnicaNatacion, type TecnicaGuardada } from "@/lib/athletes/tecnica-natacion-queries";
import { guardarPiscinaNatacion, type PiscinaGuardada } from "@/lib/athletes/piscina-natacion-queries";
import { guardarMaterialDelGrupo } from "@/lib/grupos/material-del-grupo-queries";
import {
  guardarTecnicaDelMesociclo,
  usarLaTecnicaDeLaTemporada,
  type TecnicaDelMesocicloGuardada,
  type VueltaATemporada,
} from "@/lib/grupos/por-mesociclo-queries";
import { refrescarTemporada } from "@/lib/temporada/refrescar";

function revalidarGrupo(grupoId?: string | null, atletas: readonly string[] = []): void {
  revalidatePath("/athletes", "page");
  if (grupoId) revalidatePath(`/athletes/grupos/${grupoId}`, "page");
  for (const id of atletas) revalidatePath(`/athletes/${id}`, "page");
}

export async function crearGrupoAction(entrada: { nombre: string; color: string }): Promise<ResultadoCon<{ id: string }>> {
  const user = await requireCoach();
  const supabase = await createClient();
  const r = await crearGrupo(supabase, user.id, entrada);
  if (r.ok) revalidarGrupo(r.data.id);
  return r;
}

export async function actualizarGrupoAction(
  grupoId: string,
  cambios: { nombre?: string; color?: string },
): Promise<Resultado> {
  await requireCoach();
  if (!grupoId) return { ok: false, error: "Falta el grupo." };
  const supabase = await createClient();
  const r = await actualizarGrupo(supabase, grupoId, cambios);
  if (r.ok) revalidarGrupo(grupoId);
  return r;
}

export async function guardarHerenciaDelGrupoAction(
  grupoId: string,
  herencia: HerenciaCruda,
  miembros: readonly string[] = [],
): Promise<Resultado> {
  await requireCoach();
  if (!grupoId) return { ok: false, error: "Falta el grupo." };
  const supabase = await createClient();
  const r = await guardarHerenciaDelGrupo(supabase, grupoId, herencia);
  if (r.ok) revalidarGrupo(grupoId, miembros);
  return r;
}

/** Lo que se trabaja en técnica de natación en el grupo (`athlete_groups.tecnica_natacion`). */
export async function guardarTecnicaDelGrupoAction(
  grupoId: string,
  entrada: { carencias: string[]; nota: string },
): Promise<TecnicaGuardada> {
  await requireCoach();
  if (!grupoId) return { ok: false, error: "Falta el grupo." };
  const supabase = await createClient();
  const r = await guardarTecnicaNatacion(supabase, "athlete_groups", grupoId, entrada);
  if (r.ok) revalidarGrupo(grupoId);
  return r;
}

/** La técnica PROPIA de un mesociclo del plan del grupo (`mesocycles.tecnica_natacion`, 18-oct-2026). */
export async function guardarTecnicaDelMesocicloAction(
  destino: { grupoId: string; planId: string; mesocicloId: string },
  entrada: { carencias: string[]; nota: string },
): Promise<TecnicaDelMesocicloGuardada> {
  await requireCoach();
  if (!destino.grupoId || !destino.planId || !destino.mesocicloId) return { ok: false, error: "Falta el mesociclo." };
  const supabase = await createClient();
  const r = await guardarTecnicaDelMesociclo(supabase, { ...destino, entrada });
  if (r.ok) revalidarGrupo(destino.grupoId);
  return r;
}

/** «Usar la de la temporada»: el mesociclo vuelve a heredar la técnica del grupo. */
export async function usarLaTecnicaDeLaTemporadaAction(destino: {
  grupoId: string;
  planId: string;
  mesocicloId: string;
}): Promise<VueltaATemporada> {
  await requireCoach();
  if (!destino.grupoId || !destino.planId || !destino.mesocicloId) return { ok: false, error: "Falta el mesociclo." };
  const supabase = await createClient();
  const r = await usarLaTecnicaDeLaTemporada(supabase, destino);
  if (r.ok) revalidarGrupo(destino.grupoId);
  return r;
}

/** La piscina del grupo (`athlete_groups.pool_length_m`: 25, 50 o `null`). */
export async function guardarPiscinaDelGrupoAction(grupoId: string, piscina: 25 | 50 | null): Promise<PiscinaGuardada> {
  await requireCoach();
  if (!grupoId) return { ok: false, error: "Falta el grupo." };
  const supabase = await createClient();
  const r = await guardarPiscinaNatacion(supabase, "athlete_groups", grupoId, piscina);
  if (r.ok) revalidarGrupo(grupoId);
  return r;
}

/** El material y entorno del grupo (`athlete_groups.equipment_profile`); lo heredan sus atletas por apartado. */
export async function guardarMaterialDelGrupoAction(
  grupoId: string,
  entrada: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireCoach();
  if (!grupoId) return { ok: false, error: "Falta el grupo." };
  const supabase = await createClient();
  const r = await guardarMaterialDelGrupo(supabase, grupoId, entrada);
  // Sus atletas lo enseñan «Del grupo» en su ficha.
  if (r.ok) {
    revalidarGrupo(grupoId);
    revalidatePath("/athletes/[id]", "page");
  }
  return r;
}

export async function borrarGrupoAction(grupoId: string): Promise<ResultadoCon<{ atletas: number }>> {
  await requireCoach();
  if (!grupoId) return { ok: false, error: "Falta el grupo." };
  const supabase = await createClient();
  const r = await borrarGrupo(supabase, grupoId);
  if (r.ok) revalidatePath("/athletes", "page");
  return r;
}

/** Mueve atletas a un grupo (o los saca, `grupoId = null`). Devuelve cómo estaban, para «Deshacer». */
export async function moverAtletasAction(
  athleteIds: readonly string[],
  grupoId: string | null,
): Promise<
  ResultadoCon<{ anteriores: PertenenciaCruda[]; idsMovidos: string[]; desvinculados: number; planDelDestino: string | null }>
> {
  await requireCoach();
  const supabase = await createClient();
  const r = await moverAtletas(supabase, athleteIds, grupoId);
  if (r.ok) {
    const gruposTocados = new Set<string | null>([grupoId, ...r.data.anteriores.map((p) => p.group_id)]);
    for (const g of gruposTocados) revalidarGrupo(g, r.data.idsMovidos);
    if (r.data.desvinculados > 0) refrescarTemporada();
  }
  return r;
}

export async function deshacerMovimientoAction(
  athleteIds: readonly string[],
  anteriores: readonly PertenenciaCruda[],
): Promise<Resultado> {
  await requireCoach();
  const supabase = await createClient();
  const r = await restaurarPertenencias(supabase, athleteIds, anteriores);
  if (r.ok) {
    revalidarGrupo(null, athleteIds);
    for (const g of new Set(anteriores.map((p) => p.group_id))) revalidarGrupo(g);
  }
  return r;
}

/** Excepción de un atleta frente a su grupo: true = manda su ficha. */
export async function fijarExcepcionAction(
  athleteId: string,
  campo: string,
  valor: boolean,
  grupoId?: string | null,
): Promise<Resultado> {
  await requireCoach();
  if (!athleteId) return { ok: false, error: "Falta el atleta." };
  if (!esCampoDeExcepcion(campo)) return { ok: false, error: "Campo no válido." };
  const supabase = await createClient();
  const r = await fijarExcepcion(supabase, athleteId, campo, valor === true);
  if (r.ok) revalidarGrupo(grupoId ?? null, [athleteId]);
  return r;
}

export async function crearCarreraDeGrupoAction(grupoId: string, formData: FormData): Promise<Resultado> {
  const user = await requireCoach();
  if (!grupoId) return { ok: false, error: "Falta el grupo." };
  const supabase = await createClient();
  const r = await crearCarreraDeGrupo(supabase, user.id, grupoId, formData);
  if (r.ok) revalidarGrupo(grupoId);
  return r;
}

export async function actualizarCarreraDeGrupoAction(
  grupoId: string,
  carreraId: string,
  formData: FormData,
): Promise<Resultado> {
  await requireCoach();
  if (!grupoId || !carreraId) return { ok: false, error: "Falta la carrera." };
  const supabase = await createClient();
  const r = await actualizarCarreraDeGrupo(supabase, grupoId, carreraId, formData);
  if (r.ok) revalidarGrupo(grupoId);
  return r;
}

export async function borrarCarreraDeGrupoAction(grupoId: string, carreraId: string): Promise<Resultado> {
  await requireCoach();
  if (!grupoId || !carreraId) return { ok: false, error: "Falta la carrera." };
  const supabase = await createClient();
  const r = await borrarCarreraDeGrupo(supabase, grupoId, carreraId);
  if (r.ok) revalidarGrupo(grupoId);
  return r;
}
