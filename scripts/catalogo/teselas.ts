/**
 * scripts/catalogo/teselas.ts — EL CLIENTE DE OPENFREEMAP DEL SCRIPT DEL CATÁLOGO
 * (docs/specs/preparar-carrera/MAPA-RECORRIDO.md §2): lee el estilo claro
 * (`ESTILOS_DEL_MAPA.claro` de `lib/mapa/proveedores.ts`, un proveedor, un sitio), su
 * TileJSON y de ahí la plantilla de las teselas vectoriales, y las pide CUMPLIENDO SUS
 * CONDICIONES (openfreemap.org y /tos, 29-11-2026: una descarga «offline» iniciada por
 * una persona, ≤ 3.000 teselas y ≤ 50 MB, ≤ 4 peticiones a la vez, User-Agent propio):
 *
 *   · DE UNA EN UNA (nunca en paralelo) y con una pausa entre peticiones;
 *   · con un User-Agent propio (`MAPA_USER_AGENT` del entorno o uno genérico);
 *   · con CACHÉ EN DISCO (`<salida>/cache-teselas/`): repetir la pasada no pide nada;
 *   · con TOPE por pasada (`--tope-teselas`, como mucho `TOPE_DE_OPENFREEMAP`) y de
 *     50 MB: al llegar, para y lo dice (la pasada sigue sin más mapas).
 *
 * Solo lo usa `scripts/catalogo/perfiles-de-desnivel.ts`. Las apps no piden teselas.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

import { ESTILOS_DEL_MAPA } from "@/lib/mapa/proveedores";

/** Lo que permite OpenFreeMap por descarga (sus condiciones, 29-11-2026). */
export const TOPE_DE_OPENFREEMAP = { teselas: 3_000, bytes: 50 * 1024 * 1024 } as const;
const PAUSA_MS = 150;
const USER_AGENT_POR_DEFECTO = "guia-de-carrera-mapas/1.0 (descarga puntual de teselas para un PDF)";

export interface ClienteDeTeselas {
  /** El estilo (para sus colores). */
  estilo: unknown;
  /** La plantilla `…/{z}/{x}/{y}.pbf` (con la versión de los datos). */
  plantilla: string;
  /** La tesela ya descomprimida; vacía si no hay datos (mar abierto). Lanza si se pasa del tope. */
  pedir(z: number, x: number, y: number): Promise<Uint8Array>;
  readonly pedidas: number;
  readonly deCache: number;
  readonly bytes: number;
}

const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function json(url: string, ua: string): Promise<unknown> {
  const r = await fetch(url, { headers: { "User-Agent": ua, Accept: "application/json" } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

export async function clienteDeTeselas(o: { carpeta: string; tope: number }): Promise<ClienteDeTeselas> {
  const ua = process.env.MAPA_USER_AGENT?.trim() || USER_AGENT_POR_DEFECTO;
  const tope = Math.min(Math.max(0, Math.floor(o.tope)), TOPE_DE_OPENFREEMAP.teselas);
  mkdirSync(o.carpeta, { recursive: true });

  const rutaEstilo = join(o.carpeta, "estilo.json");
  const estilo = existsSync(rutaEstilo) ? JSON.parse(readFileSync(rutaEstilo, "utf8")) : await json(ESTILOS_DEL_MAPA.claro, ua);
  writeFileSync(rutaEstilo, JSON.stringify(estilo));
  const fuente = (estilo as { sources?: Record<string, { type?: string; url?: string; tiles?: string[] }> }).sources?.openmaptiles;
  let plantilla = fuente?.tiles?.[0] ?? null;
  if (!plantilla && fuente?.url) {
    const rutaTj = join(o.carpeta, "tilejson.json");
    const tj = (existsSync(rutaTj) ? JSON.parse(readFileSync(rutaTj, "utf8")) : await json(fuente.url, ua)) as { tiles?: string[] };
    writeFileSync(rutaTj, JSON.stringify(tj));
    plantilla = tj.tiles?.[0] ?? null;
  }
  if (!plantilla || !/^https:\/\/tiles\.openfreemap\.org\/.+\{z\}\/\{x\}\/\{y\}/.test(plantilla)) throw new Error(`el estilo de OpenFreeMap no trae una plantilla de teselas reconocible (${plantilla})`);
  const carpetaTeselas = join(o.carpeta, plantilla.replace(/^https:\/\//, "").replace(/\{z\}.*$/, "").replace(/[^a-z0-9._-]+/gi, "_"));

  let pedidas = 0;
  let deCache = 0;
  let bytes = 0;
  return {
    estilo,
    plantilla,
    get pedidas() {
      return pedidas;
    },
    get deCache() {
      return deCache;
    },
    get bytes() {
      return bytes;
    },
    async pedir(z, x, y) {
      const ruta = join(carpetaTeselas, String(z), String(x), `${y}.pbf`);
      let crudo: Uint8Array;
      if (existsSync(ruta)) {
        deCache++;
        crudo = readFileSync(ruta);
      } else {
        if (pedidas >= tope) throw new Error(`tope de teselas de la pasada (${tope}) alcanzado: repite con otras --claves (cada pasada es una descarga)`);
        if (bytes >= TOPE_DE_OPENFREEMAP.bytes) throw new Error("50 MB de teselas en esta pasada: repite con otras --claves");
        if (pedidas > 0) await espera(PAUSA_MS);
        pedidas++;
        const url = plantilla!.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
        const r = await fetch(url, { headers: { "User-Agent": ua } });
        if (r.status === 204 || r.status === 404) crudo = new Uint8Array(0);
        else if (!r.ok) throw new Error(`tesela ${z}/${x}/${y}: HTTP ${r.status}`);
        else crudo = new Uint8Array(await r.arrayBuffer());
        bytes += crudo.length;
        mkdirSync(join(carpetaTeselas, String(z), String(x)), { recursive: true });
        writeFileSync(ruta, crudo);
      }
      return crudo.length > 2 && crudo[0] === 0x1f && crudo[1] === 0x8b ? new Uint8Array(gunzipSync(crudo)) : crudo;
    },
  };
}
