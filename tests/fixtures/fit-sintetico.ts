/**
 * FICHEROS DE ENTRENO SINTÉTICOS (.FIT) Y SU ZIP — SOLO para tests.
 *
 * No hay ficheros del reloj reales en el repo (ni deben estar: son datos de
 * salud de una persona). Estos se CODIFICAN aquí, con una potencia CONOCIDA,
 * para que la MMP que salga se pueda comprobar a mano: 300 s a 200 W y 300 s a
 * 300 W dan 300 W a 5 min y 250 W a 10 min, y nada a 20 min.
 *
 * ## El codificador es propio, y a propósito
 *
 * El FIT es un formato sencillo y público (cabecera de 14 bytes, mensajes de
 * DEFINICIÓN que dicen qué campos trae cada tipo, mensajes de DATOS, y un CRC
 * de 16 bits al final); escribir los cuatro mensajes que el lector mira
 * (`file_id`, `record`, `session`, `activity`) son estas pocas líneas. No se
 * codifica con la librería que lee (`fit-file-parser` trae un `FitEncoder`): si
 * el generador y el lector compartieran el código, un error de los dos se
 * taparía a sí mismo. Lo mismo hace `zipCon` con el ZIP.
 *
 * Se escribe lo que escribe un reloj: los instantes en segundos desde
 * 1989-12-31 UTC, las duraciones de `session`/`activity` en milisegundos
 * (escala 1000 del perfil), y un segundo sin dato de potencia con el valor
 * INVÁLIDO del tipo (0xFFFF), que es como lo deja un potenciómetro que se
 * desconecta. Se comprobó una vez, al cambiar de lector (16-oct-2026), que el
 * SDK oficial de Garmin decodificaba estos ficheros con su CRC bueno, sin
 * errores y con los mismos valores que los que codificaba él.
 *
 * El ZIP se monta a mano (cabecera local + directorio central + EOCD) con
 * `node:zlib`, igual que en `lib/workouts/tp-zip.test.ts`.
 *
 * Lo usan `lib/importacion-tp/*.test.ts` y la pantalla del importador
 * (`components/athletes/importar-tp/importar-tp.test.tsx`).
 */
import zlib from "node:zlib";

export interface OpcionesDeFit {
  /** Comienzo, en UTC. */
  inicio: Date;
  /** Duración en segundos (una muestra por segundo, salvo la pausa). */
  segundos: number;
  /** Vatios en el segundo `t`; sin esto, el fichero no trae potencia. `null` en un segundo = sin dato. */
  vatios?: (t: number) => number | null;
  /** Velocidad (m/s) en el segundo `t` (campo `speed` del record, escala 1000); sin esto, no trae velocidad. `null` = sin dato. */
  velocidad?: (t: number) => number | null;
  /** Posición (grados) en el segundo `t`; sin esto, no trae GPS. */
  posicion?: (t: number) => readonly [number, number] | null;
  /** Distancia acumulada (m) en el segundo `t` (campo `distance`, escala 100). */
  distancia?: (t: number) => number | null;
  /** Altitud (m) en el segundo `t` (campo `altitude`, escala 5, desplazamiento 500). */
  altitud?: (t: number) => number | null;
  /** Desfase de la hora local del reloj, en segundos (+7200 = verano en Madrid); `null` = sin mensaje de hora local. */
  desfaseLocalS?: number | null;
  /** `sport` del FIT (`cycling`, `running`…); `null` = sin sesión. */
  deporte?: string | null;
  subDeporte?: string;
  /** Segundos [desde, hasta) sin muestras (el cronómetro parado). */
  pausa?: [number, number];
  /** Tipo de fichero (`activity` por defecto; `workout` es un entreno planificado). */
  tipo?: string;
}

// ── Lo mínimo del perfil FIT (Garmin FIT SDK, «Profile.xlsx», público) ─────────

/** Los tipos base: [número del tipo, bytes]. */
const ENUM = [0x00, 1] as const;
const UINT8 = [0x02, 1] as const;
const UINT16 = [0x84, 2] as const;
const UINT32 = [0x86, 4] as const;
const SINT32 = [0x85, 4] as const;
const UINT32Z = [0x8c, 4] as const;
type TipoBase = readonly [number, number];

/** El valor «sin dato» de cada tipo base. */
const INVALIDO: Record<number, number> = { 0x00: 0xff, 0x02: 0xff, 0x84: 0xffff, 0x85: 0x7fffffff, 0x86: 0xffffffff, 0x8c: 0 };

const FICHERO: Record<string, number> = { activity: 4, workout: 5, course: 6 };
const DEPORTE: Record<string, number> = {
  generic: 0, running: 1, cycling: 2, transition: 3, swimming: 5, training: 10, walking: 11,
  cross_country_skiing: 12, rowing: 15, hiking: 17, multisport: 18, paddling: 19, e_biking: 21,
};
const SUBDEPORTE: Record<string, number> = { generic: 0, treadmill: 1, indoor_cycling: 6, road: 7, mountain: 8, strength_training: 20, virtual_activity: 58 };

/** Segundos entre 1970-01-01 y 1989-12-31 UTC (el «cero» de los instantes de un FIT). */
const EPOCA_FIT_S = 631_065_600;
const instante = (d: Date) => Math.floor(d.getTime() / 1000) - EPOCA_FIT_S;

/** El CRC de 16 bits del FIT (el de su documentación, por nibbles). */
const TABLA_CRC = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
];
export function crcFit(bytes: Uint8Array, desde = 0, hasta = bytes.length): number {
  let crc = 0;
  for (let i = desde; i < hasta; i++) {
    const b = bytes[i];
    let tmp = TABLA_CRC[crc & 0xf];
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ TABLA_CRC[b & 0xf];
    tmp = TABLA_CRC[crc & 0xf];
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ TABLA_CRC[(b >> 4) & 0xf];
  }
  return crc;
}

/** Un campo de un mensaje: [número del campo en el perfil, tipo base]. */
type Campo = readonly [number, TipoBase];

/** Los mensajes, en el orden en que se escriben, codificados a mano. */
class Escritor {
  private readonly trozos: number[] = [];
  private readonly locales = new Map<string, number>();

  /** Un mensaje: su definición la primera vez que aparece esa forma, y sus datos (`null` = inválido). */
  mensaje(global: number, campos: ReadonlyArray<readonly [Campo, number | null]>) {
    const forma = `${global}:${campos.map(([[n]]) => n).join(",")}`;
    let local = this.locales.get(forma);
    if (local === undefined) {
      local = this.locales.size;
      if (local > 15) throw new Error("más de 16 formas de mensaje: el FIT no las admite sin redefinir");
      this.locales.set(forma, local);
      this.trozos.push(0x40 | local, 0, 0, global & 0xff, global >> 8, campos.length);
      for (const [[num, [tipo, tam]]] of campos) this.trozos.push(num, tam, tipo);
    }
    this.trozos.push(local);
    for (const [[, [tipo, tam]], valor] of campos) {
      const crudo = valor ?? INVALIDO[tipo];
      const v = crudo < 0 ? crudo + 2 ** (8 * tam) : crudo; // complemento a dos
      for (let i = 0; i < tam; i++) this.trozos.push(Math.floor(v / 2 ** (8 * i)) & 0xff); // little endian
    }
  }

  /** Cabecera de 14 bytes (con su CRC) + datos + CRC del fichero. */
  cerrar(): Uint8Array {
    const datos = this.trozos.length;
    const out = new Uint8Array(14 + datos + 2);
    out.set([14, 0x20, 2132 & 0xff, 2132 >> 8, datos & 0xff, (datos >> 8) & 0xff, (datos >> 16) & 0xff, datos >>> 24], 0);
    out.set([0x2e, 0x46, 0x49, 0x54], 8); // .FIT
    const crcCabecera = crcFit(out, 0, 12);
    out[12] = crcCabecera & 0xff;
    out[13] = crcCabecera >> 8;
    out.set(this.trozos, 14);
    const crc = crcFit(out, 0, 14 + datos);
    out[14 + datos] = crc & 0xff;
    out[15 + datos] = crc >> 8;
    return out;
  }
}

/** Grados → semicírculos (el entero de `position_lat`/`position_long`). */
const semicirculos = (g: number | null | undefined): number | null => (g == null ? null : Math.round((g * 2 ** 31) / 180));
/** Un valor → su entero con escala y desplazamiento del perfil. */
const escala = (v: number | null, k: number, desplazamiento: number): number | null => (v == null ? null : Math.round((v + desplazamiento) * k));

/** m/s → el entero del campo `speed` (escala 1000); `null` = sin dato. */
const velocidadEnMilesimas = (v: number | null): number | null => (v == null ? null : Math.round(v * 1000));

/** Un .FIT codificado a mano (ver la cabecera). */
export function fitSintetico(o: OpcionesDeFit): Uint8Array {
  const w = new Escritor();
  const t0 = instante(o.inicio);

  // file_id (0): type, manufacturer (255 = development), product, serial_number, time_created.
  w.mensaje(0, [
    [[0, ENUM], FICHERO[o.tipo ?? "activity"]],
    [[1, UINT16], 255],
    [[2, UINT16], 0],
    [[3, UINT32Z], 1234],
    [[4, UINT32], t0],
  ]);

  // record (20): timestamp, heart_rate y, si el fichero los trae, power y speed.
  let enMarcha = 0;
  for (let t = 0; t < o.segundos; t++) {
    if (o.pausa && t >= o.pausa[0] && t < o.pausa[1]) continue;
    enMarcha++;
    w.mensaje(20, [
      [[253, UINT32], t0 + t],
      [[3, UINT8], 140],
      ...(o.vatios ? [[[7, UINT16], o.vatios(t)] as const] : []),
      ...(o.velocidad ? [[[6, UINT16], velocidadEnMilesimas(o.velocidad(t))] as const] : []),
      ...(o.posicion
        ? ([
            [[0, SINT32], semicirculos(o.posicion(t)?.[0])],
            [[1, SINT32], semicirculos(o.posicion(t)?.[1])],
          ] as const)
        : []),
      ...(o.distancia ? [[[5, UINT32], escala(o.distancia(t), 100, 0)] as const] : []),
      ...(o.altitud ? [[[2, UINT16], escala(o.altitud(t), 5, 500)] as const] : []),
    ]);
  }

  const fin = t0 + o.segundos;
  if (o.deporte !== null) {
    // session (18): timestamp, start_time, sport, sub_sport, total_elapsed_time y total_timer_time (ms), message_index, first_lap_index, num_laps.
    w.mensaje(18, [
      [[253, UINT32], fin],
      [[2, UINT32], t0],
      [[5, ENUM], DEPORTE[o.deporte ?? "cycling"]],
      [[6, ENUM], o.subDeporte ? SUBDEPORTE[o.subDeporte] : null],
      [[7, UINT32], o.segundos * 1000],
      [[8, UINT32], enMarcha * 1000],
      [[254, UINT16], 0],
      [[25, UINT16], 0],
      [[26, UINT16], 1],
    ]);
  }
  if (o.desfaseLocalS !== null) {
    // activity (34): timestamp, total_timer_time (ms), num_sessions, type (0 = manual), local_timestamp.
    w.mensaje(34, [
      [[253, UINT32], fin],
      [[0, UINT32], enMarcha * 1000],
      [[1, UINT16], 1],
      [[2, ENUM], 0],
      [[5, UINT32], fin + (o.desfaseLocalS ?? 7200)],
    ]);
  }
  return w.cerrar();
}

/** 300 s a 200 W y 300 s a 300 W: 300 W a 5 min, 250 W a 10 min, nada a 20 min. */
export const escalon = (t: number) => (t < 300 ? 200 : 300);

/** El mismo fichero en `.gz`. */
export function gz(bytes: Uint8Array): Uint8Array {
  return new Uint8Array(zlib.gzipSync(bytes));
}

/** Un ZIP de verdad con estos ficheros (desinflados, salvo `comprimir: false`). */
export function zipCon(ficheros: Array<{ nombre: string; bytes: Uint8Array | string; comprimir?: boolean }>): Uint8Array {
  const locales: Buffer[] = [];
  const centrales: Buffer[] = [];
  let offset = 0;
  for (const f of ficheros) {
    const nombre = Buffer.from(f.nombre, "utf8");
    const original = typeof f.bytes === "string" ? Buffer.from(f.bytes, "utf8") : Buffer.from(f.bytes);
    const comprimir = f.comprimir !== false;
    const datos = comprimir ? zlib.deflateRawSync(original) : original;
    const metodo = comprimir ? 8 : 0;
    const crc = zlib.crc32(original);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(metodo, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(datos.length, 18);
    local.writeUInt32LE(original.length, 22);
    local.writeUInt16LE(nombre.length, 26);
    locales.push(local, nombre, datos);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(metodo, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(datos.length, 20);
    central.writeUInt32LE(original.length, 24);
    central.writeUInt16LE(nombre.length, 28);
    central.writeUInt32LE(offset, 42);
    centrales.push(central, nombre);
    offset += local.length + nombre.length + datos.length;
  }
  const cuerpo = Buffer.concat(locales);
  const indice = Buffer.concat(centrales);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(ficheros.length, 8);
  eocd.writeUInt16LE(ficheros.length, 10);
  eocd.writeUInt32LE(indice.length, 12);
  eocd.writeUInt32LE(cuerpo.length, 16);
  return new Uint8Array(Buffer.concat([cuerpo, indice, eocd]));
}
