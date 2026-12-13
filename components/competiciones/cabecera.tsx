/**
 * La cabecera de «Competiciones» (MOTOR-UNICO.md §10): el título, las cinco
 * vistas del apartado como enlaces (Bandeja · Carreras · Catálogo · Productos · Hidratos) y,
 * a la derecha, las acciones de cada vista. La montan `/competiciones`,
 * `/competiciones/carreras`, `/competiciones/catalogo`, `/competiciones/productos` y
 * `/competiciones/hidratos` (las bibliotecas de ideas de hidratos, PLAN-INTEGRACION-PABLO A5).
 */
import * as React from "react";

import { ConmutadorDeEnlaces } from "@/components/ui/conmutador-de-enlaces";
import { DesplazamientoHorizontal } from "@/components/ui/desplazamiento-horizontal";

export type VistaDeCompeticiones = "bandeja" | "carreras" | "catalogo" | "productos" | "hidratos";

const VISTAS: ReadonlyArray<{ clave: VistaDeCompeticiones; etiqueta: string; href: string }> = [
  { clave: "bandeja", etiqueta: "Bandeja", href: "/competiciones" },
  { clave: "carreras", etiqueta: "Carreras", href: "/competiciones/carreras" },
  { clave: "catalogo", etiqueta: "Catálogo", href: "/competiciones/catalogo" },
  { clave: "productos", etiqueta: "Productos", href: "/competiciones/productos" },
  { clave: "hidratos", etiqueta: "Hidratos", href: "/competiciones/hidratos" },
];

export function CabeceraDeCompeticiones({ actual, acciones }: { actual: VistaDeCompeticiones; acciones?: React.ReactNode }) {
  return (
    <header className="mb-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-bold tracking-[-0.025em] text-foreground">Competiciones</h1>
        {acciones ? <div className="flex flex-wrap items-center gap-2">{acciones}</div> : null}
      </div>
      {/* Cinco vistas no caben a 375 px: la cápsula se desliza, la página no,
          y el borde con más vistas se desvanece (con flecha) para que se note. */}
      <DesplazamientoHorizontal className="-mx-4 sm:mx-0" claseDelCarril="px-4 sm:px-0" flechas etiquetaFlechas="vistas">
        <ConmutadorDeEnlaces etiqueta="Competiciones" opciones={VISTAS.map((v) => ({ ...v, actual: v.clave === actual }))} />
      </DesplazamientoHorizontal>
    </header>
  );
}
