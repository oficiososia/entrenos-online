/**
 * EL MAPA DE «ALREDEDORES» en PNG (docs/specs/preparar-carrera/GUIA-CARRERA.md §6):
 * MapLibre 6 (el del proyecto) en un Chromium sin cabeza, con el dibujo de
 * OpenFreeMap; los proveedores salen de `lib/mapa/proveedores.ts` (un sitio).
 * El del RECORRIDO ya no se pinta aquí: es un SVG de la línea y la base del
 * catálogo (MAPA-RECORRIDO.md), el mismo en la app, en el PDF y en Nexo. La atribución va DENTRO
 * de la imagen, en español (`CREDITO_DEL_MAPA`). Los pines amontonados se separan
 * (`lib/preparacion-carrera/mapa/separar-pines.ts`) y una raya los une con su sitio.
 *
 * MapLibre se sirve desde `node_modules` con un servidor local de un solo uso
 * (127.0.0.1, puerto libre): el módulo y su worker necesitan un origen http.
 * Una guía pide del orden de decenas de teselas, una vez.
 *
 * Sin WebGL o sin red: `null` (la página sale sin mapa y lo dice).
 */
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";

import type { Browser } from "@playwright/test";

import { ESTILOS_DEL_MAPA } from "@/lib/mapa/proveedores";
import type { PuntoDelMapa } from "@/lib/preparacion-carrera/guia-carrera";
import { MEDIDAS_DE_LOS_PINES, separarPines } from "@/lib/preparacion-carrera/mapa/separar-pines";

export interface PeticionDeMapa {
  /** Tamaño en píxeles CSS (la imagen sale al doble). */
  ancho: number;
  alto: number;
  puntos: PuntoDelMapa[];
  /** Lado mínimo del encuadre en metros (para que dos puntos juntos no den un zoom de calle). */
  ladoMinimoM: number;
}

/**
 * El crédito impreso DENTRO del mapa, en español como el resto de la guía (el de
 * MapLibre sale en inglés, «Data from OpenStreetMap»). Dice lo mismo que el de
 * OpenFreeMap: su dibujo, OpenMapTiles y los datos de OpenStreetMap, con la
 * fórmula española de la ODbL («colaboradores de OpenStreetMap»). La línea
 * completa con la licencia va al pie de la hoja (`ATRIBUCION_DEL_MAPA`).
 */
export const CREDITO_DEL_MAPA = "Mapa: OpenFreeMap © OpenMapTiles · Datos © colaboradores de OpenStreetMap";

/**
 * El margen del encuadre (px CSS): una parte del lado corto y, además, lo que
 * ocupan las etiquetas (SALIDA encima de su punto, META debajo) y el crédito
 * abajo, para que ningún punto del borde quede pegado ni tapado.
 */
export function margenDelMapa(ancho: number, alto: number, puntos: readonly PuntoDelMapa[]): { top: number; bottom: number; left: number; right: number } {
  const base = Math.round(Math.min(ancho, alto) * 0.1);
  const E = MEDIDAS_DE_LOS_PINES.etiqueta;
  const conSalida = puntos.some((p) => p.clase === "salida");
  const conMeta = puntos.some((p) => p.clase === "meta");
  const etiqueta = E.salida.alto + E.separacion;
  const lado = conSalida || conMeta ? Math.max(E.salida.ancho, E.meta.ancho) / 2 : MEDIDAS_DE_LOS_PINES.radio;
  return {
    top: base + (conSalida ? etiqueta : MEDIDAS_DE_LOS_PINES.radio),
    bottom: base + (conMeta ? etiqueta : MEDIDAS_DE_LOS_PINES.radio) + 16,
    left: base + lado,
    right: base + lado,
  };
}

const DIST = join(process.cwd(), "node_modules", "maplibre-gl", "dist");

const PAGINA = (estilo: string) => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/maplibre-gl.css">
<style>
html,body{margin:0;padding:0;background:#efece5}
#mapa{position:absolute;inset:0}
.credito{position:absolute;z-index:2;right:0;bottom:0;padding:2px 6px;font:500 10px/1.3 system-ui,sans-serif;color:#121a26;background:rgb(255 255 255/.82);border-top-left-radius:6px}
.pin{display:grid;place-items:center;width:26px;height:26px;border-radius:999px;font:800 13px/1 system-ui,sans-serif;color:#f7f5f0;border:2.5px solid #fff;box-shadow:0 3px 10px rgb(18 26 38/.35)}
.etiqueta{padding:5px 10px;border-radius:999px;font:800 12px/1 system-ui,sans-serif;letter-spacing:.06em;color:#f7f5f0;border:2.5px solid #fff;box-shadow:0 4px 14px rgb(18 26 38/.4);white-space:nowrap}
</style></head><body><div id="mapa"></div><div class="credito">${CREDITO_DEL_MAPA}</div>
<script type="module">
import * as gl from "/maplibre-gl.mjs";
gl.setWorkerUrl("/maplibre-gl-worker.mjs");
const COLOR = { salida: "#121a26", meta: "#b08a4a", hotel: "#2a4a7a", supermercado: "#7d5f2c", farmacia: "#147739", urgencias: "#c30000", estacion: "#0b5ee7", atraccion: "#5b6270", aparcamiento: "#5b6270", fuente: "#0891b2", parque: "#16a34a" };
// 1) Encuadrar y MEDIR: dónde cae cada punto en la imagen (px CSS).
window.pintar = (cfg) => new Promise((ok, mal) => {
  const map = new gl.Map({ container: "mapa", style: ${JSON.stringify(estilo)}, bounds: cfg.caja, fitBoundsOptions: { padding: cfg.margen }, attributionControl: false, interactive: false, fadeDuration: 0, pixelRatio: 2, canvasContextAttributes: { preserveDrawingBuffer: true } });
  window.__mapa = map;
  const t = setTimeout(() => mal(new Error("el mapa no terminó en 45 s")), 45000);
  map.on("error", (e) => console.log("mapa:", e && e.error && e.error.message));
  map.on("load", () => { clearTimeout(t); ok(cfg.puntos.map((p) => { const q = map.project([p.lon, p.lat]); return { x: q.x, y: q.y }; })); });
});
// 2) MARCAR: cada pin en su sitio ya separado (separar-pines.ts); si se apartó, una raya y un punto en su sitio real.
window.marcar = (cfg) => new Promise((ok) => {
  const map = window.__mapa;
  const rayas = [];
  cfg.puntos.forEach((p, i) => {
    const c = cfg.colocados[i];
    const el = document.createElement("div");
    if (p.n === null) { el.className = "etiqueta"; el.textContent = p.clase === "salida" ? "SALIDA" : "META"; }
    else { el.className = "pin"; el.textContent = String(p.n); }
    el.style.background = COLOR[p.clase] || "#121a26";
    const o = cfg.medidos[i];
    const desplazado = p.n !== null ? [c.x - o.x, c.y - o.y] : [0, 0];
    new gl.Marker({ element: el, anchor: p.n === null ? (p.clase === "meta" ? "top" : "bottom") : "center", offset: p.n === null ? [0, p.clase === "meta" ? 6 : -6] : desplazado }).setLngLat([p.lon, p.lat]).addTo(map);
    if (p.n !== null && c.movido) {
      const fin = map.unproject([c.x, c.y]);
      rayas.push({ type: "Feature", properties: { color: COLOR[p.clase] || "#121a26" }, geometry: { type: "LineString", coordinates: [[p.lon, p.lat], [fin.lng, fin.lat]] } });
      rayas.push({ type: "Feature", properties: { color: COLOR[p.clase] || "#121a26" }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } });
    }
  });
  if (rayas.length > 0) {
    map.addSource("rayas", { type: "geojson", data: { type: "FeatureCollection", features: rayas } });
    map.addLayer({ id: "rayas", type: "line", source: "rayas", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": ["get", "color"], "line-width": 2, "line-opacity": 0.9 } });
    map.addLayer({ id: "sitios", type: "circle", source: "rayas", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 4, "circle-color": ["get", "color"], "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
  }
  map.once("idle", () => ok(true));
  map.triggerRepaint();
});
</script></body></html>`;

/** La caja que encuadra los puntos, con un lado mínimo. */
export function cajaDelMapa(p: Pick<PeticionDeMapa, "puntos" | "ladoMinimoM">): [[number, number], [number, number]] | null {
  const coords: Array<[number, number]> = p.puntos.map((x) => [x.lon, x.lat] as [number, number]);
  if (coords.length === 0) return null;
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lon, lat] of coords) {
    w = Math.min(w, lon);
    e = Math.max(e, lon);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  }
  const lat0 = (s + n) / 2;
  const medioLat = p.ladoMinimoM / 2 / 111_320;
  const medioLon = p.ladoMinimoM / 2 / (111_320 * Math.cos((lat0 * Math.PI) / 180));
  const cLat = (s + n) / 2;
  const cLon = (w + e) / 2;
  if (n - s < medioLat * 2) [s, n] = [cLat - medioLat, cLat + medioLat];
  if (e - w < medioLon * 2) [w, e] = [cLon - medioLon, cLon + medioLon];
  return [
    [w, s],
    [e, n],
  ];
}

function servir(): Promise<{ servidor: Server; origen: string }> {
  const tipos: Record<string, string> = { ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html" };
  const html = PAGINA(ESTILOS_DEL_MAPA.calles);
  const servidor = createServer((req, res) => {
    const ruta = (req.url ?? "/").split("?")[0]!;
    if (ruta === "/" || ruta === "/index.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html);
      return;
    }
    const nombre = ruta.replace(/^\//, "");
    if (!/^maplibre-gl(-worker)?\.(mjs|css)$/.test(nombre)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": tipos[nombre.slice(nombre.lastIndexOf("."))]! }).end(readFileSync(join(DIST, nombre)));
  });
  return new Promise((ok) =>
    servidor.listen(0, "127.0.0.1", () => {
      const a = servidor.address();
      ok({ servidor, origen: `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}` });
    }),
  );
}

/** Pinta cada mapa; `null` en el que falle (sin WebGL, sin red, sin puntos). */
export async function pintarMapas(navegador: Browser, peticiones: PeticionDeMapa[]): Promise<Array<Buffer | null>> {
  const { servidor, origen } = await servir();
  const fuera: Array<Buffer | null> = [];
  try {
    for (const p of peticiones) {
      const caja = cajaDelMapa(p);
      if (!caja) {
        fuera.push(null);
        continue;
      }
      const pagina = await navegador.newPage({ viewport: { width: p.ancho, height: p.alto }, deviceScaleFactor: 2 });
      try {
        await pagina.goto(`${origen}/`, { waitUntil: "load" });
        await pagina.waitForFunction(() => typeof (window as unknown as { pintar?: unknown }).pintar === "function", null, { timeout: 15_000 });
        const medidos = await pagina.evaluate((cfg) => (window as unknown as { pintar: (c: unknown) => Promise<Array<{ x: number; y: number }>> }).pintar(cfg), {
          caja,
          margen: margenDelMapa(p.ancho, p.alto, p.puntos),
          puntos: p.puntos,
        });
        // Los pines amontonados, separados (y unidos a su sitio con una raya): ninguno tapa a otro ni a la SALIDA o la META.
        const colocados = separarPines(
          p.puntos.map((x, i) => ({ x: medidos[i]!.x, y: medidos[i]!.y, tipo: x.n === null ? (x.clase === "meta" ? "meta" : "salida") : "pin" })),
          { ancho: p.ancho, alto: p.alto },
        );
        const movidos = colocados.filter((c) => c.movido).length;
        if (movidos > 0) console.log(`  · alrededores: ${movidos} pines apartados de su sitio (con raya)`);
        await pagina.evaluate((cfg) => (window as unknown as { marcar: (c: unknown) => Promise<boolean> }).marcar(cfg), { puntos: p.puntos, medidos, colocados });
        fuera.push(await pagina.screenshot({ type: "png" }));
      } catch (e) {
        console.warn(`  (mapa sin pintar: ${e instanceof Error ? e.message.split("\n")[0] : e})`);
        fuera.push(null);
      } finally {
        await pagina.close();
      }
    }
  } finally {
    servidor.close();
  }
  return fuera;
}
