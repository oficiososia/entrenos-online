"use server";

/**
 * materializacion-actions.ts — EL DISPARO de la materialización automática del
 * horizonte (R2 · paso 3).
 *
 * Acción fina, como el resto de `app/`: valida, resuelve la sesión y delega en
 * `lib/periodization/materializacion-automatica.ts`, donde está todo el porqué
 * (incluida la explicación larga de POR QUÉ ESTO NO ES UN CRON — resumen: un
 * cron no tiene sesión, la clave de servicio está prohibida en el runtime por
 * `lib/supabase/no-service-role-in-runtime.test.ts`, y el motor no cabe en una
 * función SQL).
 *
 * QUIÉN LA LLAMA Y CUÁNDO: `MaterializacionAlAbrir`
 * (components/periodization/materializacion-al-abrir.tsx), un componente de
 * cliente que la dispara en un efecto DESPUÉS de pintar la página. A propósito
 * NO se llama desde el render del Server Component: materializar arranca el
 * motor entero (catálogo, niveles, ficha, fuerza) y meterlo en el camino del
 * render dejaría al entrenador mirando una pantalla en blanco varios segundos
 * cada vez que abre un plan. Tras el render, el plan ya está en pantalla y lo
 * único que ocurre después es que aparecen los entrenos nuevos.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { materializarSemanasDelHorizonte } from "@/lib/periodization/materializacion-automatica";

const UUID = z.string().uuid({ message: "ID inválido." });

/** Lo que el banner necesita para decir qué pasó. Nunca un error. */
export interface MaterializacionAlAbrirResult {
  /** `week_start` de las semanas que ESTA apertura ha materializado. */
  weekStarts: string[];
  /** Sesiones escritas. */
  created: number;
}

const NADA: MaterializacionAlAbrirResult = { weekStarts: [], created: 0 };

/**
 * Materializa las semanas que acaban de entrar en el horizonte de ESTE plan.
 *
 * NUNCA LANZA y nunca devuelve error: si algo falla, devuelve "no se hizo nada"
 * y el fallo queda en el log del servidor. El plan ya está pintado cuando esto
 * corre — que la materialización se caiga no puede quitarle la página al coach.
 *
 * Con el horizonte APAGADO (el default) el núcleo corta antes de la primera
 * consulta, así que esta acción es una llamada vacía.
 */
export async function materializarAlAbrir(
  periodizationId: string,
): Promise<MaterializacionAlAbrirResult> {
  try {
    const { id: coachId } = await requireUser();
    const idCheck = UUID.safeParse(periodizationId);
    if (!idCheck.success) return NADA;

    const supabase = await createClient();
    const r = await materializarSemanasDelHorizonte(supabase, idCheck.data, coachId);
    if (r.materializadas.length === 0) return NADA;

    // Los entrenos nuevos tienen que verse. `revalidatePath` marca la caché; el
    // `router.refresh()` del componente es lo que refresca ESTA página ya
    // montada (mismo par que el resto de mutaciones de periodización).
    revalidatePath(`/periodization/${idCheck.data}`, "page");
    return { weekStarts: r.weekStarts, created: r.created };
  } catch (err) {
    console.error("[materializarAlAbrir]", err);
    return NADA;
  }
}
