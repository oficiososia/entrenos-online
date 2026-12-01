import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import MUESTRAS from "@/lib/preparacion-carrera/carreras-de-muestra.json";
import { guiaDeLaCarrera, type EntrenadorDeLaGuia } from "@/lib/preparacion-carrera/guia-carrera";
import { PASALA_A_TU_GRUPO } from "@/lib/preparacion-carrera/guia-textos";
import { entradaDelCatalogoDeFila } from "@/lib/preparacion-carrera/modelo";
import { prepararPorReglas } from "@/lib/preparacion-carrera/motor/preparar";

import { CodigoQrDelEnlace } from "./codigo-qr";
import { GuiaCarrera } from "./guia-carrera";
import { InformeCarrera } from "./informe-carrera";

/*
 * La marca Nexo y la voz del entrenador (C5) y el QR + «Pásala a tu grupo» (F1)
 * en la guía y en el A4 personal (PROPUESTA-MEJORAS-2026-11-30).
 */
const carrera = entradaDelCatalogoDeFila({ id: "k", ...(MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")! });
const ENLACE = "https://nexo.example.es/preparar/borja-langarica/maraton-sevilla";

function guia(entrenador: EntrenadorDeLaGuia, formato: "movil" | "a4" = "movil"): string {
  const s = prepararPorReglas({ carrera, alcance: "generico", respuestas: {}, adulto: null, prevision: null, entorno: [], hoy: "2026-11-28" });
  const g = guiaDeLaCarrera(s, { hoy: "2026-11-28", ruta: null, abiertoEn: () => ({ estado: "desconocido", franjas: [], salvoFestivo: false }), entrenador });
  return renderToStaticMarkup(<GuiaCarrera guia={g} formato={formato} mapas={{ alrededores: null }} marcaDePrueba={null} atribucionDelTiempo={null} />);
}

/** El trozo de una hoja (de su `data-hoja` a la siguiente). */
function hoja(html: string, clave: string): string {
  const i = html.indexOf(`data-hoja="${clave}"`);
  const j = html.indexOf("data-hoja=", i + 1);
  return html.slice(i, j < 0 ? undefined : j);
}

describe("CodigoQrDelEnlace", () => {
  it("un SVG local (sin servicio externo), con su margen blanco y tocable", () => {
    const h = renderToStaticMarkup(<CodigoQrDelEnlace enlace={ENLACE} titulo="Tu plan" />);
    expect(h).toContain(`href="${ENLACE}"`);
    expect(h).toMatch(/<svg viewBox="-4 -4 \d+ \d+"/);
    expect(h).toMatch(/<path d="M\d+ \d+h\d+v1h-\d+z/);
    expect(h).not.toMatch(/<img|api\.qrserver|chart\.googleapis/);
  });
});

describe("la guía con el formulario encendido: QR y «Pásala a tu grupo» (F1)", () => {
  const con = guia({ nombre: "Borja Langarica", whatsapp: "+34600000000", correo: "borja@example.es", enlace_formulario: ENLACE });

  it("el QR del formulario en la portada y en el cierre", () => {
    expect(hoja(con, "portada")).toContain(`data-qr="${ENLACE}"`);
    expect(hoja(con, "portada")).toContain(PASALA_A_TU_GRUPO.qr_portada);
    expect(hoja(con, "cierre")).toContain(`data-qr="${ENLACE}"`);
  });

  it("el cierre en primera persona y el mensaje de WhatsApp ya escrito, sin número", () => {
    const c = hoja(con, "cierre");
    expect(c).toContain(PASALA_A_TU_GRUPO.titulo);
    expect(c).toContain('href="https://wa.me/?text=');
    expect(c).toContain(encodeURIComponent(ENLACE));
    expect(c).toContain("o escríbeme");
    expect(c).not.toContain("Contacta con tu entrenador");
    expect(c).toContain("Borja Langarica");
  });

  it("sin formulario: ni QR ni mensaje para el grupo (no se inventa un enlace); el botón, en su voz", () => {
    const sin = guia({ nombre: "Borja Langarica", whatsapp: "+34600000000", correo: null });
    expect(sin).not.toContain("data-qr=");
    expect(sin).not.toContain("https://wa.me/?text=");
    expect(hoja(sin, "cierre")).toContain(PASALA_A_TU_GRUPO.titulo);
    expect(hoja(sin, "cierre")).toContain("Escríbeme por WhatsApp");
  });
});

describe("el A4 personal: firma él, en primera persona, con el logo para fondo Noche (C5)", () => {
  const e = prepararPorReglas({ carrera, alcance: "personal", respuestas: { objetivo: "terminar", tiempo_objetivo_min: 240 }, adulto: true, prevision: null, entorno: [], hoy: "2026-11-28" });
  const pintar = (entrenador: string | null, fecha: string | null) =>
    renderToStaticMarkup(
      <InformeCarrera
        datos={{ carrera: e.entradas.carrera!, cifras: e.cifras, secciones: e.secciones, respuestas: e.entradas.respuestas, version: 1, fecha, hoy: "2026-11-28", para: "Laura", entrenador }}
        marcaDePrueba={null}
      />,
    );

  it("aprobado: «Lo he revisado y aprobado yo» con la fecha, y su nombre de los datos", () => {
    const h = pintar("Borja Langarica", "2026-11-28");
    const firma = h.slice(h.indexOf('class="firma"'), h.indexOf('class="fuentes"'));
    expect(firma).toContain("Lo he revisado y aprobado yo el 28 de noviembre");
    expect(firma).toContain("escríbeme antes de la carrera");
    expect(firma).toContain("<strong>Borja Langarica</strong>");
    // El tono «oscuro» (verticales Papel), no el «claro» (Noche sobre Noche: la N se perdía).
    expect(firma).toContain("#F7F5F0");
  });

  it("sin aprobar no dice que lo aprobó; sin nombre, no habla en primera persona", () => {
    expect(pintar("Borja Langarica", null)).not.toContain("Lo he revisado y aprobado");
    expect(pintar(null, "2026-11-28")).not.toContain("escríbeme antes de la carrera");
  });
});
