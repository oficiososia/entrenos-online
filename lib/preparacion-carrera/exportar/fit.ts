/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/exportar/fit.ts` es su ESPEJO
 * idéntico (`npm run espejo:check` del atleta).
 *
 * UN ESCRITOR MÍNIMO DE FICHEROS .FIT (el formato abierto y gratuito de Garmin, Flexible
 * and Interoperable Data Transfer; lo leen Garmin, COROS, Wahoo, Suunto e intervals.icu).
 * Solo lo que hace falta para un ENTRENO (`file_id` tipo 5, `workout` y `workout_step`):
 * cabecera de 14 bytes con su CRC, un mensaje de DEFINICIÓN por tipo y los de DATOS,
 * todo en little-endian, y el CRC del fichero al final. Sin dependencias: el FIT SDK de
 * Garmin es gratis pero añadirlo era una dependencia para 150 líneas.
 *
 * Los números de mensaje, de campo y de tipo base son los del perfil público del FIT
 * SDK (Profile.xlsx, 21.x). Las cadenas van en UTF-8, terminadas en 0 y con su tamaño
 * fijo por campo (se cortan sin partir un carácter).
 *
 * Puro: entra la descripción, sale un `Uint8Array`. Lo usa `reloj.ts`; el test al lado
 * lo lee con un decodificador independiente (`fit-file-parser`).
 */

/** Tipos base del FIT (byte del campo en la definición). */
export const TIPO_BASE = {
  enum: 0x00,
  uint8: 0x02,
  uint16: 0x84,
  uint32: 0x86,
  string: 0x07,
  uint32z: 0x8c,
} as const;
export type TipoBase = keyof typeof TIPO_BASE;

const TAMANO: Record<TipoBase, number> = { enum: 1, uint8: 1, uint16: 2, uint32: 4, string: 0, uint32z: 4 };

/** Un campo de un mensaje: su número en el perfil, su tipo y (las cadenas) su tamaño en bytes con el 0 final. */
export interface CampoFit {
  num: number;
  tipo: TipoBase;
  /** Solo cadenas: los bytes que ocupa, con el 0 final. */
  bytes?: number;
}

/** Un tipo de mensaje: número global y sus campos (en el orden en que se escriben). */
export interface MensajeFit {
  global: number;
  campos: readonly CampoFit[];
}

/** Un mensaje de datos: los valores por número de campo (`null` = no válido). */
export type ValoresFit = Record<number, number | string | null>;

/** Los números globales que usamos (perfil del FIT SDK). */
export const MENSAJE = { file_id: 0, workout: 26, workout_step: 27 } as const;

/** Segundos entre el 1-1-1970 y el origen del FIT (31-12-1989 00:00 UTC). */
export const ORIGEN_FIT_S = 631_065_600;

/** El «no válido» de cada tipo base. */
const INVALIDO: Record<TipoBase, number> = { enum: 0xff, uint8: 0xff, uint16: 0xffff, uint32: 0xffffffff, string: 0, uint32z: 0 };

const TABLA_CRC = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];

/** El CRC-16 del FIT (el del SDK, por nibbles). */
export function crcFit(bytes: Uint8Array, desde = 0, hasta = bytes.length, crc = 0): number {
  for (let i = desde; i < hasta; i++) {
    const b = bytes[i]!;
    let t = TABLA_CRC[crc & 0xf]!;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ t ^ TABLA_CRC[b & 0xf]!;
    t = TABLA_CRC[crc & 0xf]!;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ t ^ TABLA_CRC[(b >> 4) & 0xf]!;
  }
  return crc;
}

/** Una cadena en UTF-8 de `bytes` exactos (con el 0 final), cortada sin partir un carácter. */
export function cadenaFit(texto: string, bytes: number): Uint8Array {
  const fuera = new Uint8Array(bytes);
  const cod = new TextEncoder();
  let n = 0;
  for (const ch of texto) {
    const b = cod.encode(ch);
    if (n + b.length > bytes - 1) break;
    fuera.set(b, n);
    n += b.length;
  }
  return fuera;
}

class Escritor {
  private trozos: number[] = [];
  byte(b: number) {
    this.trozos.push(b & 0xff);
  }
  u16(v: number) {
    this.byte(v);
    this.byte(v >>> 8);
  }
  u32(v: number) {
    this.byte(v);
    this.byte(v >>> 8);
    this.byte(v >>> 16);
    this.byte(v >>> 24);
  }
  bytes(b: Uint8Array) {
    for (const x of b) this.trozos.push(x);
  }
  get largo() {
    return this.trozos.length;
  }
  fuera(): Uint8Array {
    return Uint8Array.from(this.trozos);
  }
}

/** Un mensaje que escribir: su tipo (con su tipo local) y sus filas de datos. */
export interface BloqueFit {
  mensaje: MensajeFit;
  filas: readonly ValoresFit[];
}

/**
 * El fichero entero: cada bloque lleva su definición (tipo local = su posición, 0–15) y
 * sus filas. Versión de protocolo 2.0 y de perfil `perfil` (21.32 = 2132).
 */
export function escribirFit(bloques: readonly BloqueFit[], perfil = 2132): Uint8Array {
  if (bloques.length > 16) throw new Error("FIT: como mucho 16 tipos locales");
  const d = new Escritor();
  bloques.forEach((b, local) => {
    // Definición: cabecera 0x40 | local, reservado, little-endian, número global, campos.
    d.byte(0x40 | local);
    d.byte(0);
    d.byte(0);
    d.u16(b.mensaje.global);
    d.byte(b.mensaje.campos.length);
    for (const c of b.mensaje.campos) {
      const tam = c.tipo === "string" ? (c.bytes ?? 0) : TAMANO[c.tipo];
      if (tam <= 0 || tam > 255) throw new Error(`FIT: tamaño no válido en el campo ${c.num}`);
      d.byte(c.num);
      d.byte(tam);
      d.byte(TIPO_BASE[c.tipo]);
    }
    for (const fila of b.filas) {
      d.byte(local);
      for (const c of b.mensaje.campos) {
        const v = fila[c.num];
        if (c.tipo === "string") {
          d.bytes(cadenaFit(typeof v === "string" ? v : "", c.bytes!));
          continue;
        }
        const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : INVALIDO[c.tipo];
        if (c.tipo === "uint16") d.u16(n);
        else if (c.tipo === "uint32" || c.tipo === "uint32z") d.u32(n);
        else d.byte(n);
      }
    }
  });
  const datos = d.fuera();

  const f = new Escritor();
  f.byte(14);
  f.byte(0x20);
  f.u16(perfil);
  f.u32(datos.length);
  f.bytes(new TextEncoder().encode(".FIT"));
  const cabecera = f.fuera();
  f.u16(crcFit(cabecera));
  f.bytes(datos);
  const sinCrc = f.fuera();
  f.u16(crcFit(sinCrc));
  return f.fuera();
}

/** Segundos del FIT para una fecha (ISO o Date). */
export const fechaFit = (d: Date): number => Math.max(0, Math.floor(d.getTime() / 1000) - ORIGEN_FIT_S);
