/**
 * scripts/guia-carrera/generar.ts — LA GUÍA DE CARRERA EN PDF
 * (docs/specs/preparar-carrera/GUIA-CARRERA.md): una por carrera, igual para
 * todos, sin datos de nadie. Lee la carrera (base o fichero de datos), la sitúa,
 * busca el entorno, el tiempo y las fotos, arma la guía con
 * `lib/preparacion-carrera/guia-carrera.ts`, la pinta con
 * `components/preparacion-carrera/guia-carrera.tsx` y la imprime con Chromium
 * (Playwright, ya en el proyecto) en dos tamaños: móvil y A4.
 *
 * NO ESCRIBE en la base ni en el repo: los PDF van a `--salida=` (por defecto,
 * la carpeta temporal del sistema). NO llama a OpenAI; la IA es opcional
 * (`--con-ia`): Claude con el SDK oficial y el MISMO cliente que la app
 * (`lib/ai/claude.ts`, `ANTHROPIC_API_KEY` de `.env.local`), con el modelo de
 * `race_report_prose` (`lib/ai/model-config.ts`) salvo `--modelo=`.
 *
 * USO:
 *   npx tsx --env-file=.env.local --tsconfig scripts/eval/tsconfig.json scripts/guia-carrera/generar.ts \
 *     --clave=maraton-sevilla --edicion=2027 [--fichero=<json>] [--entrenador="Club"] \
 *     [--whatsapp=+34600000000] [--correo=hola@club.es] [--textos=<json>] [--con-ia [--modelo=claude-sonnet-5-5]] \
 *     [--gpx=<gpx oficial>] [--fotos=<carpeta>] [--formato=movil|a4|los-dos] [--salida=<carpeta>] \
 *     [--capturas=<carpeta>] [--prueba-interna] [--sin-red] [--sin-base]
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { chromium } from "@playwright/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { GuiaCarrera, type FormatoDeLaGuia } from "@/components/preparacion-carrera/guia-carrera";
import { clienteDeClaude, nombreDeClaude, porQueFallo, tokensDeClaude } from "@/lib/ai/claude";
import { claudeModelFor, type ClaudeModelId } from "@/lib/ai/model-config";
import { ATRIBUCION_OPEN_METEO, claveOpenMeteo } from "@/lib/meteo/open-meteo";
import { guiaDeLaCarrera, usarPrevision, type GuiaDeCarrera, type OpcionesDeLaGuia } from "@/lib/preparacion-carrera/guia-carrera";
import { aplicarTextos, ESQUEMA_DE_TEXTOS, leerTextosDeFichero, textosDeLaIa, type RedactorDeLaGuia, type TextosParciales } from "@/lib/preparacion-carrera/guia-textos";
import { abiertoEn } from "@/lib/preparacion-carrera/horario-osm";
import { previsionDeLaSede } from "@/lib/preparacion-carrera/prevision-de-la-sede";
import type { PuntoDeRuta } from "@/lib/rutas/forma-de-la-ruta";
import { leerGpx } from "@/lib/rutas/gpx";

import { fuentesDeNexo, leerCarrera, leerEntorno, leerFotos, situarCarrera } from "./fuentes-externas";
import { pintarMapas, type PeticionDeMapa } from "./mapa";
import { carpetaPorDefecto, dentroDelRepo } from "./salida";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const bandera = (k: string) => process.argv.includes(`--${k}`);

/** Tamaño de cada formato: página (mm) y ancho en píxeles CSS (96 ppp) para los mapas. */
const FORMATOS: Record<FormatoDeLaGuia, { ancho_mm: number; alto_mm: number; px: number; mapaRecorrido: number; mapaAlrededores: number }> = {
  movil: { ancho_mm: 120, alto_mm: 240, px: 454, mapaRecorrido: 440, mapaAlrededores: 430 },
  a4: { ancho_mm: 210, alto_mm: 297, px: 794, mapaRecorrido: 500, mapaAlrededores: 500 },
};

const MODELOS_DE_CLAUDE: readonly ClaudeModelId[] = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];
const FORMATO_DE_LOS_TEXTOS = zodOutputFormat(ESQUEMA_DE_TEXTOS);

/**
 * El redactor de la IA: Claude con el cliente de la app (`lib/ai/claude.ts`),
 * salida estructurada con `ESQUEMA_DE_TEXTOS`, pensamiento adaptativo y
 * `effort: "medium"`, sin `temperature` ni `top_p`. Solo modelos de Claude
 * (OpenAI no se usa en la guía: decisión del dueño, 28-nov). Se mira
 * `stop_reason` antes de leer el texto; si no es `end_turn`, se quedan las
 * plantillas.
 */
function redactorConIa(pedido: string | undefined): RedactorDeLaGuia {
  const id = (pedido ?? claudeModelFor("race_report_prose")).replace(/^anthropic:/, "");
  if (!MODELOS_DE_CLAUDE.includes(id as ClaudeModelId)) {
    throw new Error(`--modelo: «${pedido}» no vale; uno de ${MODELOS_DE_CLAUDE.join(", ")} (la guía solo usa Claude, decisión del dueño, 28-nov)`);
  }
  const cliente = clienteDeClaude();
  if (!cliente) throw new Error("--con-ia necesita ANTHROPIC_API_KEY (en .env.local, con --env-file).");
  return async ({ sistema, prompt }) => {
    try {
      const r = await cliente.messages.create(
        {
          model: id,
          max_tokens: 16_000,
          system: sistema,
          messages: [{ role: "user", content: prompt }],
          thinking: { type: "adaptive" },
          output_config: { effort: "medium", format: FORMATO_DE_LOS_TEXTOS },
        },
        { signal: AbortSignal.timeout(120_000), maxRetries: 1 },
      );
      const t = tokensDeClaude(r.usage);
      const uso = { modelo: nombreDeClaude(r), entrada: t.entrada, salida: t.salida };
      if (r.stop_reason !== "end_turn") {
        console.warn(`  (IA: paró con «${r.stop_reason}»; se quedan las plantillas)`);
        return { textos: null, uso };
      }
      const texto = r.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
      let textos: unknown = null;
      try {
        textos = JSON.parse(texto);
      } catch {
        console.warn("  (IA: la respuesta no es JSON; se quedan las plantillas)");
      }
      return { textos, uso };
    } catch (x) {
      console.warn(`  (IA: ${porQueFallo(x)}; se quedan las plantillas)`);
      return { textos: null, uso: null };
    }
  };
}

/** Los puntos de un GPX OFICIAL con el lector de Mis rutas (`lib/rutas/gpx.ts`, espejo en Nexo). */
function leerGpxOficial(ruta: string): PuntoDeRuta[] {
  const r = leerGpx(readFileSync(ruta, "utf8"));
  if (!r.ok) throw new Error(`el GPX no se puede leer: ${JSON.stringify(r)}`);
  return r.ruta.puntos;
}

function hoyEnMadrid(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

async function main(): Promise<void> {
  const clave = arg("clave");
  const edicion = Number(arg("edicion") ?? "");
  if (!clave || !Number.isInteger(edicion)) throw new Error("Uso: --clave=<clave> --edicion=<año> (mira la cabecera del script)");
  const salida = resolve(arg("salida") ?? carpetaPorDefecto());
  if (dentroDelRepo(salida)) throw new Error(`--salida está dentro del repo (${salida}): los PDF van fuera`);
  const sinRed = bandera("sin-red");
  const sinBase = bandera("sin-base");
  const formatos: FormatoDeLaGuia[] = arg("formato") === "movil" ? ["movil"] : arg("formato") === "a4" ? ["a4"] : ["movil", "a4"];
  const hoy = hoyEnMadrid();
  mkdirSync(salida, { recursive: true });

  // 1. La carrera.
  const leida = await leerCarrera(clave, edicion, arg("fichero") ? resolve(arg("fichero")!) : null, sinBase);
  const e = leida.entrada;
  console.log(`${e.nombre} · ${e.fecha ?? "sin fecha"} · de ${leida.origen === "base" ? "la base" : leida.fichero}`);
  for (const a of leida.avisos) console.log(`  · ${a}`);
  if (!sinRed) for (const n of await situarCarrera(e)) console.log(`  · ${n}`);

  // 2. El entorno.
  const entorno = await leerEntorno(e, sinBase, sinRed);
  console.log(`  · entorno: ${entorno.lugares.length} lugares (${entorno.origen})`);

  // 3. El tiempo: la previsión solo a 16 días o menos, y con la clave de pago (o como prueba interna).
  let prevision: OpcionesDeLaGuia["prevision"] = null;
  let marcaDePrueba: string | null = null;
  if (usarPrevision(e.fecha, hoy) && e.lat !== null && e.lon !== null && !sinRed) {
    const conClave = claveOpenMeteo() !== null;
    if (conClave || bandera("prueba-interna")) {
      const lat = e.logistica?.salida?.lat ?? e.lat;
      const lon = e.logistica?.salida?.lon ?? e.lon;
      prevision = await previsionDeLaSede(new Date())({ lat, lon, fecha: e.fecha!, hora: e.hora_salida, duracionMin: 270 });
      if (!conClave) marcaDePrueba = "Prueba interna · previsión del plan no comercial de Open-Meteo · no repartir";
      console.log(`  · previsión: ${prevision ? `${prevision.aire_min_c}–${prevision.aire_max_c} °C, WBGT ${prevision.wbgt_c}` : "sin datos"}${conClave ? "" : " (plan gratuito: PRUEBA INTERNA)"}`);
    } else {
      console.log("  · previsión: NO pedida (sin OPEN_METEO_API_KEY el plan gratuito es no comercial; --prueba-interna para probar sin repartir)");
    }
  }

  // 4. Ruta, horarios y fotos.
  const ruta = arg("gpx") ? leerGpxOficial(resolve(arg("gpx")!)) : null;
  const { fotos, aviso: avisoFotos } = leerFotos(resolve(arg("fotos") ?? join(carpetaPorDefecto(), "fotos")), clave);
  if (avisoFotos) console.log(`  · ${avisoFotos}`);

  const opciones: OpcionesDeLaGuia = {
    hoy,
    prevision,
    entorno: entorno.lugares,
    ruta,
    abiertoEn,
    fotos,
    entrenador: { nombre: arg("entrenador") ?? null, whatsapp: arg("whatsapp") ?? null, correo: arg("correo") ?? null },
  };
  if (!opciones.entrenador.whatsapp && !opciones.entrenador.correo) console.log("  · sin --whatsapp ni --correo: el cierre no lleva botón de contacto");

  // 5. Los textos: plantillas → IA (opcional) → los escritos a mano (mandan; si no pasan, se para).
  const base = guiaDeLaCarrera(e, opciones);
  const ctx = { hayCarga: false, hayPrevision: base.rasgos.prevision };
  const capas: TextosParciales[] = [];
  if (bandera("con-ia")) {
    const redactor = redactorConIa(arg("modelo"));
    const datos = { nombre: e.nombre, ciudad: e.ciudad, fecha: e.fecha, distancia: base.carrera.distancia_texto, circuito: base.carrera.tipo_circuito, hora_salida: e.hora_salida, corredores: e.participantes_aprox, sello: e.sello };
    const ia = await textosDeLaIa(redactor, datos, base.rasgos, base.marcadores, base.plantillas, ctx);
    console.log(`  · IA: ${ia.conIa ? `${ia.aplicados.length} campos aplicados, ${ia.rechazos.length} rechazados` : "sin respuesta: plantillas"}${ia.uso ? ` (${ia.uso.modelo}, ${ia.uso.entrada}+${ia.uso.salida} tokens)` : ""}`);
    if (ia.conIa) capas.push(ia.textos);
  }
  if (arg("textos")) {
    const leido = leerTextosDeFichero(JSON.parse(readFileSync(resolve(arg("textos")!), "utf8")), { clave: e.clave, edicion: e.edicion });
    if (!leido.ok) throw new Error(`--textos: ${leido.error}`);
    const prueba = aplicarTextos(base.plantillas, leido.textos, base.marcadores, ctx);
    if (prueba.rechazos.length > 0) {
      const lista = prueba.rechazos.map((r) => `  ${r.campo}: ${r.claves.join(", ")}`).join("\n");
      throw new Error(`--textos no pasa el validador (sin cifras: usa los marcadores):\n${lista}\nMarcadores de esta carrera: ${Object.keys(base.marcadores).map((m) => `{{${m}}}`).join(" ")}`);
    }
    console.log(`  · textos a mano: ${prueba.aplicados.join(", ") || "ninguno (todos vacíos)"}`);
    capas.push(leido.textos);
  }
  const guia: GuiaDeCarrera = capas.length > 0 ? guiaDeLaCarrera(e, { ...opciones, textos: capas }) : base;

  // 6. Mapas, HTML y PDF.
  const css = readFileSync(join(process.cwd(), "components", "preparacion-carrera", "guia-carrera.css"), "utf8");
  const letras = fuentesDeNexo();
  const navegador = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const hechos: string[] = [];
  try {
    for (const formato of formatos) {
      const F = FORMATOS[formato];
      const ruta0 = guia.recorrido.linea;
      const peticiones: PeticionDeMapa[] = [
        { ancho: F.px, alto: F.mapaRecorrido, puntos: guia.mapa.filter((p) => p.clase === "salida" || p.clase === "meta"), linea: ruta0, ladoMinimoM: 2200 },
        { ancho: F.px, alto: F.mapaAlrededores, puntos: guia.mapa, linea: null, ladoMinimoM: 1400 },
      ];
      const [recorrido, alrededores] = sinRed ? [null, null] : await pintarMapas(navegador, peticiones);
      const dataUri = (b: Buffer | null | undefined) => (b ? `data:image/png;base64,${b.toString("base64")}` : null);
      const cuerpo = renderToStaticMarkup(
        createElement(GuiaCarrera, {
          guia,
          formato,
          mapas: { recorrido: dataUri(recorrido), alrededores: dataUri(alrededores) },
          conRelieve: !!ruta0,
          marcaDePrueba,
          atribucionDelTiempo: guia.tiempo.origen === "prevision" ? ATRIBUCION_OPEN_METEO : null,
        }),
      );
      const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Guía de carrera · ${guia.carrera.nombre}</title><style>${letras}\n${css}</style></head><body>${cuerpo}</body></html>`;
      const base_ = join(salida, `guia-${clave}-${edicion}-${formato}`);
      writeFileSync(`${base_}.html`, html);

      const pagina = await navegador.newPage({ viewport: { width: F.px, height: Math.round((F.alto_mm / 25.4) * 96) }, deviceScaleFactor: formato === "movil" ? 2 : 1.5 });
      await pagina.setContent(html, { waitUntil: "load" });
      await pagina.evaluate(() => document.fonts.ready);
      const desbordadas = await pagina.$$eval(".hoja", (hs) =>
        hs.map((h) => ({ hoja: h.getAttribute("data-hoja"), sobra: Math.max(0, (h.querySelector(".hoja-dentro")?.scrollHeight ?? 0) + (h.classList.contains("sin-margen") ? 0 : (h.querySelector(".pie")?.clientHeight ?? 0)) - h.clientHeight) })).filter((x) => x.sobra > 2),
      );
      for (const d of desbordadas) console.warn(`  ! ${formato}: la hoja «${d.hoja}» desborda ${d.sobra} px`);
      await pagina.pdf({ path: `${base_}.pdf`, width: `${F.ancho_mm}mm`, height: `${F.alto_mm}mm`, printBackground: true, margin: { top: "0", right: "0", bottom: "0", left: "0" } });
      hechos.push(`${base_}.pdf`);

      const capturas = arg("capturas");
      if (capturas) {
        mkdirSync(resolve(capturas), { recursive: true });
        const hojas = await pagina.$$(".hoja");
        for (let i = 0; i < hojas.length; i++) {
          const nombre = await hojas[i]!.getAttribute("data-hoja");
          await hojas[i]!.screenshot({ path: join(resolve(capturas), `${clave}-${edicion}-${formato}-${String(i + 1).padStart(2, "0")}-${nombre}.png`) });
        }
      }
      await pagina.close();
    }
  } finally {
    await navegador.close();
  }
  if (guia.rechazos.length > 0) console.log(`  · textos de la IA rechazados por el validador: ${guia.rechazos.map((r) => r.campo).join(", ")}`);
  console.log(`\n${hechos.map((h) => `→ ${h}`).join("\n")}`);
}

main().catch((x) => {
  console.error(x instanceof Error ? x.message : x);
  process.exit(1);
});
