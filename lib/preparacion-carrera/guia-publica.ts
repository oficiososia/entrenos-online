/**
 * EL ENLACE PÚBLICO DE LA GUÍA DE CARRERA (la 56): dónde vive la guía genérica
 * publicada y cómo se llega a ella. Una por entrenador y carrera, en rutas
 * ESTABLES sin número de versión (si el entrenador aprueba otra versión y se
 * vuelve a publicar, el enlace es el mismo):
 *   · en Storage, bucket público `guias`: `<entrenador>/<carrera>/guia.html`,
 *     `movil.pdf` y `a4.pdf`;
 *   · en Nexo, la página: `/preparar/guia/<entrenador>/<carrera>` (la ruta de
 *     Nexo lee `guia.html` del bucket y lo sirve con su CSP: Supabase sirve el
 *     HTML de Storage como texto).
 * `<entrenador>` es la dirección de su formulario público (`formularios_publicos.slug`,
 * la 49) y `<carrera>` la clave del catálogo: las mismas que
 * `/preparar/<entrenador>/<carrera>` (`rutaDelFormularioPublico`).
 *
 * Y `conLasDescargas` y `conElGancho`: lo que se le añade al HTML de la guía
 * AL PUBLICARLO (la barra «Descargar PDF» con los dos PDF, el `noindex`, la hoja
 * encogida en los teléfonos estrechos y, con el formulario encendido, el gancho
 * «Hacer mi plan»), sin tocar el pintor (`guia-html.ts`): la vista previa y el
 * PDF no lo llevan.
 *
 * Y `subirLaGuia` / `quitarLaGuia`: las tres subidas (upsert, caché corta)
 * y el borrado, con el cliente que se les pase (en el script, el de la clave
 * de servicio: la 56 no deja escribir a nadie más).
 *
 * Y `enlaceDeLaGuiaSiEstaPublicada`: el enlace para «Copiar enlace público»
 * (`/competiciones/[id]/imprimir`), solo si la guía está de verdad en el bucket.
 *
 * Lo llama `scripts/guia-carrera/publicar.ts` (`--publicar`, `--despublicar`).
 * Espejo de la forma de las rutas en Nexo: `lib/preparacion-carrera/guia-publica.ts`
 * de entrenos-atleta. El cliente de Storage y el `fetch` del HEAD entran como dato (probado sin red).
 */
import { enlaceDelFormulario } from "./guia-textos";
import { FORMA_DE_LA_CLAVE, FORMA_DEL_ENTRENADOR } from "./modelo";

/** El bucket público de las guías (la 56). */
export const BUCKET_DE_GUIAS = "guias";

/** Los tres objetos de una guía publicada, siempre con el mismo nombre. */
export const FICHEROS_DE_LA_GUIA = { html: "guia.html", movil: "movil.pdf", a4: "a4.pdf" } as const;

export type FicheroDeLaGuia = keyof typeof FICHEROS_DE_LA_GUIA;

/** El tipo con el que se sube cada objeto (los únicos que admite el bucket). */
export const TIPO_DEL_FICHERO: Record<FicheroDeLaGuia, string> = { html: "text/html", movil: "application/pdf", a4: "application/pdf" };

/** Segundos de caché de los objetos publicados: corta, para que una versión nueva se vea enseguida. */
export const CACHE_DE_LA_GUIA_S = 60;

/** La carpeta de la guía en el bucket (`borja/media-sevilla`), o null si la dirección o la clave no tienen forma. */
export function carpetaDeLaGuia(entrenador: string | null | undefined, clave: string | null | undefined): string | null {
  if (!entrenador || !clave || !FORMA_DEL_ENTRENADOR.test(entrenador) || !FORMA_DE_LA_CLAVE.test(clave)) return null;
  return `${entrenador}/${clave}`;
}

/** La ruta de la página en Nexo (`/preparar/guia/borja/media-sevilla`), o null. */
export function rutaDeLaGuiaPublica(entrenador: string | null | undefined, clave: string | null | undefined): string | null {
  const carpeta = carpetaDeLaGuia(entrenador, clave);
  return carpeta ? `/preparar/guia/${carpeta}` : null;
}

/** El enlace entero (`https://<nexo>/preparar/guia/borja/media-sevilla`), solo con una base `https://` de verdad; si no, null. */
export function enlaceDeLaGuiaPublica(base: string | null | undefined, entrenador: string | null | undefined, clave: string | null | undefined): string | null {
  const ruta = rutaDeLaGuiaPublica(entrenador, clave);
  if (!ruta || !base?.trim()) return null;
  return enlaceDelFormulario(`${base.trim().replace(/\/+$/, "")}${ruta}`);
}

/**
 * La URL pública de un objeto del bucket (`<supabase>/storage/v1/object/public/guias/<carpeta>/<fichero>`).
 * Con `descargarComo`, Supabase lo sirve como adjunto con ese nombre (`?download=`).
 */
export function urlPublicaDeLaGuia(supabaseUrl: string, carpeta: string, fichero: FicheroDeLaGuia, descargarComo?: string): string {
  const base = `${supabaseUrl.trim().replace(/\/+$/, "")}/storage/v1/object/public/${BUCKET_DE_GUIAS}/${carpeta}/${FICHEROS_DE_LA_GUIA[fichero]}`;
  return descargarComo ? `${base}?download=${encodeURIComponent(descargarComo)}` : base;
}

const escaparAtributo = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * La hoja del formato móvil mide 454 px (`PAGINA_DE_LA_GUIA.movil`). En un teléfono más
 * estrecho se ENCOGE con `zoom` (por tramos de ancho, el más estrecho de cada tramo
 * manda: nunca se desplaza de lado). Así el `viewport` sigue siendo el del aparato y el
 * iPad y el escritorio ven la guía a su tamaño de verdad (y el gancho, flotante).
 */
const ZOOM_DEL_MOVIL: ReadonlyArray<[number, number]> = [
  [485, 0.89],
  [429, 0.85],
  [411, 0.8],
  [389, 0.77],
  [374, 0.74],
  [359, 0.65],
];

const ESTILO_DE_LAS_DESCARGAS = `.descargas{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px 10px;padding:16px 16px 0;font-family:"Nexo",system-ui,sans-serif;font-size:14px;font-weight:700;line-height:1.3;color:var(--tinta,#121a26)}
.descargas p{flex-basis:100%;text-align:center}
.descargas a{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:999px;background:var(--noche,#121a26);color:var(--papel,#f7f5f0);text-decoration:none}
.descargas a:focus-visible{outline:2px solid var(--laton,#b08a4a);outline-offset:2px}
@media screen and (min-width:1024px){.descargas{grid-column:1/-1}}
${ZOOM_DEL_MOVIL.map(([ancho, zoom]) => `@media screen and (max-width:${ancho}px){.guia .hoja{zoom:${zoom}}}`).join("\n")}
@media print{.descargas{display:none}}`;

/**
 * El HTML de la guía tal como se publica: con la barra «Descargar PDF» (los dos
 * PDF, como adjuntos con un nombre legible) al principio, el `noindex` y la hoja
 * encogida en los teléfonos estrechos. Lanza si el HTML no es el del pintor (sin
 * `<body>` o sin `</head>`): mejor no publicar que publicar sin descargas.
 */
export function conLasDescargas(html: string, pdf: { movil: string; a4: string }): string {
  if (!html.includes("</head>") || html.split("<body>").length !== 2) throw new Error("conLasDescargas: el HTML no tiene la forma del de la guía (</head> y un <body>)");
  const barra =
    `<nav class="descargas" aria-label="Descargar la guía en PDF">` +
    `<p>Descargar PDF</p>` +
    `<a href="${escaparAtributo(pdf.movil)}">Para el móvil</a>` +
    `<a href="${escaparAtributo(pdf.a4)}">A4, para imprimir</a>` +
    `</nav>`;
  const cabeza = `<meta name="robots" content="noindex"><style>${ESTILO_DE_LAS_DESCARGAS}</style></head>`;
  return html.replace("</head>", cabeza).replace("<body>", `<body>${barra}`);
}

/* ── El gancho hacia el formulario (solo en la guía publicada) ─────────────── */

/** Segundos hasta que aparece el gancho. */
export const RETRASO_DEL_GANCHO_S = 30;

/** Lo que dice el gancho; el nombre del entrenador firma («con Borja»). */
export const TEXTOS_DEL_GANCHO = {
  ante: "Tu plan personal",
  titulo: "La guía es para todos. Tu plan, solo para ti.",
  boton: "Hacer mi plan",
  cerrar: "Cerrar la invitación",
  aria: "Tu plan personal para la carrera",
} as const;

const escaparTexto = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * El CSS del gancho. SIN JavaScript (la CSP de Nexo lleva `script-src 'none'`):
 *   · aparece con `animation-delay` (oculto hasta entonces con `visibility`, así
 *     tampoco se enfoca ni lo lee un lector de pantalla antes de tiempo);
 *   · se cierra con una casilla dentro de su botón (`:has(:checked)`), que no
 *     mueve el scroll (un `:target` sí lo movería);
 *   · con `prefers-reduced-motion`, aparece de golpe, sin moverse.
 * En el teléfono, tarjeta abajo a todo lo ancho; desde 768 px (iPad y
 * escritorio), flotante abajo a la derecha. Nunca a pantalla completa.
 */
function estiloDelGancho(retrasoS: number): string {
  return `.mi-plan{position:fixed;z-index:50;left:12px;right:12px;bottom:max(12px,env(safe-area-inset-bottom));box-sizing:border-box;display:grid;gap:8px;margin:0;padding:16px 16px 14px;border-radius:20px;border:1px solid rgb(217 173 102/.34);background:radial-gradient(130% 100% at 100% 0%,rgb(217 173 102/.24),rgb(217 173 102/0) 55%),linear-gradient(160deg,#1c2a3f 0%,#121a26 72%);color:#f7f5f0;font-family:"Nexo",system-ui,sans-serif;text-align:left;box-shadow:0 28px 56px -18px rgb(18 26 38/.7),0 2px 8px rgb(18 26 38/.35);opacity:0;visibility:hidden;transform:translateY(18px);animation:mi-plan-entra .7s cubic-bezier(.16,1,.3,1) ${retrasoS}s forwards}
@keyframes mi-plan-entra{to{opacity:1;visibility:visible;transform:none}}
@keyframes mi-plan-aparece{to{opacity:1;visibility:visible}}
.mi-plan:has(.mi-plan-cerrar input:checked){display:none}
.mi-plan p{margin:0}
.mi-plan-ante{display:flex;align-items:center;gap:8px;padding-right:44px;font-size:11px;font-weight:800;line-height:1.2;letter-spacing:.14em;text-transform:uppercase;color:#d9ad66}
.mi-plan-ante::before{content:"";width:18px;height:2px;border-radius:2px;background:linear-gradient(100deg,#b08a4a,#d9ad66)}
.mi-plan-titulo{padding-right:36px;font-size:21px;font-weight:900;line-height:1.04;letter-spacing:-.03em;text-wrap:balance}
.mi-plan-texto{font-size:14px;font-weight:500;line-height:1.45;color:rgb(247 245 240/.88);text-wrap:pretty}
.mi-plan-texto em{font-style:normal;font-weight:800;color:#d9ad66}
.mi-plan-pie{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;margin-top:6px}
.mi-plan-boton{display:inline-flex;align-items:center;gap:10px;min-height:48px;padding:0 22px;border-radius:999px;background:linear-gradient(100deg,#b08a4a,#d9ad66);color:#121a26;font-size:16px;font-weight:900;letter-spacing:-.01em;text-decoration:none;box-shadow:0 10px 24px -10px rgb(217 173 102/.8),inset 0 1px 0 rgb(255 255 255/.35)}
.mi-plan-boton svg{width:16px;height:16px;transition:transform .2s}
.mi-plan-boton:hover svg{transform:translateX(3px)}
.mi-plan-boton:focus-visible{outline:2px solid #f7f5f0;outline-offset:3px}
.mi-plan-firma{font-size:13px;font-weight:600;color:rgb(247 245 240/.74)}
.mi-plan-cerrar{position:absolute;top:6px;right:6px;display:grid;place-items:center;width:44px;height:44px;border-radius:999px;color:rgb(247 245 240/.82);cursor:pointer}
.mi-plan-cerrar:hover{background:rgb(247 245 240/.08);color:#f7f5f0}
.mi-plan-cerrar input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
.mi-plan-cerrar:has(input:focus-visible){outline:2px solid #d9ad66;outline-offset:-2px}
.mi-plan-cerrar svg{width:18px;height:18px;pointer-events:none}
@media screen and (min-width:768px){.mi-plan{left:auto;right:24px;bottom:24px;width:368px;gap:10px;padding:22px 22px 20px}.mi-plan-titulo{font-size:25px}.mi-plan-texto{font-size:14.5px}}
@media (prefers-reduced-motion:reduce){.mi-plan{transform:none;animation-name:mi-plan-aparece;animation-duration:1ms}.mi-plan-boton svg{transition:none}}
@media print{.mi-plan{display:none}}`;
}

const FLECHA = `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8h9M8.5 4l4 4-4 4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ASPA = `<svg viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M4 4l10 10M14 4L4 14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

/**
 * EL GANCHO hacia el formulario (solo en `guia.html`; el PDF ya lleva su QR):
 * una tarjeta que aparece a los `retrasoS` segundos (30) y ofrece el plan
 * personal, gratis y sin cuenta, con «Hacer mi plan» → el formulario público
 * del entrenador y su firma. Sin urgencia falsa ni contadores (Ley 3/1991,
 * arts. 5 y 7; Directiva 2005/29, anexo I, punto 7). Va al FINAL del `<body>`:
 * el lector de pantalla lo lee después de la guía. `retrasoS` distinto de 30,
 * solo para las capturas.
 */
export function conElGancho(html: string, g: { formulario: string; entrenador: string | null; retrasoS?: number }): string {
  if (!html.includes("</head>") || html.split("</body>").length !== 2) throw new Error("conElGancho: el HTML no tiene la forma del de la guía (</head> y un </body>)");
  const retraso = g.retrasoS ?? RETRASO_DEL_GANCHO_S;
  if (!Number.isFinite(retraso) || retraso < 0) throw new Error("conElGancho: retraso inválido");
  const t = TEXTOS_DEL_GANCHO;
  const firma = g.entrenador?.trim() ? `<p class="mi-plan-firma">con ${escaparTexto(g.entrenador.trim())}</p>` : "";
  const tarjeta =
    `<aside class="mi-plan" aria-label="${t.aria}">` +
    `<p class="mi-plan-ante">${t.ante}</p>` +
    `<p class="mi-plan-titulo">${t.titulo}</p>` +
    `<p class="mi-plan-texto">Tu plan para el día de la carrera, con <em>tu</em> ritmo, <em>tus</em> geles y el camino desde <em>tu</em> hotel. Gratis y sin cuenta.</p>` +
    `<div class="mi-plan-pie"><a class="mi-plan-boton" href="${escaparAtributo(g.formulario)}">${t.boton}${FLECHA}</a>${firma}</div>` +
    `<label class="mi-plan-cerrar"><input type="checkbox" aria-label="${t.cerrar}">${ASPA}</label>` +
    `</aside>`;
  return html.replace("</head>", `<style>${estiloDelGancho(retraso)}</style></head>`).replace("</body>", `${tarjeta}</body>`);
}

/**
 * El HTML que se sube como `guia.html`: la vista web del pintor con las descargas y,
 * SOLO si el formulario del entrenador está encendido (`formulario` no nulo:
 * `enlaceDelFormularioPublico`), el gancho «Hacer mi plan».
 */
export function htmlDeLaGuiaPublicada(htmlWeb: string, o: { pdf: { movil: string; a4: string }; formulario: string | null; entrenador: string | null; retrasoS?: number }): string {
  const conDescargas = conLasDescargas(htmlWeb, o.pdf);
  return o.formulario ? conElGancho(conDescargas, { formulario: o.formulario, entrenador: o.entrenador, retrasoS: o.retrasoS }) : conDescargas;
}

/** El nombre con el que se descarga cada PDF (`guia-media-sevilla-movil.pdf`). */
export function nombreDelPdf(clave: string, formato: "movil" | "a4"): string {
  return `guia-${clave}-${formato}.pdf`;
}

/* ── Subir y quitar (el cliente entra como dato) ───────────────────────────── */

/** Lo que se usa del cliente de Supabase Storage (el de `@supabase/supabase-js` lo cumple). */
export interface ClienteDeStorage {
  storage: {
    from(bucket: string): {
      upload(ruta: string, cuerpo: Uint8Array, o: { upsert: boolean; cacheControl: string; contentType: string }): PromiseLike<{ error: { message: string } | null }>;
      remove(rutas: string[]): PromiseLike<{ data: Array<{ name: string }> | null; error: { message: string } | null }>;
    };
  };
}

/** Los tres objetos de la guía: el HTML ya con las descargas (`conLasDescargas`) y los dos PDF. */
export interface ObjetosDeLaGuia {
  html: string;
  movil: Uint8Array;
  a4: Uint8Array;
}

/** Las rutas de los tres objetos dentro del bucket, en el orden en que se suben (los PDF antes que la página que los enlaza). */
export function rutasDeLaGuia(carpeta: string): Record<FicheroDeLaGuia, string> {
  return { movil: `${carpeta}/${FICHEROS_DE_LA_GUIA.movil}`, a4: `${carpeta}/${FICHEROS_DE_LA_GUIA.a4}`, html: `${carpeta}/${FICHEROS_DE_LA_GUIA.html}` };
}

/**
 * Sube (o sustituye) los tres objetos: `upsert`, caché de `CACHE_DE_LA_GUIA_S` y su
 * tipo. Primero los PDF y la página al final: la página nunca enlaza un PDF que
 * aún no está. Lanza en el primer fallo (lo que ya subió, se queda: volver a
 * publicar lo sustituye).
 */
export async function subirLaGuia(sb: ClienteDeStorage, carpeta: string, o: ObjetosDeLaGuia): Promise<string[]> {
  const rutas = rutasDeLaGuia(carpeta);
  const cuerpos: Record<FicheroDeLaGuia, Uint8Array> = { movil: o.movil, a4: o.a4, html: new TextEncoder().encode(o.html) };
  const subidas: string[] = [];
  for (const k of ["movil", "a4", "html"] as const) {
    const { error } = await sb.storage.from(BUCKET_DE_GUIAS).upload(rutas[k], cuerpos[k], { upsert: true, cacheControl: String(CACHE_DE_LA_GUIA_S), contentType: TIPO_DEL_FICHERO[k] });
    if (error) throw new Error(`no se pudo subir ${BUCKET_DE_GUIAS}/${rutas[k]}: ${error.message}`);
    subidas.push(rutas[k]);
  }
  return subidas;
}

/** Quita los tres objetos (la página primero, para que nadie la vea sin sus PDF). Devuelve los que había. */
export async function quitarLaGuia(sb: ClienteDeStorage, carpeta: string): Promise<string[]> {
  const rutas = rutasDeLaGuia(carpeta);
  const { data, error } = await sb.storage.from(BUCKET_DE_GUIAS).remove([rutas.html, rutas.movil, rutas.a4]);
  if (error) throw new Error(`no se pudo quitar ${BUCKET_DE_GUIAS}/${carpeta}: ${error.message}`);
  return (data ?? []).map((d) => d.name);
}

/* ── ¿Está publicada? (para el botón «Copiar enlace público») ──────────────── */

/**
 * El enlace público de la guía SOLO si está publicada (un HEAD a su `guia.html`
 * en el bucket: 200 = está). null sin dirección, sin base de Nexo https, sin la
 * URL de Supabase, si no está o si no se pudo preguntar: el botón nunca copia
 * un enlace que da 404. `pedir` entra para probarlo sin red.
 */
export async function enlaceDeLaGuiaSiEstaPublicada(
  o: { nexo: string | null | undefined; supabase: string | null | undefined; entrenador: string | null | undefined; clave: string | null | undefined },
  pedir: typeof fetch = fetch,
): Promise<string | null> {
  const enlace = enlaceDeLaGuiaPublica(o.nexo, o.entrenador, o.clave);
  const carpeta = carpetaDeLaGuia(o.entrenador, o.clave);
  if (!enlace || !carpeta || !o.supabase?.trim()) return null;
  try {
    const r = await pedir(urlPublicaDeLaGuia(o.supabase, carpeta, "html"), { method: "HEAD", cache: "no-store" });
    return r.ok ? enlace : null;
  } catch {
    return null;
  }
}
