/**
 * Detector de DRIFT entre lo que dice la semántica de una escalera y lo que
 * miden sus números.
 *
 * El contrato de `progression_semantics` ya preveía marcar esas
 * contradicciones a mano con flags (`mecanica_contradice`, `dureza_ciega`,
 * `senal_contradice_lectura`), y 35 celdas las llevan. Lo que nunca se
 * automatizó es COMPROBAR que estén puestas: una escalera cuya medida
 * contradice su semántica y no lo declara degrada al copiloto en silencio —
 * le dice "esto sube la densidad" cuando el coach describió una rotación de
 * formas. Este módulo es esa comprobación.
 *
 * PURO: sin BD, sin React. Lo consume `scripts/detector-drift-semantica.ts`
 * (solo lectura) y puede consumirlo la UI cuando se decida enseñarlo.
 *
 * NO corrige nada. Dice qué flag falta y por qué; poner o no poner el flag es
 * una decisión del entrenador sobre SU doctrina, no del detector.
 */

import type { ProgressionMechanic } from "@/lib/workouts/hardness-metrics";
import type { ProgressionSemantics } from "@/lib/periodization/progression-semantics";

/* -------------------------------------------------------------------------- */
/* Umbrales — doctrina, no constantes de física                                */
/* -------------------------------------------------------------------------- */

export interface DriftUmbrales {
  /**
   * Por debajo de este |recorrido de dureza| se considera que la medida NO ve
   * la progresión. El span de una escalera sana ronda 0,3–0,7; 0,05 es ruido.
   */
  durezaCiega: number;
  /**
   * Recorrido de dureza NEGATIVO por debajo de esto = la medida dice que la
   * escalera va hacia atrás.
   */
  senalInvertida: number;
}

export const UMBRALES_DRIFT_POR_DEFECTO: DriftUmbrales = {
  durezaCiega: 0.05,
  senalInvertida: -0.05,
};

/* -------------------------------------------------------------------------- */
/* Flags del contrato que este detector sabe juzgar                            */
/* -------------------------------------------------------------------------- */

export const FLAGS_DETECTABLES = [
  "mecanica_contradice",
  "dureza_ciega",
  "senal_contradice_lectura",
] as const;

export type FlagDetectable = (typeof FLAGS_DETECTABLES)[number];

export interface DriftEntrada {
  semantics: ProgressionSemantics | null;
  mechanic: ProgressionMechanic | null;
  hardnessSpan: number | null;
}

export interface DriftHallazgo {
  flag: FlagDetectable;
  /** Por qué, en una frase, con los números que lo sostienen. */
  motivo: string;
}

export interface DriftResultado {
  /** Flags que los números JUSTIFICAN. */
  esperados: DriftHallazgo[];
  /** De esos, los que la celda NO declara. Es el drift. */
  faltan: DriftHallazgo[];
  /**
   * Flags detectables que la celda declara y los números NO sostienen. No es
   * necesariamente un error — el entrenador ve cosas que la medida no —, pero
   * conviene revisarlos cuando la escalera cambia.
   */
  sobran: FlagDetectable[];
}

/* -------------------------------------------------------------------------- */
/* Detección                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Sin semántica no hay nada que contradecir: una celda sin `progression_semantics`
 * no está en drift, está sin describir (que es otro problema y se cuenta aparte).
 */
export function detectSemanticDrift(
  entrada: DriftEntrada,
  umbrales: DriftUmbrales = UMBRALES_DRIFT_POR_DEFECTO,
): DriftResultado {
  const vacio: DriftResultado = { esperados: [], faltan: [], sobran: [] };
  const { semantics, mechanic, hardnessSpan } = entrada;
  if (!semantics) return vacio;

  const esperados: DriftHallazgo[] = [];

  /* 1. La mecánica medida afirma una DIRECCIÓN que la semántica niega.
        `rotacion` = el coach rota formas, no empuja una variable; que la
        medida diga "densidad" o "consolidación" es exactamente el caso que el
        flag `mecanica_contradice` existe para declarar. `mixta` y `plana` no
        afirman dirección, así que no contradicen nada. */
  if (
    semantics.direccion === "rotacion" &&
    (mechanic === "densidad" || mechanic === "consolidacion")
  ) {
    esperados.push({
      flag: "mecanica_contradice",
      motivo: `la semántica dice rotación y la mecánica medida dice «${mechanic}»`,
    });
  }

  /* 2. El volumen de zona CRECE peldaño a peldaño y la dureza no se entera.
        La escalera progresa de verdad pero la medida está ciega, así que
        cualquiera que ordene por dureza la tratará como plana. */
  if (
    semantics.volumenZona === "creciente" &&
    hardnessSpan != null &&
    Math.abs(hardnessSpan) < umbrales.durezaCiega
  ) {
    esperados.push({
      flag: "dureza_ciega",
      motivo: `volumen creciente con recorrido de dureza ${hardnessSpan.toFixed(3)} (< ${umbrales.durezaCiega})`,
    });
  }

  /* 3. La semántica dice que la escalera va HACIA lo continuo (más duro) y la
        señal medida va al revés. O la medida miente o la escalera está mal
        ordenada; en ambos casos hay que declararlo. */
  if (
    semantics.direccion === "hacia_continuo" &&
    hardnessSpan != null &&
    hardnessSpan < umbrales.senalInvertida
  ) {
    esperados.push({
      flag: "senal_contradice_lectura",
      motivo: `dice hacia_continuo y el recorrido de dureza es ${hardnessSpan.toFixed(3)}`,
    });
  }

  const declarados = new Set(semantics.flags);
  const faltan = esperados.filter((e) => !declarados.has(e.flag));
  const esperadosSet = new Set(esperados.map((e) => e.flag));
  const sobran = FLAGS_DETECTABLES.filter(
    (f) => declarados.has(f) && !esperadosSet.has(f),
  );

  return { esperados, faltan, sobran };
}
