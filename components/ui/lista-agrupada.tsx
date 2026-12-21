/**
 * lista-agrupada.tsx — LA LISTA AGRUPADA de iOS (barrido de estilo,
 * 21-dic-2026; canvas del rediseño, «Ficha de grupo»): el rótulo de la
 * sección fuera, en 13 px gris; debajo una tarjeta blanca de 12 px con filas
 * de 50 px separadas por un filete, valor a la derecha y el chevron si la fila
 * lleva a algún sitio. Para Ajustes, Perfil y cualquier «clave · valor».
 *
 *   <ListaAgrupada titulo="Cuenta">
 *     <FilaDeLista etiqueta="Correo" valor="ana@…" />
 *     <FilaDeLista etiqueta="Zonas" href="/…" />
 *   </ListaAgrupada>
 */
import * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

export function ListaAgrupada({
  titulo,
  pie,
  children,
  className,
}: {
  titulo?: React.ReactNode;
  /** Una línea de ayuda debajo de la tarjeta, como el pie de sección de iOS. */
  pie?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      {titulo ? <h2 className="mx-4 text-[13px] font-normal text-muted-foreground">{titulo}</h2> : null}
      <div className="overflow-hidden rounded-xl bg-card shadow-tarjeta [&>*+*]:border-t [&>*+*]:border-border/70">
        {children}
      </div>
      {pie ? <p className="mx-4 text-[13px] text-muted-foreground">{pie}</p> : null}
    </section>
  );
}

export function FilaDeLista({
  etiqueta,
  detalle,
  valor,
  href,
  icono,
  className,
  children,
}: {
  etiqueta: React.ReactNode;
  /** Segunda línea gris bajo la etiqueta. */
  detalle?: React.ReactNode;
  valor?: React.ReactNode;
  /** Con enlace la fila entera navega y lleva chevron. */
  href?: string;
  icono?: React.ReactNode;
  className?: string;
  /** Un control a la derecha (interruptor, botón) en lugar del valor. */
  children?: React.ReactNode;
}) {
  const cuerpo = (
    <>
      {icono ? <span className="flex size-7 shrink-0 items-center justify-center" aria-hidden="true">{icono}</span> : null}
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate text-[15px] text-foreground">{etiqueta}</span>
        {detalle ? <span className="truncate text-[13px] text-muted-foreground">{detalle}</span> : null}
      </span>
      {valor != null ? <span className="shrink-0 text-[15px] tabular-nums text-muted-foreground">{valor}</span> : null}
      {children}
      {href ? <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" aria-hidden="true" /> : null}
    </>
  );
  const clase = cn("flex min-h-[50px] items-center gap-3 px-4 py-2", className);
  return href ? (
    <Link href={href} className={cn(clase, "foco transition-colors hover:bg-muted/60")}>
      {cuerpo}
    </Link>
  ) : (
    <div className={clase}>{cuerpo}</div>
  );
}
