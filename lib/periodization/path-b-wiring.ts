/**
 * path-b-wiring.ts — el CABLE entre el interruptor y el motor, en un solo
 * sitio para que los dos llamantes de `assignCatalogWorkouts`
 * (`fillFotoGridCore` y `resyncCalendarWithFotoCore`) se comporten IGUAL.
 *
 * Tener esto duplicado en los dos ficheros era la vía rápida de que uno
 * generara y el otro no: bastaba con que "Actualizar sesiones" (el resync tras
 * mover fechas) no cableara el PATH B para que borrase las sesiones GENERADAS
 * del "Rellenar foto" y las sustituyera por degradadas, en silencio. Este
 * módulo existe para que ese fallo no se pueda cometer por descuido.
 *
 * LIGERO A PROPÓSITO: no importa ningún generador de IA. El módulo de
 * producción (`generate-on-miss-production.ts`, que sí arrastra
 * `@ai-sdk/openai`) se carga por `await import(...)` y SOLO cuando el
 * interruptor está encendido — así el motor sigue corriendo desde
 * `scripts/eval`, fuera de Next, exactamente como hoy.
 */

import type { AssignCatalogOptions, SupabaseLike } from "./assign-catalog-workouts";
import { isPathBEnabled } from "./path-b-config";

/**
 * Devuelve la opción `makeGenerateOnMiss` lista para `assignCatalogWorkouts`,
 * o `undefined` con el interruptor APAGADO — que es el default y significa que
 * el motor no construye ningún hook y el plan sale como hoy.
 *
 * Nunca lanza: si algo falla resolviendo el contexto (metodología, carga del
 * módulo de producción), se DECLINA y el motor degrada como siempre.
 */
export async function buildPathBOption(
  supabase: SupabaseLike,
  periodizationId: string,
): Promise<AssignCatalogOptions["makeGenerateOnMiss"]> {
  if (!isPathBEnabled()) return undefined;

  // La metodología ANCLA el RAG del generador (deporte + escuela). Si no se
  // puede leer, se genera igual, solo que con doctrina agnóstica.
  let methodologyCode: string | undefined;
  try {
    const { data: perioRow } = await supabase
      .from("periodizations")
      .select("methodology_id")
      .eq("id", periodizationId)
      .maybeSingle();
    const methodologyId = (perioRow as { methodology_id: string | null } | null)?.methodology_id ?? null;
    if (methodologyId) {
      const { data: methRow } = await supabase
        .from("training_methodologies")
        .select("code")
        .eq("id", methodologyId)
        .maybeSingle();
      methodologyCode = (methRow as { code: string } | null)?.code ?? undefined;
    }
  } catch (err) {
    console.error("[buildPathBOption] no se ha podido resolver la metodología", err);
  }

  return (lookups) => {
    const built = import("./generate-on-miss-production").then((m) =>
      m.buildProductionGenerateOnMissHook(supabase as never, {
        ...lookups,
        ...(methodologyCode ? { methodologyCode } : {}),
      }),
    );
    // El contrato del hook es que NUNCA lanza. Si ni siquiera se puede cargar
    // el módulo de producción, se declina y el motor degrada como siempre.
    return async (coord) => {
      try {
        return await (await built)(coord);
      } catch (err) {
        console.error("[buildPathBOption] el hook de generación ha fallado", err);
        return null;
      }
    };
  };
}
