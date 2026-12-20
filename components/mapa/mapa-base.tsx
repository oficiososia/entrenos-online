// ESPEJO de entrenos-atleta/components/mapa/mapa-base.tsx — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
"use client";

/**
 * EL MAPA — la única pieza de la app que pinta un mapa (decisión del dueño,
 * 18-nov-2026: todo con MapLibre GL JS; Leaflet se retiró el mismo día). El
 * dibujo base es de OpenFreeMap y el relieve de Mapterhorn
 * (`lib/mapa/proveedores.ts`); su atribución va en el propio mapa.
 *
 * Quien lo usa le da un ENCUADRE (la caja que tiene que verse) y unas CAPAS
 * (líneas, puntos, flechas) en GeoJSON; aquí no se sabe qué es una actividad
 * ni una ruta. Lo usan el mapa del recorrido de una actividad
 * (`components/actividades/mapa-del-recorrido.tsx`, en las dos apps) y, en
 * Nexo, los bucles de «Dónde entrenar» y el mapa de «Mis rutas».
 *
 * LO QUE HACE POR TODOS:
 *  · MapLibre (~300 KB comprimido) se pide SOLO cuando un mapa va a verse: el
 *    `import()` va dentro del efecto, así que ninguna pantalla sin mapa lo
 *    paga, y un mapa que está lejos en la página no se crea hasta que se
 *    acerca (y se suelta al alejarse: cada mapa es un contexto WebGL, y un
 *    móvil aguanta pocos a la vez).
 *  · Los colores llegan como CSS (`var(--…)`) y se resuelven aquí: MapLibre no
 *    lee variables. El lienzo es siempre de tema claro, como las teselas.
 *  · `interactivo={false}` es una VISTA: sin gestos, para que el dedo que pasa
 *    por encima siga desplazando la página.
 *  · El 3D (relieve + inclinación) está APAGADO hasta que alguien llama a
 *    `alternar3d`; quien quiera el botón pasa su componente en `controles`.
 *  · Sin WebGL2 (iOS < 15, navegadores viejos) no hay mapa: se dibujan solo
 *    las líneas, en SVG, para que el recorrido se siga viendo.
 *  · Reencuadra cuando su caja cambia de tamaño, mientras el usuario no haya
 *    movido el mapa.
 *  · Los nombres del dibujo base, en español (`name:es`; si no lo tiene, el
 *    del sitio): «Sevilla», no «Seville» (el dueño, 6-dic).
 *  · Capas: líneas (de un color, por valor o en DEGRADADO por lo recorrido),
 *    puntos, flechas (con su figura) y MARCAS (un elemento HTML en un punto,
 *    para las etiquetas que tienen que leerse como en el papel).
 */
import "maplibre-gl/dist/maplibre-gl.css";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type CSSProperties } from "react";
import type { Feature, FeatureCollection } from "geojson";
import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, Map as MapaGl } from "maplibre-gl";

import { mismaCaja, trazosDeReserva, type CajaDelMapa } from "@/lib/mapa/geometria";
import {
  ESTILOS_DEL_MAPA,
  RELIEVE,
  RELIEVE_TILEJSON,
  ZOOM_MAXIMO,
  type EstiloDelMapa,
} from "@/lib/mapa/proveedores";

/** Un color de CSS, o uno por valor de una propiedad de cada elemento. */
export type ColorDelMapa = string | { segun: string; valores: Record<string, string>; resto: string };

interface CapaComun {
  /** Único dentro del mapa. */
  id: string;
  datos: FeatureCollection | Feature;
  /** Qué elementos se ven (expresión de MapLibre); sin él, todos. */
  filtro?: FilterSpecification | null;
}

export type CapaDelMapa =
  | (CapaComun & {
      tipo: "linea";
      color: ColorDelMapa;
      /** Píxeles. */
      ancho: number;
      opacidad?: number;
      /** Color de una funda más ancha por debajo (para que la línea se lea sobre las calles). */
      funda?: string;
      /** Lo que la funda sobresale de la línea, por lado (px; 1,5 si no se dice). */
      bordeDeLaFunda?: number;
      /** El color por lo recorrido (0 = el principio, 1 = el final): paradas [parte, color]. Manda sobre `color`. */
      degradado?: ReadonlyArray<readonly [number, string]>;
      /** Tocarla avisa por `alTocar`. */
      tocable?: boolean;
    })
  | (CapaComun & { tipo: "puntos"; color: string; borde: string; radio: number; anchoBorde?: number })
  /**
   * Puntos con `rumbo` (grados, 0 = norte: hacia dónde apunta) y `tono` (una clave de `tonos`: su relleno o su
   * relleno y su borde). `figura`: el trazo SVG de la figura en una caja de 48 × 48 apuntando al norte (sin él, la
   * flecha del viento); `tamano`: su escala (la caja de 48 se ve de 24 px por 1).
   */
  | (CapaComun & { tipo: "flechas"; tonos: Record<string, string | { relleno: string; borde: string }>; figura?: string; anchoDelBorde?: number; tamano?: number })
  /** Un elemento HTML centrado en cada punto (lo hace `elemento` con las propiedades del punto). */
  | (CapaComun & { tipo: "marcas"; elemento: (propiedades: Record<string, unknown>) => HTMLElement });

export interface ToqueEnElMapa {
  capa: string;
  propiedades: Record<string, unknown>;
}

export interface ControlesDelMapa {
  /** El mapa ya está pintado. */
  listo: boolean;
  /** No hay WebGL2: solo el dibujo de reserva. */
  sinMapa: boolean;
  tresD: boolean;
  alternar3d: () => void;
}

/** MapLibre, una sola vez y solo en el navegador, con su worker servido por la app. */
let cargando: Promise<typeof import("maplibre-gl")> | null = null;
function cargarMapLibre(): Promise<typeof import("maplibre-gl")> {
  cargando ??= import("maplibre-gl").then((gl) => {
    // v6 busca su worker junto a su propio fichero; empaquetado no está ahí.
    gl.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
    return gl;
  });
  cargando.catch(() => {
    cargando = null;
  });
  return cargando;
}

let webgl2: boolean | null = null;
/** ¿Puede este navegador pintar el mapa? (MapLibre 6 exige WebGL2). Se comprueba una vez. */
function hayWebgl2(): boolean {
  if (webgl2 == null) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      webgl2 = !!gl;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webgl2 = false;
    }
  }
  return webgl2;
}
const sinSuscripcion = () => () => {};

/** Un color de CSS (con variables, `light-dark()`, `oklch()`…) → `rgba()` que MapLibre entiende. */
function resolverColor(lienzo: HTMLElement, valor: string): string {
  const sonda = document.createElement("span");
  sonda.style.color = valor;
  lienzo.appendChild(sonda);
  const calculado = getComputedStyle(sonda).color;
  sonda.remove();
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return calculado;
  ctx.fillStyle = calculado;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgba(${r},${g},${b},${(a / 255).toFixed(3)})`;
}

function colorDeLinea(lienzo: HTMLElement, color: ColorDelMapa): string | ExpressionSpecification {
  if (typeof color === "string") return resolverColor(lienzo, color);
  const pares = Object.entries(color.valores).flatMap(([k, v]) => [k, resolverColor(lienzo, v)]);
  if (pares.length === 0) return resolverColor(lienzo, color.resto);
  return ["match", ["get", color.segun], ...pares, resolverColor(lienzo, color.resto)] as unknown as ExpressionSpecification;
}

/** La flecha del viento, apuntando al norte en su caja de 48 × 48. */
const FLECHA_DEL_VIENTO = "M24 5L37 22L28 22L28 43L20 43L20 22L11 22Z";

/** Una figura que apunta al norte (`figura`, trazo SVG en 48 × 48), en `relleno` con su `borde`, lista para `addImage`. */
function imagenDeFlecha(figura: string, relleno: string, borde: string, anchoDelBorde: number): ImageData | null {
  const lado = 48;
  const lienzo = document.createElement("canvas");
  lienzo.width = lado;
  lienzo.height = lado;
  const ctx = lienzo.getContext("2d");
  if (!ctx) return null;
  const trazo = new Path2D(figura);
  ctx.lineJoin = "round";
  ctx.lineWidth = anchoDelBorde;
  ctx.strokeStyle = borde;
  ctx.stroke(trazo);
  ctx.fillStyle = relleno;
  ctx.fill(trazo);
  return ctx.getImageData(0, 0, lado, lado);
}

/** Los nombres del dibujo base, en español: donde un rótulo pinta un nombre (`name…`), `name:es` y, si falta, `name`. */
function nombresEnEspanol(map: MapaGl) {
  const nombre: ExpressionSpecification = ["coalesce", ["get", "name:es"], ["get", "name"]];
  for (const capa of map.getStyle().layers) {
    if (capa.type !== "symbol") continue;
    const texto = map.getLayoutProperty(capa.id, "text-field");
    if (texto == null || !/"name|\{name/.test(JSON.stringify(texto))) continue;
    map.setLayoutProperty(capa.id, "text-field", nombre);
  }
}

const fuenteDe = (id: string) => `datos-${id}`;
const fundaDe = (id: string) => `${id}-funda`;
const capasDe = (c: CapaDelMapa) => (c.tipo === "marcas" ? [] : c.tipo === "linea" && c.funda ? [fundaDe(c.id), c.id] : [c.id]);
const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

type ModuloGl = typeof import("maplibre-gl");
type Marca = InstanceType<ModuloGl["Marker"]>;
/** Las marcas de una capa `marcas`: un elemento por punto. */
function ponerMarcas(gl: ModuloGl, map: MapaGl, c: Extract<CapaDelMapa, { tipo: "marcas" }>): Marca[] {
  const puntos = c.datos.type === "FeatureCollection" ? c.datos.features : [c.datos];
  return puntos.flatMap((f) => {
    if (f.geometry?.type !== "Point") return [];
    const marca = new gl.Marker({ element: c.elemento((f.properties ?? {}) as Record<string, unknown>) });
    return [marca.setLngLat(f.geometry.coordinates as [number, number]).addTo(map)];
  });
}

function quitarCapa(map: MapaGl, c: CapaDelMapa, marcas: Map<string, Marca[]>) {
  for (const m of marcas.get(c.id) ?? []) m.remove();
  marcas.delete(c.id);
  for (const id of capasDe(c)) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(fuenteDe(c.id))) map.removeSource(fuenteDe(c.id));
}

function anadirCapa(gl: ModuloGl, map: MapaGl, lienzo: HTMLElement, c: CapaDelMapa, marcas: Map<string, Marca[]>) {
  if (c.tipo === "marcas") {
    marcas.set(c.id, ponerMarcas(gl, map, c));
    return;
  }
  const fuente = fuenteDe(c.id);
  map.addSource(fuente, { type: "geojson", data: c.datos, ...(c.tipo === "linea" && c.degradado ? { lineMetrics: true } : {}) });
  const filtro = c.filtro ? { filter: c.filtro } : {};
  if (c.tipo === "linea") {
    // Las líneas, por debajo de los rótulos del dibujo base: los nombres se siguen leyendo.
    const antes = primerRotuloFinal(map);
    const forma = { "line-join": "round", "line-cap": "round" } as const;
    if (c.funda) {
      map.addLayer(
        { id: fundaDe(c.id), type: "line", source: fuente, layout: forma, paint: { "line-color": resolverColor(lienzo, c.funda), "line-width": anchoDeLaFunda(c), "line-opacity": 0.9 }, ...filtro },
        antes,
      );
    }
    const degradado = c.degradado
      ? { "line-gradient": ["interpolate", ["linear"], ["line-progress"], ...c.degradado.flatMap(([t, color]) => [t, resolverColor(lienzo, color)])] as unknown as ExpressionSpecification }
      : {};
    map.addLayer(
      { id: c.id, type: "line", source: fuente, layout: forma, paint: { "line-color": colorDeLinea(lienzo, c.color), "line-width": c.ancho, "line-opacity": c.opacidad ?? 1, ...degradado }, ...filtro },
      antes,
    );
  } else if (c.tipo === "puntos") {
    map.addLayer({
      id: c.id,
      type: "circle",
      source: fuente,
      paint: {
        "circle-radius": c.radio,
        "circle-color": resolverColor(lienzo, c.color),
        "circle-stroke-color": resolverColor(lienzo, c.borde),
        "circle-stroke-width": c.anchoBorde ?? 2,
      },
      ...filtro,
    });
  } else {
    for (const [tono, color] of Object.entries(c.tonos)) {
      const nombre = `flecha-${c.id}-${tono}`;
      const [relleno, borde] = typeof color === "string" ? [color, "rgba(255,255,255,0.95)"] : [color.relleno, color.borde];
      const imagen = map.hasImage(nombre) ? null : imagenDeFlecha(c.figura ?? FLECHA_DEL_VIENTO, resolverColor(lienzo, relleno), resolverColor(lienzo, borde), c.anchoDelBorde ?? 5);
      if (imagen) map.addImage(nombre, imagen, { pixelRatio: 2 });
    }
    map.addLayer({
      id: c.id,
      type: "symbol",
      source: fuente,
      layout: {
        "icon-image": ["concat", `flecha-${c.id}-`, ["get", "tono"]],
        "icon-rotate": ["get", "rumbo"],
        "icon-size": c.tamano ?? 0.8,
        "icon-rotation-alignment": "map",
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
      },
      ...filtro,
    });
  }
}

/** Deja el mapa con estas capas: añade las nuevas, cambia lo que cambió y quita las que ya no están. */
function sincronizarCapas(gl: ModuloGl, map: MapaGl, lienzo: HTMLElement, previas: Map<string, CapaDelMapa>, capas: readonly CapaDelMapa[], marcas: Map<string, Marca[]>) {
  const vistas = new Set<string>();
  for (const c of capas) {
    vistas.add(c.id);
    const previa = previas.get(c.id);
    const mismaForma =
      previa &&
      previa.tipo === c.tipo &&
      (c.tipo !== "linea" || ((previa as typeof c).funda === c.funda && igual((previa as typeof c).degradado, c.degradado))) &&
      (c.tipo !== "flechas" || (igual((previa as typeof c).tonos, c.tonos) && (previa as typeof c).figura === c.figura)) &&
      (c.tipo !== "marcas" || ((previa as typeof c).datos === c.datos && (previa as typeof c).elemento === c.elemento));
    if (!mismaForma) {
      if (previa) quitarCapa(map, previa, marcas);
      anadirCapa(gl, map, lienzo, c, marcas);
    } else if (c.tipo !== "marcas") {
      if (previa.datos !== c.datos) (map.getSource(fuenteDe(c.id)) as GeoJSONSource | undefined)?.setData(c.datos);
      if (!igual(previa.filtro, c.filtro)) for (const id of capasDe(c)) map.setFilter(id, c.filtro ?? null);
      if (c.tipo === "linea") {
        const antes = previa as typeof c;
        if (!igual(antes.color, c.color)) map.setPaintProperty(c.id, "line-color", colorDeLinea(lienzo, c.color));
        if (antes.opacidad !== c.opacidad) map.setPaintProperty(c.id, "line-opacity", c.opacidad ?? 1);
        if (antes.ancho !== c.ancho || antes.bordeDeLaFunda !== c.bordeDeLaFunda) {
          map.setPaintProperty(c.id, "line-width", c.ancho);
          if (c.funda) map.setPaintProperty(fundaDe(c.id), "line-width", anchoDeLaFunda(c));
        }
      }
    }
    previas.set(c.id, c);
  }
  for (const [id, c] of previas) {
    if (vistas.has(id)) continue;
    quitarCapa(map, c, marcas);
    previas.delete(id);
  }
}

/**
 * El primer rótulo del tramo final de rótulos del dibujo base. No vale el primer
 * `symbol` a secas: hay estilos (el de calles) con flechas de sentido a media pila
 * y puentes después, que taparían la línea.
 */
function primerRotuloFinal(map: MapaGl): string | undefined {
  const capas = map.getStyle().layers;
  let ultimaBase = -1;
  capas.forEach((l, i) => {
    const deLaApp = "source" in l && typeof l.source === "string" && l.source.startsWith("datos-");
    if (l.type !== "symbol" && !deLaApp) ultimaBase = i;
  });
  return capas.slice(ultimaBase + 1).find((l) => l.type === "symbol")?.id;
}

const anchoDeLaFunda = (c: { ancho: number; bordeDeLaFunda?: number }) => c.ancho + 2 * (c.bordeDeLaFunda ?? 1.5);

const FUENTE_RELIEVE = "relieve";
const FUENTE_SOMBRA = "relieve-sombra";
const CAPA_SOMBRA = "relieve-sombreado";

/** Enciende o apaga el relieve: terreno, sombreado e inclinación (y el giro, que en plano no se deja). */
function poner3d(map: MapaGl, encendido: boolean) {
  if (encendido) {
    // Dos fuentes con el mismo origen: el terreno y el sombreado no comparten teselas (así lo pide MapLibre).
    if (!map.getSource(FUENTE_RELIEVE)) map.addSource(FUENTE_RELIEVE, { type: "raster-dem", url: RELIEVE_TILEJSON });
    if (!map.getSource(FUENTE_SOMBRA)) map.addSource(FUENTE_SOMBRA, { type: "raster-dem", url: RELIEVE_TILEJSON });
    if (!map.getLayer(CAPA_SOMBRA)) {
      const antes = map.getStyle().layers.find((l) => l.type === "line" || l.type === "symbol")?.id;
      map.addLayer({ id: CAPA_SOMBRA, type: "hillshade", source: FUENTE_SOMBRA, paint: { "hillshade-exaggeration": 0.35 } }, antes);
    }
    map.setTerrain({ source: FUENTE_RELIEVE, exaggeration: RELIEVE.exageracion });
    map.dragRotate.enable();
    map.touchZoomRotate.enableRotation();
    map.touchPitch.enable();
    map.easeTo({ pitch: RELIEVE.inclinacion, duration: 600 });
  } else {
    map.setTerrain(null);
    if (map.getLayer(CAPA_SOMBRA)) map.removeLayer(CAPA_SOMBRA);
    map.dragRotate.disable();
    map.touchZoomRotate.disableRotation();
    map.touchPitch.disable();
    map.easeTo({ pitch: 0, bearing: 0, duration: 400 });
  }
}

/** Los textos de MapLibre que se ven o se leen, en español. */
const TEXTOS: Record<string, string> = {
  "AttributionControl.ToggleAttribution": "Ver de dónde sale el mapa",
  "AttributionControl.MapFeedback": "Avisar de un error en el mapa",
  "NavigationControl.ZoomIn": "Acercar",
  "NavigationControl.ZoomOut": "Alejar",
  "NavigationControl.ResetBearing": "Poner el norte arriba",
  "CooperativeGesturesHandler.WindowsHelpText": "Ctrl + rueda para acercar el mapa",
  "CooperativeGesturesHandler.MacHelpText": "⌘ + rueda para acercar el mapa",
  "CooperativeGesturesHandler.MobileHelpText": "Dos dedos para mover el mapa",
  "Map.Title": "Mapa",
};

type Margen = number | { top: number; right: number; bottom: number; left: number };

/**
 * El aire alrededor de lo encuadrado, con sitio abajo para la atribución (la
 * pastilla de un mapa vivo, la tira de una vista quieta): lo encuadrado no
 * queda nunca debajo de ella.
 */
function aireDelEncuadre(margen: Margen, interactivo: boolean): { top: number; right: number; bottom: number; left: number } {
  const m = typeof margen === "number" ? { top: margen, right: margen, bottom: margen, left: margen } : margen;
  return { ...m, bottom: m.bottom + (interactivo ? 26 : 12) };
}

const HUESPED: CSSProperties = { position: "absolute", inset: 0, colorScheme: "light", fontFamily: "inherit" };

export function MapaBase({
  encuadre,
  capas,
  estilo = "calles",
  interactivo = true,
  margen = 24,
  con3d = false,
  llenaLaPantalla = false,
  conZoom = false,
  alTocar,
  alTocarElSuelo,
  controles: Controles,
  etiqueta,
  className,
}: {
  /** La caja que tiene que verse entera. */
  encuadre: CajaDelMapa;
  /** En orden de pintado: la última, encima. Estables entre renders (`useMemo`) o el mapa se resincroniza. */
  capas: readonly CapaDelMapa[];
  estilo?: EstiloDelMapa;
  /** `false`: una vista quieta, sin gestos. */
  interactivo?: boolean;
  /** Aire (px) entre la caja y el borde; por lado si algo tapa parte del mapa. */
  margen?: Margen;
  /** Este mapa puede encender el relieve (con ratón, lleva la brújula para volver al norte). */
  con3d?: boolean;
  /**
   * El mapa llena la pantalla (o una hoja): un dedo lo mueve y la rueda hace zoom. Si no (va en una página que se
   * desplaza), el dedo y la rueda siguen moviendo la página: el mapa se mueve con dos dedos y se acerca con Ctrl + rueda.
   */
  llenaLaPantalla?: boolean;
  /** Los botones + y − también con el dedo (sin ratón solo salen si se pide: en el iPad, el plan de carrera de Nexo). */
  conZoom?: boolean;
  /** Se tocó una línea `tocable` (la de más arriba), o `null` si se tocó donde no hay ninguna. */
  alTocar?: (toque: ToqueEnElMapa | null) => void;
  /** Se tocó el mapa donde no hay ninguna línea `tocable`: dónde (para poner un punto, como al trazar un recorrido). */
  alTocarElSuelo?: (punto: { lat: number; lon: number }) => void;
  /** El componente que se pinta encima del mapa (el botón «3D», por ejemplo); recibe el estado en `c`. */
  controles?: ComponentType<{ c: ControlesDelMapa }>;
  /** Nombre accesible. */
  etiqueta: string;
  /** El tamaño y el aspecto de la caja los pone quien lo usa; tiene que estar posicionada. */
  className?: string;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const huesped = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaGl | null>(null);
  const modulo = useRef<ModuloGl | null>(null);
  const previas = useRef(new Map<string, CapaDelMapa>());
  const marcas = useRef(new Map<string, Marca[]>());
  const [cerca, setCerca] = useState(false);
  const [listo, setListo] = useState(false);
  const [roto, setRoto] = useState(false);
  const [tresD, setTresD] = useState(false);
  const en3d = useRef(false);
  const sinWebgl = useSyncExternalStore(sinSuscripcion, () => !hayWebgl2(), () => false);
  const sinMapa = sinWebgl || roto;

  // Lo último que llegó, para lo que el mapa lee fuera del render (eventos y reencuadre).
  const ultimo = useRef({ encuadre, margen, alTocar, alTocarElSuelo, capas });
  useEffect(() => {
    ultimo.current = { encuadre, margen, alTocar, alTocarElSuelo, capas };
  });

  // ¿Está cerca de verse? Se crea al acercarse y se suelta al alejarse.
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const observador = new IntersectionObserver(([e]) => setCerca(e.isIntersecting), { rootMargin: "75% 0px" });
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  useEffect(() => {
    const lienzo = huesped.current;
    if (!cerca || sinWebgl || !lienzo) return;
    let vivo = true;
    let map: MapaGl | null = null;
    let movido = false;
    let pendiente = 0;
    const capasPintadas = previas.current;
    const marcasPuestas = marcas.current;

    cargarMapLibre()
      .then((gl) => {
        if (!vivo) return;
        map = new gl.Map({
          container: lienzo,
          style: ESTILOS_DEL_MAPA[estilo],
          bounds: ultimo.current.encuadre,
          fitBoundsOptions: { padding: aireDelEncuadre(ultimo.current.margen, interactivo), maxZoom: ZOOM_MAXIMO - 1 },
          interactive: interactivo,
          maxZoom: ZOOM_MAXIMO,
          maxPitch: RELIEVE.inclinacionMax,
          pixelRatio: Math.min(window.devicePixelRatio || 1, RELIEVE.pixelRatioMax),
          // En plano, norte arriba: el giro y la inclinación solo con el 3D.
          dragRotate: false,
          touchPitch: false,
          pitchWithRotate: true,
          cooperativeGestures: interactivo && !llenaLaPantalla,
          locale: TEXTOS,
          // Una vista quieta no se toca: su atribución va entera y a la vista. La de un mapa vivo se pliega al moverlo.
          attributionControl: { compact: interactivo },
        });
        const m = map;
        mapa.current = m;
        modulo.current = gl;
        m.on("style.load", () => nombresEnEspanol(m));
        // La atribución, en letra pequeña: así cabe en UNA línea en un mapa de teléfono y no tapa el recorrido.
        const atribucion = lienzo.querySelector<HTMLElement>(".maplibregl-ctrl-attrib");
        if (atribucion) {
          atribucion.style.fontSize = "10px";
          atribucion.style.lineHeight = "16px";
        }
        if (interactivo) {
          m.touchZoomRotate.disableRotation();
          if (conZoom || window.matchMedia("(pointer: fine)").matches) m.addControl(new gl.NavigationControl({ showCompass: con3d }), "bottom-right");
          m.on("dragstart", () => (movido = true));
          m.on("zoomstart", (e) => {
            if ((e as { originalEvent?: unknown }).originalEvent) movido = true;
          });
          m.on("click", (e) => {
            const { alTocar: tocar, alTocarElSuelo: tocarElSuelo } = ultimo.current;
            const tocables = ultimo.current.capas.filter((c) => c.tipo === "linea" && c.tocable && m.getLayer(c.id)).map((c) => c.id);
            const r = 10;
            const [f] =
              tocables.length > 0 && tocar
                ? m.queryRenderedFeatures(
                    [
                      [e.point.x - r, e.point.y - r],
                      [e.point.x + r, e.point.y + r],
                    ],
                    { layers: tocables.reverse() },
                  )
                : [];
            if (f) {
              tocar?.({ capa: f.layer.id, propiedades: f.properties ?? {} });
              return;
            }
            if (tocables.length > 0) tocar?.(null);
            tocarElSuelo?.({ lat: e.lngLat.lat, lon: e.lngLat.lng });
          });
        }
        // Si la caja cambia de tamaño (la rejilla pasa de 2 a 3 columnas, se gira
        // el iPad), se vuelve a encuadrar; no si el usuario ya movió el mapa.
        m.on("resize", () => {
          cancelAnimationFrame(pendiente);
          pendiente = requestAnimationFrame(() => {
            if (!vivo || movido || lienzo.clientWidth === 0 || lienzo.clientHeight === 0) return;
            m.fitBounds(ultimo.current.encuadre, { padding: aireDelEncuadre(ultimo.current.margen, interactivo), maxZoom: ZOOM_MAXIMO - 1, animate: false });
          });
        });
        m.on("load", () => {
          if (vivo) setListo(true);
        });
      })
      .catch((e) => {
        console.error("[mapa]", e);
        if (vivo) setRoto(true);
      });

    return () => {
      vivo = false;
      cancelAnimationFrame(pendiente);
      capasPintadas.clear();
      for (const lista of marcasPuestas.values()) for (const x of lista) x.remove();
      marcasPuestas.clear();
      mapa.current = null;
      en3d.current = false;
      map?.remove();
      setListo(false);
      setTresD(false);
    };
  }, [cerca, sinWebgl, estilo, interactivo, con3d, llenaLaPantalla, conZoom]);

  // Las capas.
  useEffect(() => {
    const map = mapa.current;
    const lienzo = huesped.current;
    const gl = modulo.current;
    if (!listo || !map || !lienzo || !gl) return;
    sincronizarCapas(gl, map, lienzo, previas.current, capas, marcas.current);
  }, [listo, capas]);

  // El encuadre, cuando cambia de verdad.
  const encuadrado = useRef<CajaDelMapa | null>(null);
  useEffect(() => {
    const map = mapa.current;
    if (!listo || !map) {
      encuadrado.current = null;
      return;
    }
    if (encuadrado.current && !mismaCaja(encuadrado.current, encuadre)) {
      map.fitBounds(encuadre, { padding: aireDelEncuadre(ultimo.current.margen, interactivo), maxZoom: ZOOM_MAXIMO - 1, duration: 500 });
    }
    encuadrado.current = encuadre;
  }, [listo, encuadre, interactivo]);

  const alternar3d = useCallback(() => {
    const map = mapa.current;
    if (!map) return;
    en3d.current = !en3d.current;
    poner3d(map, en3d.current);
    setTresD(en3d.current);
  }, []);

  return (
    <div ref={raiz} className={className} role="region" aria-label={etiqueta} data-mapa={sinMapa ? "reserva" : listo ? "listo" : "cargando"}>
      <div ref={huesped} style={HUESPED} />
      {sinMapa && <Reserva capas={capas} encuadre={encuadre} />}
      {Controles && <Controles c={{ listo, sinMapa, tresD, alternar3d }} />}
    </div>
  );
}

/** Sin WebGL2: las líneas, solas, en SVG. */
function Reserva({ capas, encuadre }: { capas: readonly CapaDelMapa[]; encuadre: CajaDelMapa }) {
  const ANCHO = 400;
  const ALTO = 300;
  return (
    <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="xMidYMid meet" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} aria-hidden>
      {capas.map((c) => {
        if (c.tipo !== "linea") return null;
        const trazos = trazosDeReserva(c.datos, encuadre, ANCHO, ALTO);
        const color = typeof c.color === "string" ? c.color : c.color.resto;
        return trazos?.map((d, i) => (
          <path key={`${c.id}-${i}`} d={d} fill="none" style={{ stroke: color }} strokeWidth={c.ancho} strokeOpacity={c.opacidad ?? 1} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        ));
      })}
    </svg>
  );
}
