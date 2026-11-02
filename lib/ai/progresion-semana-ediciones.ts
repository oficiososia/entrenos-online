/**
 * progresion-semana-ediciones.ts — lo de «Revisar con IA» que necesita el
 * NAVEGADOR: qué ediciones de la vista previa puso la IA. Vive aparte de
 * `progresion-semana-revision.ts` a propósito: aquel valida con el lector y la
 * doctrina, y su grafo de imports llega a código de servidor (el generador de
 * natación → `lib/supabase/server` → `next/headers`); éste solo importa TIPOS.
 * Lo comprueba `progresion-semana-ediciones.test.ts`. No le añadas imports de
 * valor que no sean igual de ligeros.
 *
 * Lo usan el diálogo de «Duplicar semana» del grupo
 * (`components/grupos/plan-del-grupo/duplicar-semana-del-grupo.tsx`, «Deshacer
 * IA») y `revisarDuplicadoConIA` (lib/grupos/duplicar-huecos-escritura.ts),
 * que quita las de una revisión anterior antes de revisar otra vez. PURO.
 */

import type { EdicionDeLaCopia } from "@/lib/grupos/duplicar-huecos";

/** ¿La puso «Revisar con IA»? */
export const esDeIA = (e: EdicionDeLaCopia): boolean => e.ia === true;

/** Las ediciones sin las de la IA («Deshacer IA», y antes de volver a revisar). PURA. */
export function sinLasDeIA(ediciones: readonly EdicionDeLaCopia[] | undefined): EdicionDeLaCopia[] {
  return (ediciones ?? []).filter((e) => !esDeIA(e));
}
