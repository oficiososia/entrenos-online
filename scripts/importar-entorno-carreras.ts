/**
 * scripts/importar-entorno-carreras.ts — CARGA el ENTORNO de las carreras del
 * catálogo (hoteles, supermercados, atracciones, farmacias, urgencias,
 * estaciones, aparcamientos, fuentes y parques) desde OpenStreetMap (Overpass
 * API) en `carreras_entorno` (migración 20261128100000).
 *
 * DESDE DÓNDE: la SALIDA (`logistica.salida.lat/lon`, que pone
 * `npm run catalogo-carreras:importar -- --coordenadas`) si la carrera la
 * tiene; si no, la SEDE (`lat/lon`, el centro de la ciudad). Cada fila lo
 * guarda en `referencia`. Al recargar con la salida ya puesta, el upsert
 * cambia distancia y referencia de las mismas filas (la referencia no va en
 * la clave única).
 *
 * LA PIEZA QUE CONVIERTE: `lib/preparacion-carrera/entorno.ts` (consulta,
 * mapeo, distancia, los N más cercanos, cifras), con sus tests. Aquí solo hay
 * leer el catálogo, preguntar a Overpass y escribir.
 *
 * IDEMPOTENTE: `upsert` por la clave única (carrera, objeto de OSM, tipo), con
 * el MISMO `actualizado_at` para toda esta carga (`ahora`, uno por ejecución).
 * NO BORRA lo que ya no sale (sería un delete): esas filas se quedan con su
 * `actualizado_at` viejo, y los lectores se quedan con la última carga de cada
 * tipo (`filasDeLaUltimaCarga`, entorno-del-informe.ts).
 *
 * RESPETO A OVERPASS (instancia pública, gratis): 1 petición por segundo como
 * mucho, un User-Agent propio sin datos personales, y al primer 429/5xx (o un
 * 200 con «runtime error») SE PARA: no se insiste. Lo escrito hasta ahí queda.
 *
 * LICENCIA: datos de OpenStreetMap (ODbL). Lo que los muestre lleva
 * «© OpenStreetMap contributors».
 *
 * Credenciales (del entorno, nunca se imprimen): `NEXT_PUBLIC_SUPABASE_URL` y
 * `SUPABASE_SERVICE_ROLE_KEY`, como los demás scripts que escriben.
 *
 * USO (por defecto NO escribe: lee el catálogo, pregunta a Overpass y enseña
 * las cifras; no necesita que la tabla exista):
 *   npm run entorno-carreras:importar
 *   npm run entorno-carreras:importar -- --apply
 *   npm run entorno-carreras:importar -- --claves=maraton-sevilla,im-lanzarote [--edicion=2027]
 *   npm run entorno-carreras:importar -- --servidor=https://overpass-api.de/api/interpreter
 *   npm run entorno-carreras:importar -- --tipos=farmacia,urgencias    (solo esos tipos)
 */
import { createClient } from "@supabase/supabase-js";

import {
  cifras,
  consultaOverpass,
  errorDeOverpass,
  fechaDeLosDatos,
  mapearRespuesta,
  MAXIMO_POR_TIPO,
  OVERPASS_PAUSA_MS,
  OVERPASS_SERVIDOR,
  OVERPASS_TIMEOUT_S,
  OVERPASS_USER_AGENT,
  RADIO_ENTORNO_M,
  type FilaEntorno,
} from "@/lib/preparacion-carrera/entorno";
import { TABLA_DEL_ENTORNO, TIPOS_DEL_ENTORNO, type TipoDelEntorno } from "@/lib/preparacion-carrera/entorno-del-informe";
import { puntoDeSalida } from "@/lib/preparacion-carrera/logistica";
import { TABLAS_PREPARAR } from "@/lib/preparacion-carrera/modelo";

/** Las cinco del piloto (28-nov-2026). */
const PILOTO = ["maraton-sevilla", "maraton-barcelona", "maraton-valencia", "im-barcelona", "im-lanzarote"];

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const EDICION = Number(arg("edicion") ?? "2027");
const CLAVES = (arg("claves") ?? PILOTO.join(","))
  .split(",")
  .map((c) => c.trim())
  .filter(Boolean);
const SERVIDOR = arg("servidor") ?? OVERPASS_SERVIDOR;
const TIPOS: TipoDelEntorno[] = arg("tipos")
  ? arg("tipos")!
      .split(",")
      .map((t) => t.trim())
      .filter((t): t is TipoDelEntorno => (TIPOS_DEL_ENTORNO as readonly string[]).includes(t))
  : [...TIPOS_DEL_ENTORNO];
const POR_LOTE = 100;

interface Carrera {
  id: string;
  clave: string;
  nombre: string;
  ciudad: string | null;
  lat: number | null;
  lon: number | null;
  logistica?: unknown;
}

const pausa = (ms: number) => new Promise((listo) => setTimeout(listo, ms));
let ultimaPeticion = 0;

/** Una consulta a Overpass, a 1/s como mucho. Lanza (y se para todo) ante 429/5xx o un error dentro del 200. */
async function preguntar(consulta: string): Promise<unknown> {
  const espera = ultimaPeticion + OVERPASS_PAUSA_MS - Date.now();
  if (espera > 0) await pausa(espera);
  ultimaPeticion = Date.now();
  const r = await fetch(SERVIDOR, {
    method: "POST",
    headers: { "User-Agent": OVERPASS_USER_AGENT, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
    body: new URLSearchParams({ data: consulta }).toString(),
    signal: AbortSignal.timeout((OVERPASS_TIMEOUT_S + 15) * 1000),
  });
  ultimaPeticion = Date.now();
  if (r.status === 429 || r.status >= 500) throw new Error(`Overpass respondió ${r.status}: se para la carga (la instancia pública no admite insistir).`);
  if (!r.ok) throw new Error(`Overpass respondió ${r.status} (¿falta el User-Agent? sin él da 406): se para la carga.`);
  const json: unknown = await r.json();
  const fallo = errorDeOverpass(json);
  if (fallo) throw new Error(`Overpass devolvió 200 pero con error («${fallo}»): se para la carga; esa respuesta no es «no hay nada».`);
  return json;
}

const km = (m: number | null) => (m === null ? "—" : m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);

async function main(): Promise<void> {
  if (!Number.isInteger(EDICION) || EDICION < 2000 || EDICION > 2100) throw new Error(`--edicion no válida: ${EDICION}`);
  if (CLAVES.length === 0) throw new Error("--claves vacío");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const sb = createClient(url, key, { auth: { persistSession: false } });

  if (TIPOS.length === 0) throw new Error(`--tipos sin ninguno válido (${TIPOS_DEL_ENTORNO.join(", ")})`);
  const leer = (columnas: string) => sb.from(TABLAS_PREPARAR.catalogo).select(columnas).eq("edicion", EDICION).in("clave", CLAVES);
  // Con `logistica` si la columna ya existe (migración 20261128100000); si no, todo desde la sede.
  let { data, error } = await leer("id, clave, nombre, ciudad, lat, lon, logistica");
  const conLogistica = !error;
  if (error) ({ data, error } = await leer("id, clave, nombre, ciudad, lat, lon"));
  if (error) throw new Error(`No se ha podido leer el catálogo: ${error.code} ${error.message}`);
  const porClave = new Map(((data ?? []) as unknown as Carrera[]).map((c) => [c.clave, c]));

  // ¿Existe ya la tabla? (en seco no hace falta; con --apply, sí).
  const t = await sb.from(TABLA_DEL_ENTORNO).select("id", { count: "exact", head: true });
  const tablaExiste = !t.error;
  if (APPLY && !tablaExiste) throw new Error(`La tabla ${TABLA_DEL_ENTORNO} no existe (¿migración 20261128100000 aplicada?): ${t.error?.code} ${t.error?.message}`);

  console.log(
    `Edición ${EDICION} · ${CLAVES.length} carreras · servidor ${SERVIDOR}\n` +
      `Radio y tope: ${TIPOS.map((tipo) => `${tipo} ${km(RADIO_ENTORNO_M[tipo])}/${MAXIMO_POR_TIPO[tipo]}`).join(" · ")}` +
      `${tablaExiste ? "" : `\n(La tabla ${TABLA_DEL_ENTORNO} aún no existe: en seco no importa.)`}` +
      `${conLogistica ? "" : "\n(La columna carreras_catalogo.logistica aún no existe: todo se mide desde la sede.)"}\n`,
  );

  const todas: FilaEntorno[] = [];
  const resumen: Array<{ clave: string; tipo: TipoDelEntorno; enElRadio: number; c: ReturnType<typeof cifras>; referencia: string }> = [];
  let fechaOsm: string | null = null;
  let paradaPor: string | null = null;

  fuera: for (const clave of CLAVES) {
    const c = porClave.get(clave);
    if (!c) {
      console.log(`? ${clave}: no está en el catálogo (edición ${EDICION})`);
      continue;
    }
    if (c.lat === null || c.lon === null) {
      console.log(`? ${clave}: sin coordenadas (npm run catalogo-carreras:importar -- --coordenadas)`);
      continue;
    }
    const salida = puntoDeSalida(c.logistica);
    const desde = salida ? { ...salida, referencia: "salida" as const } : { lat: c.lat, lon: c.lon, referencia: "sede" as const };
    console.log(
      `${c.clave} · ${c.nombre} · desde la ${desde.referencia === "salida" ? "SALIDA" : `sede ${c.ciudad ?? "?"}`} (${desde.lat.toFixed(4)}, ${desde.lon.toFixed(4)})`,
    );
    for (const tipo of TIPOS) {
      let json: unknown;
      try {
        json = await preguntar(consultaOverpass(tipo, desde.lat, desde.lon));
      } catch (e) {
        paradaPor = e instanceof Error ? e.message : String(e);
        break fuera;
      }
      fechaOsm ??= fechaDeLosDatos(json);
      const r = mapearRespuesta(json, tipo, { id: c.id, ...desde });
      const cf = cifras(r.filas);
      resumen.push({ clave, tipo, enElRadio: r.enElRadio, c: cf, referencia: desde.referencia });
      todas.push(...r.filas);
      const reparto = Object.entries(cf.porSubtipo)
        .sort((a, b) => b[1] - a[1])
        .map(([s, n]) => `${s} ${n}`)
        .join(", ");
      console.log(
        `  ${tipo.padEnd(12)} ${String(cf.encontrados).padStart(2)} de ${String(r.enElRadio).padStart(3)} en el radio · ${cf.conWeb} con web · ${cf.conWikidata} con wikidata · mediana ${km(cf.medianaDistanciaM)}` +
          `${r.repetidas ? ` · ${r.repetidas} repetidos` : ""}${reparto ? `  [${reparto}]` : ""}`,
      );
      console.log(`               ${r.filas.slice(0, 3).map((f) => `${f.nombre} (${km(f.distancia_m)})`).join(" · ")}`);
    }
  }

  // Tabla final: un tipo por fila, una carrera por columna.
  const claves = [...new Set(resumen.map((r) => r.clave))];
  console.log(`\nResumen (guardados/en el radio · con web · mediana de distancia)${fechaOsm ? ` · datos de OSM del ${fechaOsm}` : ""}`);
  console.log(`  ${"".padEnd(13)}${claves.map((k) => `${k} (${resumen.find((r) => r.clave === k)!.referencia})`.padEnd(28)).join("")}`);
  for (const tipo of TIPOS) {
    const celdas = claves.map((clave) => {
      const r = resumen.find((x) => x.clave === clave && x.tipo === tipo);
      return (r ? `${r.c.encontrados}/${r.enElRadio} · ${r.c.conWeb} web · ${km(r.c.medianaDistanciaM)}` : "—").padEnd(28);
    });
    console.log(`  ${tipo.padEnd(13)}${celdas.join("")}`);
  }
  console.log(`  Total: ${todas.length} filas`);

  if (paradaPor) console.error(`\n✗ ${paradaPor}`);

  if (!APPLY) {
    console.log(`\nEN SECO: no se ha escrito nada. Para escribir: -- --apply`);
    if (paradaPor) process.exit(1);
    return;
  }
  const ahora = new Date().toISOString();
  let escritas = 0;
  for (let i = 0; i < todas.length; i += POR_LOTE) {
    const lote = todas.slice(i, i + POR_LOTE).map((f) => ({ ...f, actualizado_at: ahora }));
    const w = await sb.from(TABLA_DEL_ENTORNO).upsert(lote, { onConflict: "carrera_id,osm_tipo,osm_id,tipo" });
    if (w.error) throw new Error(`Falló el lote ${i / POR_LOTE + 1}: ${w.error.code} ${w.error.message}`);
    escritas += lote.length;
  }
  console.log(`\nEscritas ${escritas} filas (upsert; no se borra nada: lo que ya no sale se queda con su actualizado_at anterior a ${ahora}).`);
  if (paradaPor) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
