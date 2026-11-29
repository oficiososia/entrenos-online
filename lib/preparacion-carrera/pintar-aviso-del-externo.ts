/**
 * LA PERSONA EXTERNA (sin cuenta) de «Preparar carrera»: lo que se le dice y lo
 * que firma el entrenador, en UN sitio (docs/legal/preparar-carrera/
 * VALIDACION-DATOS.md §2 y §6; art. 13 RGPD en dos capas, LOPDGDD art. 11).
 *
 *   · LA EDAD, en tramos (`EDADES_DEL_EXTERNO`): 18 o más, de 14 a 17 o menos
 *     de 14. Con menos de 14 no hay externo (lo pide su madre, padre o tutor
 *     desde Nexo, como el alta). El tramo decide `adulto` (la cafeína, R11).
 *   · LA CASILLA del entrenador al lanzar, obligatoria y con versión
 *     (`CASILLA_DEL_EXTERNO`, `VERSION_AVISO_DEL_EXTERNO`): la base la exige y
 *     la guarda en el expediente (`informes_carrera.externo_aviso_version`,
 *     migración 20261129150000; `private.externo_aviso_version()` dice la
 *     misma versión: un test lo vigila). Cambiar una coma de los textos de
 *     abajo es una versión nueva, aquí y allí.
 *   · LA PRIMERA CAPA (`avisoParaCopiar`): el texto corto que el entrenador le
 *     manda al pedírselo (WhatsApp, correo…), antes de preparar nada.
 *   · LA SEGUNDA CAPA (`recuadroDePrivacidadDelExterno`): el recuadro que va
 *     DENTRO del PDF del externo, con la URL absoluta de la política y el
 *     código corto del informe (para ejercer sus derechos sin cuenta).
 *
 * Puro: los datos (quién es el entrenador, el contacto, la URL) entran. Lo usan
 * Lanzar (`components/competiciones/lanzar.tsx`), el servidor del motor
 * (`motor/servidor.ts`, `validarDestino`) y el pintor del A4
 * (`components/preparacion-carrera/informe-carrera.tsx`, cuando lo enchufe).
 */

/** La versión vigente de la casilla y de los dos avisos (la misma que `private.externo_aviso_version()`). */
export const VERSION_AVISO_DEL_EXTERNO = "externo-aviso-2026-11-29.1";

/** El texto de la casilla del entrenador al lanzar (sin marcar). */
export const CASILLA_DEL_EXTERNO = "Esta persona me lo ha pedido y la he informado.";

export const EDADES_DEL_EXTERNO = ["18_o_mas", "14_a_17", "menos_de_14"] as const;
export type EdadDelExterno = (typeof EDADES_DEL_EXTERNO)[number];
/** Las que la base admite (con menos de 14 no hay externo). */
export type EdadAdmitida = Exclude<EdadDelExterno, "menos_de_14">;

export const ROTULO_DE_EDAD: Record<EdadDelExterno, string> = {
  "18_o_mas": "18 o más",
  "14_a_17": "De 14 a 17",
  menos_de_14: "Menos de 14",
};

/** Lo que se dice si tiene menos de 14. */
export const SIN_EXTERNO_MENOR_DE_14 = "Con menos de 14 años no se prepara como externo: lo pide su madre, padre o tutor desde Nexo.";

export const esEdadAdmitida = (v: unknown): v is EdadAdmitida => v === "18_o_mas" || v === "14_a_17";

/** El `adulto` del motor según el tramo. */
export const adultoDeLaEdad = (e: EdadAdmitida): boolean => e === "18_o_mas";

/** El código corto del informe que va impreso en el PDF (las 8 primeras cifras del id, en mayúsculas). */
export function codigoCortoDelInforme(informeId: string): string {
  return informeId.replace(/-/g, "").slice(0, 8).toUpperCase();
}

export interface DatosDelAviso {
  /** El entrenador, responsable del tratamiento. */
  responsable: string;
  /** El correo de contacto para los derechos. */
  contacto: string;
  /** La URL ABSOLUTA de la política, con su ancla (p. ej. https://…/privacidad#preparar-carrera). */
  politicaUrl: string;
}

/** La primera capa: lo que el entrenador copia en su mensaje al pedírselo. */
export function avisoParaCopiar(d: DatosDelAviso): string {
  return (
    "Para prepararte el informe de la carrera uso tus respuestas (tramos de objetivo y nivel, tiempo objetivo, cafeína y lo que vas a tomar), " +
    "solo para eso y porque me lo pides. Una IA redacta parte del texto sin saber quién eres. " +
    `Se borra a los 30 días de la carrera. Responsable: ${d.responsable}. Tus derechos: ${d.contacto}. Más: ${d.politicaUrl}`
  );
}

/** La segunda capa: el recuadro dentro del PDF, línea a línea (título primero). */
export function recuadroDePrivacidadDelExterno(d: DatosDelAviso & { codigo: string }): string[] {
  return [
    "Tus datos",
    `Responsable: ${d.responsable}, tu entrenador para este informe. La plataforma lo trata por su encargo.`,
    "Para qué y por qué: preparar este informe porque lo pediste (art. 6.1.b del RGPD). Sin decisiones automáticas: es una pauta que sigues o no.",
    "Qué datos: tus tramos de objetivo y nivel, tu tiempo objetivo, tu tramo de edad, la cafeína y lo que vas a tomar. Ni tu correo ni tu teléfono.",
    "Quién más: una IA (Anthropic, EE. UU., con cláusulas tipo) redacta parte del texto con la carrera y las cifras, sin tu nombre ni nada que te identifique.",
    "Cuánto tiempo: hasta 30 días después de la carrera, nunca más de 12 meses.",
    `Tus derechos (ver, corregir, borrar, oponerte): ${d.contacto}, con el código ${d.codigo}. Puedes reclamar a la AEPD (aepd.es).`,
    `Política de privacidad: ${d.politicaUrl}`,
  ];
}
