/**
 * EL CÓDIGO QR de un enlace, como una ruta SVG (PROPUESTA-MEJORAS-2026-11-30 F1:
 * el QR del formulario público en la portada y el cierre de la guía).
 *
 * Se genera AQUÍ, sin servicio externo: `qrcode-generator` (MIT, sin
 * dependencias) da la matriz y esto la junta en una sola ruta (`M x y h… v1 h-… z`
 * por cada racha de módulos oscuros de una fila), para pintarla en un `<svg>` con
 * `renderToStaticMarkup` y que Chromium la imprima nítida a cualquier tamaño.
 * Corrección «M» (15 %): aguanta una foto torcida de un PDF impreso sin que el
 * código crezca mucho. El margen blanco (4 módulos, lo pide la norma) lo pone
 * quien pinta, con el `viewBox`.
 *
 * Puro. Lo usa `components/preparacion-carrera/codigo-qr.tsx`.
 */
import qrcode from "qrcode-generator";

export interface CodigoQr {
  /** Módulos por lado (sin el margen). */
  lado: number;
  /** Los módulos oscuros, en el sistema de coordenadas `0 0 lado lado`. */
  ruta: string;
}

/** El margen blanco alrededor del código, en módulos (ISO/IEC 18004: 4). */
export const MARGEN_DEL_QR = 4;

/** El QR de un texto (un enlace `https://`), o `null` si está vacío o no cabe en un QR. */
export function codigoQr(texto: string | null | undefined): CodigoQr | null {
  const t = (texto ?? "").trim();
  if (!t) return null;
  const qr = qrcode(0, "M");
  try {
    qr.addData(t, "Byte");
    qr.make();
  } catch {
    return null;
  }
  const lado = qr.getModuleCount();
  const trozos: string[] = [];
  for (let y = 0; y < lado; y++) {
    let x = 0;
    while (x < lado) {
      if (!qr.isDark(y, x)) {
        x++;
        continue;
      }
      const desde = x;
      while (x < lado && qr.isDark(y, x)) x++;
      const n = x - desde;
      trozos.push(`M${desde} ${y}h${n}v1h-${n}z`);
    }
  }
  return { lado, ruta: trozos.join("") };
}
