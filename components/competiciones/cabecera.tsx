/**
 * La cabecera de «Competiciones» (MOTOR-UNICO.md §10): el título, las cinco
 * vistas del apartado como enlaces (Bandeja · Carreras · Catálogo · Productos · Hidratos) y,
 * a la derecha, las acciones de cada vista. La montan `/competiciones`,
 * `/competiciones/carreras`, `/competiciones/catalogo`, `/competiciones/productos` y
 * `/competiciones/hidratos` (las bibliotecas de ideas de hidratos, PLAN-INTEGRACION-PABLO A5).
 */
import * as React from "react";

import { ConmutadorDeEnlaces } from "@/components/ui/conmutador-de-enlaces";
import { CabeceraDeMarca, IslaDeAcciones } from "@/components/layout/cabecera-de-marca";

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
    <header className="mb-4 flex flex-col gap-3">
      {/* La cabecera de marca (barrido de estilo, 21-dic-2026); las acciones
          de cada vista van en su isla blanca, con sus botones de siempre. */}
      <CabeceraDeMarca
        comoH1
        compacta
        titulo="Competiciones"
        acciones={acciones ? <IslaDeAcciones>{acciones}</IslaDeAcciones> : undefined}
      />
      {/* Cinco vistas no caben a 375 px: la cápsula se desliza, la página no. */}
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ConmutadorDeEnlaces etiqueta="Competiciones" opciones={VISTAS.map((v) => ({ ...v, actual: v.clave === actual }))} />
      </div>
    </header>
  );
}
