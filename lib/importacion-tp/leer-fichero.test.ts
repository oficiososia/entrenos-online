// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { escalon, fitSintetico, gz, zipCon } from "@/tests/fixtures/fit-sintetico";
import { leerFicheroDeTp } from "./leer-fichero";
import { COLUMNAS_TP } from "./filas";

/** Los fixtures SINTÉTICOS de `tests/fixtures/` (nombres y sesiones inventados). */
const FIXTURES = path.resolve(__dirname, "../../tests/fixtures");

function bytesDe(nombre: string): ArrayBuffer {
  const b = fs.readFileSync(path.join(FIXTURES, nombre));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

const buffer = (b: Uint8Array): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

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
    expect(f.lectura?.ok).toBe(true);
    if (!f.lectura?.ok) return;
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
    expect(f.lectura?.ok).toBe(true);
  });

  it("se decide por los BYTES: un ZIP con extensión .csv se abre igual, sin nombre de ZIP", async () => {
    const f = await leerFicheroDeTp("descarga.csv", bytesDe("WorkoutExport-Muestra-Ana-2026-07-01-2026-10-01.zip"));
    expect(f.eraZip).toBe(true);
    expect(f.nombreDelZip).toBeNull();
    expect(f.lectura?.ok && f.lectura.filas.length).toBe(5);
  });

  it("un ZIP roto no da «0 sesiones»: da el motivo", async () => {
    const buena = new Uint8Array(bytesDe("WorkoutExport-Muestra-Ana-2025-07-01-2026-07-01.zip"));
    const cortada = buena.slice(0, 40).buffer as ArrayBuffer; // empieza como ZIP, pero sin índice
    const f = await leerFicheroDeTp("WorkoutExport-Muestra-Ana-2025-07-01-2026-07-01.zip", cortada);
    expect(f.lectura).toMatchObject({ ok: false });
    if (!f.lectura || f.lectura.ok) return;
    expect(f.lectura.error).toMatch(/ZIP/i);
  });
});

describe("leerFicheroDeTp — un CSV suelto", () => {
  it("se lee, y como no dice de quién es no hay nombre de ZIP", async () => {
    const f = await leerFicheroDeTp("workouts-suelto.csv", bytesDe("workouts-suelto.csv"));
    expect(f.eraZip).toBe(false);
    expect(f.nombreDelZip).toBeNull();
    expect(f.lectura?.ok).toBe(true);
    if (!f.lectura?.ok) return;
    expect(f.lectura.filas).toHaveLength(3);
    expect(f.lectura.rango).toEqual({ desde: "2026-01-12", hasta: "2026-01-16" });
  });

  it("un CSV que no es el resumen de entrenos: el motivo, con las columnas que faltan", async () => {
    const f = await leerFicheroDeTp("metrics.csv", encode("Timestamp,Type,Value\n2026-01-01,Pulse,48\n"));
    expect(f.lectura?.ok).toBe(false);
    if (!f.lectura || f.lectura.ok) return;
    expect(f.lectura.error).toContain("WorkoutDay");
  });

  it("un texto que no es UTF-8 se para y se dice: no se cambia ningún byte", async () => {
    const roto = new Uint8Array([0x54, 0x69, 0x74, 0x6c, 0x65, 0x2c, 0xe9, 0x0a]); // «Title,é» en Latin-1
    const f = await leerFicheroDeTp("raro.csv", roto.buffer as ArrayBuffer);
    expect(f.lectura?.ok).toBe(false);
    if (!f.lectura || f.lectura.ok) return;
    expect(f.lectura.error).toContain("UTF-8");
  });

  it("un fichero vacío: el motivo, no «0 sesiones»", async () => {
    const f = await leerFicheroDeTp("vacio.csv", encode(""));
    expect(f.lectura?.ok).toBe(false);
  });
});

describe("leerFicheroDeTp — un ZIP con los ficheros de entreno (.FIT)", () => {
  const INICIO = new Date("2026-05-09T07:30:00Z");
  const fit = (dia: number, vatios?: (t: number) => number | null) =>
    fitSintetico({ inicio: new Date(INICIO.getTime() + dia * 86_400_000), segundos: 600, vatios });
  const csv = fs.readFileSync(path.join(FIXTURES, "workouts-suelto.csv"), "utf8");

  it("solo ficheros de entreno: sin CSV de resumen (`lectura: null`), y de cada .FIT su día y su MMP", async () => {
    const zip = zipCon([
      { nombre: "2026-05-09-salida.fit", bytes: fit(0, escalon) },
      { nombre: "2026-05-10-rodaje.fit.gz", bytes: gz(fit(1)) },
      { nombre: "2026-05-11-vieja.tcx", bytes: "<?xml version='1.0'?><TrainingCenterDatabase/>" },
      { nombre: "__MACOSX/._2026-05-09-salida.fit", bytes: "basura de macOS" },
    ]);
    const avance: Array<[number, number]> = [];
    const f = await leerFicheroDeTp("WorkoutExport-Muestra-Ana-2026-05-01-2026-05-31.zip", buffer(zip), (h, t) => avance.push([h, t]));
    expect(f.lectura).toBeNull();
    expect(f.nombreDelZip?.palabras).toEqual(["Muestra", "Ana"]);
    expect(f.entrenos).toMatchObject({ conPotencia: 1, sinLeer: { sin_lector: 1 }, rango: { desde: "2026-05-09", hasta: "2026-05-10" } });
    expect(f.entrenos?.leidos.map((e) => [e.dia, e.mmp?.["600"] ?? null])).toEqual([
      ["2026-05-09", 250],
      ["2026-05-10", null],
    ]);
    // La basura de macOS no se intenta leer: tres ficheros, no cuatro.
    expect(avance.at(-1)).toEqual([3, 3]);
  });

  it("el CSV de resumen y los ficheros de entreno en el MISMO ZIP: las dos cosas", async () => {
    const zip = zipCon([
      { nombre: "workouts.csv", bytes: csv },
      { nombre: "a.fit", bytes: fit(0, escalon) },
    ]);
    const f = await leerFicheroDeTp("export.zip", buffer(zip));
    expect(f.lectura?.ok && f.lectura.filas.length).toBe(3);
    expect(f.entrenos?.leidos).toHaveLength(1);
  });

  it("se lee POR TROZOS desde un `Blob` (el `File` del navegador): lo mismo que con los bytes", async () => {
    const zip = zipCon([{ nombre: "a.fit", bytes: fit(0, escalon) }, { nombre: "workouts.csv", bytes: csv }]);
    const f = await leerFicheroDeTp("export.zip", new Blob([buffer(zip)]));
    expect(f.entrenos?.leidos[0].mmp?.["300"]).toBe(300);
    expect(f.lectura?.ok).toBe(true);
  });

  it("un ZIP sin CSV y sin un solo fichero de entreno legible es un error con el motivo, no «0 sesiones»", async () => {
    const roto = fit(0, escalon);
    roto[100] ^= 0xff;
    const f = await leerFicheroDeTp("x.zip", buffer(zipCon([{ nombre: "a.fit", bytes: roto }, { nombre: "leeme.txt", bytes: "hola" }])));
    expect(f.lectura).toMatchObject({ ok: false });
    if (!f.lectura || f.lectura.ok) return;
    expect(f.lectura.error).toMatch(/1 dañados · 1 no son ficheros de entreno/);
  });
});
