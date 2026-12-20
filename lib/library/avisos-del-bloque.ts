/**
 * LOS AVISOS DE UN BLOQUE (disciplina × zona × objetivo) — qué le queda por
 * revisar y los recuentos que acompañan.
 *
 * Qué hace: a partir de la casilla del mapa (`CatalogMapCell`,
 * `buildCatalogMap`) dice sus avisos con su frase corta, su tono y su frase
 * larga (`avisosDelBloque`), y si el bloque «tiene algo que revisar»
 * (`tieneAlgoQueRevisar`): escalera sin variantes o con peldaños repetidos, y
 * peldaños propuestos por la IA. Puro: sin BD.
 *
 * Vivía dentro de `components/library/catalog-map.tsx`. Sale aquí en la fase 7
 * (20-dic) porque el mapa ya solo pinta un PUNTO y el detalle va dentro del
 * bloque: los dos sitios tienen que decir lo mismo.
 *
 * Quién lo llama: `components/library/catalog-map.tsx` (el punto y el filtro
 * «Tiene algo que revisar») y `components/library/avisos-del-bloque.tsx` (el
 * detalle en la pantalla del bloque).
 */

import type { CatalogMapCell } from "@/lib/library/catalog-map";

export type TonoDeAviso = "problem" | "warn" | "info";

export interface AvisoDelBloque {
  key: "plana" | "floja" | "peldanos" | "colgadas" | "procedencia";
  text: string;
  tone: TonoDeAviso;
  title: string;
}

/** Los avisos que cambian lo que él hace con el bloque: lo que hay que revisar. */
const POR_REVISAR: ReadonlySet<AvisoDelBloque["key"]> = new Set(["plana", "floja", "procedencia"]);

export function esPorRevisar(a: AvisoDelBloque): boolean {
  return POR_REVISAR.has(a.key);
}

export function avisosDelBloque(cell: CatalogMapCell): AvisoDelBloque[] {
  const flags: AvisoDelBloque[] = [];

  if (cell.flatLevels > 0 && cell.flatLevels === cell.filledCount) {
    // Plano por dos motivos MUY distintos, y decirlos igual confunde: o hay un
    // solo peldaño por nivel, o hay varios pero con el texto repetido.
    const repetidos = cell.peldanos > cell.filledCount;
    flags.push({
      key: "plana",
      text: repetidos ? "peldaños repetidos" : "sin variantes",
      tone: "problem",
      title: repetidos
        ? "Hay varios peldaños por nivel, pero con el mismo texto: no varían nada."
        : "Ningún nivel tiene más de un peldaño: no hay con qué variar el entreno.",
    });
  } else if (cell.flatLevels > 0) {
    flags.push({
      key: "floja",
      text: `${cell.flatLevels} sin variantes`,
      tone: "warn",
      title: `${cell.flatLevels} de ${cell.filledCount} niveles tienen un solo peldaño.`,
    });
  }

  if (cell.peldanos > cell.filledCount) {
    flags.push({
      key: "peldanos",
      text: `${cell.peldanos} peldaños`,
      tone: "info",
      title: `${cell.peldanos} peldaños repartidos por los ${cell.filledCount} niveles con contenido.`,
    });
  }

  if (cell.colgadas > 0) {
    flags.push({
      key: "colgadas",
      text: `${cell.colgadas} colgadas`,
      tone: "info",
      title: "Alternativas guardadas sin sitio en la escalera.",
    });
  }

  // QUIÉN LO ESCRIBIÓ: dos estados, no cuatro (su decisión del 2026-08-16:
  // «puede estar si lo ha propuesto el agente o lo ha hecho el entrenador, y
  // punto»). `notCoach` a secas: `unknown` YA está dentro (arreglo del
  // 2026-08-29, que pintaba «22 de 11»). No se puede perder.
  const { total } = cell.provenance;
  const propuestos = cell.provenance.notCoach;
  if (propuestos > 0) {
    flags.push({
      key: "procedencia",
      text:
        propuestos === total
          ? "propuesto por la IA"
          : `${propuestos} propuesto${propuestos === 1 ? "" : "s"} por la IA`,
      tone: "info",
      title:
        propuestos === total
          ? "Ningún peldaño de este bloque lo has escrito tú: están propuestos y puedes cambiarlos."
          : `${propuestos} de ${total} peldaños están propuestos por la IA; el resto los escribiste tú.`,
    });
  }

  return flags;
}

export function tieneAlgoQueRevisar(cell: CatalogMapCell): boolean {
  return avisosDelBloque(cell).some(esPorRevisar);
}
