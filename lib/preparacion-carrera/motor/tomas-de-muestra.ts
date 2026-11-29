/**
 * SOLO PARA LAS PRUEBAS (no lo importa ningún código de la app): una maratón
 * con los puestos de geles de Valencia 2026 (km 16,2 · 25,8 · 34, con su
 * `productos_ref` probable) y un trozo del catálogo de `productos_nutricion`
 * con cifras de PRUEBA (no las del catálogo de verdad: lo que se fija es el
 * cableado de los productos hasta las tomas y sus pintados). La usan las
 * pruebas del motor (`preparar.test.ts`, `servidor.test.ts`), de la revisión
 * y del A4 (`components/competiciones/*.test.tsx`, `informe-carrera.test.tsx`).
 */

import MUESTRAS from "../carreras-de-muestra.json";
import { entradaDelCatalogoDeFila, type EntradaDelCatalogo, type RespuestasDelFormulario } from "../modelo";
import type { ProductoDeNutricion } from "../productos";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const ID_GEL = ID(101);
export const ID_GEL_CAFEINA = ID(102);
export const ID_NARANJA_CARRERA = ID(103);
export const ID_CITRICO_CARRERA = ID(104);
export const ID_SIN_VERIFICAR = ID(105);
export const ID_BEBIDA = ID(106);

const producto = (id: string, marca: string, nombre: string, extra: Partial<ProductoDeNutricion> = {}): ProductoDeNutricion => ({
  id,
  clave: nombre.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  marca,
  nombre,
  tipo: "gel",
  unidad_ml: null,
  unidad_g: 40,
  hidratos_g: 25,
  cafeina_mg: 0,
  sodio_mg: 20,
  sodio_origen: "derivado_de_sal",
  verificado: true,
  discrepancia: null,
  fuente_url: "https://ejemplo.org/ficha",
  fuente_tipo: "fabricante",
  verificado_at: "2026-11-29",
  activo: true,
  ...extra,
});

export const CATALOGO_DE_MUESTRA: ProductoDeNutricion[] = [
  producto(ID_GEL, "Maurten", "Gel 100"),
  producto(ID_GEL_CAFEINA, "Maurten", "Gel 100 CAF 100", { cafeina_mg: 100, sodio_mg: 22, discrepancia: "La ficha UK y la ES no dan el mismo sodio." }),
  producto(ID_NARANJA_CARRERA, "Enervit", "Liquid Gel Orange (naranja)", { unidad_g: null, unidad_ml: 60, hidratos_g: 30, sodio_mg: 3 }),
  producto(ID_CITRICO_CARRERA, "Enervit", "Liquid Gel Competition con cafeína (cítrico)", { unidad_g: null, unidad_ml: 60, hidratos_g: 30, cafeina_mg: 25, sodio_mg: 3 }),
  producto(ID_SIN_VERIFICAR, "HSN", "EvoEnergy Gel sin cafeína", { verificado: false, hidratos_g: 30, sodio_mg: 100, sodio_origen: "etiqueta" }),
  producto(ID_BEBIDA, "PowerBar", "Isoactive (33 g en 500 ml)", { tipo: "bebida", unidad_g: null, unidad_ml: 500, hidratos_g: 29, cafeina_mg: 0, sodio_mg: 370, sodio_origen: "etiqueta" }),
];

/** Con variantes (marca → producto → sabor, migración 20261129160000): Crown «Energy Gel» (naranja y limón con las mismas cifras; cola con cafeína) y Victory «Energy Up!» (una sola fila, tres sabores). Lo usan las pruebas del selector y de la tabla de productos. */
export const ID_CROWN_NARANJA = "00000000-0000-4000-8000-000000000201";
export const ID_CROWN_COLA = "00000000-0000-4000-8000-000000000202";
export const ID_VICTORY = "00000000-0000-4000-8000-000000000203";
const variante = (id: string, marca: string, producto: string, sabor: string | null, sabores: string[], extra: Partial<ProductoDeNutricion> = {}): ProductoDeNutricion => ({
  ...CATALOGO_DE_MUESTRA[0]!,
  id,
  clave: `v-${id.slice(-3)}`,
  marca,
  nombre: `${producto} (${sabor ?? sabores.join(", ")})`,
  producto,
  sabor,
  sabores,
  color: null,
  ...extra,
});
export const CATALOGO_CON_VARIANTES: ProductoDeNutricion[] = [
  ...CATALOGO_DE_MUESTRA,
  variante(ID_CROWN_NARANJA, "Crown Sport Nutrition", "Energy Gel", "naranja, limón", ["naranja", "limón"], { hidratos_g: 25.3, sodio_mg: 51, sodio_origen: "etiqueta" }),
  variante(ID_CROWN_COLA, "Crown Sport Nutrition", "Energy Gel", "cola", ["cola"], { hidratos_g: 25.3, cafeina_mg: 40, sodio_mg: 51, sodio_origen: "etiqueta" }),
  variante(ID_VICTORY, "Victory Endurance", "Energy Up!", null, ["limón", "naranja", "sandía"], { hidratos_g: 40 }),
];

const GUIA = "https://www.valenciaciudaddelrunning.com/en/marathon/race-guide/";

/** Una maratón (la de Sevilla de muestra) con los puestos de geles de Valencia 2026 y su `productos_ref`. */
export function carreraConGeles(): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
  const base = entradaDelCatalogoDeFila({ id: "cat-valencia", ...fila, lat: 39.46, lon: -0.35 });
  return {
    ...base,
    fecha: "2026-12-06",
    avituallamientos: {
      puntos: [
        { tramo: "carrera", km: "5, 10, 15, 20, 25, 30, 35 y 40", da: ["agua", "isotónica"] },
        { tramo: "carrera", km: "16,2; 25,8; 34 (puntos de geles)", da: ["geles", "geles con cafeína"] },
      ],
      productos: null,
      textos_oficiales: [],
      nota: null,
      productos_ref: [
        { da: "geles", texto_oficial: "gel de naranja sin cafeína", producto_id: ID_NARANJA_CARRERA, certeza: "probable", cafeina: false, fuente_url: GUIA, verificado_at: "2026-11-29" },
        { da: "geles con cafeína", texto_oficial: "gel cítrico con cafeína", producto_id: ID_CITRICO_CARRERA, certeza: "probable", cafeina: true, fuente_url: GUIA, verificado_at: "2026-11-29" },
      ],
    },
  };
}

/** Carla: 4 h de objetivo, sus dos geles del catálogo y la cafeína en «sí» y probada. */
export const RESPUESTAS_CON_TOMAS: RespuestasDelFormulario = {
  objetivo: "terminar",
  tiempo_objetivo_min: 240,
  hidratos_entreno_g_h: "30_a_60",
  productos: [{ ref: ID_GEL }, { ref: ID_GEL_CAFEINA }],
  cafeina_quiere: "si",
  cafeina_probada: "si",
};
