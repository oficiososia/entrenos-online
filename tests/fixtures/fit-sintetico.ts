/**
 * FICHEROS DE ENTRENO SINTÉTICOS (.FIT) Y SU ZIP — SOLO para tests.
 *
 * No hay ficheros del reloj reales en el repo (ni deben estar: son datos de
 * salud de una persona). Estos se CODIFICAN con el propio SDK de Garmin
 * (`Encoder`), con una potencia CONOCIDA, para que la MMP que salga se pueda
 * comprobar a mano: 300 s a 200 W y 300 s a 300 W dan 300 W a 5 min y 250 W a
 * 10 min, y nada a 20 min.
 *
 * El ZIP se monta a mano (cabecera local + directorio central + EOCD) con
 * `node:zlib`, igual que en `lib/workouts/tp-zip.test.ts`: si el lector se
 * apoyara en la misma librería que el generador, la prueba no probaría nada.
 *
 * Lo usan `lib/importacion-tp/*.test.ts` y la pantalla del importador
 * (`components/athletes/importar-tp/importar-tp.test.tsx`).
 */
import zlib from "node:zlib";

import { Encoder, Profile, Utils, type Mesg } from "@garmin/fitsdk";

export interface OpcionesDeFit {
  /** Comienzo, en UTC. */
  inicio: Date;
  /** Duración en segundos (una muestra por segundo, salvo la pausa). */
  segundos: number;
  /** Vatios en el segundo `t`; sin esto, el fichero no trae potencia. `null` en un segundo = sin dato. */
  vatios?: (t: number) => number | null;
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

/** Un .FIT codificado con el SDK de Garmin. */
export function fitSintetico(o: OpcionesDeFit): Uint8Array {
  const enc = new Encoder();
  // Los tipos del SDK piden números en los enumerados; el codificador acepta su nombre (`"cycling"`), más legible aquí.
  const escribir = (mesgNum: number, campos: Record<string, unknown>) => enc.onMesg(mesgNum, campos as Mesg);
  const t0 = o.inicio.getTime();
  const en = (s: number) => new Date(t0 + s * 1000);
  escribir(Profile.MesgNum.FILE_ID, {
    type: o.tipo ?? "activity",
    manufacturer: "development",
    product: 0,
    timeCreated: o.inicio,
    serialNumber: 1234,
  });
  let enMarcha = 0;
  for (let t = 0; t < o.segundos; t++) {
    if (o.pausa && t >= o.pausa[0] && t < o.pausa[1]) continue;
    enMarcha++;
    const w = o.vatios?.(t);
    escribir(Profile.MesgNum.RECORD, {
      timestamp: en(t),
      heartRate: 140,
      ...(w != null ? { power: w } : {}),
    });
  }
  const fin = en(o.segundos);
  if (o.deporte !== null) {
    escribir(Profile.MesgNum.SESSION, {
      timestamp: fin,
      startTime: o.inicio,
      sport: o.deporte ?? "cycling",
      ...(o.subDeporte ? { subSport: o.subDeporte } : {}),
      totalElapsedTime: o.segundos,
      totalTimerTime: enMarcha,
      messageIndex: 0,
      firstLapIndex: 0,
      numLaps: 1,
    });
  }
  if (o.desfaseLocalS !== null) {
    escribir(Profile.MesgNum.ACTIVITY, {
      timestamp: fin,
      localTimestamp: Utils.convertDateToDateTime(fin) + (o.desfaseLocalS ?? 7200),
      numSessions: 1,
      type: "manual",
      totalTimerTime: enMarcha,
    });
  }
  return enc.close();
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
