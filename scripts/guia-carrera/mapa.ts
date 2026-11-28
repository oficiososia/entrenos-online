/**
 * EL MAPA DE LA GUÍA en PNG (docs/specs/preparar-carrera/GUIA-CARRERA.md §6):
 * MapLibre 6 (el del proyecto) en un Chromium sin cabeza, con el dibujo de
 * OpenFreeMap y, con línea GPX, el sombreado de Mapterhorn; los proveedores
 * salen de `lib/mapa/proveedores.ts` (un sitio). La atribución la pinta
 * MapLibre DENTRO de la imagen, sin plegar.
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

import { ESTILOS_DEL_MAPA, RELIEVE_TILEJSON } from "@/lib/mapa/proveedores";
import type { PuntoDelMapa } from "@/lib/preparacion-carrera/guia-carrera";

export interface PeticionDeMapa {
  /** Tamaño en píxeles CSS (la imagen sale al doble). */
  ancho: number;
  alto: number;
  puntos: PuntoDelMapa[];
  /** [lon, lat] de la línea oficial (GPX), si la hay. */
  linea: Array<[number, number]> | null;
  /** Lado mínimo del encuadre en metros (para que dos puntos juntos no den un zoom de calle). */
  ladoMinimoM: number;
}

const DIST = join(process.cwd(), "node_modules", "maplibre-gl", "dist");

const PAGINA = (estilo: string, relieve: string) => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/maplibre-gl.css">
<style>
html,body{margin:0;padding:0;background:#efece5}
#mapa{position:absolute;inset:0}
.maplibregl-ctrl-attrib{font:500 10px/1.3 system-ui,sans-serif!important;background:rgb(255 255 255/.82)!important}
.maplibregl-ctrl-attrib a{color:#121a26!important}
.pin{display:grid;place-items:center;width:26px;height:26px;border-radius:999px;font:800 13px/1 system-ui,sans-serif;color:#f7f5f0;border:2.5px solid #fff;box-shadow:0 3px 10px rgb(18 26 38/.35)}
.etiqueta{padding:5px 10px;border-radius:999px;font:800 12px/1 system-ui,sans-serif;letter-spacing:.06em;color:#f7f5f0;border:2.5px solid #fff;box-shadow:0 4px 14px rgb(18 26 38/.4);white-space:nowrap}
</style></head><body><div id="mapa"></div>
<script type="module">
import * as gl from "/maplibre-gl.mjs";
gl.setWorkerUrl("/maplibre-gl-worker.mjs");
const COLOR = { salida: "#121a26", meta: "#b08a4a", hotel: "#2a4a7a", supermercado: "#7d5f2c", farmacia: "#147739", urgencias: "#c30000", estacion: "#0b5ee7", atraccion: "#5b6270", aparcamiento: "#5b6270", fuente: "#0891b2", parque: "#16a34a" };
window.pintar = (cfg) => new Promise((ok, mal) => {
  const map = new gl.Map({ container: "mapa", style: ${JSON.stringify(estilo)}, bounds: cfg.caja, fitBoundsOptions: { padding: cfg.margen }, attributionControl: { compact: false }, interactive: false, fadeDuration: 0, pixelRatio: 2, canvasContextAttributes: { preserveDrawingBuffer: true } });
  const t = setTimeout(() => mal(new Error("el mapa no terminó en 45 s")), 45000);
  map.on("error", (e) => console.log("mapa:", e && e.error && e.error.message));
  map.on("load", () => {
    if (cfg.linea) {
      map.addSource("relieve", { type: "raster-dem", url: ${JSON.stringify(relieve)} });
      const antes = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
      map.addLayer({ id: "sombra", type: "hillshade", source: "relieve", paint: { "hillshade-exaggeration": 0.35 } }, antes);
      map.addSource("linea", { type: "geojson", data: { type: "Feature", geometry: { type: "LineString", coordinates: cfg.linea }, properties: {} } });
      map.addLayer({ id: "borde", type: "line", source: "linea", paint: { "line-color": "#ffffff", "line-width": 9 }, layout: { "line-cap": "round", "line-join": "round" } });
      map.addLayer({ id: "traza", type: "line", source: "linea", paint: { "line-color": "#121a26", "line-width": 5 }, layout: { "line-cap": "round", "line-join": "round" } });
    }
    for (const p of cfg.puntos) {
      const el = document.createElement("div");
      if (p.n === null) { el.className = "etiqueta"; el.textContent = p.clase === "salida" ? "SALIDA" : "META"; }
      else { el.className = "pin"; el.textContent = String(p.n); }
      el.style.background = COLOR[p.clase] || "#121a26";
      new gl.Marker({ element: el, anchor: p.n === null ? (p.clase === "meta" ? "top" : "bottom") : "center", offset: p.n === null ? [0, p.clase === "meta" ? 6 : -6] : [0, 0] }).setLngLat([p.lon, p.lat]).addTo(map);
    }
    map.once("idle", () => { clearTimeout(t); ok(true); });
  });
});
</script></body></html>`;

/** La caja que encuadra los puntos y la línea, con un lado mínimo. */
export function cajaDelMapa(p: Pick<PeticionDeMapa, "puntos" | "linea" | "ladoMinimoM">): [[number, number], [number, number]] | null {
  const coords: Array<[number, number]> = [...p.puntos.map((x) => [x.lon, x.lat] as [number, number]), ...(p.linea ?? [])];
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
  const html = PAGINA(ESTILOS_DEL_MAPA.calles, RELIEVE_TILEJSON);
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
        await pagina.evaluate((cfg) => (window as unknown as { pintar: (c: unknown) => Promise<boolean> }).pintar(cfg), {
          caja,
          margen: Math.round(Math.min(p.ancho, p.alto) * 0.14),
          puntos: p.puntos,
          linea: p.linea,
        });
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
