/**
 * scripts/guia-carrera/fotos.ts — DESCARGA las fotos de la guía de carrera
 * (docs/specs/preparar-carrera/GUIA-CARRERA.md §6 bis) desde Wikimedia
 * Commons, con su autor, su licencia y su página de origen, a una carpeta
 * FUERA del repo. Se puede repetir: lo ya bajado no se vuelve a pedir.
 *
 * QUÉ FOTOS: las de `lib/preparacion-carrera/fotos-de-la-guia.json` (la misma
 * lista que pinta la app, `fotos-de-la-guia.ts`): las del LUGAR de cada
 * carrera; sin ellas, ninguna (portada neutra, nunca una genérica). Solo Commons (su API no
 * pide clave; Unsplash y Pexels sí y sus condiciones de API no permiten bajar
 * sin ella) y SOLO con licencias que permiten el uso comercial
 * (`LICENCIAS_ADMITIDAS`): una foto con otra licencia se SALTA y se dice.
 * Nunca fotos del organizador ni de webs de carreras.
 *
 * Respeto a Wikimedia: User-Agent propio sin datos personales, una petición
 * cada medio segundo, miniatura de 2000 px (no el original).
 *
 * USO:
 *   npx tsx scripts/guia-carrera/fotos.ts --clave=maraton-sevilla [--carpeta=<dir>] [--ancho=2000]
 * Deja `<carpeta>/<clave>/NN.jpg` y `<carpeta>/<clave>/fotos.json` (créditos),
 * que lee `generar.ts --fotos=<carpeta>`.
 *
 *   npx tsx scripts/guia-carrera/fotos.ts --creditos
 * Rehace `creditos` en `fotos-de-la-guia.json` (autor, licencia, página y la
 * miniatura pública de 1280 px que pinta la app) para TODAS las fotos de la
 * lista, sin descargar ninguna. Se lanza al añadir una foto a la lista.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { titulosDeLaCarrera, type ManifiestoDeFotos } from "@/lib/preparacion-carrera/fotos-de-la-guia";
import type { FotoDeLaGuia } from "@/lib/preparacion-carrera/fotos-de-la-guia";

import { carpetaPorDefecto } from "./salida";

const MANIFIESTO = join(process.cwd(), "lib", "preparacion-carrera", "fotos-de-la-guia.json");
const USER_AGENT = "guia-carrera-fotos/1.0 (script local de un club; sin datos personales)";
const API = "https://commons.wikimedia.org/w/api.php";

/** Licencias que permiten el uso comercial con atribución (o sin ella). */
export const LICENCIAS_ADMITIDAS = /^(cc0|public domain|pd|cc by(-sa)? \d(\.\d)?|cc by(-sa)? \d\.\d [a-z]{2,})/i;

export interface CreditoDeFoto {
  archivo: string;
  titulo: string;
  autor: string;
  licencia: string;
  licencia_url: string | null;
  origen_url: string;
}

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const sinEtiquetas = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

async function json(url: string): Promise<unknown> {
  const r = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!r.ok) throw new Error(`Commons respondió ${r.status}`);
  return r.json();
}

interface InfoDeCommons {
  url: string;
  thumb: string;
  autor: string;
  licencia: string;
  licencia_url: string | null;
  pagina: string;
}

async function info(titulo: string, ancho: number): Promise<InfoDeCommons | null> {
  const q = new URLSearchParams({
    action: "query",
    format: "json",
    titles: titulo,
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiurlwidth: String(ancho),
    iiextmetadatafilter: "LicenseShortName|LicenseUrl|Artist|Credit",
  });
  const d = (await json(`${API}?${q.toString()}`)) as { query?: { pages?: Record<string, { imageinfo?: Array<Record<string, unknown>> }> } };
  const pagina = Object.values(d.query?.pages ?? {})[0];
  const ii = pagina?.imageinfo?.[0] as
    | { url: string; thumburl?: string; descriptionurl: string; extmetadata?: Record<string, { value?: string }> }
    | undefined;
  if (!ii) return null;
  const m = ii.extmetadata ?? {};
  return {
    url: ii.url,
    thumb: ii.thumburl ?? ii.url,
    autor: sinEtiquetas(m.Artist?.value ?? m.Credit?.value ?? "Autor desconocido"),
    licencia: sinEtiquetas(m.LicenseShortName?.value ?? ""),
    licencia_url: m.LicenseUrl?.value ? sinEtiquetas(m.LicenseUrl.value) : null,
    pagina: ii.descriptionurl,
  };
}

const tituloCorto = (titulo: string) => titulo.replace(/^File:/, "").replace(/\.[a-z]+$/i, "");

/** `--creditos`: el crédito y la miniatura pública de cada foto de la lista, en el manifiesto (sin descargar). */
async function rehacerCreditos(manifiesto: ManifiestoDeFotos): Promise<void> {
  const titulos = [...new Set(Object.values(manifiesto.lugares).flatMap((l) => l.fotos))];
  const creditos: Record<string, FotoDeLaGuia> = {};
  for (const titulo of titulos) {
    const datos = await info(titulo, 1280);
    await pausa(500);
    if (!datos) {
      console.log(`? ${titulo}: no está en Commons`);
      continue;
    }
    if (!LICENCIAS_ADMITIDAS.test(datos.licencia)) {
      console.log(`✗ ${titulo}: licencia «${datos.licencia}» no admitida (se salta)`);
      continue;
    }
    creditos[titulo] = { src: datos.thumb.split("?")[0]!, autor: datos.autor, licencia: datos.licencia, licencia_url: datos.licencia_url, origen_url: datos.pagina, titulo: tituloCorto(titulo) };
    console.log(`✓ ${datos.licencia} · ${datos.autor} · ${titulo}`);
  }
  writeFileSync(MANIFIESTO, `${JSON.stringify({ ...manifiesto, creditos }, null, 2)}\n`);
  console.log(`\n${Object.keys(creditos).length} créditos en ${MANIFIESTO}`);
}

async function main(): Promise<void> {
  const manifiesto = JSON.parse(readFileSync(MANIFIESTO, "utf8")) as ManifiestoDeFotos;
  if (process.argv.includes("--creditos")) return rehacerCreditos(manifiesto);
  const clave = arg("clave");
  if (!clave) throw new Error("Falta --clave=<clave del catálogo> (o --creditos)");
  const ancho = Number(arg("ancho") ?? "2000");
  const base = arg("carpeta") ?? join(carpetaPorDefecto(), "fotos");
  const titulos = titulosDeLaCarrera(clave, manifiesto);
  if (titulos.length === 0) {
    console.log(`(${clave} no tiene fotos de su lugar en la lista: la guía va con la portada neutra)`);
    return;
  }
  const carpeta = join(base, clave);
  mkdirSync(carpeta, { recursive: true });

  const creditos: CreditoDeFoto[] = [];
  let i = 0;
  for (const titulo of titulos) {
    i += 1;
    const archivo = `${String(i).padStart(2, "0")}.jpg`;
    const ruta = join(carpeta, archivo);
    const datos = await info(titulo, ancho);
    await pausa(500);
    if (!datos) {
      console.log(`? ${titulo}: no está en Commons`);
      continue;
    }
    if (!LICENCIAS_ADMITIDAS.test(datos.licencia)) {
      console.log(`✗ ${titulo}: licencia «${datos.licencia}» no admitida (se salta)`);
      continue;
    }
    if (!existsSync(ruta)) {
      const r = await fetch(datos.thumb, { headers: { "User-Agent": USER_AGENT } });
      if (!r.ok || !/^image\//.test(r.headers.get("content-type") ?? "")) {
        console.log(`✗ ${titulo}: la descarga respondió ${r.status} ${r.headers.get("content-type")}`);
        continue;
      }
      writeFileSync(ruta, Buffer.from(await r.arrayBuffer()));
      await pausa(500);
    }
    creditos.push({ archivo, titulo: tituloCorto(titulo), autor: datos.autor, licencia: datos.licencia, licencia_url: datos.licencia_url, origen_url: datos.pagina });
    console.log(`✓ ${archivo} · ${datos.licencia} · ${datos.autor} · ${datos.pagina}`);
  }
  writeFileSync(join(carpeta, "fotos.json"), JSON.stringify({ clave, fuente: "Wikimedia Commons", fotos: creditos }, null, 2));
  console.log(`\n${creditos.length} fotos en ${carpeta}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
