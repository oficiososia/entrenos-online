/**
 * tecnica-queries.ts — LEER la técnica de natación que tiene en cuenta «Pide
 * un entreno» para quien se pide (lo puro, qué rige y cómo se combina, en
 * `tecnica.ts`).
 *
 *   · `grupo` (hueco del calendario del grupo): la del grupo y, con fecha, la
 *     PROPIA del mesociclo de su plan en el que cae (`leerTecnicaDelMesocicloVigente`);
 *   · `atleta` / `plan` (hueco del calendario de un atleta; el pop-up solo
 *     sabe su plan, del que se saca el atleta): la del atleta y la de SU grupo
 *     (`fetchPertenencia`, lib/grupos/pertenencia.ts: un atleta está en un
 *     grupo como mucho —`athlete_group_members` se lee con `maybeSingle`—; si
 *     la base devolviera más de uno, la pertenencia sale `null` y se pide solo
 *     con lo suyo, sin inventar un grupo). Un plan de grupo (sin atleta) se
 *     trata como el grupo.
 *
 * PROPIEDAD: además de la RLS del cliente de la request, el atleta y el grupo
 * se leen con `coach_id = userId`: un id de otro entrenador da «sin técnica»,
 * nunca la suya. El plan solo sirve para llegar al atleta (o al grupo), que
 * pasa esa misma comprobación.
 *
 * FAIL-SOFT: sin las columnas (42703 de `tecnica_natacion`, migración
 * 20261017220000) o sin la del mesociclo (42703/42P01, 20261018190000), o si
 * algo falla, se pide como hasta hoy: sin técnica (o con la parte que sí se
 * leyó). Nunca lanza.
 *
 * Quién lo llama: `app/(app)/library/pedido-actions.ts` (`proponerConIA`).
 * Cliente estructural.
 */

import { leerTecnicaNatacion, tecnicaOVacia, type SupabaseLike } from "@/lib/athletes/tecnica-natacion-queries";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { leerTecnicaDelMesocicloVigente } from "@/lib/grupos/por-mesociclo-queries";
import { resolverTecnicaDelPedido, type LoLeidoDeLaTecnica, type TecnicaDelPedido } from "./tecnica";

export interface ParaQuien {
  tipo: "atleta" | "grupo" | "plan";
  id: string;
}

type Fila = Record<string, unknown> | null;

async function filaPropia(supabase: SupabaseLike, tabla: "athletes" | "athlete_groups", cols: string, id: string, userId: string): Promise<Fila> {
  const { data, error } = await supabase.from(tabla).select(cols).eq("id", id).eq("coach_id", userId).maybeSingle();
  if (error) {
    console.warn("[tecnica del pedido]", tabla, error.message ?? error);
    return null;
  }
  return (data ?? null) as Fila;
}

/** Lo del grupo (si es suyo): su nombre, su técnica y la propia del mesociclo de `fecha`. */
async function leerDelGrupo(supabase: SupabaseLike, grupoId: string, userId: string, fecha: string | null): Promise<LoLeidoDeLaTecnica["grupo"]> {
  const g = await filaPropia(supabase, "athlete_groups", "id, name", grupoId, userId);
  if (!g) return null;
  const [base, meso] = await Promise.all([
    leerTecnicaNatacion(supabase, "athlete_groups", grupoId),
    fecha ? leerTecnicaDelMesocicloVigente(supabase, grupoId, fecha) : Promise.resolve(null),
  ]);
  return {
    nombre: typeof g.name === "string" && g.name.trim() ? g.name.trim() : null,
    base: tecnicaOVacia(base),
    mesociclo: meso ? { valor: meso.tecnica } : null,
  };
}

/** Lo del atleta (si es suyo) y lo de su grupo. */
async function leerDelAtleta(supabase: SupabaseLike, atletaId: string, userId: string, fecha: string | null): Promise<LoLeidoDeLaTecnica | null> {
  const a = await filaPropia(supabase, "athletes", "id, first_name, last_name", atletaId, userId);
  if (!a) return null;
  const [suya, pertenencia] = await Promise.all([leerTecnicaNatacion(supabase, "athletes", atletaId), fetchPertenencia(supabase, atletaId)]);
  const nombre = `${typeof a.first_name === "string" ? a.first_name : ""} ${typeof a.last_name === "string" ? a.last_name : ""}`.trim() || null;
  const grupo = pertenencia ? await leerDelGrupo(supabase, pertenencia.grupo.id, userId, fecha) : null;
  return { atleta: { nombre, tecnica: tecnicaOVacia(suya) }, grupo };
}

/**
 * La técnica que rige para el pedido de `para` el día `fecha` (YYYY-MM-DD;
 * sin fecha, la del grupo sin mesociclo). `null` si no hay ninguna o no se
 * pudo leer. Nunca lanza.
 */
export async function leerTecnicaDelPedido(
  supabase: SupabaseLike,
  userId: string,
  para: ParaQuien | null | undefined,
  fecha: string | null | undefined,
): Promise<TecnicaDelPedido | null> {
  if (!para || !userId) return null;
  const dia = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null;
  try {
    if (para.tipo === "grupo") return resolverTecnicaDelPedido({ grupo: await leerDelGrupo(supabase, para.id, userId, dia) });
    let atletaId: string | null = para.tipo === "atleta" ? para.id : null;
    if (para.tipo === "plan") {
      const { data, error } = await supabase.from("periodizations").select("athlete_id, group_id").eq("id", para.id).maybeSingle();
      if (error || !data) return null;
      const plan = data as { athlete_id?: string | null; group_id?: string | null };
      if (!plan.athlete_id && plan.group_id) return resolverTecnicaDelPedido({ grupo: await leerDelGrupo(supabase, plan.group_id, userId, dia) });
      atletaId = plan.athlete_id ?? null;
    }
    if (!atletaId) return null;
    return resolverTecnicaDelPedido(await leerDelAtleta(supabase, atletaId, userId, dia));
  } catch (e) {
    console.warn("[tecnica del pedido]", e instanceof Error ? e.message : e);
    return null;
  }
}
