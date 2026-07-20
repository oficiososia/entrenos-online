/**
 * Tests del escritor de ZIP (lib/export/zip.ts).
 *
 * El riesgo real está en el CRC-32 (si está mal, ningún descompresor abre el
 * archivo), así que lo fijamos con vectores CONOCIDOS. Del ensamblado ZIP
 * comprobamos firmas, recuento de entradas y que los datos van "store" (los
 * bytes crudos aparecen tal cual dentro del archivo).
 */

import { describe, it, expect } from "vitest";

import { crc32, createZip } from "@/lib/export/zip";

const enc = new TextEncoder();

describe("crc32 — vectores conocidos", () => {
  const cases: Array<[string, number]> = [
    ["", 0x00000000],
    ["a", 0xe8b7be43],
    ["123456789", 0xcbf43926],
    ["The quick brown fox jumps over the lazy dog", 0x414fa339],
  ];
  for (const [input, expected] of cases) {
    it(`crc32(${JSON.stringify(input)}) === 0x${expected.toString(16)}`, () => {
      expect(crc32(enc.encode(input))).toBe(expected);
    });
  }
});

describe("createZip — estructura del archivo", () => {
  it("empieza por la firma local (PK\\x03\\x04) y termina en EOCD (PK\\x05\\x06)", () => {
    const zip = createZip([{ name: "a.txt", data: "hola" }]);
    const view = new DataView(zip.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50); // local file header
    // EOCD son los últimos 22 bytes (sin comentario).
    expect(view.getUint32(zip.length - 22, true)).toBe(0x06054b50);
  });

  it("cuenta las entradas en el EOCD", () => {
    const zip = createZip([
      { name: "a.zwo", data: "<a/>" },
      { name: "b.zwo", data: "<b/>" },
      { name: "c.txt", data: "texto" },
    ]);
    const view = new DataView(zip.buffer);
    const totalRecords = view.getUint16(zip.length - 22 + 10, true);
    expect(totalRecords).toBe(3);
  });

  it("guarda los datos SIN comprimir (aparecen crudos en el archivo)", () => {
    const payload = "<workout_file>x</workout_file>";
    const zip = createZip([{ name: "s.zwo", data: payload }]);
    const text = new TextDecoder().decode(zip);
    expect(text).toContain(payload);
    expect(text).toContain("s.zwo");
  });

  it("el CRC de la cabecera local coincide con crc32(data)", () => {
    const payload = "contenido de prueba";
    const zip = createZip([{ name: "x.txt", data: payload }]);
    const view = new DataView(zip.buffer);
    // offset 14 del local file header = crc-32.
    expect(view.getUint32(14, true)).toBe(crc32(enc.encode(payload)));
  });

  it("archivo vacío: EOCD con 0 registros", () => {
    const zip = createZip([]);
    expect(zip.length).toBe(22);
    const view = new DataView(zip.buffer);
    expect(view.getUint32(0, true)).toBe(0x06054b50);
    expect(view.getUint16(10, true)).toBe(0);
  });
});
