/**
 * Funciones en reserva — lectura y escritura de la preferencia del entrenador
 * (`profiles.funciones_en_reserva_visibles`, migración 20261014120000).
 *
 * El catálogo y las reglas puras están en `funciones-en-reserva.ts`. Lo llaman
 * las páginas que pintan un punto de entrada de una función en reserva (la
 * temporada del atleta y su página de reserva, `app/(app)/athletes/[id]/temporada/`,
 * y `/periodization/comparar`), la Foto (`lib/periodization/foto-del-plan.ts`),
 * la página de Ajustes y la action `updateFuncionEnReserva` de
 * `app/(app)/settings/actions.ts`; el copiloto (`app/api/chat/route.ts` y
 * `/agentes`, para saber qué tools tiene) y, con `exigirFuncionEnReserva`, las
 * actions que aplican sus tarjetas de estructura del plan.
 *
 * FAIL-SOFT: si la lectura falla, todo queda oculto (son funciones sin uso:
 * ocultarlas por error no le quita nada) y Ajustes lo dice; nunca rompe la
 * página.
 */
import "server-only";

import { cache } from "react";

import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  FUNCIONES_EN_RESERVA,
  conmutarVisible,
  normalizarVisibles,
  type ClaveFuncionEnReserva,
  type EstadoFuncionesEnReserva,
} from "./funciones-en-reserva";

type Cliente = Awaited<ReturnType<typeof createClient>>;

async function leerFila(supabase: Cliente, userId: string): Promise<EstadoFuncionesEnReserva> {
  const { data, error } = await supabase
    .from("profiles")
    .select("funciones_en_reserva_visibles")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    console.error("[leerFuncionesEnReserva]", error);
    return { estado: "error", visibles: [] };
  }
  return { estado: "ok", visibles: normalizarVisibles(data?.funciones_en_reserva_visibles) };
}

/**
 * Qué funciones en reserva ha vuelto a encender el entrenador. Memoizado por
 * request: la página y sus hijos server comparten una sola consulta.
 */
export const leerFuncionesEnReserva = cache(
  async (): Promise<EstadoFuncionesEnReserva> => {
    const user = await getCurrentUser();
    if (!user) return { estado: "ok", visibles: [] };
    return leerFila(await createClient(), user.id);
  },
);

/**
 * La puerta de las actions que ESCRIBEN desde una función en reserva y que
 * se pueden llamar sin pasar por su pantalla —las tarjetas del copiloto, que
 * además quedan en el historial del chat—: `null` si está encendida; si no (o
 * si la lectura falla), el texto que ve el entrenador, y la action no
 * escribe. La usan las que aplican las tools de `TOOLS_EN_RESERVA`
 * (lib/ai/agent-tools.ts): foto-actions, period-objective-actions y
 * compose-mesocycle-actions de `app/(app)/periodization/[id]/`.
 */
export async function exigirFuncionEnReserva(clave: ClaveFuncionEnReserva): Promise<string | null> {
  const { visibles } = await leerFuncionesEnReserva();
  if (visibles.includes(clave)) return null;
  const nombre = FUNCIONES_EN_RESERVA.find((f) => f.clave === clave)?.nombre ?? clave;
  return `«${nombre}» está en reserva: enciéndela en Ajustes › En reserva para aplicar esto. Los bloques y las semanas del plan se cambian en el mapa de temporada.`;
}

export type ResultadoGuardarFuncion =
  | { ok: true; visibles: ClaveFuncionEnReserva[] }
  | { ok: false; error: string };

/**
 * Enciende o apaga UNA función: lee la lista, la cambia y la guarda. Una
 * cuenta sin fila en `profiles` (atleta) no guarda nada y lo dice.
 */
export async function guardarFuncionEnReserva(
  clave: ClaveFuncionEnReserva,
  visible: boolean,
): Promise<ResultadoGuardarFuncion> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };

  const supabase = await createClient();
  const actual = await leerFila(supabase, user.id);
  if (actual.estado === "error") {
    return { ok: false, error: "No he podido leer tus ajustes. Inténtalo de nuevo." };
  }

  const siguientes = conmutarVisible(actual.visibles, clave, visible);
  const { data, error } = await supabase
    .from("profiles")
    .update({ funciones_en_reserva_visibles: siguientes })
    .eq("id", user.id)
    .select("id");

  if (error) {
    console.error("[guardarFuncionEnReserva]", error);
    return { ok: false, error: "No he podido guardar el cambio. Inténtalo de nuevo." };
  }
  if (!data || data.length === 0) {
    return {
      ok: false,
      error: "Esta cuenta no tiene perfil de entrenador. El cambio no se ha guardado.",
    };
  }
  return { ok: true, visibles: siguientes };
}
