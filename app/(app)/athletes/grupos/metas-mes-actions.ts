"use server";

/**
 * Server actions de las metas mensuales del grupo (pestaña «Comunidad»),
 * finas: autentican, validan el borde y llaman a las RPC del entrenador
 * (`grupo_metas_ajustar`, `grupo_metas_excluir`), que comprueban en SQL que el
 * grupo es suyo. Devuelven las metas ya releídas. Spec:
 * `docs/specs/grupo-social/metas-mensuales/DISENO.md`.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { leerMetasDelGrupo, type MetasDelGrupo } from "@/lib/grupo-social/metas-mes-queries";
import { esClaveMeta } from "@/lib/grupo-social/metas-mes";

const uuid = z.string().uuid();
const mesIso = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export type ResultadoMetas = { ok: true; datos: MetasDelGrupo | null } | { ok: false; error: string };

const INVALIDO = { ok: false as const, error: "Petición no válida." };

async function releer(groupId: string, mes: string): Promise<ResultadoMetas> {
  const supabase = await createClient();
  const r = await leerMetasDelGrupo(supabase, groupId, mes);
  return { ok: true, datos: r.estado === "ok" ? r.datos : null };
}

/** Modo del mes (auto | descarga | sin_meta) y objetivo manual (vacío = el automático) de una meta. */
export async function ajustarMetaAction(entrada: {
  groupId: string;
  mes: string;
  clave: string;
  modo: "auto" | "descarga" | "sin_meta";
  /** Texto del campo; vacío = automático. */
  objetivo: string;
}): Promise<ResultadoMetas> {
  await requireCoach();
  if (!uuid.safeParse(entrada.groupId).success || !mesIso.safeParse(entrada.mes).success || !esClaveMeta(entrada.clave)) return INVALIDO;
  if (!["auto", "descarga", "sin_meta"].includes(entrada.modo)) return INVALIDO;
  const texto = entrada.objetivo.trim().replace(",", ".");
  const objetivo = texto === "" ? null : Number(texto);
  if (objetivo != null && (!Number.isFinite(objetivo) || objetivo < 0 || objetivo > 100000)) {
    return { ok: false, error: "El objetivo es un número positivo." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("grupo_metas_ajustar", {
    p_group_id: entrada.groupId,
    p_mes: `${entrada.mes}-01`,
    p_clave: entrada.clave,
    p_modo: entrada.modo,
    p_objetivo: objetivo,
  });
  if (error) {
    console.error("[metas] ajustar", error.message);
    return { ok: false, error: "No se pudo guardar." };
  }
  return releer(entrada.groupId, entrada.mes);
}

/** Saca o devuelve a un atleta de las metas del mes, en silencio. */
export async function excluirAtletaAction(entrada: {
  groupId: string;
  mes: string;
  athleteId: string;
  excluir: boolean;
}): Promise<ResultadoMetas> {
  await requireCoach();
  if (!uuid.safeParse(entrada.groupId).success || !uuid.safeParse(entrada.athleteId).success || !mesIso.safeParse(entrada.mes).success) return INVALIDO;
  const supabase = await createClient();
  const { error } = await supabase.rpc("grupo_metas_excluir", {
    p_group_id: entrada.groupId,
    p_mes: `${entrada.mes}-01`,
    p_athlete_id: entrada.athleteId,
    p_excluir: entrada.excluir,
  });
  if (error) {
    console.error("[metas] excluir", error.message);
    return { ok: false, error: "No se pudo guardar." };
  }
  return releer(entrada.groupId, entrada.mes);
}
