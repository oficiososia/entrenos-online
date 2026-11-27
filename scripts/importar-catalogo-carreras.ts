/**
 * scripts/importar-catalogo-carreras.ts — CARGA los ficheros de datos del
 * calendario (docs/specs/preparar-carrera/datos/medias-maratones-espana-2027.json
 * y triatlones-2027.json) en el CATÁLOGO COMÚN `carreras_catalogo` (migración
 * 20261127100000).
 *
 * LA PIEZA QUE CONVIERTE: `catalogoDesdeJson` (lib/preparacion-carrera/
 * catalogo-desde-json.ts), probada contra los dos ficheros reales. Aquí solo
 * hay leer, comparar con lo que ya hay y escribir.
 *
 * IDEMPOTENTE: `upsert` por la clave estable (`clave`, `edicion`). Una fila
 * igual no se toca; una que cambia se actualiza ENTERA con lo del fichero
 * (también `fuentes`); no borra nada que no venga en el fichero. Lo que un
 * entrenador escribió a mano en una fila (descripción, normativa, lat/lon,
 * `verificado_at`) NO lo pisa: esas columnas no van en la fila del fichero.
 *
 * Credenciales (del entorno, nunca se imprimen): `NEXT_PUBLIC_SUPABASE_URL` y
 * `SUPABASE_SERVICE_ROLE_KEY`, como los demás scripts que escriben.
 *
 * USO (por defecto NO escribe: lee, compara y enseña nuevas / cambian / iguales):
 *   npm run catalogo-carreras:importar
 *   npm run catalogo-carreras:importar -- --apply
 *   npm run catalogo-carreras:importar -- --fichero=<ruta.json> [--edicion=2027]
 *   npm run catalogo-carreras:importar -- --sin-base     (solo valida los ficheros)
 *   npm run catalogo-carreras:importar -- --coordenadas [--apply]
 *       rellena `lat`/`lon` de las filas que NO las tienen con el geocoding de
 *       Open-Meteo (`lib/preparacion-carrera/coordenadas.ts`): hace falta
 *       `OPEN_METEO_API_KEY` (el gratuito es solo no comercial). Nunca pisa unas
 *       coordenadas ya puestas; en seco enseña lo que pondría.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";

import { claveOpenMeteo } from "@/lib/meteo/open-meteo";
import { catalogoDesdeJson, columnasQueCambian, type FilaDelCatalogo } from "@/lib/preparacion-carrera/catalogo-desde-json";
import { elegirSede, puedeGeocodificar, urlDeLaSede } from "@/lib/preparacion-carrera/coordenadas";
import { TABLAS_PREPARAR } from "@/lib/preparacion-carrera/modelo";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const SIN_BASE = process.argv.includes("--sin-base");
const COORDENADAS = process.argv.includes("--coordenadas");
const EDICION = Number(arg("edicion") ?? "2027");
const DATOS = path.resolve(process.cwd(), "docs/specs/preparar-carrera/datos");
const FICHEROS = arg("fichero")
  ? [path.resolve(arg("fichero")!)]
  : [path.join(DATOS, "medias-maratones-espana-2027.json"), path.join(DATOS, "triatlones-2027.json")];
const POR_LOTE = 50;

function leerFicheros(): FilaDelCatalogo[] {
  const todas: FilaDelCatalogo[] = [];
  let errores = 0;
  for (const ruta of FICHEROS) {
    const nombre = path.basename(ruta);
    const r = catalogoDesdeJson(JSON.parse(readFileSync(ruta, "utf8")), EDICION, nombre);
    if (r.errores.length > 0) {
      errores += r.errores.length;
      console.error(`✗ ${nombre}:`);
      for (const e of r.errores) console.error(`    ${e}`);
      continue;
    }
    console.log(`· ${nombre}: ${r.filas.length} carreras`);
    todas.push(...r.filas);
  }
  const claves = new Set<string>();
  for (const f of todas) {
    if (claves.has(f.clave)) {
      errores++;
      console.error(`✗ la clave «${f.clave}» sale en dos ficheros`);
    }
    claves.add(f.clave);
  }
  if (errores > 0) {
    console.error(`\n${errores} error(es): no se importa nada. Arregla el fichero y vuelve a pasarlo.`);
    process.exit(1);
  }
  return todas;
}

async function main(): Promise<void> {
  if (!Number.isInteger(EDICION) || EDICION < 2000 || EDICION > 2100) throw new Error(`--edicion no válida: ${EDICION}`);
  const filas = leerFicheros();
  if (SIN_BASE) {
    console.log(`\nFicheros válidos: ${filas.length} carreras de la edición ${EDICION}. (--sin-base: no se ha mirado la base)`);
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const sb = createClient(url, key, { auth: { persistSession: false } });

  const { data: existentes, error } = await sb
    .from(TABLAS_PREPARAR.catalogo)
    .select("*")
    .eq("edicion", EDICION)
    .in("clave", filas.map((f) => f.clave));
  if (error) throw new Error(`No se ha podido leer el catálogo (¿migración 20261127100000 aplicada?): ${error.code} ${error.message}`);
  const porClave = new Map((existentes ?? []).map((e) => [String(e.clave), e as Record<string, unknown>]));

  const nuevas: FilaDelCatalogo[] = [];
  const cambian: Array<{ fila: FilaDelCatalogo; columnas: string[] }> = [];
  let iguales = 0;
  for (const f of filas) {
    const e = porClave.get(f.clave);
    if (!e) nuevas.push(f);
    else {
      const columnas = columnasQueCambian(f, e);
      if (columnas.length > 0) cambian.push({ fila: f, columnas });
      else iguales++;
    }
  }

  console.log(`\nEdición ${EDICION}: ${nuevas.length} nuevas · ${cambian.length} cambian · ${iguales} iguales`);
  for (const f of nuevas.slice(0, 15)) console.log(`  + ${f.clave}  ${f.fecha ?? "(sin fecha)"}  ${f.nombre}`);
  if (nuevas.length > 15) console.log(`  + … y ${nuevas.length - 15} más`);
  for (const c of cambian) console.log(`  ~ ${c.fila.clave}: ${c.columnas.join(", ")}`);

  const escribir = [...nuevas, ...cambian.map((c) => c.fila)];
  if (!APPLY) {
    console.log(`\nEN SECO: no se ha escrito nada. Para escribir: -- --apply`);
    return;
  }
  for (let i = 0; i < escribir.length; i += POR_LOTE) {
    const lote = escribir.slice(i, i + POR_LOTE);
    const r = await sb.from(TABLAS_PREPARAR.catalogo).upsert(lote, { onConflict: "clave,edicion" });
    if (r.error) throw new Error(`Falló el lote ${i / POR_LOTE + 1}: ${r.error.code} ${r.error.message}`);
  }
  console.log(`\nEscritas ${escribir.length} filas (${nuevas.length} nuevas, ${cambian.length} actualizadas).`);
}

/** `--coordenadas`: lat/lon de las filas de la edición que no las tienen (nunca pisa las puestas). */
async function coordenadas(): Promise<void> {
  const clave = claveOpenMeteo();
  const puede = puedeGeocodificar(clave);
  if (!puede.ok) throw new Error(puede.motivo);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await sb.from(TABLAS_PREPARAR.catalogo).select("id, clave, ciudad, provincia, pais").eq("edicion", EDICION).is("lat", null);
  if (error) throw new Error(`No se ha podido leer el catálogo: ${error.code} ${error.message}`);
  const filas = (data ?? []) as Array<{ id: string; clave: string; ciudad: string | null; provincia: string | null; pais: string }>;
  console.log(`Edición ${EDICION}: ${filas.length} sin coordenadas.`);
  let puestas = 0;
  for (const f of filas) {
    const u = f.ciudad ? urlDeLaSede(f.ciudad, f.pais, clave) : null;
    if (!u) {
      console.log(`  ? ${f.clave}: sin ciudad o país «${f.pais}» fuera de la tabla`);
      continue;
    }
    const r = await fetch(u, { signal: AbortSignal.timeout(15_000) });
    const sede = r.ok ? elegirSede(await r.json(), f.pais, f.provincia) : null;
    if (!sede) {
      console.log(`  ? ${f.clave}: «${f.ciudad}» no encontrada`);
      continue;
    }
    console.log(`  ${APPLY ? "✓" : "·"} ${f.clave}: ${sede.nombre} (${sede.zona ?? f.pais}) ${sede.lat}, ${sede.lon}`);
    if (APPLY) {
      const w = await sb.from(TABLAS_PREPARAR.catalogo).update({ lat: sede.lat, lon: sede.lon }).eq("id", f.id).is("lat", null);
      if (w.error) throw new Error(`No se ha podido escribir ${f.clave}: ${w.error.code} ${w.error.message}`);
      puestas++;
    }
    await new Promise((listo) => setTimeout(listo, 200));
  }
  console.log(APPLY ? `Puestas ${puestas} coordenadas.` : "EN SECO: no se ha escrito nada. Para escribir: -- --coordenadas --apply");
}

(COORDENADAS ? coordenadas() : main()).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
