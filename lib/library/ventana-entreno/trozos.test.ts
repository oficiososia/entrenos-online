import { describe, expect, it } from "vitest";

import { leerEntreno } from "@/lib/library/lectura-de-entreno";
import {
  cambiarPapel,
  elegirPrincipal,
  filasDeLaSerie,
  medir,
  queSeGuarda,
  separar,
  trozosDeLaLectura,
  unirConElSiguiente,
} from "@/lib/library/ventana-entreno/trozos";

/** Su texto, el del fallo de los 900 m. */
const TRES_BLOQUES = `3x100z6 C/1'45 R=200Z1 + 6x50Z6 C/1' R=150Z1 + 12X25Z6 C/30"`;
const DONDE = { zona: "Z6", objetivo: "desarrollo_generico" };

function deTexto(t: string) {
  return trozosDeLaLectura(leerEntreno(t, "natacion"));
}

describe("trozos de la ventana · la serie de varios bloques", () => {
  it("llega como UNA principal con sus tres bloques", () => {
    const t = deTexto(TRES_BLOQUES);
    expect(t.trozos).toHaveLength(1);
    expect(t.principal).toBe(0);
    expect(t.trozos[0].bloques).toHaveLength(3);
  });

  it("mide 900 m en zona y 350 m de suave", () => {
    expect(medir(TRES_BLOQUES, "natacion", "Z6")).toEqual({ enZona: "900 m", suave: "350 m" });
  });

  it("se desglosa en bloques y suaves entre bloques", () => {
    const filas = filasDeLaSerie(deTexto(TRES_BLOQUES).trozos[0], "natacion");
    expect(filas.map((f) => [f.etiqueta, f.texto, f.cantidad])).toEqual([
      ["Bloque 1", "3x100z6 C/1'45", "300 m"],
      ["Suave entre bloques", "200Z1", "200 m"],
      ["Bloque 2", "6x50Z6 C/1'", "300 m"],
      ["Suave entre bloques", "150Z1", "150 m"],
      ["Bloque 3", `12X25Z6 C/30"`, "300 m"],
    ]);
  });

  it("separar deja tres series; solo la primera va al peldaño y las otras se avisan", () => {
    const t = separar(deTexto(TRES_BLOQUES), 0, "natacion");
    expect(t.trozos.map((x) => x.texto)).toEqual([`3x100z6 C/1'45 R=200Z1`, `6x50Z6 C/1' R=150Z1`, `12X25Z6 C/30"`]);
    expect(t.principal).toBe(0);
    const g = queSeGuarda(t, DONDE);
    expect(g.principal).toBe(`3x100z6 C/1'45 R=200Z1`);
    expect(g.sinGuardar).toHaveLength(2);
  });

  it("separar y volver a unir devuelve la serie entera (900 m)", () => {
    let t = separar(deTexto(TRES_BLOQUES), 0, "natacion");
    t = unirConElSiguiente(t, 0, "natacion");
    t = unirConElSiguiente(t, 0, "natacion");
    expect(t.trozos).toHaveLength(1);
    expect(t.trozos[0].bloques).toHaveLength(3);
    expect(medir(t.trozos[0].texto, "natacion", "Z6").enZona).toBe("900 m");
    expect(queSeGuarda(t, DONDE).sinGuardar).toEqual([]);
  });
});

describe("trozos de la ventana · papeles y principal", () => {
  const SESION = `400 Z1 + 4x50 técnica + ${TRES_BLOQUES} + 200 Z1`;

  it("con calentamiento y vuelta, guarda la serie en el peldaño y el resto como piezas", () => {
    const g = queSeGuarda(deTexto(SESION), DONDE);
    expect(g.principal).toBe(TRES_BLOQUES);
    expect(g.calentamiento.length).toBeGreaterThan(0);
    expect(g.vuelta).toEqual(["200 Z1"]);
    expect(g.motivos).toEqual([]);
  });

  it("cambiar el papel de la principal pasa la principal a otra, o a ninguna", () => {
    const t = deTexto(TRES_BLOQUES);
    const sin = cambiarPapel(t, 0, "preparation");
    expect(sin.principal).toBeNull();
    expect(queSeGuarda(sin, DONDE).motivos[0]).toMatch(/Elige cuál es la serie principal/);
    const otra = elegirPrincipal(sin, 0);
    expect(otra.principal).toBe(0);
    expect(otra.trozos[0].papel).toBe("main");
  });

  it("marcar principal una parte cuando no había ninguna la manda al peldaño", () => {
    const t = cambiarPapel(cambiarPapel(deTexto(TRES_BLOQUES), 0, "cooldown"), 0, "main");
    expect(t.principal).toBe(0);
  });

  it("dice por qué no se guarda: sin zona ni objetivo", () => {
    const g = queSeGuarda(deTexto(TRES_BLOQUES), { zona: null, objetivo: null });
    expect(g.motivos).toEqual(["Falta la zona.", "Falta el objetivo."]);
  });

  it("vacío: hay que escribirlo", () => {
    expect(queSeGuarda(deTexto(""), DONDE).motivos[0]).toBe("Escribe el entreno.");
  });
});
