/**
 * EL ORDEN DE LAS SERIES DE UNA PIEZA — doctrina MEDIDA, no elegida.
 *
 * De su histórico (engram `calentamientos/matriz-de-calentamientos`, 2 temporadas,
 * 82 calentamientos escritos):
 *
 *  · **La activación va la última**: 37 de 39 calentamientos con activación
 *    acaban en ella (94,9%). Solo 3 rompen el orden. Secuencias más frecuentes:
 *    `C`, `CA`, `CC`, `TA`, `CCC`, `CAA`, `CCCC` — cuando hay DOS activaciones,
 *    van las dos al final (`CAA`), nunca intercaladas.
 *  · **Nunca tres activaciones**: 0/1/2 series de activación, jamás 3.
 *
 * ESTO AVISA, NO IMPIDE. Es su doctrina y es él quien decide romperla: el
 * generador de las 5 compuestas SÍ abortaba ante estas mismas condiciones
 * (era una máquina escribiendo en su nombre), pero cuando el que escribe es el
 * entrenador la regla se convierte en un aviso. Ver el encargo: «Si el
 * entrenador rompe ese orden, avisa pero no lo impidas — es su decisión.»
 *
 * PURO (sin IO): se usa en el editor de cliente para avisar mientras escribe y
 * en la server action para no guardar un aviso distinto del que vio.
 */

/** Valores admitidos por `session_segments.swim_role` (CHECK en BD). */
export const SWIM_ROLES = [
  "warmup",
  "drill",
  "preset",
  "main",
  "pull",
  "kick",
  "cooldown",
] as const;

export type SwimRole = (typeof SWIM_ROLES)[number];

export function isSwimRole(v: string | null | undefined): v is SwimRole {
  return v != null && (SWIM_ROLES as readonly string[]).includes(v);
}

/**
 * Etiquetas en el idioma del entrenador. `warmup` es "preparación" y `preset`
 * es "activación" — así se sembraron los 190 segmentos y así lo dice él.
 */
export const SWIM_ROLE_LABELS: Record<SwimRole, string> = {
  warmup: "Preparación",
  drill: "Técnica",
  preset: "Activación",
  main: "Principal",
  pull: "Brazos",
  kick: "Patada",
  cooldown: "Suave",
};

/** El rol que marca activación. Constante nombrada: `preset` no se lee solo. */
export const ACTIVATION_ROLE: SwimRole = "preset";

export interface SeriesOrderInput {
  /** `session_segments.swim_role` de esa serie. */
  swimRole: string | null;
}

export type SeriesOrderWarningCode =
  | "activacion_no_final"
  | "tres_activaciones";

export interface SeriesOrderWarning {
  code: SeriesOrderWarningCode;
  /** Texto listo para pintar. */
  message: string;
  /** Posiciones 1-based implicadas, para resaltar las filas. */
  positions: number[];
}

/**
 * Comprueba el orden contra su doctrina medida. Devuelve avisos; NUNCA es un
 * veto. Lista vacía = el orden es el suyo.
 */
export function checkSeriesOrder(
  series: readonly SeriesOrderInput[],
): SeriesOrderWarning[] {
  const warnings: SeriesOrderWarning[] = [];
  const roles = series.map((s) => s.swimRole);

  const activationPositions: number[] = [];
  roles.forEach((r, i) => {
    if (r === ACTIVATION_ROLE) activationPositions.push(i + 1);
  });

  if (activationPositions.length === 0) return warnings;

  // "La activación la última" con más de una activación = TODAS al final, en
  // bloque (`CAA`). Basta comprobar que después de la primera activación no
  // queda ninguna serie que no lo sea.
  const firstActivation = activationPositions[0]! - 1;
  const trailingNonActivation: number[] = [];
  for (let i = firstActivation + 1; i < roles.length; i += 1) {
    if (roles[i] !== ACTIVATION_ROLE) trailingNonActivation.push(i + 1);
  }
  if (trailingNonActivation.length > 0) {
    warnings.push({
      code: "activacion_no_final",
      // DOS ARREGLOS EN LA MISMA FRASE (2026-08-26):
      //
      // 1. EL DENOMINADOR VA DICHO. Antes decía «el 95% de los calentamientos
      //    (37 de 39)» sin nombrar qué eran los 39: no son los 82 de su
      //    histórico, sino LOS QUE LLEVAN ACTIVACIÓN. Un porcentaje sobre un
      //    denominador que el lector supone mal es un dato parcial servido
      //    como si fuera el dato.
      // 2. LA PANTALLA LE HABLA DE TÚ. Decía «en SU histórico» en una app que
      //    tutea al entrenador, y el histórico es el suyo: se le estaba
      //    hablando de él en tercera persona sobre lo que él mismo escribió.
      message:
        "La activación va la última: de tus 39 calentamientos con activación, 37 acaban en ella (el 95%). Aquí quedan series después de ella.",
      positions: [...activationPositions, ...trailingNonActivation].sort(
        (a, b) => a - b,
      ),
    });
  }

  if (activationPositions.length >= 3) {
    warnings.push({
      code: "tres_activaciones",
      message:
        "Tres series de activación: en dos temporadas no escribiste más de dos.",
      positions: activationPositions,
    });
  }

  return warnings;
}
