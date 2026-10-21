import { describe, expect, it } from "vitest";

import { emparejar, type Candidato } from "./emparejar";
import { leerNombreDelZip } from "./nombre-del-fichero";

// Nombres INVENTADOS.
const a = (ref: string, nombre: string, apellidos: string, origen: Candidato["origen"] = "atleta"): Candidato => ({
  ref,
  origen,
  nombre,
  apellidos,
});

describe("emparejar — el ZIP contra el roster", () => {
  it("un solo candidato exacto: propuesto, sin importar el orden ni las tildes ni las mayúsculas", () => {
    const roster = [a("1", "Lucía", "Garrido"), a("2", "Mario", "Ortiz")];
    for (const palabras of [["Garrido", "Lucia"], ["LUCÍA", "garrido"], ["lucia", "GARRIDO"]]) {
      const r = emparejar(palabras, roster);
      expect(r.propuesto?.ref, palabras.join(" ")).toBe("1");
      expect(r.coincidencia).toBe("exacta");
      expect(r.motivo).toBe("unico");
    }
  });

  it("apellido compuesto: «Ortiz-de-Zarate-Mario» casa con «Mario» + «Ortiz de Zarate» y con «Ortiz Zarate»", () => {
    const fichero = ["Ortiz", "de", "Zarate", "Mario"];
    expect(emparejar(fichero, [a("1", "Mario", "Ortiz de Zarate"), a("2", "Lucía", "Garrido")]).propuesto?.ref).toBe("1");
    expect(emparejar(fichero, [a("1", "Mario", "Ortiz Zarate")]).propuesto?.ref).toBe("1");
  });

  it("la eñe y la tilde: «Muñoz» del roster casa con «Munoz» del fichero y al revés", () => {
    expect(emparejar(["Munoz", "Jose"], [a("1", "José", "Muñoz")]).propuesto?.ref).toBe("1");
    expect(emparejar(["Muñoz", "José"], [a("1", "Jose", "Munoz")]).propuesto?.ref).toBe("1");
  });

  it("dos hermanos con el mismo apellido: cada fichero va a su hermano, no a los dos", () => {
    const roster = [a("1", "Juan", "Pérez"), a("2", "Pedro", "Pérez")];
    expect(emparejar(["Perez", "Juan"], roster).propuesto?.ref).toBe("1");
    expect(emparejar(["Perez", "Pedro"], roster).propuesto?.ref).toBe("2");
  });

  it("de un fichero con solo el apellido no se propone nada: los dos hermanos como candidatos", () => {
    const roster = [a("1", "Juan", "Pérez"), a("2", "Pedro", "Pérez"), a("3", "Lucía", "Garrido")];
    const r = emparejar(["Perez"], roster);
    expect(r.propuesto).toBeNull();
    expect(r.motivo).toBe("ninguno");
    expect(r.candidatos.map((c) => c.ref).sort()).toEqual(["1", "2"]);
  });

  it("un atleta del roster con segundo apellido que TP no trae: se propone (parcial)", () => {
    const r = emparejar(["Garrido", "Lucia"], [a("1", "Lucía", "Garrido Sanz"), a("2", "Mario", "Ortiz")]);
    expect(r.propuesto?.ref).toBe("1");
    expect(r.coincidencia).toBe("parcial");
  });

  it("al revés: el fichero trae el segundo apellido y el roster no", () => {
    const r = emparejar(["Garrido", "Sanz", "Lucia"], [a("1", "Lucía", "Garrido")]);
    expect(r.propuesto?.ref).toBe("1");
    expect(r.coincidencia).toBe("parcial");
  });

  it("dos atletas que contienen las palabras del fichero: NO se elige, se enseñan los dos", () => {
    const roster = [a("1", "Juan", "Pérez Gil"), a("2", "Juan", "Pérez Soto")];
    const r = emparejar(["Perez", "Juan"], roster);
    expect(r.propuesto).toBeNull();
    expect(r.motivo).toBe("varios");
    expect(r.candidatos.map((c) => c.ref).sort()).toEqual(["1", "2"]);
  });

  it("un padre y un hijo («Juan Pérez» y «Juan Pérez Gil»): la exacta gana a la parcial", () => {
    const roster = [a("1", "Juan", "Pérez"), a("2", "Juan", "Pérez Gil")];
    expect(emparejar(["Perez", "Juan"], roster).propuesto?.ref).toBe("1");
    expect(emparejar(["Perez", "Gil", "Juan"], roster).propuesto?.ref).toBe("2");
  });

  it("dos fichas con el mismo nombre exacto: varios, nunca una al azar", () => {
    const r = emparejar(["Garrido", "Lucia"], [a("1", "Lucía", "Garrido"), a("2", "Lucia", "GARRIDO")]);
    expect(r.propuesto).toBeNull();
    expect(r.motivo).toBe("varios");
    expect(r.candidatos).toHaveLength(2);
  });

  it("nadie se parece: ninguno, sin candidatos", () => {
    const r = emparejar(["Zubiri", "Marta"], [a("1", "Lucía", "Garrido")]);
    expect(r).toEqual({ propuesto: null, coincidencia: null, motivo: "ninguno", candidatos: [] });
  });

  it("una errata en el nombre: ninguno, pero el parecido se ofrece", () => {
    const r = emparejar(["Garrido", "Luisa"], [a("1", "Lucía", "Garrido"), a("2", "Mario", "Ortiz")]);
    expect(r.propuesto).toBeNull();
    expect(r.candidatos.map((c) => c.ref)).toEqual(["1"]);
  });

  it("las líneas del paso 1 también cuentan como roster", () => {
    const r = emparejar(["Garrido", "Lucia"], [a("linea:3", "Lucía", "Garrido", "linea"), a("9", "Mario", "Ortiz")]);
    expect(r.propuesto).toMatchObject({ ref: "linea:3", origen: "linea" });
  });

  it("un fichero sin palabras (ZIP sin nombre): nada que proponer", () => {
    expect(emparejar([], [a("1", "Lucía", "Garrido")]).motivo).toBe("ninguno");
  });

  it("un roster vacío: nada que proponer", () => {
    expect(emparejar(["Garrido", "Lucia"], []).propuesto).toBeNull();
  });
});

describe("emparejar — el ZIP de ficheros de entreno (WorkoutFileExport) con apellidos con tilde", () => {
  const roster = [a("g", "Gonzalo", "Ruiz Díaz"), a("m", "Mario", "Ortiz")];
  for (const nombre of [
    "WorkoutFileExport-Ruiz Diaz-Gonzalo-2024-01-01-2025-12-31.zip",
    "WorkoutFileExport-Ruiz Díaz-Gonzalo-2024-01-01-2025-12-31.zip",
    "WorkoutFileExport-Ruiz-Diaz-Gonzalo-2024-01-01-2025-12-31.zip",
  ]) {
    it(`«${nombre}» casa con Gonzalo Ruiz Díaz, con o sin tilde`, () => {
      const palabras = leerNombreDelZip(nombre)?.palabras ?? null;
      expect(palabras, nombre).not.toBeNull();
      expect(emparejar(palabras ?? [], roster).propuesto?.ref).toBe("g");
    });
  }
});
