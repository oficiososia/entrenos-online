import zlib from "node:zlib";
import { describe, expect, it } from "vitest";

import { leerCsvDelZip, pareceZip, ZipIlegible, decodificarUtf8, TextoNoEsUtf8 } from "@/lib/workouts/tp-zip";

/* -------------------------------------------------------------------------- */
/* Un ZIP de verdad, montado a mano                                            */
/* -------------------------------------------------------------------------- */

/**
 * Construye un ZIP real (cabecera local + directorio central + EOCD) con los
 * ficheros que se le pasen. Sin librería: si el lector se apoyara en la misma
 * librería que el generador, la prueba no probaría nada.
 */
function montarZip(
  ficheros: Array<{ nombre: string; contenido: string; comprimir?: boolean }>,
): ArrayBuffer {
  const locales: Buffer[] = [];
  const centrales: Buffer[] = [];
  let offset = 0;

  for (const f of ficheros) {
    const nombre = Buffer.from(f.nombre, "utf8");
    const original = Buffer.from(f.contenido, "utf8");
    const comprimir = f.comprimir !== false;
    const datos = comprimir ? zlib.deflateRawSync(original) : original;
    const metodo = comprimir ? 8 : 0;
    const crc = crc32(original);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // versión
    local.writeUInt16LE(0, 6); // flags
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

  const todo = Buffer.concat([cuerpo, indice, eocd]);
  return todo.buffer.slice(todo.byteOffset, todo.byteOffset + todo.byteLength) as ArrayBuffer;
}

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

/* -------------------------------------------------------------------------- */

/** Su notación real, con el apóstrofo tipográfico que hay que conservar. */
const CSV = `"Title","WorkoutType","WorkoutDescription"\n"10N.1-Z6.D.A","Bike","2x(10x1’ cuesta 5-7% PZ6 r’= 1’15 PZ2) r’=10’PZ1"\n`;

describe("pareceZip", () => {
  it("reconoce un ZIP por sus bytes, no por la extensión", () => {
    expect(pareceZip(new Uint8Array(montarZip([{ nombre: "workouts.csv", contenido: CSV }])))).toBe(true);
  });

  it("no confunde un CSV con un ZIP", () => {
    expect(pareceZip(new TextEncoder().encode(CSV))).toBe(false);
  });
});

describe("leerCsvDelZip — el ZIP de «Export Data»", () => {
  it("saca el workouts.csv desinflado y con su texto intacto", async () => {
    const zip = montarZip([{ nombre: "workouts.csv", contenido: CSV }]);
    const { nombre, texto } = await leerCsvDelZip(zip);
    expect(nombre).toBe("workouts.csv");
    // BYTE A BYTE: el apóstrofo U+2019 tiene que salir tal cual del ZIP.
    expect(texto).toBe(CSV);
    expect(texto).toContain("’");
  });

  it("elige el workouts.csv aunque el ZIP traiga más ficheros al lado", async () => {
    const zip = montarZip([
      { nombre: "activity-1.fit", contenido: "no soy un csv" },
      { nombre: "workouts.csv", contenido: CSV },
      { nombre: "otro.csv", contenido: "titulo\n" },
    ]);
    expect((await leerCsvDelZip(zip)).nombre).toBe("workouts.csv");
  });

  it("acepta un fichero guardado sin comprimir", async () => {
    const zip = montarZip([{ nombre: "workouts.csv", contenido: CSV, comprimir: false }]);
    expect((await leerCsvDelZip(zip)).texto).toBe(CSV);
  });

  it("con dos CSV y ninguno llamado workouts.csv se para y lo DICE", async () => {
    // Elegir a ciegas entre dos es adivinar, y adivinar aquí importa la celda
    // equivocada.
    const zip = montarZip([
      { nombre: "uno.csv", contenido: CSV },
      { nombre: "dos.csv", contenido: CSV },
    ]);
    await expect(leerCsvDelZip(zip)).rejects.toThrow(ZipIlegible);
    await expect(leerCsvDelZip(zip)).rejects.toThrow(/uno\.csv, dos\.csv/);
  });

  it("un ZIP sin CSV dice qué hay dentro, no «no se ha podido leer»", async () => {
    const zip = montarZip([{ nombre: "leeme.txt", contenido: "hola" }]);
    await expect(leerCsvDelZip(zip)).rejects.toThrow(/leeme\.txt/);
  });

  it("algo que no es un ZIP se explica en una frase", async () => {
    const bytes = new TextEncoder().encode(CSV);
    await expect(
      leerCsvDelZip(bytes.buffer.slice(0, bytes.byteLength) as ArrayBuffer),
    ).rejects.toThrow(/no es un ZIP/);
  });
});

describe("decodificarUtf8 — su texto o un error, nunca un texto cambiado en silencio", () => {
  it("un CSV suyo en UTF-8 entra tal cual, con el apóstrofo tipográfico intacto", () => {
    const suyo = `4x2’ PZ6 r’=2’ en llano`;
    expect(decodificarUtf8(new TextEncoder().encode(suyo), "workouts.csv")).toBe(suyo);
  });

  it("se come el BOM del principio y NADA más", () => {
    expect(decodificarUtf8(new TextEncoder().encode("﻿4x2’ PZ6"), "x.csv")).toBe("4x2’ PZ6");
  });

  it("SE PARA si el fichero no es UTF-8, en vez de meter «�» y llamarlo su texto", () => {
    // Lo mismo en Windows-1252, que es lo que sale si el CSV pasa por Excel:
    // el apóstrofo tipográfico es 0x92 y la eñe 0xF1. Con el decodificador
    // permisivo esto devolvía "4x2� PZ6 lla�o" sin un solo error, y ese
    // texto se guardaba como si fuera el suyo byte a byte.
    const w1252 = new Uint8Array([0x34, 0x78, 0x32, 0x92, 0x20, 0x50, 0x5a, 0x36, 0x20, 0x6c, 0x6c, 0x61, 0xf1, 0x6f]);
    expect(() => decodificarUtf8(w1252, "workouts.csv")).toThrow(TextoNoEsUtf8);
    try {
      decodificarUtf8(w1252, "workouts.csv");
    } catch (e) {
      // Y el error DICE qué hacer, no solo que ha fallado.
      expect((e as Error).message).toContain("workouts.csv");
      expect((e as Error).message).toContain("UTF-8");
    }
  });
});
