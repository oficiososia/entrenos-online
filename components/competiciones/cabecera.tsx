/**
 * La cabecera de «Competiciones» (MOTOR-UNICO.md §10): el título, las cuatro
 * vistas del apartado como enlaces (Bandeja · Carreras · Catálogo · Productos) y, a la
 * derecha, las acciones de cada vista. La montan `/competiciones`,
 * `/competiciones/carreras`, `/competiciones/catalogo` y `/competiciones/productos`.
 */
import * as React from "react";

import { ConmutadorDeEnlaces } from "@/components/ui/conmutador-de-enlaces";

export type VistaDeCompeticiones = "bandeja" | "carreras" | "catalogo" | "productos";

const VISTAS: ReadonlyArray<{ clave: VistaDeCompeticiones; etiqueta: string; href: string }> = [
  { clave: "bandeja", etiqueta: "Bandeja", href: "/competiciones" },
  { clave: "carreras", etiqueta: "Carreras", href: "/competiciones/carreras" },
  { clave: "catalogo", etiqueta: "Catálogo", href: "/competiciones/catalogo" },
  { clave: "productos", etiqueta: "Productos", href: "/competiciones/productos" },
];

export function CabeceraDeCompeticiones({ actual, acciones }: { actual: VistaDeCompeticiones; acciones?: React.ReactNode }) {
  return (
    <header className="mb-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-bold tracking-[-0.025em] text-foreground">Competiciones</h1>
        {acciones ? <div className="flex flex-wrap items-center gap-2">{acciones}</div> : null}
      </div>
      <ConmutadorDeEnlaces etiqueta="Competiciones" opciones={VISTAS.map((v) => ({ ...v, actual: v.clave === actual }))} />
    </header>
  );
}
