/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/exportar/en-el-navegador.ts` es su
 * ESPEJO idéntico (`npm run espejo:check` del atleta).
 *
 * LO QUE SOLO PUEDE HACER EL NAVEGADOR con lo que dibujan `pulsera.ts`, `fondo.ts` y
 * `reloj.ts`: descargar un fichero, pasar un SVG a PNG con un lienzo y abrir la hoja de
 * la pulsera para imprimirla o guardarla en PDF. Todo en el aparato de la persona: no
 * sube nada a ningún sitio ni llama a ninguna API (ni de pago ni gratis).
 *
 * NO es puro (DOM). Lo llaman los botones «Para llevar» (cliente).
 */

/** Descarga `datos` como `nombre`. */
export function descargar(datos: Blob, nombre: string): void {
  const url = URL.createObjectURL(datos);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Un SVG (con su `width` y `height` en px) a PNG del mismo tamaño. */
export async function svgAPng(svg: string, ancho: number, alto: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((ok, mal) => {
      img.onload = () => ok();
      img.onerror = () => mal(new Error("No se pudo dibujar la imagen"));
      img.src = url;
    });
    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext("2d");
    if (!ctx) throw new Error("Sin lienzo");
    ctx.drawImage(img, 0, 0, ancho, alto);
    return await new Promise<Blob>((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error("No se pudo crear el PNG"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Abre la hoja en una pestaña nueva (desde el clic: si no, el navegador la bloquea) y
 * ella misma llama a imprimir. Devuelve false si el navegador no la dejó abrir.
 */
export function abrirParaImprimir(html: string): boolean {
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const w = window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
  return !!w;
}

/** El tamaño real de esta pantalla en px (para el fondo), o null si no se sabe. */
export function pantallaDeEsteAparato(): { ancho: number; alto: number } | null {
  if (typeof window === "undefined" || !window.screen) return null;
  const dpr = window.devicePixelRatio || 1;
  const a = Math.round(Math.min(window.screen.width, window.screen.height) * dpr);
  const h = Math.round(Math.max(window.screen.width, window.screen.height) * dpr);
  // Solo si parece un teléfono (alto/ancho ≥ 1,6): en el ordenador, el de por defecto.
  return a > 0 && h / a >= 1.6 ? { ancho: a, alto: h } : null;
}
