/**
 * El logo de TRITONES RIOJA «by Nexo» para la app del entrenador (rediseño
 * iPhone, 20-dic-2026). Son los PNG oficiales de su web (no hay SVG), los
 * mismos que usa el kit de entrenos-atleta (`marcas/tritones-rioja/logo.tsx`),
 * copiados en `public/marcas/tritones-rioja/`.
 *
 * Dos versiones: a color (sobre claro) y `sobre-oscuro`. Se pintan las dos y
 * el tema (`.dark` en `<html>`, ver `app/layout.tsx`) enseña la que toca con
 * `dark:hidden` / `hidden dark:block`, así el primer HTML ya sale bien.
 *
 * Quien pinta la marca en la app usa ESTE componente; `NexoLogo` queda para lo
 * que es de Nexo (la guía de carrera, el informe).
 */
import { cn } from "@/lib/utils";

const COLOR = "/marcas/tritones-rioja/logo-color.png";
const SOBRE_OSCURO = "/marcas/tritones-rioja/logo-sobre-oscuro.png";
const SALAMANDRA = "/marcas/tritones-rioja/salamandra.png";
/** Ancho / alto de los dos PNG del logotipo (977 × 432). */
const PROPORCION = 977 / 432;

/**
 * El logotipo de Tritones. `alto` en px (el del PNG). «by Nexo» NO va junto al
 * logo (decisión del entrenador, 20-dic-2026): va abajo, como pie discreto de
 * la barra lateral o del menú (`PieByNexo`). `conNexo` queda por si alguna
 * pieza suelta lo necesita al lado.
 */
export function LogoTritones({
  alto = 46,
  conNexo = false,
  tono = "segun-tema",
  className,
}: {
  alto?: number;
  conNexo?: boolean;
  /** `sobre-oscuro`: siempre el blanco (encima del degradado de marca, en
   *  claro y en oscuro). Por defecto, el que toca según el tema. */
  tono?: "segun-tema" | "sobre-oscuro";
  className?: string;
}) {
  const ancho = Math.round(alto * PROPORCION);
  const comun = { width: ancho, height: alto, alt: "", draggable: false } as const;
  return (
    <span className={cn("inline-flex items-end gap-2.5", className)}>
      <span role="img" aria-label="Tritones Rioja" className="inline-flex leading-none">
        {tono === "sobre-oscuro" ? (
          // eslint-disable-next-line @next/next/no-img-element -- PNG estático de la marca
          <img src={SOBRE_OSCURO} className="block h-auto max-w-full" {...comun} />
        ) : (
          <>
        {/* eslint-disable-next-line @next/next/no-img-element -- PNG estático de la marca, sin optimizar a propósito */}
        <img src={COLOR} className="block h-auto max-w-full dark:hidden" {...comun} />
        {/* eslint-disable-next-line @next/next/no-img-element -- ídem */}
        <img src={SOBRE_OSCURO} className="hidden h-auto max-w-full dark:block" {...comun} />
          </>
        )}
      </span>
      {conNexo ? (
        <span className="pb-1 text-[13px] leading-none whitespace-nowrap text-sidebar-tenue">
          by Nexo
        </span>
      ) : null}
    </span>
  );
}

/** «by Nexo» como pie discreto, al final de la barra lateral o del menú. */
export function PieByNexo({ className }: { className?: string }) {
  return (
    <p className={cn("m-0 px-3 pb-3 text-[12px] leading-none text-sidebar-tenue", className)}>by Nexo</p>
  );
}

/** La salamandra sola, en una caja cuadrada de `size` px (el carril de iconos). */
export function SimboloTritones({
  size = 32,
  etiqueta = "Tritones Rioja",
  className,
}: {
  size?: number;
  etiqueta?: string;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- PNG estático de la marca
    <img
      src={SALAMANDRA}
      width={size}
      height={size}
      draggable={false}
      className={cn("object-contain", className)}
      {...(etiqueta ? { alt: etiqueta } : { alt: "", "aria-hidden": true })}
    />
  );
}
