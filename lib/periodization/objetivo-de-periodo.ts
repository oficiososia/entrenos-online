/**
 * objetivo-de-periodo.ts — la ÚNICA cuenta de "aplicar el delta de un objetivo
 * de periodo al % por zona de una semana".
 *
 * POR QUÉ EXISTE ESTE FICHERO: esta cuenta ya se desincronizó una vez. Nació
 * dentro de `acceptPeriodObjective` (period-objective-actions.ts) con el suelo
 * del 2% sobre TODAS las zonas; cuando la doctrina cambió a "el suelo solo
 * protege el sustrato aeróbico" (Z1/Z2), aquella copia se quedó con la regla
 * vieja y siguió resucitando Z5-Z8 al 2% durante seis semanas: intensidad que
 * nadie prescribió, propagada al calendario.
 *
 * Ahora la cuenta vive AQUÍ y la usan las dos superficies que la necesitan:
 *   - `acceptPeriodObjective`, que ESCRIBE los % nuevos;
 *   - la previsualización de la lista de propuestas pendientes, que enseña el
 *     antes→después ANTES de escribir.
 * Así el número que se enseña es, por construcción, el que se va a guardar. Un
 * preview que calculara por su cuenta volvería a abrir la misma grieta.
 *
 * Pura: sin BD, sin modelo, sin server-only.
 */

import { renormalizeTo100, type ZoneTargets } from "./foto-copilot-helpers";
import { ZONE_FLOOR_PCT, isAerobicFloorZone } from "./zone-emphasis";

/**
 * Aplica el `zone_weight_delta` de un objetivo de periodo al % por zona actual
 * de UNA semana y devuelve el reparto resultante (entero, suma exactamente 100).
 *
 * Reglas, en este orden:
 *   1. sumar el delta (que ya viene normalizado a suma 0);
 *   2. suelo de ZONE_FLOOR_PCT SOLO en las zonas aeróbicas (Z1/Z2) que estaban
 *      por encima de 0 — `isAerobicFloorZone` es la fuente única del criterio;
 *      las zonas de calidad SÍ pueden quedar en ~0;
 *   3. nada por debajo de 0;
 *   4. renormalizar a 100 por el método del resto mayor.
 *
 * Zonas que no están en `actual` se ignoran: el delta no INVENTA zonas que la
 * metodología del atleta no reparte.
 */
export function aplicarDeltaDeObjetivo(
  actual: ZoneTargets,
  delta: Record<string, number>,
): ZoneTargets {
  const conDelta: ZoneTargets = {};
  for (const [zona, pct] of Object.entries(actual)) {
    conDelta[zona] = pct + (delta[zona] ?? 0);
  }

  for (const zona of Object.keys(conDelta)) {
    if (isAerobicFloorZone(zona) && conDelta[zona]! < ZONE_FLOOR_PCT && conDelta[zona]! > 0) {
      conDelta[zona] = ZONE_FLOOR_PCT;
    }
    if (conDelta[zona]! < 0) conDelta[zona] = 0;
  }

  return renormalizeTo100(conDelta);
}
