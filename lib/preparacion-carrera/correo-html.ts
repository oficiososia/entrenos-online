/**
 * EL CORREO EN HTML Y EN TEXTO, para verlo antes de entregar (y para mandarlo
 * cuando el envío se encienda, fase 4: Resend admite `html` junto a `text`).
 * NO es otro cuerpo: el texto legal sale del MISMO `Correo` de `correo.ts`
 * (TEXTOS.md §2–3: sus frases, su pie), línea a línea: el primer enlace va de
 * botón con el rótulo de TEXTOS («Abrir mi informe»…), los demás como enlace,
 * y lo que va tras «—» es el pie legal, en pequeño. Encima, si se da, la
 * PRESENTACIÓN (`PresentacionDelCorreo`): la foto de la carrera con su
 * crédito, «Tu plan para…», la fecha y los días que faltan, tres datos DE LA
 * CARRERA (días, salida, distancia), qué hay dentro (sin una cifra: H-05) y la
 * nota del entrenador. El texto plano lleva lo mismo, en el mismo orden
 * (`correoCompuesto` da los dos).
 *
 * Sin cifras del informe (CHECKLIST H-05: ni hidratos, ni ritmo, ni tiempo)
 * y sin ofertas (C-08). HTML de correo: tablas, estilos en línea, 600 px, sin
 * letra de fuera ni scripts; la única imagen es la foto (Wikimedia, con `alt`
 * y su crédito). Todo lo de fuera se escapa. Puro. Lo usan la revisión
 * (`app/(app)/competiciones/[id]/page.tsx` → `vista-del-correo.tsx`).
 */
import { correoDeEntrega, correoDeEntregaDeLaGuia, type Correo, type DatosDelCorreo, type TipoDeCorreo } from "./correo";
import { fotosDeLaCarrera } from "./fotos-de-la-guia";
import type { FotoDeLaGuia } from "./fotos-de-la-guia";
import { rutaDeLaGuiaPublica } from "./guia-publica";
import { fmtFecha } from "./informe";
import { rutaDelFormularioPublico, type FotoDeLaCarrera, type SeccionDelInforme } from "./modelo";
import { distanciaDeLaCarrera } from "./disciplina-y-distancia";
import { estaVisible, type ClaveDeSeccion } from "./motor/secciones";
import { diasEntre } from "./reglas";

/** El rótulo del botón de cada correo (TEXTOS.md §2.1–2.3); el comercial no lleva botón. */
export const BOTON_DEL_CORREO: Record<TipoDeCorreo, string | null> = {
  confirmacion: "Confirmar mi correo",
  entrega: "Abrir mi informe",
  d7: "Abrir",
  comercial: null,
  // (55) «Ya está listo»: texto plano (`correoDeAvisoListo`), con el enlace dentro.
  listo: "Abrir mi plan",
};

/** Lo que va encima del texto legal (todo de la carrera o del entrenador; nada del informe). */
export interface PresentacionDelCorreo {
  /** «Informe de carrera» / «Guía de carrera». */
  antetitulo: string;
  /** «Tu plan para …» / «Tu guía de …». */
  titular: string;
  /** La línea de la fecha y el sitio («domingo 21 de febrero de 2027 · Sevilla»). */
  cuando: string | null;
  /** Datos de la carrera (no del informe): días que faltan, salida, distancia. */
  datos: Array<{ valor: string; etiqueta: string }>;
  foto: FotoDeLaGuia | null;
  /** Qué hay dentro, en palabras (sin cifras). */
  contenido: string[];
  /** El título de la lista de dentro. */
  dentro: string;
  nota: { de: string; texto: string } | null;
  /** El rótulo del botón si no es el de su tipo («Abrir la guía»). */
  boton?: string;
}

const URL = /https?:\/\/[^\s<>"]+[^\s<>".,;:)»]/g;

const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const C = {
  fondo: "#efebe4",
  papel: "#f7f5f0",
  noche: "#121a26",
  noche2: "#1f2a3b",
  tinta: "#121a26",
  tinta2: "#3a4250",
  tinta3: "#5b6472",
  laton: "#b08a4a",
  latonClaro: "#d9ad66",
  latonTinta: "#7d5f2c",
  latonSuave: "#f6efe2",
  linea: "#e2ddd3",
  letra: "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
};

function conEnlaces(linea: string, color: string): string {
  let fuera = "";
  let desde = 0;
  for (const m of linea.matchAll(URL)) {
    fuera += escapar(linea.slice(desde, m.index));
    fuera += `<a href="${escapar(m[0])}" style="color:${color};text-decoration:underline;word-break:break-all">${escapar(m[0])}</a>`;
    desde = m.index! + m[0].length;
  }
  return fuera + escapar(linea.slice(desde));
}

/** El cuerpo legal en párrafos (separados por una línea en blanco) y el pie (lo que va tras «—»). */
function partesDe(c: Correo): { parrafos: string[][]; pie: string[] } {
  const lineas = c.texto.split("\n");
  const corte = lineas.indexOf("—");
  const cuerpo = corte >= 0 ? lineas.slice(0, corte) : lineas;
  const pie = corte >= 0 ? lineas.slice(corte + 1).filter((l) => l.trim() !== "") : [];
  const parrafos: string[][] = [];
  let actual: string[] = [];
  for (const l of cuerpo) {
    if (l.trim() === "") {
      if (actual.length) parrafos.push(actual);
      actual = [];
    } else actual.push(l);
  }
  if (actual.length) parrafos.push(actual);
  return { parrafos, pie };
}

/* ── El texto plano ──────────────────────────────────────────────────────── */

/** El texto plano con la presentación: lo mismo que el HTML, en el mismo orden. */
export function textoDelCorreo(c: Correo, p: PresentacionDelCorreo | null): string {
  if (!p) return c.texto;
  const { parrafos, pie } = partesDe(c);
  const [primero, ...resto] = parrafos;
  const bloques: string[] = [];
  bloques.push([p.titular, p.cuando, p.datos.length ? p.datos.map((d) => `${d.valor} ${d.etiqueta}`).join(" · ") : null].filter(Boolean).join("\n"));
  if (primero) bloques.push(primero.join("\n"));
  if (p.contenido.length) bloques.push([`${p.dentro}:`, ...p.contenido.map((x) => `· ${x}`)].join("\n"));
  if (p.nota) bloques.push(`${p.nota.de}:\n${p.nota.texto}`);
  for (const r of resto) bloques.push(r.join("\n"));
  const credito = p.foto ? [`Foto: ${p.foto.autor}, ${p.foto.licencia}, Wikimedia Commons (${p.foto.origen_url})`] : [];
  return [...bloques.flatMap((b, i) => (i === 0 ? [b] : ["", b])), ...(pie.length || credito.length ? ["", "—", ...pie, ...credito] : [])].join("\n");
}

/* ── El HTML ─────────────────────────────────────────────────────────────── */

function boton(url: string, rotulo: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 22px"><tr><td style="border-radius:12px;background:${C.noche}"><a href="${escapar(url)}" style="display:inline-block;padding:14px 28px;font-family:${C.letra};font-size:16px;font-weight:700;color:${C.papel};text-decoration:none;border-radius:12px">${escapar(rotulo)} &rarr;</a></td></tr></table>`;
}

/** Un párrafo del cuerpo; el primer enlace (si toca) sale de botón y el resto del párrafo, alrededor. */
function parrafoHtml(lineas: string[], rotulo: string | null, yaHayBoton: { valor: boolean }, estilo: string): string {
  const fuera: string[] = [];
  let actual: string[] = [];
  const cerrar = () => {
    if (actual.length) fuera.push(`<p style="${estilo}">${actual.join("<br>")}</p>`);
    actual = [];
  };
  for (const l of lineas) {
    const url = l.match(URL)?.[0];
    if (rotulo && url && !yaHayBoton.valor) {
      yaHayBoton.valor = true;
      // «Tu informe … está listo:» y debajo el botón: en HTML, la frase acaba en punto.
      const antes = l.slice(0, l.indexOf(url)).trim().replace(/:$/, ".");
      if (antes) actual.push(`<strong>${escapar(antes)}</strong>`);
      cerrar();
      fuera.push(boton(url, rotulo));
      const despues = l.slice(l.indexOf(url) + url.length).trim();
      if (despues) actual.push(conEnlaces(despues, C.latonTinta));
      continue;
    }
    actual.push(conEnlaces(l, C.latonTinta));
  }
  cerrar();
  return fuera.join("");
}

function cabeceraHtml(responsable: string): string {
  return `<tr><td style="background:${C.noche};padding:18px 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-family:${C.letra};font-size:15px;font-weight:700;color:${C.papel}">${escapar(responsable)}</td>
<td align="right" style="font-family:${C.letra};font-size:16px;font-weight:800;letter-spacing:-0.02em;color:${C.papel}"><span style="color:${C.latonClaro}">N</span>exo</td>
</tr></table></td></tr>`;
}

function portadaHtml(p: PresentacionDelCorreo): string {
  const foto = p.foto
    ? `<tr><td style="background:${C.noche};line-height:0"><img src="${escapar(p.foto.src)}" width="600" alt="${escapar(p.foto.titulo ?? `Foto de la carrera`)}" style="display:block;width:100%;max-width:600px;height:auto;border:0"></td></tr>`
    : "";
  const datos = p.datos.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px"><tr>${p.datos
        .map(
          (d, i) =>
            `<td width="${Math.floor(100 / p.datos.length)}%" style="${i > 0 ? "padding-left:8px;" : ""}vertical-align:top"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:${C.noche2};border:1px solid #34404f;border-radius:12px;padding:10px 11px;font-family:${C.letra}"><div style="font-size:23px;font-weight:800;line-height:1.05;color:${C.papel}">${escapar(d.valor)}</div><div style="margin-top:3px;font-size:10.5px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#aab1bd">${escapar(d.etiqueta)}</div></td></tr></table></td>`,
        )
        .join("")}</tr></table>`
    : "";
  return `${foto}<tr><td style="background:${C.noche};padding:24px 28px 26px;font-family:${C.letra}">
<span style="display:inline-block;padding:5px 11px;border-radius:999px;background:${C.laton};color:${C.noche};font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase">${escapar(p.antetitulo)}</span>
<h1 style="margin:12px 0 0;font-size:30px;line-height:1.1;font-weight:800;letter-spacing:-0.02em;color:${C.papel}">${escapar(p.titular)}</h1>
${p.cuando ? `<p style="margin:8px 0 0;font-size:15px;font-weight:600;color:${C.latonClaro}">${escapar(p.cuando)}</p>` : ""}
${datos}
</td></tr>`;
}

function dentroHtml(p: PresentacionDelCorreo): string {
  if (!p.contenido.length) return "";
  const filas = p.contenido
    .map(
      (x) =>
        `<tr><td width="28" style="vertical-align:top;padding:5px 0"><span style="display:inline-block;width:20px;height:20px;line-height:20px;border-radius:10px;background:${C.latonSuave};color:${C.latonTinta};font-size:12px;font-weight:800;text-align:center">&#10003;</span></td><td style="padding:5px 0;font-family:${C.letra};font-size:15px;line-height:1.4;color:${C.tinta}">${escapar(x)}</td></tr>`,
    )
    .join("");
  return `<p style="margin:0 0 6px;font-size:11px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:${C.latonTinta}">${escapar(p.dentro)}</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:22px">${filas}</table>`;
}

function notaHtml(p: PresentacionDelCorreo): string {
  if (!p.nota) return "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:22px"><tr><td style="background:${C.latonSuave};border-left:3px solid ${C.laton};border-radius:0 12px 12px 0;padding:12px 16px;font-family:${C.letra}"><div style="font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:${C.latonTinta}">${escapar(p.nota.de)}</div><div style="margin-top:4px;font-size:15px;line-height:1.5;color:${C.tinta2}">${escapar(p.nota.texto).replace(/\n/g, "<br>")}</div></td></tr></table>`;
}

export function htmlDelCorreo(c: Correo, marca: { responsable: string }, p: PresentacionDelCorreo | null = null): string {
  const { parrafos, pie } = partesDe(c);
  const rotulo = p?.boton ?? BOTON_DEL_CORREO[c.tipo];
  const yaHayBoton = { valor: false };
  const normal = `margin:0 0 16px;font-size:15px;line-height:1.55;color:${C.tinta2}`;
  const [primero, ...resto] = parrafos;
  const cuerpo = [
    primero ? parrafoHtml(primero, rotulo, yaHayBoton, `margin:0 0 10px;font-size:16px;line-height:1.5;color:${C.tinta}`) : "",
    p ? dentroHtml(p) + notaHtml(p) : "",
    ...resto.map((r) => parrafoHtml(r, rotulo, yaHayBoton, normal)),
  ].join("");
  const credito = p?.foto
    ? `<p style="margin:0 0 6px">Foto: <a href="${escapar(p.foto.origen_url)}" style="color:${C.tinta3};text-decoration:underline">${escapar(p.foto.autor)}</a>, ${p.foto.licencia_url ? `<a href="${escapar(p.foto.licencia_url)}" style="color:${C.tinta3};text-decoration:underline">${escapar(p.foto.licencia)}</a>` : escapar(p.foto.licencia)}, Wikimedia Commons</p>`
    : "";
  const pieHtml = pie.map((l) => `<p style="margin:0 0 6px">${conEnlaces(l, C.tinta3)}</p>`).join("") + credito;
  const previa = p ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapar(`${p.titular}${p.cuando ? ` · ${p.cuando}` : ""}`)}</div>` : "";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapar(c.asunto)}</title></head><body style="margin:0;padding:0;background:${C.fondo};font-family:${C.letra};color:${C.tinta}">${previa}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.fondo}"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${C.papel};border-radius:16px;overflow:hidden">
${cabeceraHtml(marca.responsable)}
${p ? portadaHtml(p) : ""}
<tr><td style="padding:26px 28px 8px;font-family:${C.letra}">${cuerpo}</td></tr>
${pieHtml ? `<tr><td style="padding:0 28px 24px;font-family:${C.letra};font-size:12px;line-height:1.5;color:${C.tinta3}"><div style="border-top:1px solid ${C.linea};height:16px;line-height:16px;font-size:0">&nbsp;</div>${pieHtml}</td></tr>` : ""}
</table></td></tr></table></body></html>`;
}

/** El correo entero, en sus dos formas (el texto plano y el HTML), de la misma fuente. */
export function correoCompuesto(c: Correo, marca: { responsable: string }, p: PresentacionDelCorreo | null): { texto: string; html: string } {
  return { texto: textoDelCorreo(c, p), html: htmlDelCorreo(c, marca, p) };
}

/* ── La presentación de una carrera ──────────────────────────────────────── */

/** Qué hay dentro de un informe personal, por las secciones que se ven (en palabras: ni una cifra, H-05). */
const DENTRO_DEL_INFORME: Array<[ClaveDeSeccion, string]> = [
  ["gestion", "Tu ritmo y cómo repartir la carrera"],
  ["nutricion", "Qué comer y beber durante la carrera, y antes"],
  ["dias_previos", "Las últimas semanas, día a día"],
  ["dia_d", "El día de la carrera, hora a hora"],
  ["avituallamientos", "Los avituallamientos, puesto a puesto"],
  ["tiempo", "El tiempo y la luz que esperan"],
  ["logistica", "Dorsal, consigna y cómo llegar"],
  ["material", "El material y las normas que pueden descalificarte"],
];

/** Qué hay dentro de la guía (igual para todos). */
const DENTRO_DE_LA_GUIA = ["La carrera, el recorrido y los avituallamientos", "El día de la carrera, hora a hora", "Dorsal, consigna y cómo llegar", "El material y las normas que pueden descalificarte"];

export function contenidoDelInforme(secciones: readonly SeccionDelInforme[], maximo = 5): string[] {
  return DENTRO_DEL_INFORME.filter(([k]) => secciones.some((s) => s.clave === k) && estaVisible(secciones, k))
    .map(([, t]) => t)
    .slice(0, maximo);
}

type CarreraDelCorreo = Pick<FotoDeLaCarrera, "clave" | "nombre" | "fecha" | "ciudad" | "hora_salida" | "distancia" | "recorrido" | "deporte">;

/** Los datos de la carrera para la portada del correo: días que faltan, salida y distancia (de la carrera, no del informe). */
function datosDeLaCarrera(carrera: CarreraDelCorreo, hoy: string): PresentacionDelCorreo["datos"] {
  const datos: PresentacionDelCorreo["datos"] = [];
  const faltan = carrera.fecha ? diasEntre(hoy, carrera.fecha) : null;
  if (faltan !== null && faltan >= 0) datos.push({ valor: String(faltan), etiqueta: faltan === 1 ? "día" : "días" });
  if (carrera.hora_salida) datos.push({ valor: carrera.hora_salida, etiqueta: "salida" });
  const dist = distanciaDeLaCarrera(carrera).texto;
  if (dist && dist.length <= 9) datos.push({ valor: dist.replace(" km", ""), etiqueta: "km" });
  return datos;
}

const cuandoDe = (c: CarreraDelCorreo) => (c.fecha ? [fmtFecha(c.fecha), c.ciudad].filter(Boolean).join(" · ") : c.ciudad);

export function presentacionDelInforme(o: { carrera: CarreraDelCorreo; hoy: string; secciones: readonly SeccionDelInforme[]; responsable: string | null }): PresentacionDelCorreo {
  const nota = o.secciones.find((s) => s.clave === "nota" && s.visible !== false && s.texto.trim() !== "");
  return {
    antetitulo: "Tu informe de carrera",
    titular: `Tu plan para ${o.carrera.nombre}`,
    cuando: cuandoDe(o.carrera),
    datos: datosDeLaCarrera(o.carrera, o.hoy),
    foto: fotosDeLaCarrera(o.carrera.clave).portada,
    contenido: contenidoDelInforme(o.secciones),
    dentro: "Dentro de tu informe",
    nota: nota ? { de: o.responsable ? `Nota de ${o.responsable}` : nota.titulo, texto: nota.texto.trim() } : null,
  };
}

export function presentacionDeLaGuia(o: { carrera: CarreraDelCorreo; hoy: string; secciones: readonly SeccionDelInforme[]; responsable: string | null }): PresentacionDelCorreo {
  const p = presentacionDelInforme(o);
  return { ...p, antetitulo: "Guía de carrera", titular: `Tu guía de ${o.carrera.nombre}`, contenido: DENTRO_DE_LA_GUIA, dentro: "Dentro de la guía", boton: "Abrir la guía" };
}

/* ── Los correos de entrega, para verlos en la revisión ──────────────────── */

export interface CorreoParaVer {
  de: string;
  para: string;
  asunto: string;
  html: string;
  /** El texto plano que va con el HTML (el mismo contenido). */
  texto: string;
}

interface DatosParaVer {
  base: string;
  /** La dirección del formulario público del entrenador («borja», la 49); sin ella, el pie va sin enlace a la página. */
  entrenador?: string | null;
  carrera: CarreraDelCorreo;
  responsable: string | null;
  hoy: string;
  secciones: readonly SeccionDelInforme[];
}

function datosDelCorreo(o: DatosParaVer, responsable: string): DatosDelCorreo {
  const base = o.base.replace(/\/$/, "");
  const pagina = rutaDelFormularioPublico(o.entrenador, o.carrera.clave);
  return {
    para: "{su correo}",
    carrera: o.carrera.nombre,
    responsable,
    contacto: "{CONTACTO}",
    paginaUrl: pagina ? `${base}${pagina}` : null,
    privacidadUrl: `${base}/privacidad#preparar-carrera`,
    enlacePersonalUrl: `${base}/preparar/mis-datos/{enlace}`,
  };
}

/**
 * El correo de ENTREGA (TEXTOS §2.2, `correoDeEntrega`) de una petición
 * pública tal como lo recibirá la persona, con lo que la app del entrenador no
 * sabe entre llaves (su dirección, el enlace personal de la petición, el
 * contacto y el remitente, que se eligen en la fase 4: DU-03). Los enlaces van
 * a la app del atleta (`base`), donde vive la página pública. No envía nada.
 */
export function correoDeEntregaParaVer(o: DatosParaVer & { fechaD7: string | null }): CorreoParaVer {
  const responsable = o.responsable?.trim() || "{RESPONSABLE}";
  const d = datosDelCorreo(o, responsable);
  const c = correoDeEntrega(d, `${o.base.replace(/\/$/, "")}/preparar/informe/{enlace}`, o.fechaD7, o.fechaD7 ? d.enlacePersonalUrl : null);
  const { texto, html } = correoCompuesto(c, { responsable }, presentacionDelInforme({ ...o, responsable: o.responsable?.trim() || null }));
  return { de: `${responsable} <{dirección del dominio, DU-03}>`, para: c.para, asunto: c.asunto, html, texto };
}

/**
 * El correo de entrega de la GUÍA (`correoDeEntregaDeLaGuia`) a quien la pide por correo: misma plantilla, otro texto.
 * El enlace es el PÚBLICO de la guía (la 56, `rutaDeLaGuiaPublica`): `/preparar/guia/<dirección>/<carrera>`;
 * sin dirección del entrenador, la dirección entre llaves (como lo demás que la app no sabe).
 */
export function correoDeLaGuiaParaVer(o: DatosParaVer): CorreoParaVer {
  const responsable = o.responsable?.trim() || "{RESPONSABLE}";
  const d = datosDelCorreo(o, responsable);
  const ruta = rutaDeLaGuiaPublica(o.entrenador, o.carrera.clave) ?? `/preparar/guia/{dirección}/${o.carrera.clave}`;
  const c = correoDeEntregaDeLaGuia(d, `${o.base.replace(/\/$/, "")}${ruta}`);
  const { texto, html } = correoCompuesto(c, { responsable }, presentacionDeLaGuia({ ...o, responsable: o.responsable?.trim() || null }));
  return { de: `${responsable} <{dirección del dominio, DU-03}>`, para: c.para, asunto: c.asunto, html, texto };
}
