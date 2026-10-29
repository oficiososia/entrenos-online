/**
 * Traduce el código de tipo de microciclo del motor a la palabra del entrenador para pintarlo (`microcycleTypeLabel`).
 * Es solo de pantalla: no decide nada del motor.
 * Lo llaman la Foto, la semana del calendario y su panel de semana prevista
 * (`components/periodization/`) y el mapa de temporada.
 */
import type { MicrocycleType } from "@/lib/planning/peak-weeks";

/**
 * microcycle-type-label.ts — LA PALABRA DEL ENTRENADOR para el tipo de semana.
 *
 * `microcycles.microcycle_type` guarda los códigos del motor
 * (`CARGA · IMPACTO · AJUSTE · REC · RECU`, ver `lib/planning/peak-weeks.ts`)
 * y `ENTRADA` (17-oct-2026: la primera semana del ciclo siguiente, carga
 * suave, que solo pone el entrenador a mano en el mapa de temporada).
 * Dos de ellos son abreviaturas internas que no son de esta casa: `REC` y
 * `RECU`, además de parecerse tanto entre sí que ni leídos despacio se
 * distinguen. La Foto ya los traducía a las palabras del entrenador
 * (`DESCARGA` y `RECUPERA`) y dejaba el código en el tooltip; el calendario por
 * día pintaba el código CRUDO. Misma semana, dos nombres, dos pantallas.
 *
 * Este módulo es el único sitio donde vive esa traducción. Es de PANTALLA, no
 * de motor: nada de lo que decide qué hace una semana lee de aquí (eso es
 * `isDeloadMicrocycleType`, en `microcycle-type-factors.ts`).
 *
 * Con mayúscula inicial y no en mayúsculas (Nexo, 29-oct-2026: ningún rótulo
 * de la app va en mayúsculas).
 *
 * `MICROCYCLE_TYPE_META` (components/periodization/periodization-foto.tsx) NO
 * se mueve entero aquí porque además lleva color y descripción, específicos de
 * esa rejilla; lo que sí salió de ahí es su campo `label`, que ahora llama a
 * `microcycleTypeLabel`. La tabla de traducción vive en un solo sitio.
 */
const MICROCYCLE_TYPE_LABEL: Record<MicrocycleType, string> = {
  CARGA: "Carga",
  IMPACTO: "Impacto",
  AJUSTE: "Ajuste",
  REC: "Descarga",
  RECU: "Recupera",
  ENTRADA: "Entrada",
};

/**
 * La palabra que ve el entrenador para un `microcycles.microcycle_type`.
 * Un código desconocido se devuelve tal cual (mejor enseñar lo que hay en BD
 * que borrarlo); `null`/`undefined` → `null`, para que el llamante decida si
 * pinta algo o no.
 */
export function microcycleTypeLabel(
  type: string | null | undefined,
): string | null {
  if (type == null || type.trim() === "") return null;
  return MICROCYCLE_TYPE_LABEL[type as MicrocycleType] ?? type;
}
