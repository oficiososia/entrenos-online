// ESPEJO de entrenos-atleta/lib/athlete/threshold-hr.ts — idéntico. El original es el de la app del atleta: un arreglo allí se trae aquí (y al revés). Lo usa lib/athletes/fc-del-historico.ts.
/**
 * Pulso de UMBRAL derivado del pulso máximo, por anclas de %HRmax.
 *
 * POR QUÉ. `/perfil` dice «falta pulso de umbral» y ése es el hueco que de
 * verdad degrada el plan: `max_hr` hoy no lo consume nadie, pero `threshold_hr`
 * es lo que el entrenador usa para las zonas. Preguntárselo al atleta no
 * funciona (no lo sabe) y el test de campo es una sesión dura que casi nadie
 * hace.
 *
 * DE DÓNDE SALEN LOS NÚMEROS. Nuuttila et al. (2025), *The accuracy of fixed
 * intensity anchors to estimate lactate thresholds in recreational runners*,
 * Eur J Appl Physiol — DOI 10.1007/s00421-025-05748-8, PMC12354492.
 * **165 corredores recreativos (101 hombres, 64 mujeres)**, test incremental
 * máximo en tapiz. Población exactamente la nuestra, no élite.
 *
 *   LT1:  mujeres 83,6 ± 4,2 %HRmax   ·  hombres 78,9 ± 4,4 %HRmax
 *   LT2:  mujeres 91,7 ± 2,2 %HRmax   ·  hombres 89,9 ± 2,4 %HRmax
 *
 * Error absoluto medio publicado: 4,9-7,4 lpm en LT1 y **2,8-5,2 lpm en LT2**.
 *
 * POR SEXO, y no un número único, porque los autores lo dicen explícitamente:
 * «LT1 occurred at a higher relative intensity (HR, speed and VO2) in females
 * compared to males, suggesting that same fixed values should not be used for
 * both sexes».
 *
 * EL AVISO QUE NO SE PUEDE QUITAR DE LA PANTALLA. Esto es una SEMILLA, no una
 * verdad. El umbral de lactato de una persona concreta aparece en cualquier
 * punto entre el 60 % y el 90 % de su HRmax (Iannetta 2020, n=100,
 * DOI 10.1249/mss.0000000000002147). La media de 165 personas no es el número
 * de ninguna de ellas. Sirve para arrancar y para que el coach lo ajuste
 * viendo entrenar al atleta — no para sustituir una medición.
 *
 * Módulo PURO. Los porcentajes son PARÁMETROS DE DOCTRINA: el entrenador los
 * recalibra, no yo.
 */

/** `athletes.gender` — texto libre en BD, se normaliza aquí. */
export type SexoAtleta = "hombre" | "mujer" | "desconocido";

export interface AnclasHrmax {
  /** LT1 / VT1 — el primer umbral. En la doctrina del proyecto, Z2. */
  lt1: number;
  /** LT2 / VT2 — «el umbral» a secas. En la doctrina del proyecto, Z4. */
  lt2: number;
}

export interface ParametrosUmbralHr {
  hombre: AnclasHrmax;
  mujer: AnclasHrmax;
  /**
   * Cuando no se sabe el sexo. En LT2 los dos sexos distan 1,8 puntos (~3 lpm),
   * así que el punto medio es un compromiso razonable — y se marca en el
   * resultado para poder pedir el dato en pantalla. En LT1 la distancia es de
   * 4,7 puntos, mucho peor: por eso ahí se avisa más fuerte.
   */
  desconocido: AnclasHrmax;
}

/** Medias publicadas por Nuuttila 2025. Recalibrables por el entrenador. */
export const PARAMETROS_UMBRAL_HR_POR_DEFECTO: ParametrosUmbralHr = {
  hombre: { lt1: 0.789, lt2: 0.899 },
  mujer: { lt1: 0.836, lt2: 0.917 },
  desconocido: { lt1: 0.8125, lt2: 0.908 },
};

/**
 * Desviación típica publicada del ancla LT2, en puntos de %HRmax. Se usa para
 * traducir la incertidumbre a latidos y poder ENSEÑARLA. No es decorativa: sin
 * ella la cifra parece una medición.
 */
const SD_LT2 = 0.023;

export interface UmbralHrEstimado {
  /** LT2 en lpm — el que va a `athlete_physiology.threshold_hr`. */
  lpm: number;
  /** LT1 en lpm. Todavía no lo consume nadie; se calcula porque es gratis. */
  lpmLt1: number;
  sexoUsado: SexoAtleta;
  /** Porcentaje aplicado, para poder decirlo en pantalla. */
  porcentajeLt2: number;
  /** ± lpm de una desviación típica. Con HRmax 180 salen ~4 lpm. */
  margenLpm: number;
}

/** `athletes.gender` viene como texto libre; se acepta lo que se ha visto. */
export function normalizarSexo(valor: unknown): SexoAtleta {
  if (typeof valor !== "string") return "desconocido";
  const v = valor.trim().toLowerCase();
  if (["m", "male", "hombre", "masculino", "h"].includes(v)) return "hombre";
  if (["f", "female", "mujer", "femenino", "w"].includes(v)) return "mujer";
  return "desconocido";
}

/**
 * Deriva el pulso de umbral desde el máximo.
 *
 * Devuelve `null` si no hay HRmax: NUNCA se inventa un umbral sin su ancla.
 * Un `threshold_hr` de relleno se propaga a las zonas y al plan entero, y eso
 * es peor que el campo vacío que está ahora.
 */
export function estimarUmbralHr(
  maxHrLpm: number | null | undefined,
  sexo: SexoAtleta,
  parametros: ParametrosUmbralHr = PARAMETROS_UMBRAL_HR_POR_DEFECTO,
): UmbralHrEstimado | null {
  if (
    typeof maxHrLpm !== "number" ||
    !Number.isFinite(maxHrLpm) ||
    maxHrLpm <= 0
  ) {
    return null;
  }

  const anclas = parametros[sexo];

  return {
    lpm: Math.round(maxHrLpm * anclas.lt2),
    lpmLt1: Math.round(maxHrLpm * anclas.lt1),
    sexoUsado: sexo,
    porcentajeLt2: anclas.lt2,
    margenLpm: Math.max(1, Math.round(maxHrLpm * SD_LT2)),
  };
}
