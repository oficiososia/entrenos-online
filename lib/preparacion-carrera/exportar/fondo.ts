/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/exportar/fondo.ts` es su ESPEJO
 * idéntico (`npm run espejo:check` del atleta).
 *
 * EL FONDO DE PANTALLA PARA EL MÓVIL (PROPUESTA-MEJORAS-2026-11-30 A2): lo mismo que la
 * pulsera, para la pantalla de bloqueo: los pasos (km, tiempo rápido–lento, hora) y las
 * tomas (km, producto, g, cafeína). Un SVG del tamaño del teléfono que el navegador pasa
 * a PNG (`en-el-navegador.ts`).
 *
 * ZONAS SEGURAS (`ZONA_SEGURA`): arriba, el reloj y la fecha de la pantalla de bloqueo
 * (y la isla o la muesca) ocupan hasta ~el 30 % del alto en iPhone y Android; abajo, la
 * linterna, la cámara y la barra de inicio, el último ~14 %. Todo va entre medias; si
 * no cabe, la letra baja (nunca se corta una fila).
 *
 * Fondo oscuro a propósito: el reloj del bloqueo es blanco. Letra del sistema
 * (Helvetica/Arial): un SVG que se pinta como imagen no carga fuentes de la web.
 *
 * Puro. Lo llaman los botones «Para llevar»; test al lado.
 */
import { fmtReloj } from "../rango";
import { fmtKm } from "../pintar-tomas";
import type { PlanParaLlevar } from "./plan-para-llevar";
import { escaparXml, horaCorta, ritmoCorto, tamanoQueCabe } from "./pulsera";

/** Fracciones del alto: lo de arriba y lo de abajo que no se pisa. */
export const ZONA_SEGURA = { arriba: 0.3, abajo: 0.14 } as const;

/** Tamaños de pantalla habituales (px reales). El primero es el de por defecto. */
export const PANTALLAS = [
  { clave: "iphone", nombre: "iPhone (6,1″)", ancho: 1179, alto: 2556 },
  { clave: "iphone-max", nombre: "iPhone grande (6,7″)", ancho: 1290, alto: 2796 },
  { clave: "android", nombre: "Android (20:9)", ancho: 1080, alto: 2400 },
] as const;

const FUENTE = "Helvetica, Arial, sans-serif";
const COLOR = { fondo: "#0d0f12", texto: "#ffffff", suave: "#a9b0b8", raya: "#2a2f36", toma: "#ffb020" } as const;

/** Un tamaño razonable: entre 600×1200 y 2000×4500, y más alto que ancho. */
export function tamanoDelFondo(ancho: number, alto: number): { ancho: number; alto: number } {
  const a = Math.round(Math.min(2000, Math.max(600, ancho || 0)));
  const h = Math.round(Math.min(4500, Math.max(a * 1.6, alto || 0)));
  return { ancho: a, alto: h };
}

const r = (x: number) => Math.round(x * 10) / 10;

function t(x: number, y: number, s: string, o: { tam: number; ancho: number; peso?: number; color?: string; ancla?: "start" | "middle" | "end" }): string {
  const tam = tamanoQueCabe(s, o.ancho, o.tam);
  return `<text x="${r(x)}" y="${r(y)}" font-size="${r(tam)}" font-weight="${o.peso ?? 400}" fill="${o.color ?? COLOR.texto}" text-anchor="${o.ancla ?? "start"}">${escaparXml(s)}</text>`;
}

export function fondoDePantalla(plan: PlanParaLlevar, tamano: { ancho: number; alto: number } = PANTALLAS[0]): string {
  const { ancho: W, alto: H } = tamanoDelFondo(tamano.ancho, tamano.alto);
  const u = W / 100;
  const x0 = 7 * u;
  const x1 = W - 7 * u;
  const ancho = x1 - x0;
  const y0 = H * ZONA_SEGURA.arriba;
  const y1 = H * (1 - ZONA_SEGURA.abajo);

  const unRitmo = plan.tramos.length <= 1;
  const tomas = plan.tomas;
  // Filas: título (2), una línea de salida, cabecera de pasos + pasos, cabecera de tomas + tomas (+ leyenda).
  const filas = 3 + (plan.pasos.length ? 1.4 + plan.pasos.length : 0) + (tomas.length ? 1.4 + tomas.length : 0);
  const fila = Math.min(6 * u, (y1 - y0) / filas);
  const letra = fila * 0.6;
  const piezas: string[] = [];
  let y = y0 + fila;

  piezas.push(t(x0, y, plan.carrera.nombre, { tam: letra * 1.35, ancho, peso: 700 }));
  y += fila * 1.25;
  const linea = [
    plan.salida.hora ? `Salida ${plan.salida.hora}` : null,
    plan.salida.oleada ? `oleada ${plan.salida.oleada}` : null,
    plan.tiempo_s ? `meta ${fmtReloj(plan.tiempo_s.rapido)}–${fmtReloj(plan.tiempo_s.lento)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  if (linea) piezas.push(t(x0, y, linea, { tam: letra * 0.95, ancho, color: COLOR.suave }));
  y += fila * 0.75;
  if (unRitmo && plan.tramos[0]) {
    piezas.push(t(x0, y + fila * 0.1, `Ritmo ${ritmoCorto(plan.tramos[0].s_km)} /km`, { tam: letra * 0.95, ancho, peso: 700 }));
    y += fila * 0.6;
  }

  const cabecera = (yc: number, cols: Array<[number, string, "start" | "end"]>) =>
    cols.map(([x, s, a]) => t(x, yc, s.toUpperCase(), { tam: letra * 0.62, ancho: ancho * 0.3, color: COLOR.suave, peso: 700, ancla: a })).join("") +
    `<line x1="${r(x0)}" y1="${r(yc + fila * 0.28)}" x2="${r(x1)}" y2="${r(yc + fila * 0.28)}" stroke="${COLOR.raya}" stroke-width="${r(u * 0.25)}"/>`;

  if (plan.pasos.length) {
    y += fila * 0.9;
    const cKm = x0;
    const cT = x0 + ancho * 0.2;
    const cH = unRitmo ? x1 : x0 + ancho * 0.74;
    piezas.push(cabecera(y, [[cKm, "km", "start"], [cT, "paso", "start"], [cH, "hora", "end"], ...(unRitmo ? [] : ([[x1, "ritmo", "end"]] as Array<[number, string, "start" | "end"]>))]));
    for (const p of plan.pasos) {
      y += fila;
      const km = p.tipo === "meta" ? "Meta" : p.tipo === "media" ? `½ ${fmtKm(p.km)}` : fmtKm(p.km);
      const fuerte = p.tipo !== "km";
      const tramo = plan.tramos.find((x) => p.km > x.desde_km && p.km <= x.hasta_km + 1e-6) ?? null;
      piezas.push(t(cKm, y, km, { tam: letra, ancho: ancho * 0.19, peso: 700 }));
      piezas.push(t(cT, y, `${fmtReloj(p.tiempo_s.rapido)}–${fmtReloj(p.tiempo_s.lento)}`, { tam: letra, ancho: ancho * (unRitmo ? 0.5 : 0.4), peso: fuerte ? 700 : 400 }));
      piezas.push(t(cH, y, horaCorta(p.hora), { tam: letra, ancho: ancho * 0.26, ancla: "end", peso: fuerte ? 700 : 400 }));
      if (!unRitmo && tramo) piezas.push(t(x1, y, ritmoCorto(tramo.s_km), { tam: letra * 0.85, ancho: ancho * 0.24, ancla: "end", color: COLOR.suave }));
    }
  }

  if (tomas.length) {
    y += fila * 1.3;
    const cKm = x0;
    const cQ = x0 + ancho * 0.2;
    piezas.push(cabecera(y, [[cKm, "km", "start"], [cQ, "toma", "start"], [x1, "g · cafeína", "end"]]));
    for (const m of tomas) {
      y += fila;
      const p = plan.productos.find((x) => x.letra === m.letra);
      const km = m.km_texto ?? `${m.tramo === "bici" ? "bici " : ""}${Math.floor(m.min.min / 60)}:${String(m.min.min % 60).padStart(2, "0")}`;
      piezas.push(`<circle cx="${r(cKm - 2.2 * u)}" cy="${r(y - letra * 0.35)}" r="${r(u * 0.9)}" fill="${COLOR.toma}"/>`);
      piezas.push(t(cKm, y, km, { tam: letra, ancho: ancho * 0.19, peso: 700 }));
      piezas.push(t(cQ, y, `${m.letra} · ${p?.nombre ?? "—"}`, { tam: letra * 0.9, ancho: ancho * 0.52 }));
      piezas.push(t(x1, y, `${m.g} g${m.cafeina_mg > 0 ? ` · ${m.cafeina_mg} mg` : ""}`, { tam: letra * 0.9, ancho: ancho * 0.26, ancla: "end", peso: 700 }));
    }
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FUENTE}">` +
    `<rect width="${W}" height="${H}" fill="${COLOR.fondo}"/>` +
    piezas.join("") +
    `</svg>`
  );
}

/** «valencia-trinidad-alfonso-maraton-fondo-1179x2556.png». */
export const nombreDelFondo = (plan: PlanParaLlevar, tamano: { ancho: number; alto: number }): string => {
  const { ancho, alto } = tamanoDelFondo(tamano.ancho, tamano.alto);
  return `${plan.carrera.clave}-fondo-${ancho}x${alto}.png`;
};
