import { describe, expect, it, vi } from "vitest";

import MUESTRAS from "./carreras-de-muestra.json";
import ENTORNO from "./entorno-de-muestra.json";
import { lugarDeFila, type LugarDelEntorno } from "./entorno-del-informe";
import { guiaParaLaApp } from "./guia-de-la-version";
import { documentoDePapel, htmlDeLaGuia } from "./guia-html";
import { recursosDeLaGuia } from "./guia-recursos";
import { entradaDelCatalogoDeFila } from "./modelo";
import { prepararPorReglas } from "./motor/preparar";
import {
  carpetaDeLaGuia,
  conElGancho,
  conLasDescargas,
  enlaceDeLaGuiaSiEstaPublicada,
  htmlDeLaGuiaPublicada,
  enlaceDeLaGuiaPublica,
  nombreDelPdf,
  quitarLaGuia,
  rutaDeLaGuiaPublica,
  subirLaGuia,
  urlPublicaDeLaGuia,
  type ClienteDeStorage,
} from "./guia-publica";

/*
 * EL ENLACE PÚBLICO DE LA GUÍA (la 56): rutas estables sin versión, nada que
 * no tenga la forma de una dirección y una clave, y el HTML que se publica con
 * sus dos PDF enlazados (sin tocar el pintor).
 */

const SUPABASE = "https://x.supabase.co/";

describe("dónde vive la guía publicada", () => {
  it("la carpeta, la ruta de Nexo y el enlace: los mismos tramos que el formulario, sin versión", () => {
    expect(carpetaDeLaGuia("borja", "media-sevilla")).toBe("borja/media-sevilla");
    expect(rutaDeLaGuiaPublica("borja", "media-sevilla")).toBe("/preparar/guia/borja/media-sevilla");
    expect(enlaceDeLaGuiaPublica("https://nexo.test/", "borja", "media-sevilla")).toBe("https://nexo.test/preparar/guia/borja/media-sevilla");
  });

  it("sin forma, ninguna: ni rutas con barras, puntos o mayúsculas, ni una base que no sea https", () => {
    for (const [e, c] of [
      ["Borja", "media-sevilla"],
      ["borja", "../a4"],
      ["borja/x", "media-sevilla"],
      ["borja", "media.sevilla"],
      ["", "media-sevilla"],
      ["borja", null],
      [null, "media-sevilla"],
    ] as const) {
      expect(carpetaDeLaGuia(e, c), `${e} ${c}`).toBeNull();
      expect(rutaDeLaGuiaPublica(e, c), `${e} ${c}`).toBeNull();
    }
    expect(enlaceDeLaGuiaPublica("http://nexo.test", "borja", "media-sevilla")).toBeNull();
    expect(enlaceDeLaGuiaPublica("", "borja", "media-sevilla")).toBeNull();
    expect(enlaceDeLaGuiaPublica(undefined, "borja", "media-sevilla")).toBeNull();
  });

  it("las URL públicas del bucket, y los PDF como adjuntos con un nombre legible", () => {
    expect(urlPublicaDeLaGuia(SUPABASE, "borja/media-sevilla", "html")).toBe("https://x.supabase.co/storage/v1/object/public/guias/borja/media-sevilla/guia.html");
    expect(urlPublicaDeLaGuia(SUPABASE, "borja/media-sevilla", "movil", nombreDelPdf("media-sevilla", "movil"))).toBe(
      "https://x.supabase.co/storage/v1/object/public/guias/borja/media-sevilla/movil.pdf?download=guia-media-sevilla-movil.pdf",
    );
    expect(urlPublicaDeLaGuia(SUPABASE, "borja/media-sevilla", "a4")).toMatch(/\/guias\/borja\/media-sevilla\/a4\.pdf$/);
  });
});

describe("conLasDescargas: el HTML que se publica", () => {
  const papel = documentoDePapel({ titulo: "Guía de carrera · Media de Sevilla", estilo: ".hoja{}", cuerpo: '<main class="guia"><section class="hoja"></section></main>' });
  const pdf = { movil: "https://x.supabase.co/a/movil.pdf?download=guia-movil.pdf&x=1", a4: "https://x.supabase.co/a/a4.pdf" };
  const html = conLasDescargas(papel, pdf);

  it("lleva la barra «Descargar PDF» al principio, con los dos PDF (escapados)", () => {
    expect(html).toMatch(/<body><nav class="descargas" aria-label="Descargar la guía en PDF"><p>Descargar PDF<\/p>/);
    expect(html).toContain('<a href="https://x.supabase.co/a/movil.pdf?download=guia-movil.pdf&amp;x=1">Para el móvil</a>');
    expect(html).toContain('<a href="https://x.supabase.co/a/a4.pdf">A4, para imprimir</a>');
    expect(html.indexOf('class="descargas"')).toBeLessThan(html.indexOf('class="guia"'));
  });

  it("noindex, la barra fuera del papel al imprimir, la hoja encogida en los teléfonos estrechos y el viewport del aparato", () => {
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toMatch(/@media print\{\.descargas\{display:none\}\}/);
    expect(html).toContain("@media screen and (max-width:485px){.guia .hoja{zoom:0.89}}");
    expect(html).toContain("@media screen and (max-width:359px){.guia .hoja{zoom:0.65}}");
    // El iPad y el escritorio ven la guía a su tamaño: el viewport sigue siendo el del aparato.
    expect(html).toContain('<meta name="viewport" content="width=device-width,initial-scale=1">');
    expect(html).not.toMatch(/<script/i);
    // El resto, intacto.
    expect(html).toContain('<main class="guia"><section class="hoja"></section></main>');
    expect(html).toContain("<title>Guía de carrera · Media de Sevilla</title>");
  });

  it("con el pintor de verdad (la vista web del móvil, con su marca de IA si la hay): la barra entra y nada lleva script", () => {
    const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
    const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
    const carrera = entradaDelCatalogoDeFila({ id: "cat-sevilla", ...fila, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica });
    const entorno = (ENTORNO["maraton-sevilla"].entorno as Array<Record<string, unknown>>).map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null);
    const s = prepararPorReglas({ carrera, alcance: "generico", respuestas: {}, adulto: null, prevision: null, entorno, hoy: "2026-11-28" });
    const conIa = { ...s, secciones: s.secciones.map((x) => (x.clave === "prueba" ? { ...x, origen: "ia" as const } : x)) };
    const guia = guiaParaLaApp(conIa, { hoy: "2026-11-28", perfil: { display_name: "Club de Prueba" } });
    const web = htmlDeLaGuia({ guia, formato: "movil", mapas: { alrededores: null }, marcaDePrueba: null, atribucionDelTiempo: null, enNavegador: true }, recursosDeLaGuia());
    const h = conLasDescargas(web, pdf);
    expect(h).toContain('<body><nav class="descargas"');
    expect(h).toContain('class="guia movil"');
    expect(h).not.toMatch(/<script|\son[a-z]+=/i);
  });

  it("si el HTML no es el del pintor, lanza: mejor no publicar que publicar sin descargas", () => {
    expect(() => conLasDescargas("<p>hola</p>", pdf)).toThrow(/forma/);
    expect(() => conLasDescargas("<html><head></head><body></body><body></body></html>", pdf)).toThrow(/forma/);
  });
});

describe("subir y quitar (Storage simulado)", () => {
  function storage(fallaEn?: string) {
    const llamadas: Array<{ bucket: string; accion: string; ruta: string | string[]; o?: unknown; bytes?: number }> = [];
    const sb: ClienteDeStorage = {
      storage: {
        from: (bucket) => ({
          upload: async (ruta, cuerpo, o) => {
            llamadas.push({ bucket, accion: "upload", ruta, o, bytes: cuerpo.byteLength });
            return { error: ruta === fallaEn ? { message: "Payload too large" } : null };
          },
          remove: async (rutas) => {
            llamadas.push({ bucket, accion: "remove", ruta: rutas });
            return { data: rutas.slice(0, 2).map((name) => ({ name })), error: null };
          },
        }),
      },
    };
    return { sb, llamadas };
  }
  const objetos = { html: "<!doctype html>ñ", movil: new Uint8Array([1, 2, 3]), a4: new Uint8Array([4, 5]) };

  it("sube los tres al bucket `guias`, con upsert, caché corta y su tipo; la página al final", async () => {
    const { sb, llamadas } = storage();
    expect(await subirLaGuia(sb, "borja/media-sevilla", objetos)).toEqual(["borja/media-sevilla/movil.pdf", "borja/media-sevilla/a4.pdf", "borja/media-sevilla/guia.html"]);
    expect(llamadas).toEqual([
      { bucket: "guias", accion: "upload", ruta: "borja/media-sevilla/movil.pdf", o: { upsert: true, cacheControl: "60", contentType: "application/pdf" }, bytes: 3 },
      { bucket: "guias", accion: "upload", ruta: "borja/media-sevilla/a4.pdf", o: { upsert: true, cacheControl: "60", contentType: "application/pdf" }, bytes: 2 },
      // UTF-8: «ñ» son dos bytes.
      { bucket: "guias", accion: "upload", ruta: "borja/media-sevilla/guia.html", o: { upsert: true, cacheControl: "60", contentType: "text/html" }, bytes: 17 },
    ]);
  });

  it("si falla una subida, lanza y no sube la página", async () => {
    const { sb, llamadas } = storage("borja/media-sevilla/a4.pdf");
    await expect(subirLaGuia(sb, "borja/media-sevilla", objetos)).rejects.toThrow(/guias\/borja\/media-sevilla\/a4\.pdf: Payload too large/);
    expect(llamadas.map((l) => l.ruta)).not.toContain("borja/media-sevilla/guia.html");
  });

  it("quitar borra los tres de una vez (la página primero) y dice cuáles había", async () => {
    const { sb, llamadas } = storage();
    expect(await quitarLaGuia(sb, "borja/media-sevilla")).toEqual(["borja/media-sevilla/guia.html", "borja/media-sevilla/movil.pdf"]);
    expect(llamadas).toEqual([{ bucket: "guias", accion: "remove", ruta: ["borja/media-sevilla/guia.html", "borja/media-sevilla/movil.pdf", "borja/media-sevilla/a4.pdf"] }]);
  });
});

describe("enlaceDeLaGuiaSiEstaPublicada: el botón nunca copia un 404", () => {
  const o = { nexo: "https://nexo.test", supabase: SUPABASE, entrenador: "borja", clave: "media-sevilla" };

  it("publicada (HEAD 200): el enlace de Nexo", async () => {
    const pedir = vi.fn(async (_u: string, _i?: RequestInit) => new Response(null, { status: 200 }));
    expect(await enlaceDeLaGuiaSiEstaPublicada(o, pedir as unknown as typeof fetch)).toBe("https://nexo.test/preparar/guia/borja/media-sevilla");
    expect(pedir.mock.calls[0]![0]).toBe("https://x.supabase.co/storage/v1/object/public/guias/borja/media-sevilla/guia.html");
    expect(pedir.mock.calls[0]![1]).toEqual({ method: "HEAD", cache: "no-store" });
  });

  it("sin publicar, sin red, sin dirección o sin las bases: null (y sin dirección ni pregunta)", async () => {
    expect(await enlaceDeLaGuiaSiEstaPublicada(o, (async () => new Response(null, { status: 400 })) as unknown as typeof fetch)).toBeNull();
    expect(await enlaceDeLaGuiaSiEstaPublicada(o, (async () => { throw new Error("red"); }) as unknown as typeof fetch)).toBeNull();
    const pedir = vi.fn();
    for (const malo of [{ ...o, entrenador: null }, { ...o, nexo: "http://nexo.test" }, { ...o, supabase: "" }, { ...o, clave: "x" }]) {
      expect(await enlaceDeLaGuiaSiEstaPublicada(malo, pedir as unknown as typeof fetch)).toBeNull();
    }
    expect(pedir).not.toHaveBeenCalled();
  });
});

describe("conElGancho: «Hacer mi plan», solo en la guía publicada", () => {
  const papel = conLasDescargas(
    documentoDePapel({ titulo: "Guía", estilo: "", cuerpo: '<main class="guia movil"><section class="hoja"></section></main>' }),
    { movil: "https://x.supabase.co/m.pdf", a4: "https://x.supabase.co/a.pdf" },
  );
  const FORMULARIO = "https://entrenos-atleta.vercel.app/preparar/borja/media-sevilla";
  const h = conElGancho(papel, { formulario: FORMULARIO, entrenador: "Borja <Tri>" });

  it("la tarjeta: aside con nombre, el texto del beneficio, «Hacer mi plan» al formulario y la firma (escapada)", () => {
    expect(h).toContain('<aside class="mi-plan" aria-label="Tu plan personal para la carrera">');
    expect(h).toContain("con <em>tu</em> ritmo, <em>tus</em> geles y el camino desde <em>tu</em> hotel. Gratis y sin cuenta.");
    expect(h).toContain(`<a class="mi-plan-boton" href="${FORMULARIO}">Hacer mi plan<svg`);
    expect(h).toContain('<p class="mi-plan-firma">con Borja &lt;Tri&gt;</p>');
    expect([...h.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1])).toEqual(["https://x.supabase.co/m.pdf", "https://x.supabase.co/a.pdf", FORMULARIO]);
  });

  it("al FINAL del body (el lector de pantalla lo lee después de la guía) y la barra de descargas sigue arriba", () => {
    expect(h).toMatch(/<\/aside><\/body><\/html>$/);
    expect(h.indexOf('class="guia movil"')).toBeLessThan(h.indexOf('class="mi-plan"'));
    expect(h.indexOf('class="descargas"')).toBeLessThan(h.indexOf('class="guia movil"'));
  });

  it("SIN JavaScript: aparece con animation-delay de 30 s, se cierra con una casilla de 44 px (no :target) y respeta reduced-motion", () => {
    expect(h).not.toMatch(/<script|\son[a-z]+=|javascript:/i);
    expect(h).toContain("cubic-bezier(.16,1,.3,1) 30s forwards");
    expect(h).toContain('<label class="mi-plan-cerrar"><input type="checkbox" aria-label="Cerrar la invitación">');
    expect(h).toContain(".mi-plan:has(.mi-plan-cerrar input:checked){display:none}");
    expect(h).toMatch(/\.mi-plan-cerrar\{[^}]*width:44px;height:44px/);
    expect(h).not.toContain(":target");
    expect(h).toMatch(/@media \(prefers-reduced-motion:reduce\)\{\.mi-plan\{transform:none;animation-name:mi-plan-aparece/);
    expect(h).toMatch(/@media print\{\.mi-plan\{display:none\}\}/);
  });

  it("sus clases no chocan con las del pintor (la guía ya tiene un `.gancho` suyo)", () => {
    const pintor = recursosDeLaGuia().estilo;
    expect(pintor).not.toMatch(/\.mi-plan/);
    expect(pintor).not.toMatch(/\.descargas/);
  });

  it("nada de urgencia falsa ni contadores", () => {
    expect(h).not.toMatch(/solo hoy|últim[oa]s? plazas|quedan|oferta|ahora o nunca|expira|cuenta atrás/i);
  });

  it("sin firma si no hay nombre; el retraso solo cambia para las capturas; un HTML sin forma lanza", () => {
    expect(conElGancho(papel, { formulario: FORMULARIO, entrenador: "  " })).not.toContain("mi-plan-firma\"");
    expect(conElGancho(papel, { formulario: FORMULARIO, entrenador: null, retrasoS: 1 })).toContain(") 1s forwards");
    expect(() => conElGancho("<p>x</p>", { formulario: FORMULARIO, entrenador: null })).toThrow(/forma/);
  });
});

describe("htmlDeLaGuiaPublicada: el gancho, solo con el formulario encendido", () => {
  const web = documentoDePapel({ titulo: "Guía", estilo: "", cuerpo: '<main class="guia movil"></main>' });
  const pdf = { movil: "https://x.supabase.co/m.pdf", a4: "https://x.supabase.co/a.pdf" };
  it("encendido (hay enlace al formulario): descargas y gancho", () => {
    const h = htmlDeLaGuiaPublicada(web, { pdf, formulario: "https://nexo.test/preparar/borja/media-sevilla", entrenador: "Borja" });
    expect(h).toContain('class="descargas"');
    expect(h).toContain('<aside class="mi-plan"');
    expect(h).toContain('href="https://nexo.test/preparar/borja/media-sevilla"');
  });
  it("apagado (sin enlace): descargas, sin gancho ni su CSS", () => {
    const h = htmlDeLaGuiaPublicada(web, { pdf, formulario: null, entrenador: "Borja" });
    expect(h).toContain('class="descargas"');
    expect(h).not.toContain("mi-plan");
    expect(h).not.toMatch(/<script/i);
  });
});
