/**
 * EL CORREO EN HTML, para verlo antes de entregar (y para mandarlo cuando el
 * envío se encienda, fase 4: Resend admite `html` junto a `text`). NO es otro
 * cuerpo: sale del MISMO `Correo` de `correo.ts` (TEXTOS.md §2–3: sus textos,
 * su pie, sin cifras, H-05), línea a línea: el primer enlace del cuerpo va de
 * botón con el rótulo de TEXTOS («Abrir mi informe»…), los demás como enlace,
 * y lo que va tras «—» es el pie legal, en pequeño. Arriba, la marca: el
 * nombre del entrenador y Nexo.
 *
 * HTML de correo sencillo: tablas y estilos en línea, sin imágenes remotas ni
 * scripts ni dependencias. Todo lo de fuera se escapa. Puro. Lo usa la vista
 * previa de la revisión (`components/competiciones/revision.tsx`).
 */
import { correoDeEntrega, type Correo, type TipoDeCorreo } from "./correo";

/** El rótulo del botón de cada correo (TEXTOS.md §2.1–2.3); el comercial no lleva botón. */
export const BOTON_DEL_CORREO: Record<TipoDeCorreo, string | null> = {
  confirmacion: "Confirmar mi correo",
  entrega: "Abrir mi informe",
  d7: "Abrir",
  comercial: null,
};

const URL = /https?:\/\/[^\s<>"]+[^\s<>".,;:)»]/g;

const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function conEnlaces(linea: string, color: string): string {
  let fuera = "";
  let desde = 0;
  for (const m of linea.matchAll(URL)) {
    fuera += escapar(linea.slice(desde, m.index));
    fuera += `<a href="${escapar(m[0])}" style="color:${color};text-decoration:underline">${escapar(m[0])}</a>`;
    desde = m.index! + m[0].length;
  }
  return fuera + escapar(linea.slice(desde));
}

export function htmlDelCorreo(c: Correo, marca: { responsable: string }): string {
  const lineas = c.texto.split("\n");
  const corte = lineas.indexOf("—");
  const cuerpo = corte >= 0 ? lineas.slice(0, corte) : lineas;
  const pie = corte >= 0 ? lineas.slice(corte + 1).filter((l) => l.trim() !== "") : [];
  const rotulo = BOTON_DEL_CORREO[c.tipo];
  let boton: string | null = null;

  const parrafos: string[] = [];
  let actual: string[] = [];
  const cerrar = () => {
    if (actual.length > 0) parrafos.push(`<p style="margin:0 0 14px">${actual.join("<br>")}</p>`);
    actual = [];
  };
  for (const l of cuerpo) {
    if (l.trim() === "") {
      cerrar();
      continue;
    }
    const url = l.match(URL)?.[0];
    if (rotulo && url && !boton) {
      // La línea del enlace principal: su texto y, debajo, el botón (el enlace sigue en la línea, como en el texto).
      boton = url;
      const antes = l.slice(0, l.indexOf(url)).trim();
      if (antes) actual.push(escapar(antes));
      cerrar();
      parrafos.push(
        `<p style="margin:4px 0 18px"><a href="${escapar(url)}" style="display:inline-block;background:#121a26;color:#f7f5f0;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px">${escapar(rotulo)}</a></p>`,
      );
      const despues = l.slice(l.indexOf(url) + url.length).trim();
      if (despues) actual.push(conEnlaces(despues, "#7d5f2c"));
      continue;
    }
    actual.push(conEnlaces(l, "#7d5f2c"));
  }
  cerrar();

  const pieHtml = pie.map((l) => `<p style="margin:0 0 6px">${conEnlaces(l, "#5b6472")}</p>`).join("");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapar(c.asunto)}</title></head><body style="margin:0;background:#efebe4;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#121a26">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efebe4"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#f7f5f0;border-radius:14px;overflow:hidden">
<tr><td style="background:#121a26;color:#f7f5f0;padding:16px 24px;font-size:15px;font-weight:700">${escapar(marca.responsable)} <span style="color:#d9ad66;font-weight:600">· Nexo</span></td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.55">${parrafos.join("")}</td></tr>
${pieHtml ? `<tr><td style="padding:0 24px 22px;font-size:12px;line-height:1.5;color:#5b6472;border-top:1px solid #e2ddd3"><div style="height:14px"></div>${pieHtml}</td></tr>` : ""}
</table></td></tr></table></body></html>`;
}

/* ── El correo de entrega de una petición, para verlo en la revisión ─────── */

export interface CorreoParaVer {
  de: string;
  para: string;
  asunto: string;
  html: string;
}

/**
 * El correo de ENTREGA (TEXTOS §2.2, `correoDeEntrega`) de una petición
 * pública tal como lo recibirá la persona, con lo que la app del entrenador no
 * sabe entre llaves (su dirección, el enlace personal de la petición, el
 * contacto y el remitente, que se eligen en la fase 4: DU-03). Los enlaces van
 * a la app del atleta (`base`), donde vive la página pública. No envía nada.
 */
export function correoDeEntregaParaVer(o: { base: string; carrera: { nombre: string; clave: string }; responsable: string | null; fechaD7: string | null }): CorreoParaVer {
  const base = o.base.replace(/\/$/, "");
  const responsable = o.responsable?.trim() || "{RESPONSABLE}";
  const personal = `${base}/preparar/mis-datos/{enlace}`;
  const c = correoDeEntrega(
    {
      para: "{su correo}",
      carrera: o.carrera.nombre,
      responsable,
      contacto: "{CONTACTO}",
      paginaUrl: `${base}/preparar/${o.carrera.clave}`,
      privacidadUrl: `${base}/privacidad#preparar-carrera`,
      enlacePersonalUrl: personal,
    },
    `${base}/preparar/informe/{enlace}`,
    o.fechaD7,
    o.fechaD7 ? personal : null,
  );
  return { de: `${responsable} <{dirección del dominio, DU-03}>`, para: c.para, asunto: c.asunto, html: htmlDelCorreo(c, { responsable }) };
}
