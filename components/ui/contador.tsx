"use client";

/**
 * contador.tsx — Una CIFRA que cambia cuenta hasta su valor nuevo (unos
 * 400 ms) en vez de fundirse o saltar: el fundido es para cambiar de
 * contenido, no para un número que se actualiza (`docs/rediseno-efectos.md`).
 * Al montarse enseña el valor tal cual; con `prefers-reduced-motion`, salta.
 * El texto accesible es siempre el valor final.
 */
import * as React from "react";

const DURACION_MS = 400;

export function Contador({ valor }: { valor: number }) {
  const [mostrado, setMostrado] = React.useState(valor);
  const desde = React.useRef(valor);

  React.useEffect(() => {
    const inicio = desde.current;
    desde.current = valor;
    if (inicio === valor) return;
    const sinMovimiento =
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (sinMovimiento) {
      setMostrado(valor);
      return;
    }
    let marco = 0;
    const t0 = performance.now();
    const paso = (t: number) => {
      const p = Math.min(1, (t - t0) / DURACION_MS);
      const suave = 1 - (1 - p) ** 3;
      setMostrado(Math.round(inicio + (valor - inicio) * suave));
      if (p < 1) marco = requestAnimationFrame(paso);
    };
    marco = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(marco);
  }, [valor]);

  return <span className="tabular-nums">{mostrado}</span>;
}
