/**
 * DE UNA BIBLIOTECA A LOS PARÁMETROS DE R3 (PLAN-INTEGRACION-PABLO §1 fila 1 y §4 A3, A6).
 *
 * `aParametros(biblioteca)` da `{ R3: { raciones, plantillas } }`: los dos parámetros que una
 * biblioteca SUSTITUYE, listos para `parametrosCon` y para la copia que el motor guarda en
 * `entradas.parametros` de la versión (lo aprobado no cambia si luego se edita la biblioteca: por
 * eso es una COPIA, sin nada compartido con la entrada). Los gramos de cada fila siguen saliendo
 * de la banda de consenso; la biblioteca solo cambia los ejemplos (`ejemplosDeHidratos`).
 *
 * Recibe una biblioteca YA validada (`validarBiblioteca`, validar.ts). `despues_de_meta` no va a
 * R3: va a `R13.plantillas` (solo si la biblioteca lo trae; si no, R13 no aparece). Con la biblioteca del sistema, los parámetros son los de por
 * defecto: los mismos ejemplos que hoy (lo comprueba su test).
 *
 * Una ración «según etiqueta» no tiene `usda`, que `RacionDeHidratos` (reglas.ts) aún exige; el
 * motor no lo lee (solo los hidratos, la unidad, las cantidades y los textos), así que viaja con
 * `segun_etiqueta: true` y sin `usda`. Cuando A6 toque reglas.ts, `usda` pasa a opcional allí.
 *
 * Puro. Lo llaman el motor al generar (A6) y la vista previa del editor (A5).
 */

import { MOMENTOS_DE_LA_CARGA, type Biblioteca } from "@/lib/preparacion-carrera/bibliotecas/biblioteca";
import type { PlantillasDeRaciones, RacionDeHidratos } from "@/lib/preparacion-carrera/reglas";

export interface ParametrosDeLaBiblioteca {
  R3: { raciones: RacionDeHidratos[]; plantillas: PlantillasDeRaciones };
  /** Solo si la biblioteca trae `despues_de_meta`; sin él, valen las ideas del sistema. */
  R13?: { plantillas: string[][] };
}

export function aParametros(b: Biblioteca): ParametrosDeLaBiblioteca {
  const raciones: RacionDeHidratos[] = b.alimentos.map((a) => structuredClone(a));
  const plantillas = Object.fromEntries(MOMENTOS_DE_LA_CARGA.map((m) => [m, b.plantillas[m].map((idea) => [...idea])])) as PlantillasDeRaciones;
  const R13 = b.plantillas.despues_de_meta ? { plantillas: b.plantillas.despues_de_meta.map((idea) => [...idea]) } : undefined;
  return R13 ? { R3: { raciones, plantillas }, R13 } : { R3: { raciones, plantillas } };
}
