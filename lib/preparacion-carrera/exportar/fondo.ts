/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/exportar/fondo.ts` es su ESPEJO
 * idéntico (`npm run espejo:check` del atleta).
 *
 * LAS DOS IMÁGENES DEL DÍA DE LA CARRERA, del tamaño del móvil (PROPUESTA-MEJORAS-2026-11-30
 * A2 y mejoras del día de la carrera del 4-dic, «Si yo fuera corredor» 1 y 2). UN sitio para
 * lo que llevan (`contenidoDelFondo`), con dos modos:
 *   · «bloqueo», EL FONDO DE PANTALLA: lo que se mira corriendo, en grande y nada más: el
 *     ritmo por tramos (el del plan de ritmo, tramos con el mismo ritmo, juntos), los km de
 *     los geles (con su letra; el de antes de la salida, «−0:10», el primero) y los km de
 *     los puestos. Todo entre las ZONAS SEGURAS
 *     (`ZONA_SEGURA`): arriba, el reloj y la fecha del bloqueo (y la isla o la muesca)
 *     ocupan hasta ~el 30 % del alto; abajo, la linterna, la cámara y la barra de inicio,
 *     el último ~14 %. Si no cabe, la letra baja (nunca se corta una fila).
 *   · «ficha», LA FICHA DEL DÍA: la pantalla que se guarda en Fotos y se abre sin cobertura
 *     la mañana de la carrera: la MAÑANA (`manana.ts`: despertarse, desayuno, salir del
 *     hotel, en el cajón, salida), el ritmo de SALIDA (el del primer tramo) y los km de los
 *     geles y de los puestos. Ocupa la pantalla entera (se abre en la galería, no en el
 *     bloqueo).
 * Nada se calcula aquí: todo sale del `PlanParaLlevar` (la versión entregada y sus reglas).
 *
 * Lo pintan dos: `fondoDePantalla` (SVG → PNG en el navegador, `en-el-navegador.ts`; el
 * entrenador y Nexo con sesión) e `imagen-del-dia.tsx` de Nexo (PNG en el servidor con
 * `ImageResponse`: se guarda con «Guardar imagen», también dentro de Instagram). Los dos
 * leen SOLO `contenidoDelFondo`: lo que cambie de contenido, cambia aquí.
 *
 * Fondo oscuro a propósito: el reloj del bloqueo es blanco. En el SVG, letra del sistema
 * (Helvetica/Arial): un SVG que se pinta como imagen no carga fuentes de la web.
 *
 * Puro. Test al lado (`exportar.test.ts`).
 */
import { fmtTiempoFinal } from "../rango";
import { fmtKm } from "../pintar-tomas";
import { fmtHoraDeLaManana, textoDelPaso } from "../manana";
import { horaDeLaPrevia, type PlanParaLlevar, type TomaParaLlevar, type TramoDeRitmoParaLlevar } from "./plan-para-llevar";
import { escaparXml, ritmoCorto, tamanoQueCabe } from "./pulsera";

/** Fracciones del alto: lo de arriba y lo de abajo que no se pisa (en el bloqueo). */
export const ZONA_SEGURA = { arriba: 0.3, abajo: 0.14 } as const;
/** En la ficha (se ve en la galería): solo el aire de la isla y de la barra de inicio. */
export const ZONA_DE_LA_FICHA = { arriba: 0.07, abajo: 0.05 } as const;

/** Tamaños de pantalla habituales (px reales). El primero es el de por defecto. */
export const PANTALLAS = [
  { clave: "iphone", nombre: "iPhone (6,1″)", ancho: 1179, alto: 2556 },
  { clave: "iphone-max", nombre: "iPhone grande (6,7″)", ancho: 1290, alto: 2796 },
  { clave: "android", nombre: "Android (20:9)", ancho: 1080, alto: 2400 },
] as const;

export const MODOS_DEL_FONDO = ["bloqueo", "ficha"] as const;
export type ModoDelFondo = (typeof MODOS_DEL_FONDO)[number];
export const esModoDelFondo = (x: unknown): x is ModoDelFondo => typeof x === "string" && (MODOS_DEL_FONDO as readonly string[]).includes(x);

/** Los colores de las dos: Noche, papel y latón (los de la portada del plan). */
export const COLOR_DEL_FONDO = { fondo: "#121a26", texto: "#f7f5f0", suave: "#a9b3c1", raya: "#2c3a4f", laton: "#d9ad66" } as const;

/** Un tamaño razonable: entre 600×1200 y 2000×4500, y más alto que ancho. */
export function tamanoDelFondo(ancho: number, alto: number): { ancho: number; alto: number } {
  const a = Math.round(Math.min(2000, Math.max(600, ancho || 0)));
  const h = Math.round(Math.min(4500, Math.max(a * 1.6, alto || 0)));
  return { ancho: a, alto: h };
}

/* ── Lo que lleva ────────────────────────────────────────────────────────── */

export interface FilaDeLaMananaDelFondo {
  que: string;
  /** «06:25» o «06:25–06:55»; con `antes`, es la hora límite («antes de las 06:25»). */
  hora: string;
  antes: boolean;
  detalle: string | null;
  /** La salida, en latón. */
  fuerte: boolean;
}
export interface FilaDeRitmoDelFondo {
  /** «0–12», «12–15,5». */
  km: string;
  /** «5:36–5:41». */
  ritmo: string;
}
export interface MarcaDeKm {
  /** «23», «bici 0:45», «−0:10» (la de antes de la salida). */
  km: string;
  /** La letra del producto (solo en los geles, y solo con más de uno: la leyenda dice cuál es). */
  letra: string | null;
}

export interface ContenidoDelFondo {
  modo: ModoDelFondo;
  titulo: string;
  /** «Dom 6 dic · salida 09:25 · oleada 8». */
  linea: string | null;
  manana: FilaDeLaMananaDelFondo[];
  ritmo: { titulo: string; filas: FilaDeRitmoDelFondo[]; nota: string | null } | null;
  geles: { titulo: string; marcas: MarcaDeKm[]; leyenda: string[] } | null;
  puestos: { titulo: string; marcas: MarcaDeKm[] } | null;
}

const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** «2026-12-06» → «Dom 6 dic». */
function fechaDelFondo(iso: string | null): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return `${DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MESES[m - 1]}`;
}

/** Tramos seguidos con el mismo ritmo escrito, en uno (a la vista, lo mismo es lo mismo). */
export function tramosJuntos(tramos: readonly TramoDeRitmoParaLlevar[]): FilaDeRitmoDelFondo[] {
  const fuera: Array<{ desde: number; hasta: number; ritmo: string }> = [];
  for (const t of tramos) {
    const ritmo = ritmoCorto(t.s_km);
    const ultimo = fuera.at(-1);
    if (ultimo && ultimo.ritmo === ritmo) ultimo.hasta = t.hasta_km;
    else fuera.push({ desde: t.desde_km, hasta: t.hasta_km, ritmo });
  }
  return fuera.map((x) => ({ km: `${fmtKm(x.desde)}–${fmtKm(x.hasta)}`, ritmo: x.ritmo }));
}

const kmDeLaToma = (m: TomaParaLlevar) => m.km_texto ?? `${m.tramo === "bici" ? "bici " : ""}${Math.floor(m.min.min / 60)}:${String(m.min.min % 60).padStart(2, "0")}`;

export function contenidoDelFondo(plan: PlanParaLlevar, modo: ModoDelFondo = "bloqueo"): ContenidoDelFondo {
  const ficha = modo === "ficha";
  const manana = ficha ? (plan.manana?.filas ?? []) : [];
  const salida = plan.salida.hora;
  const linea = [
    fechaDelFondo(plan.carrera.fecha),
    // En la ficha la salida va en la mañana; si no hay mañana, aquí.
    salida && !manana.length ? `salida ${salida}` : null,
    plan.salida.oleada && !manana.length ? `oleada ${plan.salida.oleada}` : null,
    plan.tiempo_s ? `meta en ${fmtTiempoFinal(plan.tiempo_s)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const filasDeRitmo = tramosJuntos(plan.tramos);
  const ritmo = filasDeRitmo.length
    ? ficha
      ? { titulo: "Ritmo de salida /km", filas: [filasDeRitmo[0]!], nota: filasDeRitmo.length > 1 ? "Luego cambia por tramos." : null }
      : { titulo: filasDeRitmo.length > 1 ? "Ritmo por tramos /km" : "Ritmo /km", filas: filasDeRitmo, nota: null }
    : null;

  const letras = plan.productos.length > 1;
  const geles =
    plan.tomas.length || plan.previa
    ? {
        titulo: "Geles · km",
        marcas: [...(plan.previa ? [{ km: horaDeLaPrevia(plan.previa), letra: letras ? plan.previa.letra : null }] : []), ...plan.tomas.map((m) => ({ km: kmDeLaToma(m), letra: letras ? m.letra : null }))],
        // «A Maurten · Gel 100 · 25 g»: los gramos, si el nombre no los dice ya.
        leyenda: plan.productos.map((p) => `${plan.productos.length > 1 ? `${p.letra} ` : ""}${p.nombre}${p.g && !p.nombre.includes(`${p.g} g`) ? ` · ${p.g} g` : ""}${(p.cafeina_mg ?? 0) > 0 ? ` · ${p.cafeina_mg} mg cafeína` : ""}`),
      }
    : null;
  const puestos = plan.puestos.length ? { titulo: "Puestos · km", marcas: plan.puestos.map((p) => ({ km: fmtKm(p.km), letra: null })) } : null;

  return {
    modo,
    titulo: plan.carrera.nombre,
    linea: linea || null,
    manana: manana.map((f) => ({ que: textoDelPaso(f, plan.manana?.triatlon === true), hora: f.modo === "antes_de" ? f.hora : fmtHoraDeLaManana(f), antes: f.modo === "antes_de", detalle: f.detalle, fuerte: f.clave === "salida" })),
    ritmo,
    geles,
    puestos,
  };
}

/** ¿Hay algo que poner en la imagen de este modo? */
export function hayFondo(c: ContenidoDelFondo): boolean {
  return c.manana.length > 0 || !!c.ritmo || !!c.geles || !!c.puestos;
}

/** Cuántos km por línea en las listas de geles y de puestos. */
export const KM_POR_LINEA = 5;
export function enLineas<T>(xs: readonly T[], n = KM_POR_LINEA): T[][] {
  const fuera: T[][] = [];
  for (let i = 0; i < xs.length; i += n) fuera.push(xs.slice(i, i + n));
  return fuera;
}

/* ── El SVG (en el navegador) ────────────────────────────────────────────── */

const FUENTE = "Helvetica, Arial, sans-serif";
const r = (x: number) => Math.round(x * 10) / 10;

function t(x: number, y: number, s: string, o: { tam: number; ancho: number; peso?: number; color?: string; ancla?: "start" | "middle" | "end" }): string {
  const tam = tamanoQueCabe(s, o.ancho, o.tam);
  return `<text x="${r(x)}" y="${r(y)}" font-size="${r(tam)}" font-weight="${o.peso ?? 400}" fill="${o.color ?? COLOR_DEL_FONDO.texto}" text-anchor="${o.ancla ?? "start"}">${escaparXml(s)}</text>`;
}

/** Las filas (en unidades de «fila») que ocupa el contenido: para repartir el alto. */
export function filasDelContenido(c: ContenidoDelFondo): number {
  const bloque = (n: number) => (n > 0 ? 1.6 + n : 0);
  return (
    1.4 + (c.linea ? 0.9 : 0) +
    bloque(c.manana.length) +
    (c.ritmo ? bloque(c.ritmo.filas.length) + (c.ritmo.nota ? 0.7 : 0) : 0) +
    (c.geles ? bloque(enLineas(c.geles.marcas).length) + c.geles.leyenda.length * 0.7 : 0) +
    (c.puestos ? bloque(enLineas(c.puestos.marcas).length) : 0)
  );
}

export function fondoDePantalla(plan: PlanParaLlevar, tamano: { ancho: number; alto: number } = PANTALLAS[0], modo: ModoDelFondo = "bloqueo"): string {
  const { ancho: W, alto: H } = tamanoDelFondo(tamano.ancho, tamano.alto);
  const c = contenidoDelFondo(plan, modo);
  const zona = modo === "ficha" ? ZONA_DE_LA_FICHA : ZONA_SEGURA;
  const u = W / 100;
  const x0 = 7 * u;
  const x1 = W - 7 * u;
  const ancho = x1 - x0;
  const y0 = H * zona.arriba;
  const y1 = H * (1 - zona.abajo);
  const fila = Math.min(9 * u, (y1 - y0) / filasDelContenido(c));
  const letra = fila * 0.66;
  const piezas: string[] = [];
  let y = y0 + fila;

  piezas.push(t(x0, y, c.titulo, { tam: letra * 1.15, ancho, peso: 700 }));
  y += fila * 0.4;
  if (c.linea) {
    y += fila * 0.9;
    piezas.push(t(x0, y - fila * 0.3, c.linea, { tam: letra * 0.72, ancho, color: COLOR_DEL_FONDO.suave }));
  }
  const cabecera = (s: string) => {
    y += fila * 1.3;
    piezas.push(t(x0, y, s.toUpperCase(), { tam: letra * 0.55, ancho, color: COLOR_DEL_FONDO.laton, peso: 700 }));
    piezas.push(`<line x1="${r(x0)}" y1="${r(y + fila * 0.22)}" x2="${r(x1)}" y2="${r(y + fila * 0.22)}" stroke="${COLOR_DEL_FONDO.raya}" stroke-width="${r(u * 0.25)}"/>`);
    y += fila * 0.3;
  };

  if (c.manana.length) {
    cabecera("La mañana");
    for (const f of c.manana) {
      y += fila;
      const color = f.fuerte ? COLOR_DEL_FONDO.laton : COLOR_DEL_FONDO.texto;
      if (f.antes) piezas.push(t(x0, y - letra * 0.92, "antes de", { tam: letra * 0.36, ancho: ancho * 0.44, color: COLOR_DEL_FONDO.suave }));
      piezas.push(t(x0, y, f.hora, { tam: letra, ancho: ancho * 0.44, peso: 700, color }));
      piezas.push(t(x0 + ancho * 0.47, y, f.que, { tam: letra * 0.82, ancho: ancho * 0.53, peso: 700, color }));
      if (f.detalle) piezas.push(t(x1, y + fila * 0.36, f.detalle, { tam: letra * 0.48, ancho: ancho * 0.53, color: COLOR_DEL_FONDO.suave, ancla: "end" }));
    }
  }
  if (c.ritmo) {
    cabecera(c.ritmo.titulo);
    for (const f of c.ritmo.filas) {
      y += fila;
      piezas.push(t(x0, y, `km ${f.km}`, { tam: letra * 0.8, ancho: ancho * 0.45, color: COLOR_DEL_FONDO.suave }));
      piezas.push(t(x1, y, f.ritmo, { tam: letra * 1.1, ancho: ancho * 0.55, peso: 700, ancla: "end" }));
    }
    if (c.ritmo.nota) {
      y += fila * 0.7;
      piezas.push(t(x0, y, c.ritmo.nota, { tam: letra * 0.5, ancho, color: COLOR_DEL_FONDO.suave }));
    }
  }
  const lista = (b: { titulo: string; marcas: MarcaDeKm[] }) => {
    cabecera(b.titulo);
    const col = ancho / KM_POR_LINEA;
    for (const linea of enLineas(b.marcas)) {
      y += fila;
      linea.forEach((m, i) => {
        const x = x0 + col * i;
        const s = m.letra ? `${m.km} ${m.letra}` : m.km;
        piezas.push(t(x, y, s, { tam: letra, ancho: col - u, peso: 700 }));
      });
    }
  };
  if (c.geles) {
    lista(c.geles);
    for (const l of c.geles.leyenda) {
      y += fila * 0.7;
      piezas.push(t(x0, y, l, { tam: letra * 0.5, ancho, color: COLOR_DEL_FONDO.suave }));
    }
  }
  if (c.puestos) lista(c.puestos);

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FUENTE}">` +
    `<rect width="${W}" height="${H}" fill="${COLOR_DEL_FONDO.fondo}"/>` +
    piezas.join("") +
    `</svg>`
  );
}

/** «valencia-trinidad-alfonso-maraton-fondo-1179x2556.png» o «…-ficha-del-dia-1179x2556.png». */
export const nombreDelFondo = (plan: PlanParaLlevar, tamano: { ancho: number; alto: number }, modo: ModoDelFondo = "bloqueo"): string => {
  const { ancho, alto } = tamanoDelFondo(tamano.ancho, tamano.alto);
  return `${plan.carrera.clave}-${modo === "ficha" ? "ficha-del-dia" : "fondo"}-${ancho}x${alto}.png`;
};
