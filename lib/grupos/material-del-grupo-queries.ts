/**
 * material-del-grupo-queries.ts — LEE el material del grupo de uno o varios
 * atletas (`athlete_groups.equipment_profile`, migración
 * 20261115110000_material_del_grupo), para que los puntos de lectura del
 * material resuelvan con `materialQueRige` (material-del-grupo.ts).
 *
 * FAIL-SOFT y NUNCA LANZA: sin la columna, sin grupo o si algo falla, el grupo
 * no aporta nada (`null`) y se planifica con lo del atleta, como hasta hoy.
 * Un fallo de lectura aquí no tumba la planificación: el material del grupo es
 * un relleno de lo que el atleta no puso, no su ficha.
 *
 * Lo llaman: `loadEngineConstraints` y `fetchAthleteEquipment`
 * (lib/athletes/injuries-queries.ts), `assign-strength-sessions.ts`,
 * `lesiones-para-adaptar-queries.ts`, `plan-del-grupo-queries.ts`, la pantalla
 * de gimnasio y la ficha del grupo.
 */

import { parseEquipmentProfile, type EquipmentProfile } from "@/lib/athletes/injuries";

import type { SupabaseLike } from "./pertenencia";

/** La migración que añade la columna. */
export const MIGRACION_MATERIAL_DEL_GRUPO = "supabase/migrations/20261115110000_material_del_grupo.sql";

/** El material del grupo de cada atleta (solo los que tienen grupo con material). */
export async function leerMaterialDeLosGrupos(
  supabase: SupabaseLike,
  athleteIds: readonly string[],
): Promise<Map<string, { grupo: string; material: EquipmentProfile }>> {
  const out = new Map<string, { grupo: string; material: EquipmentProfile }>();
  const ids = [...new Set(athleteIds.filter(Boolean))];
  if (ids.length === 0) return out;
  try {
    const { data, error } = await supabase
      .from("athlete_group_members")
      .select("athlete_id, athlete_groups ( name, equipment_profile )")
      .in("athlete_id", ids);
    if (error) return out;
    for (const fila of (data ?? []) as Array<{
      athlete_id: string;
      athlete_groups: { name?: string | null; equipment_profile?: unknown } | Array<{ name?: string | null; equipment_profile?: unknown }> | null;
    }>) {
      const g = Array.isArray(fila.athlete_groups) ? fila.athlete_groups[0] : fila.athlete_groups;
      if (!g || g.equipment_profile == null) continue;
      out.set(fila.athlete_id, { grupo: g.name ?? "", material: parseEquipmentProfile(g.equipment_profile) });
    }
  } catch (e) {
    console.warn("[material del grupo]", e instanceof Error ? e.message : e);
  }
  return out;
}

/** El material del grupo de UN atleta, o null. */
export async function leerMaterialDelGrupoDelAtleta(
  supabase: SupabaseLike,
  athleteId: string,
): Promise<{ grupo: string; material: EquipmentProfile } | null> {
  return (await leerMaterialDeLosGrupos(supabase, [athleteId])).get(athleteId) ?? null;
}

/** El material del propio grupo (su tarjeta). `pendiente` = falta la migración. */
export async function leerMaterialDelGrupo(
  supabase: SupabaseLike,
  grupoId: string,
): Promise<{ estado: "ok"; material: EquipmentProfile } | { estado: "pendiente" } | { estado: "error" }> {
  try {
    const { data, error } = await supabase
      .from("athlete_groups")
      .select("equipment_profile")
      .eq("id", grupoId)
      .maybeSingle();
    if (error) {
      const m = `${error.code ?? ""} ${error.message ?? ""}`;
      if (error.code === "42703" || error.code === "PGRST204" || /equipment_profile/.test(m)) return { estado: "pendiente" };
      console.error("[leerMaterialDelGrupo]", error);
      return { estado: "error" };
    }
    return { estado: "ok", material: parseEquipmentProfile((data as { equipment_profile?: unknown } | null)?.equipment_profile) };
  } catch (e) {
    console.error("[leerMaterialDelGrupo]", e);
    return { estado: "error" };
  }
}

/**
 * Guarda el material del grupo. Se normaliza con `parseEquipmentProfile` (lo
 * que no es del modelo se descarta) y, como en el atleta
 * (`saveAthleteEquipmentProfile`), sin nada marcado se guarda `null`: «el
 * grupo no lo decide».
 */
export async function guardarMaterialDelGrupo(
  supabase: SupabaseLike,
  grupoId: string,
  entrada: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const limpio = parseEquipmentProfile(entrada) as Record<string, unknown>;
  const algo = Object.values(limpio).some((v) => v === true || (Array.isArray(v) && v.length > 0));
  try {
    const { error } = await supabase
      .from("athlete_groups")
      .update({ equipment_profile: algo ? limpio : null })
      .eq("id", grupoId);
    if (error) {
      if (error.code === "42703" || error.code === "PGRST204") {
        return { ok: false, error: `Falta aplicar la migración ${MIGRACION_MATERIAL_DEL_GRUPO}.` };
      }
      console.error("[guardarMaterialDelGrupo]", error);
      return { ok: false, error: "No se pudo guardar el material del grupo." };
    }
    return { ok: true };
  } catch (e) {
    console.error("[guardarMaterialDelGrupo]", e);
    return { ok: false, error: "No se pudo guardar el material del grupo." };
  }
}
