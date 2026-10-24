import { describe, expect, it } from "vitest";

import { leerAlta, lineasDesdeZips, type AtletaDelRoster } from "./alta-en-bloque";
import { asignarFichero, candidatos } from "./asignar-ficheros";
import { leerNombreDelZip, palabrasDeUnNombreLibre } from "./nombre-del-fichero";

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

  it("el ZIP de ficheros de actividad («WorkoutFileExport-…») se lee igual que el del resumen", () => {
    expect(leerNombreDelZip("WorkoutFileExport-Garrido-Lucia-2024-11-01-2025-10-31.zip")).toEqual({
      palabras: ["Garrido", "Lucia"],
      desde: "2024-11-01",
      hasta: "2025-10-31",
      copia: false,
    });
    expect(leerNombreDelZip("WorkoutFileExport-Garrido-Lucia-2024-11-01-2025-10-31 (1).zip")?.copia).toBe(true);
    expect(leerNombreDelZip("workoutfileexport-Garrido-Lucia-2024-11-01-2025-10-31.zip")?.palabras).toEqual(["Garrido", "Lucia"]);
    expect(leerNombreDelZip("WorkoutFileExport-2024-11-01-2025-10-31.zip")?.palabras).toEqual([]);
    expect(leerNombreDelZip("WorkoutFileExport-Garrido-Lucia-2024-11-01-2025-10-31.csv")).toBeNull();
    expect(leerNombreDelZip("WorkoutFilesExport-Garrido-Lucia-2024-11-01-2025-10-31.zip")).toBeNull();
  });

  it("apellido compuesto con ESPACIO y guion antes del nombre (la forma medida el 20-oct)", () => {
    for (const prefijo of ["WorkoutExport", "WorkoutFileExport"]) {
      expect(leerNombreDelZip(`${prefijo}-Ortiz Zarate-Mario-2025-11-01-2026-10-31.zip`), prefijo).toEqual({
        palabras: ["Ortiz", "Zarate", "Mario"],
        desde: "2025-11-01",
        hasta: "2026-10-31",
        copia: false,
      });
    }
  });
});

describe("el resumen y los ficheros de actividad de una persona van al MISMO atleta", () => {
  // Nombres INVENTADOS.
  const roster: AtletaDelRoster[] = [
    { id: "r1", nombre: "Mario", apellidos: "Ortiz Zarate", email: null },
    { id: "r2", nombre: "Mario", apellidos: "Ortiz", email: null },
  ];
  const zips = [
    "WorkoutExport-Ortiz Zarate-Mario-2024-11-01-2025-10-31.zip",
    "WorkoutExport-Ortiz Zarate-Mario-2025-11-01-2026-10-31.zip",
    "WorkoutFileExport-Ortiz Zarate-Mario-2024-11-01-2025-10-31.zip",
    "WorkoutFileExport-Ortiz Zarate-Mario-2025-11-01-2026-10-31.zip",
  ];

  it("los cuatro ZIP se proponen para el mismo atleta del roster (exacta, no el homónimo parcial)", () => {
    const lista = candidatos(roster, []);
    for (const z of zips) {
      const leido = leerNombreDelZip(z);
      const a = asignarFichero(leido?.palabras ?? null, { tipo: "propuesta" }, lista);
      expect(a, z).toMatchObject({ ref: "r1", como: "propuesta" });
      expect(a.emparejado?.coincidencia, z).toBe("exacta");
    }
  });

  it("si el atleta es nuevo, los cuatro ZIP dan UNA línea del paso 1, y esa línea se lee", () => {
    const lineas = lineasDesdeZips(zips);
    expect(lineas).toEqual([{ nombre: "Mario", apellidos: "Ortiz Zarate", email: "", grupo: "" }]);
    const [l] = leerAlta("Mario;Ortiz Zarate", { roster: [], grupos: [] });
    expect(l).toMatchObject({ estado: "nueva", nombre: "Mario", apellidos: "Ortiz Zarate" });
  });
});

describe("palabrasDeUnNombreLibre", () => {
  it("un ZIP renombrado con el nombre del atleta", () => {
    expect(palabrasDeUnNombreLibre("Ana Muestra.zip")).toEqual(["Ana", "Muestra"]);
  });

  it("un CSV con palabras de fichero, fechas y copia: solo quedan las de persona", () => {
    expect(palabrasDeUnNombreLibre("workouts-ana-muestra-2026-10-01 (1).csv")).toEqual(["ana", "muestra"]);
    expect(palabrasDeUnNombreLibre("TP_Export_Muestra Ana.zip")).toEqual(["Muestra", "Ana"]);
  });

  it("el nombre de TP no es libre: para ese manda leerNombreDelZip", () => {
    expect(palabrasDeUnNombreLibre("WorkoutExport-Muestra-Ana-2025-11-01-2026-10-31.zip")).toBeNull();
  });

  it("sin palabras de persona: null", () => {
    expect(palabrasDeUnNombreLibre("workouts.csv")).toBeNull();
    expect(palabrasDeUnNombreLibre("export 2026.zip")).toBeNull();
    // Una sola palabra no es el nombre de nadie (nombre y apellido son dos): «workouts-suelto.csv».
    expect(palabrasDeUnNombreLibre("workouts-suelto.csv")).toBeNull();
    expect(palabrasDeUnNombreLibre(String.raw`C:\Descargas\workouts (2).csv`)).toBeNull();
  });
});
