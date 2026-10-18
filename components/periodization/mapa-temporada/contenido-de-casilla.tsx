"use client";

/**
 * contenido-de-casilla.tsx — Lo que se ve DENTRO de la celda de un deporte en
 * un bloque de la tabla del mapa (`tabla-del-mapa.tsx`): lo que él escribió y,
 * además, lo que dice lo PUESTO en el calendario (`casilla-deducida.ts`):
 *   · en blanco con calidad puesta → «Z5 · puesto», en cursiva y gris: es
 *     solo lectura, no es suyo;
 *   · suya y no cuadra con lo puesto → un punto en la esquina, sin texto.
 * La pantalla del iPad no lleva frases: el porqué largo solo va en la
 * etiqueta accesible.
 */

import { cn } from "@/lib/utils";
import { textoDeCasillaDeducida, type LecturaDeCasilla } from "@/lib/periodization/mapa-temporada/casilla-deducida";

/** Lo que la lectura añade a la etiqueta accesible de la celda («» si nada). */
export function etiquetaDeLectura(lectura: LecturaDeCasilla | null | undefined): string {
  if (!lectura) return "";
  return lectura.tipo === "deducida"
    ? `. Según lo puesto: ${textoDeCasillaDeducida(lectura.zonas)}`
    : ". No cuadra con lo puesto";
}

export function ContenidoDeCasilla({
  texto,
  nota,
  lectura,
}: {
  /** Lo suyo, corto (`textoCortoDeCasilla`); «» en blanco. */
  texto: string;
  nota: string | null;
  lectura: LecturaDeCasilla | null | undefined;
}) {
  const deducida = !texto && lectura?.tipo === "deducida" ? lectura.zonas : null;
  return (
    <>
      <span className={cn("line-clamp-2 break-words", deducida && "text-muted-foreground italic")} data-deducida={deducida ? "" : undefined}>
        {deducida ? textoDeCasillaDeducida(deducida) : texto}
        {nota ? <sup className="ml-px text-primary not-italic">•</sup> : null}
      </span>
      {lectura?.tipo === "no_cuadra" ? (
        <span aria-hidden="true" data-no-cuadra="" className="absolute top-1 right-1 size-1.5 rounded-full bg-amber-500" />
      ) : null}
    </>
  );
}
