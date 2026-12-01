/** @jsxRuntime automatic */
/**
 * EL QR de un enlace, pintado como SVG (la ruta sale de
 * `lib/preparacion-carrera/codigo-qr.ts`, sin servicio externo). Tinta Noche
 * sobre blanco, con su margen de 4 módulos dentro del dibujo: se lee aunque
 * vaya encima de la foto de la portada o del cierre oscuro. Es también un
 * enlace (en el PDF se toca). Lo pinta la guía (`guia-carrera.tsx`: la
 * portada y el cierre).
 */
import { codigoQr, MARGEN_DEL_QR } from "@/lib/preparacion-carrera/codigo-qr";

export function CodigoQrDelEnlace({ enlace, titulo, className }: { enlace: string; titulo: string; className?: string }) {
  const c = codigoQr(enlace);
  if (!c) return null;
  const caja = c.lado + MARGEN_DEL_QR * 2;
  return (
    <a className={className} href={enlace} data-qr={enlace}>
      <svg viewBox={`-${MARGEN_DEL_QR} -${MARGEN_DEL_QR} ${caja} ${caja}`} role="img" aria-label={titulo} shapeRendering="crispEdges">
        <rect x={-MARGEN_DEL_QR} y={-MARGEN_DEL_QR} width={caja} height={caja} fill="#ffffff" />
        <path d={c.ruta} fill="#121a26" />
      </svg>
    </a>
  );
}
