"use client";

/**
 * desplazamiento-horizontal.tsx — LO QUE NO CABE A LO ANCHO SE NOTA.
 *
 * Una fila que se desplaza en horizontal (pestañas, el mapa de temporada, una
 * tabla ancha) cortada a ras de borde parecía terminada: en el iPad no hay
 * barra de desplazamiento visible y el entrenador no sabía que había más (QA
 * del 9-nov, ENT-04/ENT-10/ENT-20). Aquí:
 *
 *   - `useLadosDesplazables(ref)` mide si queda contenido a la izquierda o a la
 *     derecha (al desplazar y al cambiar de tamaño) y devuelve el estilo de
 *     MÁSCARA que desvanece ese borde. La máscara no depende del color de
 *     fondo, así que vale igual en una tarjeta que sobre el papel.
 *   - `<DesplazamientoHorizontal>` es el carril completo: la máscara y, si se
 *     pide, flechas que avanzan casi una pantalla (el dedo puede arrastrar,
 *     pero el ratón de escritorio sin rueda lateral, no).
 *
 *   - `<RegionDesplazable>` es el contenedor de una tabla ancha: la máscara y,
 *     SOLO si de verdad desplaza, foco de teclado y nombre (`role="region"`),
 *     para moverla con las flechas (axe `scrollable-region-focusable`, QA
 *     14-dic #8/#9). Si cabe, ni una parada de tabulador más.
 *
 * Lo usan `components/ui/table.tsx` (todas las tablas), la tabla de volúmenes
 * de Carga, la barra de pestañas de la ficha del atleta y el mapa de temporada.
 */

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

const ANCHO_DEL_DESVANECIDO = 28;

export interface LadosDesplazables {
  izquierda: boolean;
  derecha: boolean;
}

/** La máscara que desvanece los bordes con contenido oculto (o nada). */
export function mascaraDeLados({ izquierda, derecha }: LadosDesplazables): React.CSSProperties | undefined {
  if (!izquierda && !derecha) return undefined;
  const a = izquierda ? `transparent 0, #000 ${ANCHO_DEL_DESVANECIDO}px` : "#000 0";
  const b = derecha ? `#000 calc(100% - ${ANCHO_DEL_DESVANECIDO}px), transparent 100%` : "#000 100%";
  const mascara = `linear-gradient(to right, ${a}, ${b})`;
  return { maskImage: mascara, WebkitMaskImage: mascara };
}

export function useLadosDesplazables(ref: React.RefObject<HTMLElement | null>): LadosDesplazables {
  const [lados, setLados] = React.useState<LadosDesplazables>({ izquierda: false, derecha: false });
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => {
      const max = el.scrollWidth - el.clientWidth;
      const izquierda = el.scrollLeft > 1;
      const derecha = max > 1 && el.scrollLeft < max - 1;
      setLados((prev) => (prev.izquierda === izquierda && prev.derecha === derecha ? prev : { izquierda, derecha }));
    };
    // El ResizeObserver avisa al observar: esa es la primera medida. Sin él
    // (jsdom en los tests) no hay nada que medir.
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    el.addEventListener("scroll", medir, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", medir);
    };
  }, [ref]);
  return lados;
}

export function RegionDesplazable({
  etiqueta,
  className,
  style,
  ...props
}: Omit<React.ComponentProps<"div">, "ref" | "tabIndex" | "role" | "aria-label"> & {
  /** El nombre de la región cuando desplaza (lo lee el lector de pantalla). */
  etiqueta: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const lados = useLadosDesplazables(ref);
  const desplaza = lados.izquierda || lados.derecha;
  return (
    <div
      ref={ref}
      className={cn("foco overflow-x-auto", className)}
      style={{ ...style, ...mascaraDeLados(lados) }}
      {...(desplaza ? { tabIndex: 0, role: "region", "aria-label": etiqueta } : {})}
      {...props}
    />
  );
}

export function DesplazamientoHorizontal({
  children,
  className,
  claseDelCarril,
  flechas = false,
  etiquetaFlechas = "contenido",
}: {
  children: React.ReactNode;
  /** Clase del envoltorio exterior (posición, márgenes). */
  className?: string;
  /** Clase del carril que se desplaza. */
  claseDelCarril?: string;
  /** Flechas a los lados cuando hay más (para quien no puede arrastrar). */
  flechas?: boolean;
  /** Qué se desplaza, para el nombre accesible de las flechas. */
  etiquetaFlechas?: string;
}) {
  const carril = React.useRef<HTMLDivElement>(null);
  const lados = useLadosDesplazables(carril);

  // Lo marcado como actual (`aria-current`), a la vista al llegar: la pestaña
  // abierta no puede quedar escondida tras el desvanecido.
  React.useEffect(() => {
    const el = carril.current;
    const actual = el?.querySelector<HTMLElement>("[aria-current]");
    if (!el || !actual) return;
    const izq = actual.offsetLeft - el.offsetLeft;
    if (izq + actual.offsetWidth > el.clientWidth) el.scrollLeft = izq - ANCHO_DEL_DESVANECIDO - 16;
  }, []);

  const avanzar = (sentido: 1 | -1) => {
    const el = carril.current;
    if (!el) return;
    el.scrollBy({ left: sentido * Math.max(120, el.clientWidth * 0.8), behavior: "smooth" });
  };

  return (
    // La flecha mide 32 px y su área táctil 44 (`touch-target`): va 6 px hacia
    // dentro (`left-1.5`/`right-1.5`) para que esa área quepa ENTERA en el carril.
    // Pegada al borde sobresalía 6 px: ensanchaba la página a 375 y el
    // `overflow-x-clip` que lo tapaba le recortaba el toque (QA 14-dic #4). El
    // recorte se queda como red, ya sin nada que cortar.
    <div className={cn("relative min-w-0 overflow-x-clip", className)}>
      <div ref={carril} className={cn("overflow-x-auto", claseDelCarril)} style={mascaraDeLados(lados)}>
        {children}
      </div>
      {flechas && lados.izquierda ? (
        <FlechaDeDesplazamiento lado="izquierda" etiqueta={`Ver ${etiquetaFlechas} anterior`} onClick={() => avanzar(-1)} />
      ) : null}
      {flechas && lados.derecha ? (
        <FlechaDeDesplazamiento lado="derecha" etiqueta={`Ver más ${etiquetaFlechas}`} onClick={() => avanzar(1)} />
      ) : null}
    </div>
  );
}

function FlechaDeDesplazamiento({
  lado,
  etiqueta,
  onClick,
}: {
  lado: "izquierda" | "derecha";
  etiqueta: string;
  onClick: () => void;
}) {
  const Icono = lado === "izquierda" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={etiqueta}
      className={cn(
        "foco touch-target absolute top-1/2 z-[2] inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-sm hover:bg-accent",
        lado === "izquierda" ? "left-1.5" : "right-1.5",
      )}
    >
      <Icono className="size-4" aria-hidden="true" />
    </button>
  );
}
