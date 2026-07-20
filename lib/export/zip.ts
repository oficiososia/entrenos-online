/**
 * Escritor de ZIP PURO, sin dependencias (método "store", sin compresión).
 *
 * Por qué a mano y no una librería: `AGENTS.md` prohíbe tocar `node_modules`, y
 * el proyecto no trae `jszip`/`fflate`/`archiver`. Un ZIP por "store" (sin
 * deflate) es un formato simple y determinista — cabecera local + directorio
 * central + EOCD — y los ficheros que empaquetamos (`.zwo`/`.txt`) son XML/texto
 * diminutos donde comprimir apenas ahorraría bytes. El CRC-32 va con vectores de
 * prueba conocidos (ver zip.test.ts), que es la parte con riesgo real.
 *
 * Para qué: descargar en LOTE una semana/mesociclo como un único `.zip` en vez
 * de N ficheros sueltos (la fricción de bajar 10 ficheros para 10 sesiones es
 * justo lo que el producto quiere evitar). TrainingPeaks importa varios `.zwo` a
 * la vez, así que el coach descomprime y arrastra el lote de una.
 *
 * Solo se usa en servidor (la ruta de descarga). Usa APIs estándar
 * (Uint8Array/DataView/TextEncoder), no `Buffer`, para no atarse al runtime.
 */

/** Un fichero dentro del ZIP. */
export interface ZipEntry {
  /** Ruta/nombre dentro del archivo (p.ej. `lunes-series.zwo`). */
  name: string;
  /** Contenido (texto se codifica UTF-8). */
  data: string | Uint8Array;
}

const encoder = new TextEncoder();

/** Fecha/hora DOS fija (1980-01-01 00:00) para archivos deterministas. */
const DOS_DATE = 0x0021; // año 0 (1980), mes 1, día 1
const DOS_TIME = 0x0000;

/** Bit 11 del general-purpose flag: nombres de fichero en UTF-8. */
const FLAG_UTF8 = 0x0800;

/* -------------------------------------------------------------------------- */
/* CRC-32 (IEEE 802.3, polinomio reflejado 0xEDB88320)                        */
/* -------------------------------------------------------------------------- */

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 de un buffer de bytes. */
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/* -------------------------------------------------------------------------- */
/* Ensamblado del ZIP                                                         */
/* -------------------------------------------------------------------------- */

function toBytes(data: string | Uint8Array): Uint8Array {
  return typeof data === "string" ? encoder.encode(data) : data;
}

interface PreparedEntry {
  nameBytes: Uint8Array;
  dataBytes: Uint8Array;
  crc: number;
  offset: number;
}

/**
 * Empaqueta varias entradas en un ZIP (método store). Devuelve los bytes del
 * archivo, listos para servir como `application/zip`.
 */
export function createZip(entries: ZipEntry[]): Uint8Array {
  const prepared: PreparedEntry[] = [];
  const chunks: Uint8Array[] = [];
  let offset = 0;

  // 1. Cabeceras locales + datos.
  for (const entry of entries) {
    const nameBytes = toBytes(entry.name);
    const dataBytes = toBytes(entry.data);
    const crc = crc32(dataBytes);

    const header = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true); // firma local file header
    view.setUint16(4, 20, true); // versión necesaria (2.0)
    view.setUint16(6, FLAG_UTF8, true); // flags
    view.setUint16(8, 0, true); // método: store
    view.setUint16(10, DOS_TIME, true);
    view.setUint16(12, DOS_DATE, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, dataBytes.length, true); // tamaño comprimido
    view.setUint32(22, dataBytes.length, true); // tamaño sin comprimir
    view.setUint16(26, nameBytes.length, true);
    view.setUint16(28, 0, true); // extra field length
    header.set(nameBytes, 30);

    prepared.push({ nameBytes, dataBytes, crc, offset });
    chunks.push(header, dataBytes);
    offset += header.length + dataBytes.length;
  }

  // 2. Directorio central.
  const centralStart = offset;
  for (const p of prepared) {
    const rec = new Uint8Array(46 + p.nameBytes.length);
    const view = new DataView(rec.buffer);
    view.setUint32(0, 0x02014b50, true); // firma central directory header
    view.setUint16(4, 20, true); // versión creador
    view.setUint16(6, 20, true); // versión necesaria
    view.setUint16(8, FLAG_UTF8, true);
    view.setUint16(10, 0, true); // método: store
    view.setUint16(12, DOS_TIME, true);
    view.setUint16(14, DOS_DATE, true);
    view.setUint32(16, p.crc, true);
    view.setUint32(20, p.dataBytes.length, true);
    view.setUint32(24, p.dataBytes.length, true);
    view.setUint16(28, p.nameBytes.length, true);
    view.setUint16(30, 0, true); // extra len
    view.setUint16(32, 0, true); // comment len
    view.setUint16(34, 0, true); // disk number start
    view.setUint16(36, 0, true); // internal attrs
    view.setUint32(38, 0, true); // external attrs
    view.setUint32(42, p.offset, true); // offset de la cabecera local
    rec.set(p.nameBytes, 46);
    chunks.push(rec);
    offset += rec.length;
  }
  const centralSize = offset - centralStart;

  // 3. End Of Central Directory.
  const eocd = new Uint8Array(22);
  const view = new DataView(eocd.buffer);
  view.setUint32(0, 0x06054b50, true); // firma EOCD
  view.setUint16(4, 0, true); // nº de disco
  view.setUint16(6, 0, true); // disco del CD
  view.setUint16(8, prepared.length, true); // registros CD en este disco
  view.setUint16(10, prepared.length, true); // total registros CD
  view.setUint32(12, centralSize, true);
  view.setUint32(16, centralStart, true);
  view.setUint16(20, 0, true); // comment len
  chunks.push(eocd);
  offset += eocd.length;

  // Concatena.
  const out = new Uint8Array(offset);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}
