/**
 * Lee de la base el permiso de salud-en-la-IA de un atleta y el estado de sus
 * consentimientos (vista `consentimientos_vigentes`, con la RLS del
 * entrenador: solo los de sus atletas). Lo llaman las tools del copiloto, el
 * borrador de mensajes (`lib/ai/**`) y la ficha del atleta.
 *
 * Un fallo (o la migración sin aplicar) es «no comprobado»: la IA NO recibe
 * salud (falla cerrado) y la ficha dice que no se ha podido comprobar.
 */
import "server-only";

import { permisoSaludIA, type PermisoSaludIA } from "./ia-salud";
import { estadoDeConsentimientos, type EstadoDeConsentimientos, type FilaDeConsentimiento } from "./textos";

export interface ClienteDeConsentimientos {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (tabla: string) => any;
}

/** Las filas vigentes del atleta; `null` si no se pudieron leer. */
export async function leerConsentimientosVigentes(
  supabase: ClienteDeConsentimientos,
  athleteId: string,
): Promise<FilaDeConsentimiento[] | null> {
  try {
    const { data, error } = await supabase
      .from("consentimientos_vigentes")
      .select("tipo, otorgado, version, en")
      .eq("athlete_id", athleteId);
    if (error) {
      console.error("[consentimientos.leer]", error.code, error.message);
      return null;
    }
    return ((data ?? []) as Array<Record<string, unknown>>).map((f) => ({
      tipo: String(f.tipo),
      otorgado: f.otorgado === true,
      version: String(f.version ?? ""),
      en: String(f.en ?? ""),
    }));
  } catch (e) {
    console.error("[consentimientos.leer]", e);
    return null;
  }
}

/** Si la salud de este atleta puede ir a la IA. Ante la duda, no. */
export async function leerPermisoSaludIA(
  supabase: ClienteDeConsentimientos,
  athleteId: string,
): Promise<PermisoSaludIA> {
  return permisoSaludIA(await leerConsentimientosVigentes(supabase, athleteId));
}

/** El estado para la ficha; `null` = no se pudo comprobar. */
export async function leerEstadoDeConsentimientos(
  supabase: ClienteDeConsentimientos,
  athleteId: string,
): Promise<EstadoDeConsentimientos | null> {
  const filas = await leerConsentimientosVigentes(supabase, athleteId);
  return filas === null ? null : estadoDeConsentimientos(filas);
}
