/**
 * Nota corta y honesta de "esto NO cruzará estructurado por NUESTRA vía
 * actual", derivada de la MISMA predicción `.zwo` que ya usa el export
 * (`lib/workouts/zwo.ts` vía `workoutStructureToZwo`/`assignmentZwo`) — no una
 * segunda heurística. La diferencia es DÓNDE se muestra: hoy el coach solo lo
 * descubre al exportar (`assignment-detail-sheet.tsx`); esta función deja la
 * misma información lista para pintarse en la BIBLIOTECA, antes de que exista
 * siquiera una asignación — al lado de los botones "Copiar bloques/descripción".
 *
 * OJO — distinción que este módulo existe para no volver a perder: la
 * limitación es de **nuestra vía de exportación** (el fichero `.zwo`, nacido
 * para Zwift), NO de TrainingPeaks. Un error real que se coló en una versión
 * anterior de este texto: decir "TrainingPeaks no modela la piscina" es
 * FALSO — TrainingPeaks sí tiene un modelo nativo de natación estructurada
 * (metros + % del ritmo umbral, mismo `Workout Structure Object` que carrera/
 * bici — `docs/specs/trainingpeaks-export/formato.md` §3.1, fuente oficial:
 * TP Structured Swim Workouts FAQ). Lo que NO tenemos es una vía de
 * AUTO-SERVICIO que llegue hasta ahí: esa estructura solo es alcanzable (a)
 * a mano, tecleada por el coach en el Workout Builder de TP, o (b) vía la
 * Partner API (cerrada a uso personal). `.zwo` es Zwift, no TrainingPeaks —
 * y Zwift no tiene modo de natación real, de ahí que NUESTRO fichero nunca
 * lleve estructura de piscina. Cada frase de abajo nombra el fichero `.zwo`
 * como el limitado, nunca "TrainingPeaks" a secas.
 *
 * Cubre los dos casos que el coach pidió señalizar de antemano:
 * - Natación: el `.zwo` nunca lleva piscina estructurada (Zwift no tiene modo
 *   nado). En TrainingPeaks SÍ se puede construir a mano.
 * - Series por DISTANCIA (típico de carrera: "24x800Z3"): `.zwo` solo expresa
 *   duración en SEGUNDOS, nunca distancia — convertir exigiría inventar una
 *   velocidad. El `Workout Structure Object` nativo de TP sí admite
 *   `Length.Unit: "Meter"`, así que esto tampoco es un límite de TP, es del
 *   fichero que generamos.
 *
 * `reason: "empty"` (sin `structure`/inválida) se omite a propósito: esa
 * ausencia ya la señaliza `StructureStatusBadge` ("Estructura pendiente") —
 * duplicarla aquí sería ruido, no una segunda señal útil.
 */

import type { ZwoResult } from "@/lib/workouts/zwo";

export function structuredCoverageNote(zwo: ZwoResult): string | null {
  if (zwo.ok) {
    if (zwo.degradedSteps <= 0) return null;
    return zwo.degradedSteps === 1
      ? "1 paso sin equivalente en el fichero .zwo (nuestra vía de exportación) y llegará solo como texto."
      : `${zwo.degradedSteps} pasos sin equivalente en el fichero .zwo (nuestra vía de exportación) y llegarán solo como texto.`;
  }

  switch (zwo.reason) {
    case "swim":
      return "Natación: el .zwo (Zwift) no admite piscina estructurada, así que esto viaja como texto — no es una limitación de TrainingPeaks, que sí la modela: puedes construirla a mano en su Workout Builder.";
    case "no-structurable-steps":
      return "Sin equivalente en el fichero .zwo (por distancia, o sin zona): esto viaja como texto. Las series por distancia sí se pueden estructurar en TrainingPeaks, a mano en su Workout Builder.";
    case "empty":
      return null;
  }
}
