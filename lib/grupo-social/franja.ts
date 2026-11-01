// ESPEJO en entrenos-atleta/lib/grupo-social/franja.ts — idéntico (ORIGINAL aquí, 1-nov-2026). Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA FRANJA del día en que se entrenó: «mañana», «tarde» o «noche». Es lo
 * ÚNICO que sale de la hora de un entreno hacia el grupo (la hora exacta no se
 * comparte nunca: spec `docs/specs/grupo-social/PLAN.md`).
 *
 * La cuenta de verdad la hace la base de datos (`private.grupo_franja` en
 * `20261101160000_grupo_social.sql`, con los límites de
 * `private.grupo_social_parametros`), para que la hora no salga de ella; esto
 * es su espejo para tests y para la etiqueta de pantalla. Límites en
 * `parametros.ts`: mañana [5, 14), tarde [14, 21), noche el resto (de 21 a 5).
 */

import { PARAMETROS_GRUPO_SOCIAL, type ParametrosGrupoSocial } from "@/lib/grupo-social/parametros";

export type Franja = "mañana" | "tarde" | "noche";

export const FRANJAS: readonly Franja[] = ["mañana", "tarde", "noche"];

/** La franja de una hora local (0-23). `null` si no hay hora. */
export function franjaDeHora(
  hora: number | null | undefined,
  p: ParametrosGrupoSocial["franjas"] = PARAMETROS_GRUPO_SOCIAL.franjas,
): Franja | null {
  if (hora == null || !Number.isFinite(hora)) return null;
  const h = Math.floor(hora);
  if (h < 0 || h > 23) return null;
  if (h >= p.mananaDesde && h < p.tardeDesde) return "mañana";
  if (h >= p.tardeDesde && h < p.nocheDesde) return "tarde";
  return "noche";
}

/** Lo que se lee en pantalla: «por la mañana», «por la tarde», «por la noche». */
export function etiquetaDeFranja(f: Franja | null | undefined): string | null {
  if (!f) return null;
  return f === "mañana" ? "por la mañana" : f === "tarde" ? "por la tarde" : "por la noche";
}

/** ¿Es un valor de franja válido (lo que devuelve la RPC)? */
export function esFranja(x: unknown): x is Franja {
  return x === "mañana" || x === "tarde" || x === "noche";
}
