/**
 * LA CABECERA DE MARCA (rediseño iPhone · Tritones Rioja, 20-dic-2026).
 *
 * Una por pantalla: el degradado Profundo → Abismo con el brillo Tritón arriba
 * a la derecha (`--cabecera-marca`), esquinas de 20 px y la sombra en capas de
 * cabecera. Encima, SOLO texto blanco (el punto más claro del degradado,
 * #0e7f76, da 4,87:1). La usan Biblioteca, Temporada, la ficha de grupo e
 * Inicio. Es solo aspecto: el título, las cifras y las acciones los pone cada
 * pantalla, con sus textos y sus acciones de siempre.
 *
 *   titulo     el nombre de la pantalla, en Barlow 700. `comoH1` lo pinta como
 *              el `<h1>` de la página (si la página no tiene otro).
 *   antes      una línea encima del título («‹ Grupo Élite»).
 *   detalle    una línea debajo del título.
 *   cifras     el avance o los números grandes, a la derecha del título.
 *   acciones   botones al final: `BotonDeCabecera` (redondo translúcido) y
 *              `claseBotonClaro` (el blanco con texto Profundo, la acción
 *              principal).
 */
import * as React from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { cn } from "@/lib/utils";
import { Contador } from "@/components/ui/contador";

export function CabeceraDeMarca({
  titulo,
  comoH1 = false,
  idTitulo,
  antes,
  detalle,
  cifras,
  acciones,
  compacta = false,
  className,
  children,
}: {
  titulo: React.ReactNode;
  comoH1?: boolean;
  idTitulo?: string;
  antes?: React.ReactNode;
  detalle?: React.ReactNode;
  cifras?: React.ReactNode;
  acciones?: React.ReactNode;
  /** Unos 96 px de alto (Biblioteca): deja sitio a la matriz. */
  compacta?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const Titulo = comoH1 ? "h1" : "p";
  return (
    <section
      aria-labelledby={idTitulo}
      className={cn(
        "relative flex shrink-0 flex-col gap-3 rounded-2xl text-white shadow-cabecera",
        "[background:var(--cabecera-marca)]",
        compacta ? "px-[22px] py-3.5" : "px-6 py-5",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {antes ? <div className="text-[15px] text-white">{antes}</div> : null}
          <Titulo
            id={idTitulo}
            className={cn(
              "m-0 font-titulo leading-none font-bold tracking-[-0.3px] text-white",
              compacta ? "text-[32px]" : "text-[40px]",
            )}
          >
            {titulo}
          </Titulo>
          {detalle ? <div className="text-sm text-white">{detalle}</div> : null}
        </div>
        {cifras ? (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 tabular-nums">{cifras}</div>
        ) : null}
        {acciones ? <div className="flex flex-wrap items-center gap-2">{acciones}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** Una cifra grande de la cabecera: número en Barlow y su texto, con barra opcional. */
export function CifraDeCabecera({
  valor,
  texto,
  avance,
  colorBarra = "var(--marca-avance-claro)",
  etiqueta,
}: {
  valor: React.ReactNode;
  texto: React.ReactNode;
  /** 0–1: pinta la barra de avance debajo. */
  avance?: number;
  colorBarra?: string;
  /** Texto accesible de la barra («23 de 40 bloques»). */
  etiqueta?: string;
}) {
  return (
    <div className="flex w-[150px] flex-col gap-1.5">
      <span className="text-sm text-white">
        <b className="font-titulo text-[22px] font-bold">{typeof valor === "number" ? <Contador valor={valor} /> : valor}</b> {texto}
      </span>
      {avance !== undefined ? (
        <span
          role="img"
          aria-label={etiqueta}
          className="block h-1.5 rounded-full bg-[rgb(15_46_44/0.4)]"
        >
          <span
            className="block h-1.5 rounded-full"
            style={{ width: `${Math.round(Math.max(0, Math.min(1, avance)) * 100)}%`, background: colorBarra }}
          />
        </span>
      ) : null}
    </div>
  );
}

/** Botón redondo translúcido de 44 px sobre la cabecera (blanco encima 6,90:1). */
export const claseBotonDeCabecera =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--cabecera-boton)] text-white shadow-[inset_0_0_0_1px_var(--cabecera-filete)] transition-colors hover:bg-[rgb(15_46_44/0.45)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

/** El botón BLANCO de la cabecera, con texto Profundo (6,36:1): la acción principal. */
export const claseBotonClaro =
  "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-white pr-[18px] pl-3.5 text-base font-bold text-[#0b6b64] shadow-[0_4px_12px_rgb(15_46_44/0.2)] transition-colors hover:bg-[#f2fbfa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

/** Botón translúcido CON TEXTO de 44 px sobre la cabecera («Ficha», «Exportar»). */
export const claseBotonTextoDeCabecera =
  "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-[var(--cabecera-boton)] px-4 text-[15px] font-semibold text-white shadow-[inset_0_0_0_1px_var(--cabecera-filete)] transition-colors hover:bg-[rgb(15_46_44/0.45)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

/**
 * Pastilla BLANCA sobre la cabecera («Activo», el grupo): su tinta es FIJA,
 * Profundo #0b6b64 sobre blanco (6,36:1), igual en claro y en oscuro. Nunca
 * `text-primary` ni `text-foreground`: en oscuro son Tritón aclarado (2,2:1) y
 * blanco (1:1) sobre una píldora que sigue siendo blanca (pulido 3, 21-dic).
 */
export const clasePastillaClara =
  "inline-flex h-5 items-center gap-1.5 rounded-full bg-white px-2 text-xs font-semibold text-[#0b6b64]";

/** Pastilla naranja Meta sobre la cabecera (carreras, «Hoy»): blanco 4,61:1. */
export const clasePastillaMeta =
  "inline-flex h-7 items-center gap-1.5 rounded-full bg-[#b35f00] px-3 text-[13px] font-semibold text-white";

/**
 * LA ISLA DE ACCIONES: una cápsula blanca sobre la cabecera de marca donde van
 * los botones de siempre (`Button` outline, ghost o el principal) sin
 * rehacerlos para el fondo oscuro. Sus textos quedan sobre blanco, con su
 * contraste de siempre. La usan `PageHeader` y las pantallas que pasan sus
 * botones a la cabecera de marca (barrido de estilo, 21-dic-2026).
 */
export function IslaDeAcciones({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-1 rounded-[14px] bg-card p-1 text-foreground shadow-[0_4px_12px_rgb(15_46_44/0.2)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** «‹ Atletas» encima del título de la cabecera de marca: el camino de vuelta, en blanco. */
export function VolverDeCabecera({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="-ml-1 inline-flex min-h-9 items-center gap-0.5 self-start font-semibold text-white hover:underline pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-white"
    >
      <ChevronLeft className="size-5" aria-hidden="true" />
      {children}
    </Link>
  );
}
