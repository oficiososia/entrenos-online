/**
 * La escalera del bloque con su regla del 16-oct y la palanca por deporte del
 * 22-23-oct: natación +1 repetición; bici y carrera, +1’/+2’ por repetición y
 * después +1 repetición; salto con el criterio único (cuadra al 20 %, techo
 * 50 %, siguiente-peldano.ts), techo de Z4/Z5, descarga al 40-60 % del pico,
 * minutos enteros siempre; y que lo calculado pasa su propia verificación.
 * Más los dos defectos que cazó el validador en `main`.
 */
import { describe, expect, it } from "vitest";

import type { DisciplineCode } from "@/lib/workouts/parser";
import { leerSesion } from "@/lib/workouts/sesion-leida";
import {
  descargaDesde,
  escaleraDesdeLaSemana1,
  peldanosDelBloque,
  semanasDelBloque,
  siguientePaso,
  TECHO_Z4_S,
  TECHO_Z5_S,
  verificarEscalera,
  TECHO_CARRERA_M,
  type EscaleraCalculada,
} from "@/lib/library/pedido/escalera-del-bloque";

const escalera = (principal: string, disciplina: DisciplineCode, zona: string, semanas = 4, patron: string | null = "3+1") =>
  escaleraDesdeLaSemana1({ principal, disciplina, zona, nivel: 10, semanas, patron });

const textos = (e: EscaleraCalculada) => e.orden.map((p) => p.texto);
const verifica = (e: EscaleraCalculada, d: DisciplineCode, z: string) => verificarEscalera(e, e.pide, d, z).violaciones;

/** Las piezas de trabajo de un texto, en segundos o metros. */
const piezas = (t: string, d: DisciplineCode, z: string) =>
  (leerSesion(t, d, { zonaDeCelda: z })?.piezas ?? []).filter((p) => p.trabajo).map((p) => p.valor);

describe("escaleraDesdeLaSemana1", () => {
  it("bici 3x5’ Z4, 3+1: primero se alarga el trozo (3x6’, +20 %) y, cuando +1’ ya no cuadra, +1 rep (4x6’)", () => {
    const e = escalera("3x5' PZ4 r=2' PZ2", "ciclismo", "Z4");
    expect(textos(e)).toEqual(["2x6' PZ4 r=2' PZ2", "3x5' PZ4 r=2' PZ2", "3x6' PZ4 r=2' PZ2", "4x6' PZ4 r=2' PZ2"]);
    expect(e.orden.map((p) => p.papel)).toEqual(["descarga", "base", "carga", "carga"]);
    expect(e.orden.map((p) => p.etiqueta)).toEqual([null, null, "+1’ por rep", "+1 rep"]);
    expect(e.palancas).toEqual(["minuto", "rep"]);
    expect(e.meseta).toBeNull();
    expect(verifica(e, "ciclismo", "Z4")).toEqual([]);
  });

  it("2x8’: +1’ (+12,5 %) no cuadra, +2’ sí (+25 %): 2x10’ → 2x12’; descarga 2x6’", () => {
    const e = escalera("2x8’ PZ4 r=4’ PZ1", "ciclismo", "Z4");
    expect(e.siguientes).toEqual(["2x10’ PZ4 r=4’ PZ1", "2x12’ PZ4 r=4’ PZ1"]);
    expect(e.palancas).toEqual(["dos_minutos", "dos_minutos"]);
    expect(e.descarga).toBe("2x6’ PZ4 r=4’ PZ1");
    expect(verifica(e, "ciclismo", "Z4")).toEqual([]);
  });

  it("repetición larga: ni +1’ (+8 %) ni +2’ (+17 %) llegan al 20 %, así que +1 rep (+50 %, el techo)", () => {
    expect(siguientePaso("2x12’ PZ4 r=4’ PZ1", "ciclismo", "Z4")).toMatchObject({ texto: "3x12’ PZ4 r=4’ PZ1", palanca: "rep" });
  });

  it("10x5’ Z4 cerca del techo: 10x6’ = 60’ y se mantiene (meseta, no se escribe repetida)", () => {
    const e = escalera("10x5' PZ4 r=1' PZ1", "ciclismo", "Z4", 8);
    expect(e.pide.siguientes).toBe(5);
    expect(e.siguientes).toEqual(["10x6' PZ4 r=1' PZ1"]);
    expect(e.meseta).toEqual({ en: 1, motivo: "techo" });
    expect(e.orden.at(-1)!.volumen).toBe(TECHO_Z4_S);
    expect(e.descarga).toBe("5x6' PZ4 r=1' PZ1");
    expect(verifica(e, "ciclismo", "Z4")).toEqual([]);
  });

  it("carrera 5x3’ Z5: 5x4’ (trozo más largo), 6x4’ = 24’, techo de Z5", () => {
    const e = escalera("5x3’ Z5 r=3’ Z1", "carrera", "Z5", 8);
    expect(e.siguientes).toEqual(["5x4’ Z5 r=3’ Z1", "6x4’ Z5 r=3’ Z1"]);
    expect(e.meseta?.motivo).toBe("techo");
    expect(Math.max(...e.orden.map((p) => p.volumen ?? 0))).toBe(TECHO_Z5_S);
    expect(e.descarga).toBe("3x4’ Z5 r=3’ Z1");
    expect(verifica(e, "carrera", "Z5")).toEqual([]);
  });

  it("nado: +1 repetición en metros, la salida C/ no se toca; descarga 5x100", () => {
    const e = escalera("8x100 Z4 C/1’45", "natacion", "Z4");
    expect(textos(e)).toEqual(["5x100 Z4 C/1’45", "8x100 Z4 C/1’45", "9x100 Z4 C/1’45", "10x100 Z4 C/1’45"]);
    expect(verifica(e, "natacion", "Z4")).toEqual([]);
  });

  it("nado: +1 repetición aunque salte un 50 % (es el techo), nunca alarga en metros", () => {
    const e = escalera("2x400 Z3 R=50", "natacion", "Z3");
    expect(e.siguientes).toEqual(["3x400 Z3 R=50", "4x400 Z3 R=50"]);
    expect(e.palancas).toEqual(["rep", "rep"]);
  });

  it("nado: si +1 repetición pasa del techo (+50 %), se mantiene", () => {
    const e = escalera("1x400 Z3 R=50 + 1x200 Z3", "natacion", "Z3");
    expect(e.siguientes).toEqual([]);
  });

  it("carrera en METROS usa SU techo (Z5 24’ → 8.700 m), no la tabla de nado", () => {
    expect(TECHO_CARRERA_M).toMatchObject({ Z4: 21800, Z5: 8700, Z3: null });
    // 10x400 Z5 (4.000 m): +1 rep cada semana hasta donde cabe bajo 8.700 m.
    expect(siguientePaso("21x400 Z5 r=1’ Z1", "carrera", "Z5")).toMatchObject({ palanca: null, motivo: "techo" });
    expect(siguientePaso("10x800 Z5 r=2’ Z1", "carrera", "Z5")).toMatchObject({ palanca: null, motivo: "techo" });
    const e = escalera("6x1200 Z5 r=3’ Z1", "carrera", "Z5", 8);
    expect(e.siguientes).toEqual(["7x1200 Z5 r=3’ Z1"]);
    expect(e.meseta).toEqual({ en: 1, motivo: "techo" });
    // Hasta el techo, igual que antes.
    expect(siguientePaso("10x400 Z5 r=1’ Z1", "carrera", "Z5")).toMatchObject({ texto: "11x400 Z5 r=1’ Z1", palanca: "rep" });
    // Y a mano, se avisa en metros.
    const a_mano = verificarEscalera({ base: "7x1200 Z5 r=3’ Z1", siguientes: ["8x1200 Z5 r=3’ Z1"], descarga: null }, e.pide, "carrera", "Z5");
    expect(a_mano.violaciones.join(" | ")).toMatch(/pasa el techo de Z5 \(8700 m/);
  });

  it("nado en metros sigue sin techo (su tabla, vacía): solo lo para el umbral", () => {
    expect(siguientePaso("40x100 Z5 C/1’45", "natacion", "Z5")).toMatchObject({ texto: "41x100 Z5 C/1’45", palanca: "rep" });
  });

  it("una vuelta `Nx(…)`: +1 vuelta", () => {
    expect(siguientePaso("4x(3’Z5 r=1’ +1’Z5)R=3’", "carrera", "Z5")).toMatchObject({ texto: "5x(3’Z5 r=1’ +1’Z5)R=3’", palanca: "rep" });
  });

  it("lo que no cabe en lo pedido no sube: se queda donde cabe", () => {
    const e = escaleraDesdeLaSemana1({
      principal: "3x5' PZ4 r=2' PZ2",
      disciplina: "ciclismo",
      zona: "Z4",
      nivel: 10,
      semanas: 4,
      patron: "3+1",
      cabe: (t) => !/^3x7|^4x6/.test(t),
    });
    expect(e.siguientes).toEqual(["3x6' PZ4 r=2' PZ2"]);
    expect(e.meseta?.motivo).toBe("cabe");
  });

  it("sin patrón: sin descarga", () => {
    const e = escalera("3x5' PZ4 r=2' PZ2", "ciclismo", "Z4", 3, "sin");
    expect(e.descarga).toBeNull();
    expect(e.orden.map((p) => p.papel)).toEqual(["base", "carga", "carga"]);
  });

  it("SIEMPRE minutos enteros, ninguna repetición se acorta al subir y nunca dos cargas iguales seguidas", () => {
    const casos: Array<[string, DisciplineCode, string]> = [
      ["3x5' PZ4 r=2' PZ2", "ciclismo", "Z4"],
      ["2x8’ PZ4 r=4’ PZ1", "ciclismo", "Z4"],
      ["5x12’ PZ4 r=4’ PZ1", "ciclismo", "Z4"],
      ["16x1’ PZ4 en llano R’:1’PZ1", "ciclismo", "Z4"],
      ["6x4’ Z4 r=2’ Z1", "carrera", "Z4"],
      ["5x3’ Z5 r=3’ Z1", "carrera", "Z5"],
      ["1x20’ Z4 r=5’ Z1", "carrera", "Z4"],
      ["3x15’ Z3 r=3’ Z1", "ciclismo", "Z3"],
    ];
    for (const [t, d, z] of casos) {
      const e = escalera(t, d, z, 10, "4+1");
      for (const paso of e.orden) {
        for (const v of piezas(paso.texto, d, z)) if (v >= 60) expect(v % 60, `${paso.texto}`).toBe(0);
      }
      const cargas = [e.base, ...e.siguientes];
      for (let i = 1; i < cargas.length; i++) {
        expect(cargas[i], t).not.toBe(cargas[i - 1]);
        expect(Math.min(...piezas(cargas[i]!, d, z)), cargas[i]).toBeGreaterThanOrEqual(Math.min(...piezas(cargas[i - 1]!, d, z)));
      }
      expect(verifica(e, d, z), t).toEqual([]);
    }
  });
});

describe("los defectos de main (validador, 16-oct)", () => {
  const pide = peldanosDelBloque(semanasDelBloque(4, "3+1"));

  it("(a) 5x12’ → 6x11’ → 6x11’: desde 5x12’ (60’, el techo de Z4) no sale ningún paso; y a mano se avisa", () => {
    const e = escalera("5x12’ PZ4 r=4’ PZ1", "ciclismo", "Z4");
    expect(e.siguientes).toEqual([]);
    expect(e.meseta).toEqual({ en: 0, motivo: "techo" });
    expect(verifica(e, "ciclismo", "Z4")).toEqual([]);

    const t = verificarEscalera(
      { base: "5x12’ PZ4 r=4’ PZ1", siguientes: ["6x11’ PZ4 r=4’ PZ1", "6x11’ PZ4 r=4’ PZ1"], descarga: "3x12’ PZ4 r=4’ PZ1" },
      pide,
      "ciclismo",
      "Z4",
    ).violaciones.join(" | ");
    expect(t).toMatch(/el paso 2 no es \+1 repetición/);
    expect(t).toMatch(/el paso 2 pasa el techo de Z4 \(60’/);
    expect(t).toMatch(/el paso 3 repite el anterior/);
  });

  it("(b) 6x3’15”: la base no va en minutos enteros → no se escala, y se avisa", () => {
    const e = escalera("6x3’15” Z4 r=2’ Z1", "carrera", "Z4");
    expect(e.siguientes).toEqual([]);
    expect(e.meseta?.motivo).toBe("minutos_no_enteros");
    expect(verifica(e, "carrera", "Z4").join(" | ")).toMatch(/la base «6x3’15” Z4 r=2’ Z1» no va en minutos enteros/);

    const t = verificarEscalera(
      { base: "6x3’ Z4 r=2’ Z1", siguientes: ["6x3’15” Z4 r=2’ Z1", "7x3’ Z4 r=2’ Z1"], descarga: "3x3’ Z4 r=2’ Z1" },
      pide,
      "carrera",
      "Z4",
    ).violaciones.join(" | ");
    expect(t).toMatch(/el paso 2 «6x3’15” Z4 r=2’ Z1» no va en minutos enteros/);
    expect(t).toMatch(/el paso 2 no es \+1 repetición/);
  });
});

describe("verificarEscalera: avisa de lo que no cumple su regla", () => {
  const pide = peldanosDelBloque(semanasDelBloque(4, "3+1"));

  it("el descanso no es palanca", () => {
    const t = verificarEscalera(
      { base: "4x5' PZ4 r=2' PZ2", siguientes: ["4x5' PZ4 r=1' PZ2", "5x5' PZ4 r=1' PZ2"], descarga: "2x5' PZ4 r=2' PZ2" },
      pide,
      "ciclismo",
      "Z4",
    ).violaciones.join(" | ");
    expect(t).toMatch(/el paso 2 no es \+1 repetición/);
  });

  it("la descarga fuera de la banda del 40-60 % del pico", () => {
    const t = verificarEscalera(
      { base: "3x5' PZ4 r=2' PZ2", siguientes: ["4x5' PZ4 r=2' PZ2", "5x5' PZ4 r=2' PZ2"], descarga: "1x5' PZ4 r=2' PZ2" },
      pide,
      "ciclismo",
      "Z4",
    ).violaciones.join(" | ");
    expect(t).toMatch(/la descarga deja el 20 %/);
  });

  it("menos pasos de los que pide el bloque solo valen en una meseta de verdad", () => {
    const corta = verificarEscalera({ base: "3x5' PZ4 r=2' PZ2", siguientes: ["4x5' PZ4 r=2' PZ2"], descarga: "2x5' PZ4 r=2' PZ2" }, pide, "ciclismo", "Z4");
    expect(corta.violaciones.join(" | ")).toMatch(/trae 2 pasos de carga y el bloque pide 3/);
  });
});

describe("descargaDesde", () => {
  it("5x5’ → 2x5’ o 3x5’ (la misma sesión, enteros, en la banda)", () => {
    expect(descargaDesde("5x5' PZ4 r=2' PZ2", ["5x5' PZ4 r=2' PZ2"], "ciclismo", "Z4")).toMatch(/^[23]x5' PZ4 r=2' PZ2$/);
  });
});
