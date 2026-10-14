import { describe, expect, it } from "vitest";

import { leerNombreDelZip } from "./nombre-del-fichero";

// Nombres INVENTADOS: los reales son datos personales y no van en el repo.
describe("leerNombreDelZip", () => {
  it("el nombre que pone TrainingPeaks: apellido, nombre y rango", () => {
    expect(leerNombreDelZip("WorkoutExport-Garrido-Lucia-2024-07-01-2025-07-01.zip")).toEqual({
      palabras: ["Garrido", "Lucia"],
      desde: "2024-07-01",
      hasta: "2025-07-01",
      copia: false,
    });
  });

  it("una copia «(1)» de Descargas: mismo contenido, marcada como copia", () => {
    expect(leerNombreDelZip("WorkoutExport-Garrido-Lucia-2024-07-01-2025-07-01 (1).zip")).toEqual({
      palabras: ["Garrido", "Lucia"],
      desde: "2024-07-01",
      hasta: "2025-07-01",
      copia: true,
    });
    expect(leerNombreDelZip("WorkoutExport-Garrido-Lucia-2024-07-01-2025-07-01 (12).zip")?.copia).toBe(true);
  });

  it("sin la extensión .zip también se lee (algunos navegadores no la enseñan)", () => {
    expect(leerNombreDelZip("WorkoutExport-Garrido-Lucia-2024-07-01-2025-07-01")?.palabras).toEqual(["Garrido", "Lucia"]);
  });

  it("apellidos compuestos: todas las palabras, en el orden del fichero", () => {
    expect(leerNombreDelZip("WorkoutExport-Ortiz-de-Zarate-Mario-2025-07-01-2026-07-01.zip")?.palabras).toEqual([
      "Ortiz",
      "de",
      "Zarate",
      "Mario",
    ]);
  });

  it("espacios, guiones bajos y + entre palabras valen igual que el guion", () => {
    for (const nombre of [
      "WorkoutExport-Ortiz de Zarate-Mario-2025-07-01-2026-07-01.zip",
      "WorkoutExport-Ortiz_de_Zarate_Mario-2025-07-01-2026-07-01.zip",
      "WorkoutExport-Ortiz+de+Zarate-Mario-2025-07-01-2026-07-01.zip",
      "WorkoutExport-Ortiz%20de%20Zarate-Mario-2025-07-01-2026-07-01.zip",
    ]) {
      expect(leerNombreDelZip(nombre)?.palabras, nombre).toEqual(["Ortiz", "de", "Zarate", "Mario"]);
    }
  });

  it("tildes y eñes: compuestas, descompuestas (macOS/iPadOS) y en estilo URL dan la misma palabra", () => {
    const compuesta = leerNombreDelZip("WorkoutExport-Muñoz-José-2025-07-01-2026-07-01.zip");
    const descompuesta = leerNombreDelZip("WorkoutExport-Muñoz-José-2025-07-01-2026-07-01.zip".normalize("NFD"));
    const url = leerNombreDelZip("WorkoutExport-Mu%C3%B1oz-Jos%C3%A9-2025-07-01-2026-07-01.zip");
    expect(compuesta?.palabras).toEqual(["Muñoz", "José"]);
    expect(descompuesta?.palabras).toEqual(["Muñoz", "José"]);
    expect(url?.palabras).toEqual(["Muñoz", "José"]);
  });

  it("con la ruta delante (algunos navegadores la dejan) solo cuenta el nombre", () => {
    expect(leerNombreDelZip("C:\\Users\\x\\Downloads\\WorkoutExport-Garrido-Lucia-2024-07-01-2025-07-01.zip")?.desde).toBe(
      "2024-07-01",
    );
    expect(leerNombreDelZip("/tmp/WorkoutExport-Garrido-Lucia-2024-07-01-2025-07-01.zip")?.hasta).toBe("2025-07-01");
  });

  it("un ZIP sin nombre de atleta (solo el rango) se lee, con las palabras vacías", () => {
    expect(leerNombreDelZip("WorkoutExport-2024-07-01-2025-07-01.zip")).toEqual({
      palabras: [],
      desde: "2024-07-01",
      hasta: "2025-07-01",
      copia: false,
    });
  });

  it("un CSV suelto no es un ZIP de TP: null", () => {
    expect(leerNombreDelZip("workouts.csv")).toBeNull();
    expect(leerNombreDelZip("WorkoutExport-Garrido-Lucia-2024-07-01-2025-07-01.csv")).toBeNull();
  });

  it("otros ficheros: null", () => {
    expect(leerNombreDelZip("")).toBeNull();
    expect(leerNombreDelZip("vacaciones.zip")).toBeNull();
    expect(leerNombreDelZip("WorkoutExport-Garrido-Lucia.zip")).toBeNull();
    expect(leerNombreDelZip("actividad-123.fit")).toBeNull();
  });

  it("fechas que no son un día del calendario, o al revés: null (no se adivina)", () => {
    expect(leerNombreDelZip("WorkoutExport-Garrido-Lucia-2024-13-01-2025-07-01.zip")).toBeNull();
    expect(leerNombreDelZip("WorkoutExport-Garrido-Lucia-2025-02-30-2025-07-01.zip")).toBeNull();
    expect(leerNombreDelZip("WorkoutExport-Garrido-Lucia-2026-07-01-2025-07-01.zip")).toBeNull();
  });

  it("un rango de un solo día es válido", () => {
    expect(leerNombreDelZip("WorkoutExport-Garrido-Lucia-2026-08-10-2026-08-10.zip")?.desde).toBe("2026-08-10");
  });
});
