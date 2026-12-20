"use client";

/**
 * EL AVANCE DE LA BIBLIOTECA en la cabecera de marca (rediseño iPhone,
 * 20-dic-2026): «23 de 40 bloques · 226 de 400 niveles».
 *
 * La cabecera vive en el layout (`library-topbar.tsx`) y no lee datos; quien
 * los ha contado es el mapa de bloques (`catalog-map.tsx`, de servidor, con
 * `catalogMapCoverage`). El mapa monta `<PublicarAvance>` con sus cifras y la
 * cabecera las pinta mientras el mapa esté en pantalla; al salir de él (otro
 * tipo, otra disciplina) se borran. No se calcula nada nuevo: son las mismas
 * cifras que el mapa enseñaba encima de la tabla.
 */

import * as React from "react";

export type AvanceDeLaBiblioteca = {
  bloques: number;
  bloquesTotal: number;
  niveles: number;
  nivelesTotal: number;
};

const Contexto = React.createContext<{
  avance: AvanceDeLaBiblioteca | null;
  poner: (a: AvanceDeLaBiblioteca | null) => void;
} | null>(null);

export function AvanceProvider({ children }: { children: React.ReactNode }) {
  const [avance, poner] = React.useState<AvanceDeLaBiblioteca | null>(null);
  const valor = React.useMemo(() => ({ avance, poner }), [avance]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useAvanceDeLaBiblioteca(): AvanceDeLaBiblioteca | null {
  return React.useContext(Contexto)?.avance ?? null;
}

/** Lo monta el mapa con sus cifras; no pinta nada. */
export function PublicarAvance(props: AvanceDeLaBiblioteca) {
  const poner = React.useContext(Contexto)?.poner;
  const { bloques, bloquesTotal, niveles, nivelesTotal } = props;
  React.useEffect(() => {
    if (!poner) return;
    poner({ bloques, bloquesTotal, niveles, nivelesTotal });
    return () => poner(null);
  }, [poner, bloques, bloquesTotal, niveles, nivelesTotal]);
  return null;
}
