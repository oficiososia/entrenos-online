import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { leerFicheroDeTp } from "./leer-fichero";
import { COLUMNAS_TP } from "./filas";

/** Los fixtures SINTÉTICOS de `tests/fixtures/` (nombres y sesiones inventados). */
const FIXTURES = path.resolve(__dirname, "../../tests/fixtures");

function bytesDe(nombre: string): ArrayBuffer {
  const b = fs.readFileSync(path.join(FIXTURES, nombre));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

const encode = (s: string): ArrayBuffer => {
  const b = new TextEncoder().encode(s);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

describe("leerFicheroDeTp — un ZIP de «Export Data»", () => {
  it("lo abre, saca las filas y dice de quién es y qué rango cubre por su NOMBRE", async () => {
    const nombre = "WorkoutExport-Muestra-Ana-2025-07-01-2026-07-01.zip";
    const f = await leerFicheroDeTp(nombre, bytesDe(nombre));
    expect(f.eraZip).toBe(true);
    expect(f.nombreDelZip).toMatchObject({ palabras: ["Muestra", "Ana"], desde: "2025-07-01", hasta: "2026-07-01", copia: false });
    expect(f.lectura.ok).toBe(true);
    if (!f.lectura.ok) return;
    // 11 filas de datos: un Day Off fuera, 10 sesiones; 9 hechas y 8 con algo planificado.
    expect(f.lectura.filas).toHaveLength(10);
    expect(f.lectura.dayOff).toBe(1);
    expect(f.lectura.hechas).toBe(9);
    expect(f.lectura.planificadas).toBe(8);
    expect(f.lectura.rango).toEqual({ desde: "2025-07-02", hasta: "2026-07-01" });
    expect(Object.keys(f.lectura.filas[0].crudo)).toHaveLength(COLUMNAS_TP.length);
  });

  it("una copia «(1)» se reconoce por el nombre", async () => {
    const f = await leerFicheroDeTp("WorkoutExport-Muestra-Ana-2025-07-01-2026-07-01 (1).zip", bytesDe("WorkoutExport-Muestra-Ana-2025-07-01-2026-07-01.zip"));
    expect(f.nombreDelZip?.copia).toBe(true);
    expect(f.lectura.ok).toBe(true);
  });

  it("se decide por los BYTES: un ZIP con extensión .csv se abre igual, sin nombre de ZIP", async () => {
    const f = await leerFicheroDeTp("descarga.csv", bytesDe("WorkoutExport-Muestra-Ana-2026-07-01-2026-10-01.zip"));
    expect(f.eraZip).toBe(true);
    expect(f.nombreDelZip).toBeNull();
    expect(f.lectura.ok && f.lectura.filas.length).toBe(5);
  });

  it("un ZIP roto no da «0 sesiones»: da el motivo", async () => {
    const buena = new Uint8Array(bytesDe("WorkoutExport-Muestra-Ana-2025-07-01-2026-07-01.zip"));
    const cortada = buena.slice(0, 40).buffer as ArrayBuffer; // empieza como ZIP, pero sin índice
    const f = await leerFicheroDeTp("WorkoutExport-Muestra-Ana-2025-07-01-2026-07-01.zip", cortada);
    expect(f.lectura).toMatchObject({ ok: false });
    if (f.lectura.ok) return;
    expect(f.lectura.error).toMatch(/ZIP/i);
  });
});

describe("leerFicheroDeTp — un CSV suelto", () => {
  it("se lee, y como no dice de quién es no hay nombre de ZIP", async () => {
    const f = await leerFicheroDeTp("workouts-suelto.csv", bytesDe("workouts-suelto.csv"));
    expect(f.eraZip).toBe(false);
    expect(f.nombreDelZip).toBeNull();
    expect(f.lectura.ok).toBe(true);
    if (!f.lectura.ok) return;
    expect(f.lectura.filas).toHaveLength(3);
    expect(f.lectura.rango).toEqual({ desde: "2026-01-12", hasta: "2026-01-16" });
  });

  it("un CSV que no es el resumen de entrenos: el motivo, con las columnas que faltan", async () => {
    const f = await leerFicheroDeTp("metrics.csv", encode("Timestamp,Type,Value\n2026-01-01,Pulse,48\n"));
    expect(f.lectura.ok).toBe(false);
    if (f.lectura.ok) return;
    expect(f.lectura.error).toContain("WorkoutDay");
  });

  it("un texto que no es UTF-8 se para y se dice: no se cambia ningún byte", async () => {
    const roto = new Uint8Array([0x54, 0x69, 0x74, 0x6c, 0x65, 0x2c, 0xe9, 0x0a]); // «Title,é» en Latin-1
    const f = await leerFicheroDeTp("raro.csv", roto.buffer as ArrayBuffer);
    expect(f.lectura.ok).toBe(false);
    if (f.lectura.ok) return;
    expect(f.lectura.error).toContain("UTF-8");
  });

  it("un fichero vacío: el motivo, no «0 sesiones»", async () => {
    const f = await leerFicheroDeTp("vacio.csv", encode(""));
    expect(f.lectura.ok).toBe(false);
  });
});
