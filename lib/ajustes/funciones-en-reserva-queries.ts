/**
 * Funciones en reserva — lectura y escritura de la preferencia del entrenador
 * (`profiles.funciones_en_reserva_visibles`, migración 20261014120000).
 *
 * El catálogo y las reglas puras están en `funciones-en-reserva.ts`. Lo llaman
 * las páginas que pintan un punto de entrada de una de las cuatro funciones
 * (`app/(app)/periodization/page.tsx` y `[id]/page.tsx`), la página de
 * Ajustes, y la action `updateFuncionEnReserva` de `app/(app)/settings/actions.ts`.
 *
 * FAIL-SOFT: con la migración sin aplicar la columna no existe (42703 /
 * PGRST204) y la lectura devuelve «todo oculto» en vez de romper la página. La
 * columna no está en `database.types.ts` hasta que se aplique y se regeneren
 * los tipos, así que se consulta con el cliente sin tipar de esquema.
 */
import "server-only";

import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isMissingColumnError } from "@/lib/periodization/validation-queue";
import {
  conmutarVisible,
  normalizarVisibles,
  type ClaveFuncionEnReserva,
  type EstadoFuncionesEnReserva,
} from "./funciones-en-reserva";

export const COLUMNA_FUNCIONES_EN_RESERVA = "funciones_en_reserva_visibles";

/** Cliente sin tipar: la columna aún no está en los tipos generados. */
async function clienteSinTipar(): Promise<SupabaseClient> {
  return (await createClient()) as unknown as SupabaseClient;
}

async function leerFila(
  supabase: SupabaseClient,
  userId: string,
): Promise<EstadoFuncionesEnReserva> {
  const { data, error } = await supabase
    .from("profiles")
    .select(COLUMNA_FUNCIONES_EN_RESERVA)
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    if (isMissingColumnError(error)) return { estado: "sin_columna", visibles: [] };
    console.error("[leerFuncionesEnReserva]", error);
    return { estado: "error", visibles: [] };
  }
  const fila = data as Record<string, unknown> | null;
  return { estado: "ok", visibles: normalizarVisibles(fila?.[COLUMNA_FUNCIONES_EN_RESERVA]) };
}

/**
 * Qué funciones en reserva ha vuelto a encender el entrenador. Memoizado por
 * request: la página y sus hijos server comparten una sola consulta.
 */
export const leerFuncionesEnReserva = cache(
  async (): Promise<EstadoFuncionesEnReserva> => {
    const user = await getCurrentUser();
    if (!user) return { estado: "ok", visibles: [] };
    return leerFila(await clienteSinTipar(), user.id);
  },
);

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

  const supabase = await clienteSinTipar();
  const actual = await leerFila(supabase, user.id);
  if (actual.estado === "sin_columna") {
    return {
      ok: false,
      error:
        "Todavía no se puede guardar: falta aplicar un cambio en la base de datos. Mientras tanto siguen ocultas.",
    };
  }
  if (actual.estado === "error") {
    return { ok: false, error: "No he podido leer tus ajustes. Inténtalo de nuevo." };
  }

  const siguientes = conmutarVisible(actual.visibles, clave, visible);
  const { data, error } = await supabase
    .from("profiles")
    .update({ [COLUMNA_FUNCIONES_EN_RESERVA]: siguientes })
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
