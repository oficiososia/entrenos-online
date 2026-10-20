/**
 * EL CSV DE LA BANDEJA DE ALTAS: una fila por alta, una columna por campo de
 * `seccionesDelAlta` (las mismas para todas: un alta que no dijo algo deja la
 * celda vacía). PURO; el escapado es el de `lib/export/csv.ts`.
 *
 * Lo descarga «Exportar CSV» de `components/athletes/altas/bandeja-de-altas.tsx`.
 * Un alta cuyo `datos` no cuadra con el esquema sale con estado y fecha y el
 * resto vacío: no desaparece del fichero.
 */

import { toCsv } from "@/lib/export/csv";

import { seccionesDelAlta } from "./campos-del-alta";
import { cuestionarioVacio, type Cuestionario } from "./cuestionario";

export interface AltaParaCsv {
  estado: string;
  enviadaEn: string;
  cuestionario: Cuestionario | null;
}

/** El BOM hace que Excel lea el UTF-8 (tildes) sin preguntar. */
export const BOM = "﻿";

export function csvDeAltas(altas: readonly AltaParaCsv[]): string {
  const plantilla = seccionesDelAlta({ ...cuestionarioVacio(), gender: "prefer_not_to_say" }).flatMap((s) => s.campos);
  // La columna del ciclo solo sale en mujeres: en el CSV va siempre.
  const claves = [...plantilla.map((c) => c.clave)];
  if (!claves.includes("ciclo")) claves.splice(claves.indexOf("gimnasio") + 1, 0, "ciclo");
  const filas = altas.map((a) => {
    const campos = new Map(
      (a.cuestionario ? seccionesDelAlta(a.cuestionario).flatMap((s) => s.campos) : []).map((c) => [c.clave, c.valor]),
    );
    return [a.estado, a.enviadaEn.slice(0, 10), ...claves.map((k) => campos.get(k) ?? "")];
  });
  return toCsv(["estado", "enviada", ...claves], filas);
}
