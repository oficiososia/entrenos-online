/**
 * pestanas.ts — LAS PESTAÑAS de la ficha del grupo (`?tab=`): Grupo ·
 * Carreras · Temporada, elegidas por el entrenador el 15-oct-2026, y
 * Comunidad (la sección social del grupo, 1-nov-2026:
 * `docs/specs/grupo-social/PLAN.md`). Puro: lo usan la página
 * (`app/(app)/athletes/grupos/[id]/page.tsx`, para la pestaña por defecto) y
 * el control (`components/grupos/grupo-pestanas.tsx`).
 */

export const PESTANAS_DEL_GRUPO = ["grupo", "carreras", "temporada", "comunidad"] as const;
export type PestanaDelGrupo = (typeof PESTANAS_DEL_GRUPO)[number];

export function esPestanaDelGrupo(v: unknown): v is PestanaDelGrupo {
  return typeof v === "string" && (PESTANAS_DEL_GRUPO as readonly string[]).includes(v);
}

/**
 * La pestaña con la que se abre: la de `?tab=`; si no, Temporada cuando se
 * llega a un plan (`?plan=`, `?nuevo=1`) o a aplicar un alta (`?alta=`), y si
 * no, Grupo.
 */
export function pestanaInicial(p: { tab?: string | null; alta: boolean; plan: boolean; nuevo: boolean }): PestanaDelGrupo {
  if (esPestanaDelGrupo(p.tab)) return p.tab;
  return p.alta || p.plan || p.nuevo ? "temporada" : "grupo";
}
