/**
 * LA BIBLIOTECA DE IDEAS DE HIDRATOS (PLAN-INTEGRACION-PABLO §1 filas 1–2 y §4 A3): su forma.
 *
 * Una biblioteca es lo que el entrenador cura para la carga (R3), el desayuno del día D (R4) y
 * la línea de «después de meta» (R13): ideas intercambiables, cada una una lista de raciones de
 * una FUENTE DE HIDRATOS con sus gramos de hidratos. No es un menú ni una dieta
 * (PLAN-INTEGRACION-PABLO §0.2, X1–X3; VALIDACION-PLAN-COMIDAS C1, C3 y C4):
 *   · `alimentos` tiene la MISMA forma que `R3.raciones` (`RacionDeHidratos`, reglas.ts) y
 *     ningún campo de otros nutrientes; su fuente es USDA (`usda.fdc_id`) o «según etiqueta»
 *     (`segun_etiqueta: true`, escrita a mano copiando el envase). Nunca un producto del
 *     catálogo ni una marca: las ideas son genéricas y las marcas solo salen de lo que elige la
 *     persona en el catálogo (decisión 6 del dueño, 3-dic);
 *   · `plantillas` tiene la forma de `R3.plantillas` (`PlantillasDeRaciones`) más, opcional,
 *     `despues_de_meta`; sus claves son el enum CERRADO `MOMENTOS` (X3).
 *
 * `BIBLIOTECA_DEL_SISTEMA` es la de por defecto (`raciones-de-hidratos.json`, la misma que leen
 * `PARAMETROS_POR_DEFECTO.R3.raciones` y `.plantillas`). Puro. Lo usan `validar.ts` (el borde),
 * `a-parametros.ts` (biblioteca → R3) y, después, la pantalla y el motor (A5, A6).
 */

import { COMIDAS_DEL_DIA, PARAMETROS_POR_DEFECTO, type PlantillasDeRaciones, type RacionDeHidratos } from "@/lib/preparacion-carrera/reglas";

/** Los momentos de la carga y del día D, con plantillas en R3 (todos obligatorios en una biblioteca). */
export const MOMENTOS_DE_LA_CARGA = [...COMIDAS_DEL_DIA, "desayuno_d0", "desayuno_d0_liquido"] as const satisfies ReadonlyArray<keyof PlantillasDeRaciones>;
export type MomentoDeLaCarga = (typeof MOMENTOS_DE_LA_CARGA)[number];

/** El enum CERRADO de momentos (X3): ninguno fuera de la carga, el día D y la primera hora después de meta. */
export const MOMENTOS = [...MOMENTOS_DE_LA_CARGA, "despues_de_meta"] as const;
export type Momento = (typeof MOMENTOS)[number];

/** El alimento de USDA FoodData Central (CC0) del que salen los hidratos. */
export type FuenteUsda = NonNullable<RacionDeHidratos["usda"]>;

/** Una ración: la forma de `R3.raciones`, con la fuente USDA o «según etiqueta» (una de las dos). */
export type AlimentoDeLaBiblioteca = Omit<RacionDeHidratos, "usda"> &
  ({ usda: FuenteUsda; segun_etiqueta?: undefined } | { usda?: undefined; segun_etiqueta: true });

/** Las ideas de cada momento: cada idea, las `clave` de sus alimentos (el primero es el que se ajusta). */
export type PlantillasDeLaBiblioteca = PlantillasDeRaciones & { despues_de_meta?: string[][] };

export interface Biblioteca {
  alimentos: AlimentoDeLaBiblioteca[];
  plantillas: PlantillasDeLaBiblioteca;
}

export type FuenteDeLaRacion = { tipo: "usda"; fdc_id: number } | { tipo: "etiqueta" };

/** De dónde salen los hidratos de una ración. */
export const fuenteDe = (a: AlimentoDeLaBiblioteca): FuenteDeLaRacion =>
  a.usda ? { tipo: "usda", fdc_id: a.usda.fdc_id } : { tipo: "etiqueta" };

/**
 * Los topes de tamaño. `bytes` es el CHECK de `bibliotecas_de_hidratos.contenido` (migración 54,
 * §2.1); los demás son nuestros: holgados frente a la del sistema (16 alimentos, 2 ideas por
 * momento, 5 alimentos por idea) y cortos para que nada se convierta en un recetario.
 */
export const TOPES = {
  bytes: 32 * 1024,
  alimentos: 60,
  ideas_por_momento: 8,
  alimentos_por_idea: 6,
  clave: 40,
  texto: 120,
  nombre_en: 200,
  /** Cuántos pasos caben hasta el tope (el bucle de `ejemplosDeHidratos`). */
  pasos: 50,
  piezas: 20,
  g_o_ml: 1000,
  g_por_pieza: 500,
} as const;

/** Una fuente de hidratos sólida tiene al menos esto por 100 g (el criterio `cho_g ≥ 5` del subconjunto de USDA, §2.2). */
export const MIN_HIDRATOS_100_SOLIDO = 5;

/** La biblioteca del sistema: `raciones-de-hidratos.json`, tal como la leen los parámetros por defecto de R3 y R13. */
export const BIBLIOTECA_DEL_SISTEMA: Biblioteca = {
  alimentos: PARAMETROS_POR_DEFECTO.R3.raciones.valor as AlimentoDeLaBiblioteca[],
  plantillas: { ...PARAMETROS_POR_DEFECTO.R3.plantillas.valor, despues_de_meta: PARAMETROS_POR_DEFECTO.R13.plantillas.valor },
};
