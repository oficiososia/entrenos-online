/**
 * vista-de-atletas.tsx — El conmutador de vista de `/athletes`: Lista ·
 * Temporada. Son enlaces (`?vista=`, resueltos por el servidor): la lista no
 * paga la consulta de la temporada del equipo, y la vista se puede abrir
 * directamente. Cada opción mide 44 px de alto. La vista y su URL:
 * `lib/athletes/vista-de-atletas.ts`.
 */

import * as React from "react";

import { ConmutadorDeEnlaces } from "@/components/ui/conmutador-de-enlaces";
import { VISTAS_DE_ATLETAS, hrefDeVista, type VistaDeAtletas } from "@/lib/athletes/vista-de-atletas";

const ETIQUETA: Record<VistaDeAtletas, string> = { lista: "Lista", temporada: "Temporada" };

export function VistaDeAtletasConmutador({
  actual,
  raw,
}: {
  actual: VistaDeAtletas;
  /** Los `searchParams` de la página: el resto de parámetros se conservan. */
  raw: Record<string, string | string[] | undefined>;
}) {
  return (
    <ConmutadorDeEnlaces
      opciones={VISTAS_DE_ATLETAS.map((v) => ({ clave: v, etiqueta: ETIQUETA[v], href: hrefDeVista(raw, v), actual: actual === v }))}
    />
  );
}
