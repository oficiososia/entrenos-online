import { describe, expect, it } from "vitest";

import type { Hecho } from "./filas";
import { construirHuella, huellasDelFichero, normalizarTitulo, unirFicheros } from "./huella";

interface F {
  dia: string;
  tipo: string;
  titulo: string;
  hecho: Hecho | null;
}

const HECHO = { duracionH: 1 } as Hecho;
const f = (dia: string, tipo: string, titulo: string, hecho: Hecho | null = null): F => ({ dia, tipo, titulo, hecho });

describe("normalizarTitulo", () => {
  it("minúsculas, sin tildes, espacios colapsados", () => {
    expect(normalizarTitulo("  Rodaje   SUAVE  Ñandú ")).toBe("rodaje suave nandu");
  });
  it("el separador | no puede colarse en la huella", () => {
    expect(normalizarTitulo("a|b")).toBe("a b");
  });
});

describe("huellasDelFichero", () => {
  it("dos sesiones el mismo día, mismo tipo y mismo título: dos huellas distintas", () => {
    const h = huellasDelFichero("a1", [f("2025-03-10", "Swim", "Nado"), f("2025-03-10", "Swim", "Nado")]);
    expect(h[0]).not.toBe(h[1]);
    expect(new Set(h).size).toBe(2);
  });

  it("el mismo título otro día, u otro tipo, no choca", () => {
    const h = huellasDelFichero("a1", [
      f("2025-03-10", "Swim", "Nado"),
      f("2025-03-11", "Swim", "Nado"),
      f("2025-03-10", "Run", "Nado"),
    ]);
    expect(new Set(h).size).toBe(3);
  });

  it("no depende de mayúsculas, tildes ni espacios del título", () => {
    const [a] = huellasDelFichero("a1", [f("2025-03-10", "Bike", "Series  de Umbral")]);
    const [b] = huellasDelFichero("a1", [f("2025-03-10", "bike", "series de úmbral ")]);
    expect(a).toBe(b);
  });

  it("la misma fila de dos atletas distintos no es la misma sesión", () => {
    const [a] = huellasDelFichero("a1", [f("2025-03-10", "Bike", "X")]);
    const [b] = huellasDelFichero("a2", [f("2025-03-10", "Bike", "X")]);
    expect(a).not.toBe(b);
  });
});

describe("unirFicheros", () => {
  const anual = [f("2025-06-30", "Run", "A", HECHO), f("2025-07-01", "Bike", "Frontera", HECHO), f("2025-07-01", "Swim", "Frontera")];

  it("una copia «(1)» de la misma descarga: todo repetido", () => {
    const r = unirFicheros("a1", [
      { nombre: "x.zip", filas: anual },
      { nombre: "x (1).zip", filas: anual },
    ]);
    expect(r.unicas).toHaveLength(3);
    expect(r.repetidas).toBe(3);
    expect(r.porFichero).toEqual([
      { nombre: "x.zip", filas: 3, repetidas: 0 },
      { nombre: "x (1).zip", filas: 3, repetidas: 3 },
    ]);
  });

  it("el día frontera 1-jul presente en dos descargas contiguas: una vez", () => {
    const hasta = [f("2025-06-29", "Run", "A", HECHO), f("2025-07-01", "Bike", "Frontera", HECHO), f("2025-07-01", "Swim", "Frontera")];
    const desde = [f("2025-07-01", "Bike", "Frontera", HECHO), f("2025-07-01", "Swim", "Frontera"), f("2025-07-02", "Run", "B", HECHO)];
    const r = unirFicheros("a1", [
      { nombre: "24-25.zip", filas: hasta },
      { nombre: "25-26.zip", filas: desde },
    ]);
    expect(r.unicas.map((u) => u.fila.dia + u.fila.tipo)).toEqual([
      "2025-06-29Run",
      "2025-07-01Bike",
      "2025-07-01Swim",
      "2025-07-02Run",
    ]);
    expect(r.repetidas).toBe(2);
  });

  it("una doble sesión legítima del mismo día no se toma por una repetida", () => {
    const doble = [f("2025-03-10", "Swim", "Nado", HECHO), f("2025-03-10", "Swim", "Nado", HECHO)];
    const r = unirFicheros("a1", [{ nombre: "a.zip", filas: doble }]);
    expect(r.unicas).toHaveLength(2);
    expect(r.repetidas).toBe(0);
  });

  it("la doble sesión que sale en dos descargas se une sesión a sesión (2, no 4 ni 1)", () => {
    const doble = [f("2025-03-10", "Swim", "Nado", HECHO), f("2025-03-10", "Swim", "Nado", HECHO)];
    const r = unirFicheros("a1", [
      { nombre: "a.zip", filas: doble },
      { nombre: "b.zip", filas: doble },
    ]);
    expect(r.unicas).toHaveLength(2);
    expect(r.repetidas).toBe(2);
  });

  it("si una descarga posterior trae la sesión ya HECHA y la primera solo planificada, se queda la hecha", () => {
    const r = unirFicheros("a1", [
      { nombre: "lunes.zip", filas: [f("2025-03-10", "Run", "Rodaje", null)] },
      { nombre: "viernes.zip", filas: [f("2025-03-10", "Run", "Rodaje", HECHO)] },
    ]);
    expect(r.unicas).toHaveLength(1);
    expect(r.unicas[0].fila.hecho).toBe(HECHO);
    expect(r.unicas[0].fichero).toBe(1);
    expect(r.repetidas).toBe(1);
  });

  it("si las dos están hechas se queda la primera (lo ya llegado no se pisa)", () => {
    const otra = { duracionH: 2 } as Hecho;
    const r = unirFicheros("a1", [
      { nombre: "a.zip", filas: [f("2025-03-10", "Run", "Rodaje", HECHO)] },
      { nombre: "b.zip", filas: [f("2025-03-10", "Run", "Rodaje", otra)] },
    ]);
    expect(r.unicas[0].fila.hecho).toBe(HECHO);
  });
});

describe("construirHuella — lo que escribe el servidor con el id REAL del atleta", () => {
  it("con el orden de la unión da la misma huella que la pantalla, cambiando solo el atleta", () => {
    const doble = [f("2025-03-10", "Swim", "Nado", HECHO), f("2025-03-10", "Swim", "Nado", HECHO)];
    const r = unirFicheros("linea:1:ana muestra", [{ nombre: "a.zip", filas: doble }]);
    expect(r.unicas.map((u) => u.orden)).toEqual([1, 2]);
    const enElServidor = r.unicas.map((u) => construirHuella("atleta-real", u.fila, u.orden));
    expect(enElServidor).toEqual(huellasDelFichero("atleta-real", doble));
    expect(new Set(enElServidor).size).toBe(2);
  });

  it("el orden viaja con la fila: el segundo trozo de una doble sesión NO se numera como el primero", () => {
    // Si el servidor renumerase por trozo, la 2.ª sesión (sola en su trozo) sería «orden 1» y chocaría con la 1.ª.
    const segunda = f("2025-03-10", "Swim", "Nado", HECHO);
    expect(construirHuella("a1", segunda, 2)).not.toBe(construirHuella("a1", segunda, 1));
    expect(huellasDelFichero("a1", [segunda])[0]).toBe(construirHuella("a1", segunda, 1));
  });

  it("la unión conserva el orden de la fila que se queda cuando una descarga posterior la trae hecha", () => {
    const r = unirFicheros("a1", [
      { nombre: "lunes.zip", filas: [f("2025-03-10", "Run", "Rodaje"), f("2025-03-10", "Run", "Rodaje")] },
      { nombre: "viernes.zip", filas: [f("2025-03-10", "Run", "Rodaje", HECHO), f("2025-03-10", "Run", "Rodaje", HECHO)] },
    ]);
    expect(r.unicas.map((u) => u.orden)).toEqual([1, 2]);
    expect(r.unicas.every((u) => u.fila.hecho === HECHO)).toBe(true);
  });
});
