/**
 * QUÉ DATOS DE SALUD PUEDEN SALIR HACIA UN PROVEEDOR DE IA — la ÚNICA
 * decisión (auditoría 10-nov-2026, R-01; decisión del dueño: «consentimiento
 * de IA aparte»).
 *
 * Todo dato de salud del atleta que vaya a un prompt (copiloto, borradores de
 * mensajes, generadores) pasa ANTES por `saludParaLaIA(permiso, {...})`. Sin
 * el permiso, cada campo sale como `null` y el prompt lleva `AVISO_SIN_SALUD`;
 * con él, sale tal cual. El permiso es el de `iaPuedeVerSalud`
 * (`textos.ts`): los consentimientos `salud` E `ia_salud` en «sí». No consta,
 * retirado o no se pudo leer ⇒ NO (falla cerrado).
 *
 * Los campos de salud (lo que la auditoría y el dueño cuentan como salud):
 * lesiones (con su dolor, restricciones y notas), peso, ciclo menstrual,
 * esfuerzo (RPE) y sensación reportados, la nota del atleta sobre una sesión y
 * el pulso cuando se usa para valorar su estado. Lo demás (plan, carga,
 * zonas, disponibilidad, material, niveles) no es salud y sigue saliendo.
 *
 * Lo llaman `lib/ai/tools.ts` (get_athlete_profile), `lib/ai/messages/draft.ts`
 * y `lib/athletes/injuries-queries.ts` (`fichaDeportivaParaPrompt`). El permiso
 * se lee con `leerPermisoSaludIA` (`ia-salud-queries.ts`). Puro.
 */

import { estadoDeConsentimientos, iaPuedeVerSalud, type FilaDeConsentimiento } from "./textos";

/** Los nombres de campo de salud que hoy viajan (o podrían viajar) a un prompt. */
export const CAMPOS_DE_SALUD = [
  "lesiones",
  "body_weight_kg",
  "menstrual_cycle_tracking",
  "rpe",
  "feeling",
  "note",
  "pulso",
] as const;
export type CampoDeSalud = (typeof CAMPOS_DE_SALUD)[number];

export type MotivoDelPermiso = "consentido" | "sin_consentimiento" | "no_comprobado";

/** Si la salud de UN atleta puede ir a la IA, y por qué. */
export interface PermisoSaludIA {
  readonly permitido: boolean;
  readonly motivo: MotivoDelPermiso;
}

export const SIN_PERMISO_NO_COMPROBADO: PermisoSaludIA = { permitido: false, motivo: "no_comprobado" };

/** Lo que dice el prompt en lugar de los datos de salud. Neutro: no revela si hay o no lesiones. */
export const AVISO_SIN_SALUD =
  "Datos de salud NO disponibles para el asistente: el atleta no ha autorizado que la IA los vea. " +
  "No asumas que no tiene lesiones ni restricciones: el entrenador las revisa en la ficha.";

/** El permiso, de las filas de `consentimientos_vigentes` del atleta (`null` = no se pudieron leer). */
export function permisoSaludIA(filas: readonly FilaDeConsentimiento[] | null): PermisoSaludIA {
  if (filas === null) return SIN_PERMISO_NO_COMPROBADO;
  return iaPuedeVerSalud(estadoDeConsentimientos(filas))
    ? { permitido: true, motivo: "consentido" }
    : { permitido: false, motivo: "sin_consentimiento" };
}

type SoloSalud<T> = T & Record<Exclude<keyof T, CampoDeSalud>, never>;

/**
 * LA decisión: los datos de salud que pueden salir. Solo acepta campos de
 * salud (el tipo prohíbe colar otros). Sin permiso, todos a `null`.
 */
export function saludParaLaIA<T extends Partial<Record<CampoDeSalud, unknown>>>(
  permiso: PermisoSaludIA,
  datos: SoloSalud<T>,
): { [K in keyof T]: T[K] | null } {
  const salida = {} as { [K in keyof T]: T[K] | null };
  for (const k of Object.keys(datos) as Array<keyof T>) {
    salida[k] = permiso.permitido ? datos[k] : null;
  }
  return salida;
}
