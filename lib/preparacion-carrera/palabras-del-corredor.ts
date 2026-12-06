/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/palabras-del-corredor.ts` es su ESPEJO
 * idéntico (`npm run espejo:check` del atleta).
 *
 * LAS PALABRAS DE UN CORREDOR POPULAR, en UN sitio (juez de producto, 4-dic, I3: «g/h»,
 * «g/kg», «WBGT 14,3 °C» y la columna «esfuerzo» no las entiende quien llega desde una
 * historia de Instagram). Lo que el código PINTA (rótulos, títulos de tabla, cifras de las
 * tarjetas) sale de aquí; la prosa del motor y los marcadores no cambian (los guardados
 * siguen valiendo):
 *   · los hidratos en carrera, en «gramos de hidratos por hora» (la cifra suelta «g/h» solo
 *     después, cuando ya se ha leído entera);
 *   · los gramos por kilo, en palabras («por kilo de tu peso»);
 *   · el WBGT, como «calor para correr» con su escala (bajo, moderado, alto: las bandas de
 *     bebida de H1, `reglas.ts`), SIN una cifra en °C que parezca la temperatura. Al sol y
 *     con poco viento el WBGT puede pasar de la máxima del aire (el globo negro se calienta
 *     al sol): es correcto, pero leído como «°C» parece un error;
 *   · la columna del ritmo relativo de la guía (±% sobre el medio), «ritmo frente a tu media».
 *
 * Lo usan la guía (`guia-carrera.tsx`), la gráfica del ritmo (`grafica-del-ritmo.tsx`), el
 * informe personal (`informe-carrera.tsx`), los datos clave y el índice del plan de Nexo
 * (`datos-clave-del-informe.ts`, `indice-del-plan.ts`) y las tomas (`pintar-tomas.ts`). Puro.
 */
import { PARAMETROS_POR_DEFECTO } from "./reglas";

/** Los hidratos en carrera, enteros: la primera vez y en los títulos de tabla. */
export const HIDRATOS_POR_HORA = "gramos de hidratos por hora";

/** Lo mismo detrás de una cifra en un sitio estrecho (una tarjeta, una celda): «30–60 g de hidratos por hora». */
export const G_DE_HIDRATOS_POR_HORA = "g de hidratos por hora";

/** Los gramos por kilo, en palabras (la carga de varios días). */
export const G_POR_KILO_Y_DIA = "g de hidratos por kilo de tu peso, al día";

/** Los gramos por kilo de una sola comida (la comida previa, el desayuno). */
export const G_POR_KILO = "g de hidratos por kilo de tu peso";

/** La columna del ritmo relativo de la guía (±% sobre el ritmo medio; antes, «esfuerzo»). */
export const RITMO_FRENTE_A_TU_MEDIA = "ritmo frente a tu media";

export type NivelDeCalor = "bajo" | "moderado" | "alto";

/** El rótulo del WBGT para el corredor. */
export const ROTULO_DEL_CALOR = "calor para correr";

/**
 * Qué es «calor para correr», en una línea (va tras la «i» o bajo la cifra). Sin cifras en
 * °C: la escala, y por qué puede pasar de la temperatura del aire.
 */
export const EXPLICACION_DEL_CALOR =
  "«Calor para correr» junta aire, humedad, sol y viento en una sola escala (el índice WBGT): bajo, moderado o alto. Al sol y con poco viento puede ser más que lo que marca el termómetro: es lo que nota el cuerpo corriendo.";

/** El nivel de calor para correr de un WBGT (°C), con las bandas de bebida de H1; null sin dato. */
export function nivelDeCalor(wbgt_c: number | null | undefined, P: { H1: { wbgt_moderada_c: { valor: number }; wbgt_alta_c: { valor: number } } } = PARAMETROS_POR_DEFECTO): NivelDeCalor | null {
  if (wbgt_c === null || wbgt_c === undefined || !Number.isFinite(wbgt_c)) return null;
  return wbgt_c >= P.H1.wbgt_alta_c.valor ? "alto" : wbgt_c >= P.H1.wbgt_moderada_c.valor ? "moderado" : "bajo";
}

/** «Bajo», «Moderado», «Alto» (para una celda). */
export const PALABRA_DEL_CALOR: Record<NivelDeCalor, string> = { bajo: "Bajo", moderado: "Moderado", alto: "Alto" };
