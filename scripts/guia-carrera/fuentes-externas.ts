/**
 * LO QUE LA GUÍA DE CARRERA LEE DE FUERA (GUIA-CARRERA.md §7): la carrera
 * (base, solo SELECT; o el fichero de datos), la sede, la salida y la meta
 * (Nominatim, si la base no las tiene), el entorno (`carreras_entorno` o
 * Overpass en vivo con `entorno.ts`) y las fotos ya bajadas. NADA se escribe
 * en la base.
 *
 * Nominatim y Overpass, como sus importadores: User-Agent propio, 1 petición
 * por segundo, y al primer error se deja esa parte sin hacer (la guía sale sin
 * ella y lo dice).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { catalogoDesdeJson } from "@/lib/preparacion-carrera/catalogo-desde-json";
import { leerEntornoDeLaCarrera } from "@/lib/preparacion-carrera/catalogo-queries";
import {
  candidatosDeLugar,
  elegirLugarOsm,
  elegirSedeOsm,
  NOMINATIM_PAUSA_MS,
  NOMINATIM_USER_AGENT,
  urlNominatim,
  urlNominatimLugar,
  zonasEsperadas,
} from "@/lib/preparacion-carrera/coordenadas";
import { consultaOverpass, errorDeOverpass, mapearRespuesta, OVERPASS_PAUSA_MS, OVERPASS_SERVIDOR, OVERPASS_TIMEOUT_S, OVERPASS_USER_AGENT } from "@/lib/preparacion-carrera/entorno";
import { lugarDeFila, type LugarDelEntorno, type TipoDelEntorno } from "@/lib/preparacion-carrera/entorno-del-informe";
import { entradaDesdeFila, type FotoDeLaGuia, type FotosDeLaGuia } from "@/lib/preparacion-carrera/guia-carrera";
import { conservarCoordenadas } from "@/lib/preparacion-carrera/logistica";
import { COLUMNA_LOGISTICA, COLUMNAS_CATALOGO, entradaDelCatalogoDeFila, TABLAS_PREPARAR, type EntradaDelCatalogo } from "@/lib/preparacion-carrera/modelo";

const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const DATOS = join(process.cwd(), "docs", "specs", "preparar-carrera", "datos");

/* ── La base (solo lectura) ──────────────────────────────────────────────── */

export function clienteDeLectura(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // La pública basta (el catálogo y el entorno son de lectura pública); la de servicio, si no hay otra. Nunca se escribe.
  const clave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && clave ? createClient(url, clave, { auth: { persistSession: false } }) : null;
}

export interface CarreraLeida {
  entrada: EntradaDelCatalogo;
  /** De dónde salió el contenido. */
  origen: "base" | "fichero";
  fichero: string | null;
  /** ¿La base tiene ya la columna `logistica`? */
  baseConLogistica: boolean;
  avisos: string[];
}

async function filaDeLaBase(sb: SupabaseClient, clave: string, edicion: number): Promise<{ fila: Record<string, unknown> | null; conLogistica: boolean; error: string | null }> {
  const pedir = (columnas: string) => sb.from(TABLAS_PREPARAR.catalogo).select(columnas).eq("clave", clave).eq("edicion", edicion).maybeSingle();
  let r = await pedir(`${COLUMNAS_CATALOGO}, ${COLUMNA_LOGISTICA}`);
  let conLogistica = true;
  if (r.error && /logistica/i.test(r.error.message ?? "")) {
    conLogistica = false;
    r = await pedir(COLUMNAS_CATALOGO);
  }
  if (r.error) return { fila: null, conLogistica, error: `${r.error.code ?? ""} ${r.error.message ?? ""}`.trim() };
  return { fila: (r.data as Record<string, unknown> | null) ?? null, conLogistica, error: null };
}

/** El fichero de datos que tiene esa carrera y edición (el de `--fichero` o, si no, el primero de `datos/` que la tenga). */
function buscarEnFicheros(clave: string, edicion: number, fichero: string | null): { fila: ReturnType<typeof catalogoDesdeJson>["filas"][number]; ruta: string; avisos: string[] } | null {
  const rutas = fichero ? [fichero] : readdirSync(DATOS).filter((f) => f.endsWith(".json")).map((f) => join(DATOS, f));
  for (const ruta of rutas) {
    const leido = catalogoDesdeJson(JSON.parse(readFileSync(ruta, "utf8")), edicion, ruta.split(/[\\/]/).at(-1)!);
    if (leido.errores.length > 0) {
      if (fichero) throw new Error(`${ruta}: ${leido.errores.slice(0, 3).join(" · ")}`);
      continue;
    }
    const fila = leido.filas.find((f) => f.clave === clave);
    if (fila) return { fila, ruta, avisos: leido.avisos.filter((a) => a.includes(fila.nombre)) };
  }
  return null;
}

export async function leerCarrera(clave: string, edicion: number, fichero: string | null, sinBase: boolean): Promise<CarreraLeida> {
  const sb = sinBase ? null : clienteDeLectura();
  const base = sb ? await filaDeLaBase(sb, clave, edicion) : { fila: null, conLogistica: false, error: "sin base" };
  const avisos: string[] = [];
  if (base.error && !sinBase) avisos.push(`la base no respondió (${base.error}): se usa el fichero`);
  const deLaBase = base.fila ? entradaDelCatalogoDeFila(base.fila) : null;
  // Con la logística en la base y sin --fichero, la base manda.
  if (deLaBase && base.conLogistica && !fichero) return { entrada: deLaBase, origen: "base", fichero: null, baseConLogistica: true, avisos };
  const delFichero = buscarEnFicheros(clave, edicion, fichero);
  if (!delFichero) {
    if (deLaBase) {
      avisos.push("la base aún no tiene la logística (migración 26) y ningún fichero de datos tiene esta carrera: sin logística");
      return { entrada: deLaBase, origen: "base", fichero: null, baseConLogistica: base.conLogistica, avisos };
    }
    throw new Error(`${clave} ${edicion}: no está ni en la base ni en los ficheros de datos`);
  }
  avisos.push(...delFichero.avisos);
  // Del fichero el contenido; de la base lo que el fichero no trae (id, sede, resumen de la normativa) y las coordenadas ya puestas.
  const entrada = entradaDesdeFila(delFichero.fila, {
    id: deLaBase?.id ?? "",
    lat: deLaBase?.lat ?? null,
    lon: deLaBase?.lon ?? null,
    descripcion: deLaBase?.descripcion ?? null,
    normativa_resumen: deLaBase?.normativa_resumen ?? null,
  });
  entrada.logistica = conservarCoordenadas(entrada.logistica, base.fila?.logistica ?? null);
  return { entrada, origen: "fichero", fichero: delFichero.ruta, baseConLogistica: base.conLogistica, avisos };
}

/* ── Nominatim: la sede, la salida y la meta ─────────────────────────────── */

let ultimaNominatim = 0;
async function nominatim(url: string): Promise<unknown> {
  const espera = ultimaNominatim + NOMINATIM_PAUSA_MS - Date.now();
  if (espera > 0) await pausa(espera);
  ultimaNominatim = Date.now();
  const r = await fetch(url, { headers: { "User-Agent": NOMINATIM_USER_AGENT } });
  if (!r.ok) throw new Error(`Nominatim respondió ${r.status}`);
  return r.json();
}

/** Pone (en memoria, nunca en la base) la sede y la salida y la meta que falten. */
export async function situarCarrera(e: EntradaDelCatalogo): Promise<string[]> {
  const notas: string[] = [];
  try {
    if ((e.lat === null || e.lon === null) && e.ciudad) {
      const url = urlNominatim(e.ciudad, e.provincia, e.pais);
      const sede = url ? elegirSedeOsm(await nominatim(url), zonasEsperadas(e.provincia, e.ciudad)) : null;
      if (sede && sede.enSuZona !== false) {
        e.lat = sede.lat;
        e.lon = sede.lon;
        notas.push(`sede situada con Nominatim (${sede.nombre})`);
      } else notas.push("sede sin situar");
    }
    if (e.lat === null || e.lon === null) return notas;
    for (const b of ["salida", "meta"] as const) {
      const p = e.logistica?.[b];
      if (!p?.lugar || (p.lat !== null && p.lon !== null)) continue;
      for (const q of candidatosDeLugar(p.lugar)) {
        const url = urlNominatimLugar(q, e.ciudad, e.pais);
        if (!url) break;
        const r = elegirLugarOsm(await nominatim(url), { lat: e.lat, lon: e.lon });
        if (r.estado === "ok") {
          p.lat = r.lat;
          p.lon = r.lon;
          notas.push(`${b} situada con Nominatim («${q}»)`);
          break;
        }
      }
      if (p.lat === null) notas.push(`${b} sin situar («${p.lugar}»)`);
    }
  } catch (x) {
    notas.push(`Nominatim: ${x instanceof Error ? x.message : x} (se sigue sin situar)`);
  }
  return notas;
}

/* ── El entorno ──────────────────────────────────────────────────────────── */

/** Los tipos que pinta la guía (los demás no se piden). */
export const TIPOS_DE_LA_GUIA: TipoDelEntorno[] = ["hotel", "supermercado", "farmacia", "urgencias", "estacion"];

export async function leerEntorno(e: EntradaDelCatalogo, sinBase: boolean, sinRed: boolean): Promise<{ lugares: LugarDelEntorno[]; origen: string }> {
  const sb = sinBase ? null : clienteDeLectura();
  if (sb && e.id) {
    const r = await leerEntornoDeLaCarrera(sb, e.id);
    if (r.ok && r.datos.length > 0) return { lugares: r.datos, origen: "carreras_entorno" };
  }
  if (sinRed) return { lugares: [], origen: "sin red" };
  const salida = e.logistica?.salida;
  const desde =
    salida && salida.lat !== null && salida.lon !== null
      ? { lat: salida.lat, lon: salida.lon, referencia: "salida" as const }
      : e.lat !== null && e.lon !== null
        ? { lat: e.lat, lon: e.lon, referencia: "sede" as const }
        : null;
  if (!desde) return { lugares: [], origen: "sin coordenadas" };
  const lugares: LugarDelEntorno[] = [];
  let ultima = 0;
  for (const tipo of TIPOS_DE_LA_GUIA) {
    const espera = ultima + OVERPASS_PAUSA_MS - Date.now();
    if (espera > 0) await pausa(espera);
    ultima = Date.now();
    try {
      const r = await fetch(OVERPASS_SERVIDOR, {
        method: "POST",
        headers: { "User-Agent": OVERPASS_USER_AGENT, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
        body: new URLSearchParams({ data: consultaOverpass(tipo, desde.lat, desde.lon) }).toString(),
        signal: AbortSignal.timeout((OVERPASS_TIMEOUT_S + 15) * 1000),
      });
      if (!r.ok) throw new Error(`Overpass respondió ${r.status}`);
      const json: unknown = await r.json();
      const fallo = errorDeOverpass(json);
      if (fallo) throw new Error(`Overpass: ${fallo}`);
      for (const f of mapearRespuesta(json, tipo, { id: "", ...desde }).filas) {
        const l = lugarDeFila(f as unknown as Record<string, unknown>);
        if (l) lugares.push(l);
      }
    } catch (x) {
      console.warn(`  (entorno: ${x instanceof Error ? x.message : x}; se para aquí)`);
      break;
    }
  }
  return { lugares, origen: `OpenStreetMap en vivo (desde la ${desde.referencia})` };
}

/* ── La letra de Nexo ─────────────────────────────────────────────────────── */

/** Las dos letras de Nexo (Schibsted Grotesk, OFL; copia en `scripts/guia-carrera/fuentes/`) como `@font-face` en `data:`. */
export function fuentesDeNexo(): string {
  const f = (n: string) => join(process.cwd(), "scripts", "guia-carrera", "fuentes", n);
  const latin = f("schibsted-grotesk-latin.woff2");
  const ext = f("schibsted-grotesk-latin-ext.woff2");
  if (!existsSync(latin)) return "";
  const cara = (ruta: string, rango: string) =>
    `@font-face{font-family:"Nexo";src:url(data:font/woff2;base64,${readFileSync(ruta).toString("base64")}) format("woff2");font-weight:400 900;font-style:normal;unicode-range:${rango};}`;
  return [
    cara(latin, "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"),
    existsSync(ext) ? cara(ext, "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+A720-A7FF") : "",
  ].join("\n");
}

/* ── Las fotos (ya bajadas por fotos.ts) ─────────────────────────────────── */

export function leerFotos(carpeta: string, clave: string): { fotos: FotosDeLaGuia; aviso: string | null } {
  const dir = join(carpeta, clave);
  const indice = join(dir, "fotos.json");
  if (!existsSync(indice)) return { fotos: { portada: null, secciones: [] }, aviso: `sin fotos (npx tsx scripts/guia-carrera/fotos.ts --clave=${clave} --carpeta=${carpeta})` };
  const d = JSON.parse(readFileSync(indice, "utf8")) as { fotos: Array<{ archivo: string; titulo: string; autor: string; licencia: string; licencia_url: string | null; origen_url: string }> };
  const fotos: FotoDeLaGuia[] = d.fotos
    .filter((x) => existsSync(join(dir, x.archivo)))
    .map((x) => ({
      src: `data:image/jpeg;base64,${readFileSync(join(dir, x.archivo)).toString("base64")}`,
      autor: x.autor,
      licencia: x.licencia,
      licencia_url: x.licencia_url,
      origen_url: x.origen_url,
      titulo: x.titulo,
    }));
  return { fotos: { portada: fotos[0] ?? null, secciones: fotos.slice(1) }, aviso: null };
}
