/**
 * ABRIR UN KMZ: un KMZ es un ZIP con un `.kml` dentro (Lanzarote publica así
 * sus tres tramos). Se lee el directorio central del ZIP y se descomprime el
 * primer `.kml` (sin compresión o con «deflate», los dos que usa Google Earth)
 * con `node:zlib`; no hace falta una dependencia para esto.
 *
 * Solo Node (lo llama `scripts/catalogo/perfiles-de-desnivel.ts`); el resto
 * del módulo del perfil es puro. Test al lado.
 */
import { inflateRawSync } from "node:zlib";

const FIN_DEL_DIRECTORIO = 0x06054b50;
const ENTRADA_DEL_DIRECTORIO = 0x02014b50;
const CABECERA_LOCAL = 0x04034b50;

/** El texto del primer `.kml` del KMZ; lanza si no es un ZIP o no trae ninguno. */
export function kmlDelKmz(zip: Uint8Array): string {
  const b = Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength);
  // El final del directorio central está en los últimos 22 bytes (+ un comentario de hasta 64 KB).
  let fin = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65_535); i--) {
    if (b.readUInt32LE(i) === FIN_DEL_DIRECTORIO) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw new Error("No es un KMZ (falta el directorio del ZIP)");
  const entradas = b.readUInt16LE(fin + 10);
  let p = b.readUInt32LE(fin + 16);
  for (let k = 0; k < entradas; k++) {
    if (b.readUInt32LE(p) !== ENTRADA_DEL_DIRECTORIO) throw new Error("KMZ dañado (directorio)");
    const metodo = b.readUInt16LE(p + 10);
    const comprimido = b.readUInt32LE(p + 20);
    const largoNombre = b.readUInt16LE(p + 28);
    const largoExtra = b.readUInt16LE(p + 30);
    const largoComentario = b.readUInt16LE(p + 32);
    const local = b.readUInt32LE(p + 42);
    const nombre = b.toString("utf8", p + 46, p + 46 + largoNombre);
    p += 46 + largoNombre + largoExtra + largoComentario;
    if (!/\.kml$/i.test(nombre)) continue;
    if (b.readUInt32LE(local) !== CABECERA_LOCAL) throw new Error("KMZ dañado (cabecera local)");
    const inicio = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const datos = b.subarray(inicio, inicio + comprimido);
    if (metodo === 0) return datos.toString("utf8");
    if (metodo === 8) return inflateRawSync(datos).toString("utf8");
    throw new Error(`KMZ con una compresión que no se lee (${metodo})`);
  }
  throw new Error("El KMZ no trae ningún .kml");
}
