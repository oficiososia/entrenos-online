/**
 * scripts/guia-carrera/generar.ts — LA GUÍA DE CARRERA EN PDF
 * (docs/specs/preparar-carrera/GUIA-CARRERA.md): una por carrera, igual para
 * todos, sin datos de nadie. PINTA LA VERSIÓN APROBADA (MOTOR-UNICO.md §2.5,
 * decisión D7): lee de la base el expediente `tipo = 'guia'` y su versión
 * aprobada (`informes_carrera_versiones.final`, o la fila si ya está
 * entregada), la convierte en hojas con `lib/preparacion-carrera/guia-carrera.ts`,
 * las pinta con `components/preparacion-carrera/guia-carrera.tsx` y las imprime
 * con Chromium (Playwright, ya en el proyecto) en dos tamaños: móvil y A4.
 *
 * NO CALCULA: la carrera, el tiempo (con el umbral único D8), el entorno, los
 * textos, las enmiendas y las ocultas son del motor único y los aprobó el
 * entrenador en Competiciones. Aquí solo entra lo del PINTADO: la marca (el
 * nombre del perfil del entrenador o `--entrenador`) y el contacto
 * (`--whatsapp`, `--correo`; y `--contacto`, cómo pedirle el plan personal en el
 * cierre: lo que sigue a «Escríbeme», p. ej. «por Instagram, @club»;
 * el nombre que la presenta: `--entrenador` manda; si no, el de su formulario
 * público (la 50/51); si no, el de su perfil: `marcaDelEntrenador`, como la app;
 * sin él, «por privado»; `--formulario`, el enlace del formulario público DEL
 * ENTRENADOR de la guía, `/preparar/<su dirección>/<carrera>` en Nexo
 * (`NEXT_PUBLIC_ATHLETE_APP_URL`), armado de su dirección en la base (la 49);
 * sin dirección o apagado, no va ninguno), si lleva «faltan N días» en la portada (`--con-dias`; por
 * defecto no: el PDF se reparte y llega días después), las fotos, el perfil de desnivel (la altimetría
 * del catálogo, `extra.altimetria`; o un `--gpx` oficial, que manda), los mapas
 * del recorrido (SVG, de la línea y la base del catálogo: MAPA-RECORRIDO.md) y el
 * de «Alrededores» (PNG, `mapa.ts`).
 *
 * NO ESCRIBE en la base (clave de servicio, solo SELECT) ni en el repo: los PDF
 * van a `--salida=` (por defecto, la carpeta temporal del sistema). NO llama a
 * ninguna IA. Entregarla (que conste en el historial) es «Entregar · PDF» en
 * `/competiciones/<id>`.
 *
 * `--publicar` (con `--informe`, NUNCA con `--borrador`): EL ENLACE PÚBLICO (la
 * 56, `publicar.ts`). Tras pintar la versión APROBADA, sube al bucket público
 * `guias`, en rutas estables sin versión, `<entrenador>/<carrera>/guia.html` (la
 * vista web del formato móvil, autocontenida, con «Descargar PDF»), `movil.pdf`
 * y `a4.pdf`, e imprime sus URL y la de Nexo (`/preparar/guia/<entrenador>/<carrera>`).
 * Pinta siempre los dos formatos; no admite `--con-dias` (el enlace dura y la
 * cuenta atrás se quedaría vieja) ni `--altimetria`/`--mapa` (son de la pasada
 * en seco). Es lo ÚNICO que escribe el script, y solo en Storage.
 * `--despublicar` (con `--informe`): quita esos tres objetos, sin pintar nada.
 *
 * `--borrador` (con `--informe`): pinta el BORRADOR abierto, con sus enmiendas,
 * para revisarlo antes de aprobar; con el entrenador y su QR, y SIEMPRE con la
 * marca «Borrador · sin aprobar · no repartir» (`estructuraDelBorradorDe`).
 *
 * `--catalogo=<id del catálogo>`: LO QUE SALDRÍA AL REGENERAR la guía (sin escribir ni
 * llamar a la IA): la ficha y el entorno de la base, la previsión como la pide el motor
 * (umbral único D8, `pedidoDePrevision`; Open-Meteo, gratis) y el motor POR REGLAS.
 * Sale marcada «no repartir».
 *
 * `--fichero=<json>` es solo para VER EL DISEÑO sin base: una estructura ya
 * hecha, o un fichero de datos del catálogo con `--clave` y `--edicion`, que
 * arma el motor POR REGLAS (`motor/preparar.ts`). Sale marcada «no repartir».
 *
 * USO:
 *   npx tsx --env-file=.env.local --tsconfig scripts/eval/tsconfig.json scripts/guia-carrera/generar.ts \
 *     --informe=<id> [--borrador] [--entrenador="Club"] [--whatsapp=+34600000000] [--correo=hola@club.es] [--contacto="por privado"] [--formulario] [--con-dias] \
 *     [--gpx=<gpx oficial>] [--fotos=<carpeta>] [--formato=movil|a4|los-dos] [--salida=<carpeta>] \
 *     [--capturas=<carpeta>] [--sin-red] [--publicar | --despublicar]
 *   `--altimetria=<perfiles.json>` toma el perfil y la línea de la pasada en seco de
 *   `scripts/catalogo/perfiles-de-desnivel.ts`, y `--mapa=<mapas.json>` la base de los
 *   mapas de esa misma pasada (para VER el diseño antes del `--apply`; con `--informe`
 *   también: mandan sobre lo del catálogo)
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/guia-carrera/generar.ts \
 *     --fichero=docs/specs/preparar-carrera/datos/medias-maratones-espana-2027.json --clave=maraton-sevilla --edicion=2027 […]
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { chromium } from "@playwright/test";
import type { FormatoDeLaGuia } from "@/components/preparacion-carrera/guia-carrera";
import { enlaceDelFormularioPublico, leerFormularioDelEntrenador, type FormularioDelEntrenador } from "@/lib/preparacion-carrera/formulario-del-entrenador";
import { fotosDeLaCarrera } from "@/lib/preparacion-carrera/fotos-de-la-guia";
import { guiaDeLaCarrera, marcaDelEntrenador, puntosDelMapaDe, type EstructuraDeLaGuia } from "@/lib/preparacion-carrera/guia-carrera";
import { ATRIBUCION_OPEN_METEO } from "@/lib/meteo/open-meteo";
import { HOJAS_QUE_DESBORDAN_JS, htmlDeLaGuia, PAGINA_DE_LA_GUIA } from "@/lib/preparacion-carrera/guia-html";
import { htmlDeLaGuiaPublicada } from "@/lib/preparacion-carrera/guia-publica";
import { recursosDeLaGuia } from "@/lib/preparacion-carrera/guia-recursos";
import { abiertoEn } from "@/lib/preparacion-carrera/horario-osm";
import { mapaBaseDe, type MapaBaseDeLaCarrera } from "@/lib/preparacion-carrera/mapa/base";
import { leerLoDelMapa } from "@/lib/preparacion-carrera/mapa/mapa-base-queries";
import { CLAVE_EN_EXTRA, altimetriaDe, type AltimetriaDeLaCarrera } from "@/lib/preparacion-carrera/perfil/altimetria";
import type { PuntoDeRuta } from "@/lib/rutas/forma-de-la-ruta";
import { leerGpx } from "@/lib/rutas/gpx";

import { previsionDeLaSede } from "@/lib/preparacion-carrera/prevision-de-la-sede";

import { clienteDeServicio, estructuraDelCatalogo, estructuraDePrueba, leerGuiaAprobada, leerGuiaEnBorrador } from "./leer";
import { pintarMapas, type PeticionDeMapa } from "./mapa";
import { leerFotos } from "./recursos";
import { despublicarLaGuia, destinoDeLaGuia, htmlParaPublicar, publicarLaGuia, type DestinoDeLaGuia } from "./publicar";
import { carpetaPorDefecto, dentroDelRepo } from "./salida";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const bandera = (k: string) => process.argv.includes(`--${k}`);

/** Lo que se retiró en la fase 3 (MOTOR-UNICO.md §7) y dónde va ahora. */
const RETIRADOS: Record<string, string> = {
  textos: "los textos a mano son enmiendas: escríbelos en la revisión de /competiciones/<id> y apruébala",
  "con-ia": "la IA va en el motor único (motor/redaccion.ts), al generar la versión en Competiciones",
  "prueba-interna": "la previsión la pide el motor al generar (umbral único D8); para ver la que saldría, --catalogo=<id>",
  "sin-base": "sin base, usa --fichero (solo para ver el diseño)",
};

const MARCA_DE_PRUEBA = "Prueba de diseño · sin aprobar · no repartir";

/**
 * Tamaño de cada formato: página (mm) y ancho en píxeles CSS (96 ppp, `PAGINA_DE_LA_GUIA`) y el alto de los mapas
 * de los alrededores (el mismo que en `guia-carrera.css`). En A4, un mapa con todo; en móvil, uno por hoja
 * («Alrededores» y «Compra y salud», `puntosDelMapaDe`): el mapa y su lista no se separan.
 */
const FORMATOS: Record<FormatoDeLaGuia, { ancho_mm: number; alto_mm: number; px: number; mapaAlrededores: number; mapaCompra: number | null }> = {
  movil: { ...PAGINA_DE_LA_GUIA.movil, mapaAlrededores: 325, mapaCompra: 250 },
  a4: { ...PAGINA_DE_LA_GUIA.a4, mapaAlrededores: 360, mapaCompra: null },
};

/** Los puntos de un GPX OFICIAL con el lector de Mis rutas (`lib/rutas/gpx.ts`, espejo en Nexo). */
function leerGpxOficial(ruta: string): PuntoDeRuta[] {
  const r = leerGpx(readFileSync(ruta, "utf8"));
  if (!r.ok) throw new Error(`el GPX no se puede leer: ${JSON.stringify(r)}`);
  return r.ruta.puntos;
}

function hoyEnMadrid(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** La altimetría y la base de los mapas guardadas en el catálogo (solo SELECT); sin ellas la hoja lo dice. */
async function loDelCatalogo(clave: string, edicion: number): Promise<{ altimetria: AltimetriaDeLaCarrera | null; mapaBase: MapaBaseDeLaCarrera | null }> {
  const r = await leerLoDelMapa(clienteDeServicio(), clave, edicion);
  if (r.error) console.log(`  · no se pudo leer el catálogo (${r.error}): sin perfil ni mapa`);
  return { altimetria: altimetriaDe(r.extra), mapaBase: r.mapaBase };
}

/** La base de los mapas de una carrera en el `mapas.json` de la pasada en seco. */
function mapaDeLaPasada(ruta: string, clave: string): MapaBaseDeLaCarrera | null {
  const r = (JSON.parse(readFileSync(ruta, "utf8")) as Array<{ clave: string; mapa_base: unknown }>).find((x) => x.clave === clave);
  return r ? mapaBaseDe(r.mapa_base) : null;
}

/** La altimetría de una carrera en el `perfiles.json` de la pasada en seco (para ver el diseño). */
function altimetriaDeLaPasada(ruta: string, clave: string): AltimetriaDeLaCarrera | null {
  const r = (JSON.parse(readFileSync(ruta, "utf8")) as Array<{ clave: string; tramos: Array<{ tramo: string; altimetria: unknown }> }>).find((x) => x.clave === clave);
  return r ? altimetriaDe({ [CLAVE_EN_EXTRA]: Object.fromEntries(r.tramos.map((t) => [t.tramo, t.altimetria])) }) : null;
}

/**
 * El formulario público del DUEÑO del expediente (su dirección, si está
 * encendido y su nombre; la 49/51), o null. Se lee siempre con `--informe`: su
 * nombre presenta la guía aunque no se pida `--formulario`.
 */
async function elFormularioDe(coachId: string | null): Promise<FormularioDelEntrenador | null> {
  return coachId ? leerFormularioDelEntrenador(clienteDeServicio(), coachId) : null;
}

/** `--formulario`: el enlace del formulario público del dueño de la guía, o null (y dice por qué, con el dueño). */
function enlaceDelFormulario(coachId: string | null, f: FormularioDelEntrenador | null, clave: string): string | null {
  if (!coachId) {
    console.log("  · --formulario: sin --informe (o sin entrenador) no hay de quién: sin enlace");
    return null;
  }
  const enlace = enlaceDelFormularioPublico(process.env.NEXT_PUBLIC_ATHLETE_APP_URL, f, clave);
  if (!enlace) {
    console.log(
      `  · --formulario: ${!f ? `el dueño de la guía (${coachId}) no tiene dirección en formularios_publicos` : !f.encendido ? `«${f.slug}» (el del dueño, ${coachId}) está APAGADO` : "falta NEXT_PUBLIC_ATHLETE_APP_URL (https://)"}: sin enlace`,
    );
  }
  return enlace;
}

async function main(): Promise<void> {
  const informe = arg("informe");
  const fichero = arg("fichero");
  for (const [k, por] of Object.entries(RETIRADOS)) {
    if (bandera(k) || arg(k) !== undefined) throw new Error(`--${k} se retiró: ${por}.`);
  }
  if (arg("formulario") !== undefined) throw new Error("--formulario ya no lleva el enlace: se arma de la dirección del entrenador en la base (pon solo --formulario)");
  if (bandera("borrador") && !informe) throw new Error("--borrador va con --informe=<id> (el borrador abierto de esa guía)");
  const publicar = bandera("publicar");
  const despublicar = bandera("despublicar");
  if (publicar && despublicar) throw new Error("--publicar y --despublicar no van juntas");
  if ((publicar || despublicar) && (!informe || bandera("borrador"))) {
    throw new Error(`--${publicar ? "publicar" : "despublicar"} va con --informe=<id> y SIN --borrador: el enlace público es solo de la versión APROBADA`);
  }
  if (publicar) {
    if (arg("formato") !== undefined && arg("formato") !== "los-dos") throw new Error("--publicar sube los dos PDF (móvil y A4): quita --formato");
    if (bandera("con-dias")) throw new Error("--publicar no lleva «faltan N días»: el enlace dura y la cuenta atrás se quedaría vieja (quita --con-dias)");
    for (const k of ["altimetria", "mapa"]) if (arg(k) !== undefined) throw new Error(`--${k} es de la pasada en seco (para ver el diseño): no se publica; aplícala al catálogo y publica sin ella`);
  }
  const catalogo = arg("catalogo");
  if ([informe, fichero, catalogo].filter(Boolean).length !== 1) throw new Error("Uso: --informe=<id> (la guía aprobada), --catalogo=<id> (lo que saldría al regenerar) o --fichero=<json> (ver el diseño); mira la cabecera del script");
  const salida = resolve(arg("salida") ?? carpetaPorDefecto());
  if (dentroDelRepo(salida)) throw new Error(`--salida está dentro del repo (${salida}): los PDF van fuera`);
  const sinRed = bandera("sin-red");
  const formatos: FormatoDeLaGuia[] = arg("formato") === "movil" ? ["movil"] : arg("formato") === "a4" ? ["a4"] : ["movil", "a4"];
  const hoy = hoyEnMadrid();
  mkdirSync(salida, { recursive: true });

  // 1. La estructura: la aprobada (base) o la de prueba (fichero).
  let estructura: EstructuraDeLaGuia;
  let perfil: { display_name: string | null } | null = null;
  let coachId: string | null = null;
  let marcaDePrueba: string | null = null;
  let etiqueta: string;
  if (informe && bandera("borrador")) {
    const b = await leerGuiaEnBorrador(clienteDeServicio(), informe);
    estructura = b.estructura;
    perfil = b.perfil;
    coachId = b.coachId;
    marcaDePrueba = b.marca;
    etiqueta = `v${b.n}-borrador`;
    console.log(`versión ${b.n} (BORRADOR, sin aprobar${b.enmiendas ? `, ${b.enmiendas} enmienda(s) encima` : ""}): marcada «${b.marca}»`);
  } else if (informe) {
    const g = await leerGuiaAprobada(clienteDeServicio(), informe);
    estructura = g.estructura;
    perfil = g.perfil;
    coachId = g.coachId;
    etiqueta = `v${g.n}`;
    console.log(`versión ${g.n} ${g.de === "fila" ? "(la entregada, de la fila)" : g.entregada ? "(entregada)" : "(aprobada, sin entregar)"}`);
  } else if (catalogo) {
    const p = await estructuraDelCatalogo(clienteDeServicio(), catalogo, hoy, previsionDeLaSede(new Date()));
    estructura = p.estructura;
    marcaDePrueba = MARCA_DE_PRUEBA;
    etiqueta = "regenerada";
    for (const a of p.avisos) console.log(`  · ${a}`);
  } else {
    const p = estructuraDePrueba(resolve(fichero!), arg("clave"), Number(arg("edicion") ?? ""), hoy);
    estructura = p.estructura;
    marcaDePrueba = MARCA_DE_PRUEBA;
    etiqueta = "prueba";
    for (const a of p.avisos) console.log(`  · ${a}`);
  }
  const foto = estructura.entradas.carrera;
  if (!foto) throw new Error("la estructura no trae la carrera (entradas.carrera)");
  console.log(`${foto.nombre} · ${foto.fecha ?? "sin fecha"} · tiempo ${estructura.cifras.clima?.origen ?? "sin datos"} · entorno ${estructura.entradas.entorno?.lugares.length ?? 0} lugares`);

  // El formulario del dueño: su nombre presenta la guía y su dirección es el primer tramo del enlace público.
  const delDueno = await elFormularioDe(coachId);
  const destino: DestinoDeLaGuia | null = publicar || despublicar ? destinoDeLaGuia(coachId, delDueno, foto.clave) : null;
  if (despublicar && destino) {
    await despublicarLaGuia(destino);
    return;
  }

  // 2. Lo del pintado: la marca, el GPX y las fotos.
  const formulario = bandera("formulario") ? enlaceDelFormulario(coachId, delDueno, foto.clave) : null;
  const porArgumento = arg("entrenador")?.trim() || null;
  const entrenador = marcaDelEntrenador(
    { display_name: perfil?.display_name ?? null, nombre_del_formulario: delDueno?.nombre ?? null },
    { nombre: porArgumento, whatsapp: arg("whatsapp") ?? null, correo: arg("correo") ?? null, contacto_publico: arg("contacto") ?? null, enlace_formulario: formulario },
  );
  const deDonde = porArgumento ? "--entrenador" : delDueno?.nombre ? "de su formulario" : perfil?.display_name ? "de su perfil" : null;
  console.log(`  · presentada por: ${entrenador.nombre ?? "(sin nombre)"}${deDonde && entrenador.nombre ? ` (${deDonde})` : ""}`);
  if (!entrenador.whatsapp && !entrenador.correo) console.log("  · sin --whatsapp ni --correo: el cierre no lleva botón de contacto");
  const ruta = arg("gpx") ? leerGpxOficial(resolve(arg("gpx")!)) : null;
  // Con --informe o --catalogo, la altimetría y la base de los mapas del catálogo (solo SELECT); con --fichero, no hay base.
  const delCatalogo = informe || catalogo ? await loDelCatalogo(foto.clave, foto.edicion) : { altimetria: null, mapaBase: null };
  const altimetria = arg("altimetria") ? altimetriaDeLaPasada(resolve(arg("altimetria")!), foto.clave) : delCatalogo.altimetria;
  const mapaBase = arg("mapa") ? mapaDeLaPasada(resolve(arg("mapa")!), foto.clave) : delCatalogo.mapaBase;
  console.log(`  · perfil de desnivel: ${ruta ? "el --gpx" : altimetria ? Object.keys(altimetria).join(" y ") : "no hay"}`);
  console.log(`  · mapas del recorrido: ${mapaBase ? Object.keys(mapaBase.mapas).join(" y ") : "no hay base (la hoja sale sin mapa)"}`);
  // Las bajadas (2000 px, fuera del repo) si están; si no, las públicas de Wikimedia que pinta la app.
  const locales = leerFotos(resolve(arg("fotos") ?? join(carpetaPorDefecto(), "fotos")), foto.clave);
  if (locales.aviso) console.log(`  · ${locales.aviso}; van las de Wikimedia por URL`);
  const fotos = locales.aviso ? fotosDeLaCarrera(foto.clave) : locales.fotos;

  // El PDF se reparte sin fecha y llega días después: sin «faltan N días» salvo que se pida (`--con-dias`).
  const guia = guiaDeLaCarrera(estructura, { hoy, ruta, altimetria, mapaBase, abiertoEn, fotos, entrenador, cuentaAtras: bandera("con-dias") });
  console.log(`  · cierre: «${guia.contacto.llamada.accion}»${guia.contacto.llamada.enlace ? ` ${guia.contacto.llamada.enlace}` : ""}`);
  console.log(`  · tiempo: ${guia.tiempo.origen ?? "sin datos"}, ${guia.tiempo.horas.length} horas`);
  console.log(
    `  · ritmo por tramos: ${guia.recorrido.ritmo ? `${guia.recorrido.ritmo.tramos.length} tramos (viento: ${guia.recorrido.ritmo.viento})` : guia.carrera.triatlon ? "no (triatlón)" : !guia.duracion_tipica_min ? "no (sin duración típica)" : "no (llano y sin viento que marque)"}`,
  );
  if (guia.ocultas.length > 0) console.log(`  · ocultas por el entrenador: ${guia.ocultas.join(", ")}`);
  const clave = `${foto.clave}-${foto.edicion}-${etiqueta}`;

  // 3. Mapas, HTML y PDF.
  const recursos = recursosDeLaGuia();
  const navegador = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const hechos: string[] = [];
  const pdfs: Partial<Record<FormatoDeLaGuia, Uint8Array>> = {};
  let htmlPublico: string | null = null;
  try {
    for (const formato of formatos) {
      const F = FORMATOS[formato];
      const peticiones: PeticionDeMapa[] = [
        { ancho: F.px, alto: F.mapaAlrededores, puntos: puntosDelMapaDe(guia.mapa, F.mapaCompra ? "alrededores" : "todos"), ladoMinimoM: 1400 },
        // Sin un sitio numerado de compra y salud, la hoja va sin mapa (un mapa con solo la salida no dice nada).
        ...(F.mapaCompra ? [{ ancho: F.px, alto: F.mapaCompra, puntos: puntosDelMapaDe(guia.mapa, "compra").filter((_, __, t) => t.some((x) => x.n !== null)), ladoMinimoM: 900 }] : []),
      ];
      const [alrededores, compra] = sinRed ? [null, null] : await pintarMapas(navegador, peticiones);
      const dataUri = (b: Buffer | null | undefined) => (b ? `data:image/png;base64,${b.toString("base64")}` : null);
      const mapas = { alrededores: dataUri(alrededores), compra: dataUri(compra) };
      const html = htmlDeLaGuia(
        {
          guia,
          formato,
          mapas,
          marcaDePrueba,
          atribucionDelTiempo: guia.tiempo.origen === "prevision" ? ATRIBUCION_OPEN_METEO : null,
        },
        recursos,
      );
      const base_ = join(salida, `guia-${clave}-${formato}`);
      writeFileSync(`${base_}.html`, html);
      // La vista WEB del móvil (el mismo pintor, `enNavegador`), con «Descargar PDF». Con `--publicar`, la que se
      // sube; sin él, la misma forma en local (`-web.html`, con los PDF de al lado) para mirarla sin tocar el bucket.
      if (formato === "movil") {
        const web = htmlDeLaGuia(
          { guia, formato, mapas, marcaDePrueba, atribucionDelTiempo: guia.tiempo.origen === "prevision" ? ATRIBUCION_OPEN_METEO : null, enNavegador: true },
          recursos,
        );
        if (destino) {
          htmlPublico = htmlParaPublicar(web, destino, entrenador.nombre);
          writeFileSync(`${base_}-publica.html`, htmlPublico);
        } else {
          const enLocal = htmlDeLaGuiaPublicada(web, { pdf: { movil: `guia-${clave}-movil.pdf`, a4: `guia-${clave}-a4.pdf` }, formulario, entrenador: entrenador.nombre });
          writeFileSync(`${base_}-web.html`, enLocal);
        }
      }

      const pagina = await navegador.newPage({ viewport: { width: F.px, height: Math.round((F.alto_mm / 25.4) * 96) }, deviceScaleFactor: formato === "movil" ? 2 : 1.5 });
      await pagina.setContent(html, { waitUntil: "load" });
      await pagina.evaluate(() => document.fonts.ready);
      const desbordadas = (await pagina.evaluate(HOJAS_QUE_DESBORDAN_JS)) as Array<{ hoja: string | null; sobra: number }>;
      for (const d of desbordadas) console.warn(`  ! ${formato}: la hoja «${d.hoja}» desborda ${d.sobra} px`);
      pdfs[formato] = await pagina.pdf({ path: `${base_}.pdf`, width: `${F.ancho_mm}mm`, height: `${F.alto_mm}mm`, printBackground: true, margin: { top: "0", right: "0", bottom: "0", left: "0" } });
      hechos.push(`${base_}.pdf`);

      const capturas = arg("capturas");
      if (capturas) {
        mkdirSync(resolve(capturas), { recursive: true });
        const hojas = await pagina.$$(".hoja");
        for (let i = 0; i < hojas.length; i++) {
          const nombre = await hojas[i]!.getAttribute("data-hoja");
          await hojas[i]!.screenshot({ path: join(resolve(capturas), `${clave}-${formato}-${String(i + 1).padStart(2, "0")}-${nombre}.png`) });
        }
      }
      await pagina.close();
    }
  } finally {
    await navegador.close();
  }
  console.log(`\n${hechos.map((h) => `→ ${h}`).join("\n")}`);
  if (destino) {
    if (marcaDePrueba) throw new Error("--publicar: la guía lleva una marca de prueba; no se publica");
    if (!htmlPublico || !pdfs.movil || !pdfs.a4) throw new Error("--publicar: falta el HTML o uno de los PDF; no se sube nada");
    await publicarLaGuia(destino, { html: htmlPublico, movil: pdfs.movil, a4: pdfs.a4 });
  }
  if (informe && bandera("borrador")) console.log(`\nEs un borrador: apruébalo en /competiciones/${informe} y vuelve a pintarlo sin --borrador para repartirlo.`);
  else if (informe) console.log(`\nPara que conste como entregada: «Entregar · PDF» en /competiciones/${informe}.`);
}

main().catch((x) => {
  console.error(x instanceof Error ? x.message : x);
  process.exitCode = 1;
});
