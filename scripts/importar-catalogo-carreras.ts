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
 *       rellena `lat`/`lon` de las filas que NO las tienen: con OpenStreetMap
 *       (gratis, 1 petición/s) o, si hay `OPEN_METEO_API_KEY`, con Open-Meteo
 *       (`lib/preparacion-carrera/coordenadas.ts`). Nunca pisa unas coordenadas
 *       ya puestas ni escribe una sede que no cae donde dice la ficha; en seco
 *       enseña lo que pondría y las cifras (encontradas, comprobadas, dudosas).
 *       Después, la SALIDA y la META: `logistica.salida/meta.lugar` + ciudad con
 *       Nominatim, solo en las que tienen `lugar` y no tienen lat/lon, y solo si
 *       caen a menos de 15 km de la sede (`elegirLugarOsm`). Se guardan en la
 *       base (`logistica.salida.lat/lon`), nunca en el fichero. Y los SITIOS del
 *       mapa (consigna, cajones, puntos de encuentro: `sitiosDeLaLogistica`), con
 *       su `referencia` (o su `lugar`), igual.
 *
 * LA LOGÍSTICA (`carreras_catalogo.logistica`, migración 20261128100000): viene
 * del fichero SIN coordenadas; las que ya puso `--coordenadas` se conservan si
 * el lugar es el mismo (`conservarCoordenadas`), así reimportar no las borra.
 * Sin la migración (la columna no existe), la logística no se escribe y se avisa.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { claveOpenMeteo } from "@/lib/meteo/open-meteo";
import { catalogoDesdeJson, columnasQueCambian, conservarClimaTipico, conservarProductosRef, type FilaDelCatalogo } from "@/lib/preparacion-carrera/catalogo-desde-json";
import {
  candidatosDeCiudad,
  candidatosDeLugar,
  elegirLugarOsm,
  elegirSede,
  elegirSedeOsm,
  fuenteDeCoordenadas,
  LUGAR_MAXIMO_DE_LA_SEDE_M,
  NOMINATIM_PAUSA_MS,
  NOMINATIM_USER_AGENT,
  urlDeLaSede,
  urlNominatim,
  urlNominatimLugar,
  zonasEsperadas,
  type LugarOsm,
  type SedeOsm,
} from "@/lib/preparacion-carrera/coordenadas";
import { CLAVE_EN_EXTRA } from "@/lib/preparacion-carrera/perfil/altimetria";
import { conCoordenadas, conservarCoordenadas, logisticaDesdeJson, sitiosDeLaLogistica, type Logistica } from "@/lib/preparacion-carrera/logistica";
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
    for (const a of r.avisos) console.log(`    ! descartado: ${a}`);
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

  // ¿Existe ya la columna `logistica` (migración 20261128100000)? Sin ella, no se escribe.
  const conLogistica = !(await sb.from(TABLAS_PREPARAR.catalogo).select("logistica").limit(1)).error;
  if (!conLogistica) {
    const cuantas = filas.filter((f) => f.logistica).length;
    console.log(`\n! La columna carreras_catalogo.logistica aún no existe (migración 20261128100000 sin aplicar): ${cuantas} logísticas del fichero NO se escriben.`);
  }
  for (const f of filas) {
    // Las coordenadas de salida y meta son de la base (las puso --coordenadas): se conservan.
    f.logistica = conLogistica ? conservarCoordenadas(f.logistica, porClave.get(f.clave)?.logistica) : null;
    // El enlace de los puestos a los productos lo pone scripts/catalogo/productos-nutricion.ts: se conserva.
    f.avituallamientos = conservarProductosRef(f.avituallamientos, porClave.get(f.clave)?.avituallamientos);
    // El clima típico calculado del archivo (scripts/catalogo/clima-tipico.ts), si el fichero no trae uno: se conserva.
    Object.assign(f, conservarClimaTipico(f, porClave.get(f.clave)));
    // El perfil y la línea del mapa (`extra.altimetria`) los pone scripts/catalogo/perfiles-de-desnivel.ts: se conservan.
    const altimetria = (porClave.get(f.clave)?.extra as Record<string, unknown> | null | undefined)?.[CLAVE_EN_EXTRA];
    if (altimetria !== undefined) f.extra = { ...f.extra, [CLAVE_EN_EXTRA]: altimetria };
  }
  const paraLaBase = (f: FilaDelCatalogo): Partial<FilaDelCatalogo> => {
    if (conLogistica) return f;
    const resto: Partial<FilaDelCatalogo> = { ...f };
    delete resto.logistica;
    return resto;
  };

  const nuevas: FilaDelCatalogo[] = [];
  const cambian: Array<{ fila: FilaDelCatalogo; columnas: string[] }> = [];
  let iguales = 0;
  for (const f of filas) {
    const e = porClave.get(f.clave);
    if (!e) nuevas.push(f);
    else {
      const columnas = columnasQueCambian(f, conLogistica ? e : { ...e, logistica: null });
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
    const lote = escribir.slice(i, i + POR_LOTE).map(paraLaBase);
    const r = await sb.from(TABLAS_PREPARAR.catalogo).upsert(lote, { onConflict: "clave,edicion" });
    if (r.error) throw new Error(`Falló el lote ${i / POR_LOTE + 1}: ${r.error.code} ${r.error.message}`);
  }
  console.log(`\nEscritas ${escribir.length} filas (${nuevas.length} nuevas, ${cambian.length} actualizadas).`);
}

/** `--coordenadas`: lat/lon de las filas de la edición que no las tienen (nunca pisa las puestas). */
async function coordenadas(): Promise<void> {
  const clave = claveOpenMeteo();
  const fuente = fuenteDeCoordenadas(clave);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await sb.from(TABLAS_PREPARAR.catalogo).select("id, clave, ciudad, provincia, pais").eq("edicion", EDICION).is("lat", null);
  if (error) throw new Error(`No se ha podido leer el catálogo: ${error.code} ${error.message}`);
  const filas = (data ?? []) as Array<{ id: string; clave: string; ciudad: string | null; provincia: string | null; pais: string }>;
  console.log(`Edición ${EDICION}: ${filas.length} sin coordenadas · fuente: ${fuente === "osm" ? "OpenStreetMap (Nominatim)" : "Open-Meteo (clave de pago)"}`);
  const cuenta = { encontradas: 0, comprobadas: 0, fueraDeSuZona: 0, sinComprobar: 0, noEncontradas: 0, sinCiudad: 0, puestas: 0 };
  const dudosas: string[] = [];
  for (const f of filas) {
    if (!f.ciudad) {
      cuenta.sinCiudad++;
      console.log(`  ? ${f.clave}: sin ciudad`);
      continue;
    }
    const sede = fuente === "osm" ? await sedeOsm(f.ciudad, f.provincia, f.pais) : await sedeOpenMeteo(f.ciudad, f.provincia, f.pais, clave);
    if (!sede) {
      cuenta.noEncontradas++;
      console.log(`  ? ${f.clave}: «${f.ciudad}» (${f.provincia ?? f.pais}) no encontrada`);
      continue;
    }
    cuenta.encontradas++;
    if (sede.enSuZona === true) cuenta.comprobadas++;
    else if (sede.enSuZona === false) {
      cuenta.fueraDeSuZona++;
      dudosas.push(`${f.clave}: pedía «${f.ciudad}»${f.provincia ? ` (${f.provincia})` : ""}, salió ${sede.nombre} (${sede.zona ?? "?"})`);
    } else cuenta.sinComprobar++;
    // Fuera de donde dice la ficha NO se escribe: mejor sin coordenadas que con las de otro sitio.
    const escribe = APPLY && sede.enSuZona !== false;
    console.log(`  ${escribe ? "✓" : "·"} ${f.clave}: ${sede.nombre} (${sede.zona ?? f.pais}) ${sede.lat.toFixed(4)}, ${sede.lon.toFixed(4)}${sede.enSuZona === false ? "  ← NO CAE DONDE DICE LA FICHA" : ""}`);
    if (escribe) {
      const w = await sb.from(TABLAS_PREPARAR.catalogo).update({ lat: sede.lat, lon: sede.lon }).eq("id", f.id).is("lat", null);
      if (w.error) throw new Error(`No se ha podido escribir ${f.clave}: ${w.error.code} ${w.error.message}`);
      cuenta.puestas++;
    }
  }
  const pct = (n: number) => (filas.length ? `${Math.round((100 * n) / filas.length)} %` : "—");
  console.log(`
Encontradas ${cuenta.encontradas}/${filas.length} (${pct(cuenta.encontradas)}) · comprobadas ${cuenta.comprobadas} · sin con qué comprobar ${cuenta.sinComprobar} · NO caen donde dice la ficha ${cuenta.fueraDeSuZona} · no encontradas ${cuenta.noEncontradas} · sin ciudad ${cuenta.sinCiudad}`);
  for (const d of dudosas) console.log(`  ! ${d}`);
  console.log(APPLY ? `Puestas ${cuenta.puestas} coordenadas (las que no caen donde dice la ficha, no).` : "EN SECO: no se ha escrito nada. Para escribir: -- --coordenadas --apply");
  await salidaYMeta(sb);
}

/**
 * La salida y la meta de `logistica`: las que tienen `lugar` y no lat/lon, con
 * Nominatim (1 petición/s), solo si caen a menos de 15 km de la sede. Se
 * escriben en la base (nunca en el fichero) y sin tocar lo demás de la logística.
 */
async function salidaYMeta(sb: SupabaseClient): Promise<void> {
  const { data, error } = await sb
    .from(TABLAS_PREPARAR.catalogo)
    .select("id, clave, ciudad, pais, lat, lon, logistica")
    .eq("edicion", EDICION)
    .not("logistica", "is", null);
  if (error) {
    console.log(`\nSalida y meta: no se ha podido leer la logística (¿migración 20261128100000 aplicada?): ${error.code} ${error.message}`);
    return;
  }
  const filas = (data ?? []) as Array<{ id: string; clave: string; ciudad: string | null; pais: string; lat: number | null; lon: number | null; logistica: unknown }>;
  console.log(`\nSalida y meta (edición ${EDICION}): ${filas.length} carreras con logística · a menos de ${LUGAR_MAXIMO_DE_LA_SEDE_M / 1000} km de la sede`);
  const cuenta = { buscadas: 0, encontradas: 0, lejos: 0, noEncontradas: 0, sinSede: 0, puestas: 0 };
  for (const f of filas) {
    const logistica = logisticaDesdeJson(f.logistica).logistica;
    if (!logistica) continue;
    const nueva: Logistica = { ...logistica };
    let cambia = false;
    for (const punto of ["salida", "meta"] as const) {
      const p = logistica[punto];
      if (!p?.lugar || (p.lat !== null && p.lon !== null)) continue;
      if (f.lat === null || f.lon === null) {
        cuenta.sinSede++;
        console.log(`  ? ${f.clave} ${punto}: la carrera aún no tiene sede con la que comprobarla`);
        continue;
      }
      cuenta.buscadas++;
      const r = await lugarOsm(p.lugar, f.ciudad, f.pais, { lat: f.lat, lon: f.lon });
      if (r.estado === "ok") {
        cuenta.encontradas++;
        console.log(`  ${APPLY ? "✓" : "·"} ${f.clave} ${punto}: «${p.lugar}» → ${r.lat.toFixed(5)}, ${r.lon.toFixed(5)} (a ${(r.distanciaSedeM / 1000).toFixed(1)} km de la sede) · ${r.nombre}`);
        nueva[punto] = { ...p, lat: r.lat, lon: r.lon };
        cambia = true;
      } else if (r.estado === "lejos") {
        cuenta.lejos++;
        console.log(`  ! ${f.clave} ${punto}: «${p.lugar}» sale a ${(r.distanciaSedeM / 1000).toFixed(1)} km de la sede (${r.nombre}): NO se escribe`);
      } else {
        cuenta.noEncontradas++;
        console.log(`  ? ${f.clave} ${punto}: «${p.lugar}» no encontrado`);
      }
    }
    // Los sitios del mapa (consigna, cajones, puntos de encuentro): lo mismo, con su `referencia`.
    for (const s of sitiosDeLaLogistica(nueva)) {
      if (s.lat !== null && s.lon !== null) continue;
      if (f.lat === null || f.lon === null) {
        cuenta.sinSede++;
        continue;
      }
      cuenta.buscadas++;
      const r = await lugarOsm(s.buscar, f.ciudad, f.pais, { lat: f.lat, lon: f.lon });
      if (r.estado === "ok") {
        cuenta.encontradas++;
        console.log(`  ${APPLY ? "✓" : "·"} ${f.clave} ${s.clave}: «${s.buscar}» → ${r.lat.toFixed(5)}, ${r.lon.toFixed(5)} (a ${(r.distanciaSedeM / 1000).toFixed(1)} km de la sede) · ${r.nombre}`);
        Object.assign(nueva, conCoordenadas(nueva, s.clave, r.lat, r.lon));
        cambia = true;
      } else if (r.estado === "lejos") {
        cuenta.lejos++;
        console.log(`  ! ${f.clave} ${s.clave}: «${s.buscar}» sale a ${(r.distanciaSedeM / 1000).toFixed(1)} km de la sede (${r.nombre}): NO se escribe`);
      } else {
        cuenta.noEncontradas++;
        console.log(`  ? ${f.clave} ${s.clave}: «${s.buscar}» no encontrado`);
      }
    }
    if (cambia && APPLY) {
      const w = await sb.from(TABLAS_PREPARAR.catalogo).update({ logistica: nueva }).eq("id", f.id);
      if (w.error) throw new Error(`No se ha podido escribir la logística de ${f.clave}: ${w.error.code} ${w.error.message}`);
      cuenta.puestas++;
    }
  }
  console.log(
    `Buscadas ${cuenta.buscadas} · encontradas ${cuenta.encontradas} · a más de ${LUGAR_MAXIMO_DE_LA_SEDE_M / 1000} km ${cuenta.lejos} · no encontradas ${cuenta.noEncontradas} · sin sede ${cuenta.sinSede}`,
  );
  console.log(APPLY ? `Escrita la logística de ${cuenta.puestas} carreras.` : "EN SECO: no se ha escrito nada. Para escribir: -- --coordenadas --apply");
}

/** El lugar (y sin coletillas) con la ciudad y, si no sale nada a menos de 15 km, sin ella. */
async function lugarOsm(lugar: string, ciudad: string | null, pais: string, sede: { lat: number; lon: number }): Promise<LugarOsm> {
  let peor: LugarOsm = { estado: "no_encontrado" };
  const intentos = candidatosDeLugar(lugar).flatMap((l) => (ciudad ? [[l, ciudad], [l, null]] : [[l, null]]) as Array<[string, string | null]>);
  for (const [forma, conCiudad] of intentos) {
    const u = urlNominatimLugar(forma, conCiudad, pais);
    if (!u) return peor;
    const r = await fetch(u, { headers: { "User-Agent": NOMINATIM_USER_AGENT }, signal: AbortSignal.timeout(20_000) });
    await pausa(NOMINATIM_PAUSA_MS);
    if (!r.ok) throw new Error(`Nominatim respondió ${r.status}: se para la carga (su política no admite insistir).`);
    const elegido = elegirLugarOsm(await r.json(), sede);
    if (elegido.estado === "ok") return elegido;
    if (elegido.estado === "lejos") peor = elegido;
  }
  return peor;
}

const pausa = (ms: number) => new Promise((listo) => setTimeout(listo, ms));

/** OpenStreetMap: la ciudad (y, si es compuesta, cada parte), con la provincia y luego sin ella. */
async function sedeOsm(ciudad: string, provincia: string | null, pais: string): Promise<SedeOsm | null> {
  let dudosa: SedeOsm | null = null;
  const intentos = candidatosDeCiudad(ciudad).flatMap((c) => (provincia ? [[c, provincia], [c, null]] : [[c, null]]) as Array<[string, string | null]>);
  for (const [nombre, conProvincia] of intentos) {
    const u = urlNominatim(nombre, conProvincia, pais);
    if (!u) return null;
    const r = await fetch(u, { headers: { "User-Agent": NOMINATIM_USER_AGENT }, signal: AbortSignal.timeout(20_000) });
    await pausa(NOMINATIM_PAUSA_MS);
    if (!r.ok) throw new Error(`Nominatim respondió ${r.status}: se para la carga (su política no admite insistir).`);
    const sede = elegirSedeOsm(await r.json(), zonasEsperadas(provincia, ciudad));
    if (sede && sede.enSuZona !== false) return sede;
    dudosa ??= sede; // no cae donde dice la ficha: se sigue probando con las otras formas del nombre
  }
  return dudosa;
}

async function sedeOpenMeteo(ciudad: string, provincia: string | null, pais: string, clave: string | null): Promise<SedeOsm | null> {
  const u = urlDeLaSede(ciudad, pais, clave);
  if (!u) return null;
  const r = await fetch(u, { signal: AbortSignal.timeout(15_000) });
  await pausa(200);
  const sede = r.ok ? elegirSede(await r.json(), pais, provincia) : null;
  const esperadas = zonasEsperadas(provincia, ciudad);
  const zona = (sede?.zona ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return sede ? { ...sede, enSuZona: esperadas.length ? esperadas.some((e) => zona.includes(e)) : null } : null;
}

(COORDENADAS ? coordenadas() : main()).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
