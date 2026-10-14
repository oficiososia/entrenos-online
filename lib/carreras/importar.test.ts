import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { distanciaDeTexto, textoDeFechas, validarCarrera } from "./carrera";
import { leerListaDeCarreras } from "./importar";

const CALENDARIO = readFileSync(path.resolve(__dirname, "../../docs/calendarios/2027-adarraga.json"), "utf8");

describe("leerListaDeCarreras — el calendario 2027 de Adarraga (JSON)", () => {
  const r = leerListaDeCarreras(CALENDARIO);

  it("lee las 10 carreras (5 del grupo y 5 de subgrupos), todas válidas y A", () => {
    expect(r.errores).toEqual([]);
    expect(r.carreras).toHaveLength(10);
    expect(r.carreras.filter((c) => c.bloque === "grupo")).toHaveLength(5);
    expect(r.carreras.filter((c) => c.bloque === "subgrupo")).toHaveLength(5);
    expect(r.carreras.every((c) => c.error == null && c.datos != null && c.prioridad === "A")).toBe(true);
  });

  it("traduce sus palabras: duatlón, supersprint → sprint (conservando la oficial), olímpico", () => {
    const laNucia = r.carreras[0].datos!;
    expect(laNucia).toMatchObject({
      deporte: "duathlon",
      distancia: "sprint",
      distancia_oficial: "supersprint",
      por_equipos: true,
      lugar: "La Nucía",
      fecha: "2027-01-30",
      fecha_fin: "2027-01-31",
    });
    const banyoles = r.carreras.find((c) => c.nombre === "Campeonato de España de Triatlón")!.datos!;
    expect(banyoles.distancia).toBe("olympic");
    expect(banyoles.deporte).toBe("triathlon");
  });

  it("la fuente general sale del dominio de «_fuente»; las categorías se conservan", () => {
    expect(r.carreras[0].datos!.fuente).toBe("https://live2025.fetri.es/Calendar");
    const huesca = r.carreras.find((c) => c.datos?.lugar === "Huesca")!.datos!;
    expect(huesca.categorias).toEqual(["cadete", "juvenil", "junior"]);
  });
});

describe("leerListaDeCarreras — errores a la vista", () => {
  it("JSON roto: lo dice", () => {
    const r = leerListaDeCarreras("[{ nombre: ");
    expect(r.errores[0]).toMatch(/no se puede leer/);
  });

  it("cada fila mala dice por qué y no tumba a las demás", () => {
    const r = leerListaDeCarreras(
      JSON.stringify([
        { nombre: "Buena", fecha: "2027-03-01", prioridad: "B", distancia: "olimpico", deporte: "triatlon" },
        { nombre: "Fecha imposible", fecha: "2027-02-30" },
        { nombre: "Distancia rara", fecha: "2027-03-02", distancia: "kilométrica" },
        { nombre: "Campo raro", fecha: "2027-03-03", premio: 100 },
        { nombre: "Buena", fecha: "2027-03-01" },
      ]),
    );
    expect(r.carreras.map((c) => c.error == null)).toEqual([true, false, false, false, false]);
    expect(r.carreras[1].error).toMatch(/no es un día válido/);
    expect(r.carreras[2].error).toMatch(/no reconocida/);
    expect(r.carreras[3].error).toMatch(/desconocido/);
    expect(r.carreras[4].error).toMatch(/Repetida/);
  });
});

describe("leerListaDeCarreras — CSV de una hoja de cálculo", () => {
  it("con «;», comillas, categorías con «|», días de afinamiento y bloque", () => {
    const csv = [
      "nombre;fecha;fin;lugar;prioridad;deporte;distancia;por_equipos;categorias;enlace;afinamiento;transicion;bloque",
      '"Liga · Cto. España; Duatlón";2027-02-27;2027-02-28;Ciudad Real;A;duatlón;sprint;sí;;https://triatlon.org/liga;4;0;grupo',
      "Cto. España Cadete;2027-03-20;;Huesca;A;duatlon;sprint;no;cadete|juvenil;;;;subgrupo",
    ].join("\n");
    const r = leerListaDeCarreras(csv);
    expect(r.formato).toBe("csv");
    expect(r.carreras.map((c) => c.error)).toEqual([null, null]);
    expect(r.carreras[0].datos).toMatchObject({
      nombre: "Liga · Cto. España; Duatlón",
      enlace: "https://triatlon.org/liga",
      por_equipos: true,
      dias_afinamiento: 4,
      dias_transicion: 0,
    });
    expect(r.carreras[0].bloque).toBe("grupo");
    expect(r.carreras[1].datos?.categorias).toEqual(["cadete", "juvenil"]);
    expect(r.carreras[1].bloque).toBe("subgrupo");
  });

  it("sin cabecera con nombre y fecha: lo dice", () => {
    expect(leerListaDeCarreras("a;b\n1;2").errores[0]).toMatch(/cabecera/);
  });
});

describe("validarCarrera y textos", () => {
  it("el nombre admite 200 caracteres y no 201", () => {
    expect(validarCarrera({ nombre: "x".repeat(200), fecha: "2027-01-01" }).ok).toBe(true);
    expect(validarCarrera({ nombre: "x".repeat(201), fecha: "2027-01-01" }).ok).toBe(false);
  });
  it("el enlace tiene que ser una dirección web", () => {
    expect(validarCarrera({ nombre: "x", fecha: "2027-01-01", enlace: "fetri" }).ok).toBe(false);
  });
  it("el fin igual al inicio es una carrera de un día", () => {
    const r = validarCarrera({ nombre: "x", fecha: "2027-01-01", fecha_fin: "2027-01-01" });
    expect(r.ok && r.datos.fecha_fin).toBeNull();
  });
  it("distancias del calendario", () => {
    expect(distanciaDeTexto("Super Sprint")).toEqual({ distancia: "sprint", oficial: "supersprint" });
    expect(distanciaDeTexto("70.3")).toEqual({ distancia: "70.3", oficial: null });
  });
  it("fechas legibles", () => {
    expect(textoDeFechas("2027-01-30", "2027-01-31")).toBe("30–31 ene 2027");
    expect(textoDeFechas("2027-01-30", "2027-02-01")).toBe("30 ene – 1 feb 2027");
    expect(textoDeFechas("2027-04-03", null)).toBe("3 abr 2027");
  });
});
