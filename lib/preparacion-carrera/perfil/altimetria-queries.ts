/**
 * LEER LA ALTIMETRÍA de una carrera del catálogo (`carreras_catalogo.extra.
 * altimetria`, la que escribe `scripts/catalogo/perfiles-de-desnivel.ts`) para
 * pintar la guía. Solo SELECT, con el cliente de quien llama (la sesión del
 * entrenador en la app: la RLS `carreras_catalogo_leer`; la clave de servicio
 * en el script del PDF). La llaman `guia-de-la-version.ts` y
 * `scripts/guia-carrera/generar.ts`.
 *
 * Un fallo de lectura NO tumba la guía: sin altimetría la hoja del recorrido
 * lo dice en una línea. Por eso devuelve `null` y el error aparte.
 */
import type { ClienteDelCatalogo } from "../catalogo-queries";
import { TABLAS_PREPARAR } from "../modelo";

import { altimetriaDe, type AltimetriaDeLaCarrera } from "./altimetria";

export async function leerAltimetria(cliente: ClienteDelCatalogo, clave: string, edicion: number): Promise<{ altimetria: AltimetriaDeLaCarrera | null; error: string | null }> {
  const { data, error } = await cliente.from(TABLAS_PREPARAR.catalogo).select("extra").eq("clave", clave).eq("edicion", edicion).maybeSingle();
  if (error) return { altimetria: null, error: `${error.code ?? ""} ${error.message ?? ""}`.trim() };
  return { altimetria: altimetriaDe((data as { extra?: unknown } | null)?.extra), error: null };
}
