/**
 * LAS TABLAS DEL §4, CASILLA A CASILLA (docs/specs/rejilla-derivada/propuesta.md).
 *
 * Calculadas a mano en la propuesta antes de escribir una línea; aquí las
 * produce el motor sobre sus peldaños reales (fixture del SELECT del 15-oct).
 * Cada `it` es una casilla. Los rechazos y el orden se prueban en las casillas
 * que los necesitan: si alguien quita la ley `<30`, el n = 1, la prioridad (1)
 * o pone una salida proporcional, cae una casilla del §4.
 *
 * Desde el 21-dic la −vol y la +vol de la REJILLA salen del generador nuevo
 * (`derivar/variantes.ts`, sus diez casillas en `variantes-10-casillas.test.ts`).
 * Las tablas del §4 de volumen describen el motor que sigue vivo en la cadena
 * de los diez niveles, así que se piden como las pide ella (`cadena: true`,
 * `derivarNivelEnCadena`). La densidad no cambia con eso.
 */
import { describe, expect, it } from "vitest";

import { CELDAS_ORACULO, celdaFija } from "./derivar/oraculo-fixture";
import { leerSesion } from "@/lib/workouts/sesion-leida";
import {
  contextoDeCelda,
  derivarNivel,
  derivarPeldano,
  type Columna,
  type FilaDerivada,
  type OpcionesDeDerivacion,
} from "./derivar-nivel";
import { peldanosDelNivel, type CeldaDerivable } from "./derivar/celda";
import { validarVariante } from "./derivar/variantes";

/** `derivarNivel`, pero con la −vol y la +vol del motor de la cadena (`cadena: true`). */
function derivarNivelEnCadena(celda: CeldaDerivable, nivel: number, opciones: OpcionesDeDerivacion = {}): FilaDerivada[] {
  const ctx = contextoDeCelda(celda, opciones);
  return peldanosDelNivel(celda, nivel).map((p) => ({
    workout_id: p.workout_id,
    variation_index: p.variation_index,
    texto: p.texto,
    procedencia: derivarNivel(celda, nivel, opciones, ctx).find((f) => f.workout_id === p.workout_id)!.procedencia,
    derivadas: derivarPeldano(ctx, {
      texto: p.texto,
      nivel,
      variation_index: p.variation_index,
      workout_id: p.workout_id,
      cadena: true,
    }),
  }));
}

const carrera = celdaFija("carrera", "Z4", "desarrollo_progresion");
const nado = celdaFija("natacion", "Z6", "desarrollo_habilidad");
const bici = celdaFija("ciclismo", "Z6", "desarrollo_habilidad");

const filasCarrera = derivarNivelEnCadena(carrera, 10);
const filasNado = derivarNivelEnCadena(nado, 10);
const filasBici = derivarNivelEnCadena(bici, 7);

function casilla(filas: FilaDerivada[], vi: number, col: Columna) {
  const f = filas.find((x) => x.variation_index === vi)!;
  const d = f.derivadas[col][0];
  if (!d) return null;
  return { texto: d.texto, marca: d.coincide_con ? `N${d.coincide_con.nivel}·#${d.coincide_con.variation_index}` : "nueva" };
}

describe("carrera · Z4 · desarrollo_progresion · N10 (§4)", () => {
  it("las filas son SUS peldaños en SU orden", () => {
    expect(filasCarrera.map((f) => f.variation_index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(filasCarrera.every((f) => f.procedencia === "suyo")).toBe(true);
  });

  const tabla: Array<[number, Columna, string, string]> = [
    // El descanso va al compás de la pieza (decisión del 17-oct): la relación
    // trabajo:descanso que él escribió se mantiene, así que donde sus escaleras
    // dejaban la `r=` fija ahora sale proporcional y la casilla es «nueva».
    [1, "menos_vol", "6x3’30Z4 r=1’45Z1", "nueva"],
    [1, "menos_dens", "6x4’Z4 r=2’30Z1", "nueva"],
    [1, "mas_dens", "6x4’Z4 r=1’30Z1", "nueva"],
    [1, "mas_vol", "6x5’Z4 r=2’30Z1", "nueva"],
    [3, "menos_vol", "4x6’Z4 r=1’45Z1", "nueva"],
    [3, "menos_dens", "4x7’Z4 r=2’30Z1", "nueva"],
    [3, "mas_dens", "4x7’Z4 r=1’30Z1", "nueva"],
    [3, "mas_vol", "4x8’Z4 r=2’30Z1", "nueva"],
    [8, "menos_vol", "2x23’ Z4 r=4’30 Z1", "nueva"],
    [8, "menos_dens", "2x25’ Z4 r=6’15 Z1", "nueva"],
    [8, "mas_dens", "2x25’ Z4 r=3’45 Z1", "nueva"],
    [8, "mas_vol", "2x30’ Z4 r=6’ Z1", "nueva"],
    // La densidad, con el generador nuevo (su decisión del 20-dic): mismo
    // volumen y el descanso ×1,25 / ×0,75; la diagonal vieja ya no entra.
  ];
  for (const [vi, col, texto, marca] of tabla) {
    it(`#${vi} ${col}: ${texto} (${marca})`, () => {
      expect(casilla(filasCarrera, vi, col)).toEqual({ texto, marca });
    });
  }

  it("#3 +dens: primero el descanso (`r=2’ → 1’30`); juntar `4x7’` iría a `3x10’`… solo si cuadra el volumen", () => {
    const f = filasCarrera.find((x) => x.variation_index === 3)!;
    expect(f.derivadas.mas_dens[0]!.operador).toBe("menosRecup");
    for (const d of [...f.derivadas.mas_dens, ...f.derivadas.menos_dens]) expect(d.texto).toMatch(/^4x7’|^2x14’|^8x3’30/);
  });

  it("#8 −vol no es `1x25’ r=5’` (n = 1 con recuperación, −50 %)", () => {
    const f = filasCarrera.find((x) => x.variation_index === 8)!;
    expect(f.derivadas.menos_vol.map((d) => d.texto)).not.toContain("1x25’ Z4 r=5’ Z1");
  });

  it("#8 +dens: juntar llegaría a n = 1 y no entra; manda menosRecup", () => {
    const f = filasCarrera.find((x) => x.variation_index === 8)!;
    expect(f.derivadas.mas_dens.map((d) => d.texto)).not.toContain("1x50’ Z4 r=5’ Z1");
    expect(f.derivadas.mas_dens[0]!.operador).toBe("menosRecup");
  });
});

describe("natación · Z6 · desarrollo_habilidad · N10 (§4)", () => {
  const tabla: Array<[number, Columna, string | null, string | null]> = [
    [1, "menos_vol", "3x(200Z6 r=100Z1 + 7x50 Z6 C/1’ )R=200Z1", "N9·#1"],
    [1, "menos_dens", "3x(200Z6 r=100Z1 + 8x50 Z6 C/1’15 )R=200Z1", "nueva"],
    [1, "mas_dens", null, null],
    [1, "mas_vol", "3x(250Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1", "nueva"],
    [2, "menos_vol", "3x(200Z6 r=100Z1 + 4x75Z6 C/1’30)R=200Z1", "N9·#2"],
    [2, "menos_dens", "3x(200Z6 r=100Z1 + 4x100Z6 C/2’)R=200Z1", "nueva"],
    [2, "mas_dens", null, null],
    [2, "mas_vol", "3x(200Z6 r=100Z1 + 5x100Z6 C/1’45)R=200Z1", "nueva"],
  ];
  for (const [vi, col, texto, marca] of tabla) {
    it(`#${vi} ${col}: ${texto ?? "en blanco"}${marca ? ` (${marca})` : ""}`, () => {
      expect(casilla(filasNado, vi, col)).toEqual(texto === null ? null : { texto, marca });
    });
  }

  it("#1 +vol: ponerRep daría 3 × (1 + 9) = 30 repeticiones — la ley <30 lo rechaza", () => {
    const f = filasNado.find((x) => x.variation_index === 1)!;
    expect(f.derivadas.mas_vol.map((d) => d.texto)).not.toContain("3x(200Z6 r=100Z1 + 9x50 Z6 C/1’ )R=200Z1");
  });

  it("#2 −vol: la salida del 75 es SU `C/1’30`, nunca la proporcional (`1’19\"`/`1’20`)", () => {
    expect(casilla(filasNado, 2, "menos_vol")!.texto).toContain("C/1’30");
  });

  it("`r=100Z1` y `R=200Z1` intactos en TODAS las derivadas del nivel", () => {
    for (const f of filasNado) {
      if (!f.texto.includes("R=200Z1") || !f.texto.includes("r=100Z1")) continue;
      for (const col of ["menos_vol", "menos_dens", "mas_dens", "mas_vol"] as const) {
        for (const d of f.derivadas[col]) {
          expect(d.texto, d.texto).toContain("r=100Z1");
          expect(d.texto, d.texto).toContain("R=200Z1");
        }
      }
    }
  });
});

describe("ciclismo · Z6 · desarrollo_habilidad · N7 #5 — la pirámide (§4, con P3)", () => {
  it("−vol `bajarTodas`: cada pieza a su valor de columna; `1’all out` en su suelo se queda", () => {
    expect(casilla(filasBici, 5, "menos_vol")).toEqual({
      texto: "8’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 2’PZ6/bajada; 1’all out",
      marca: "nueva",
    });
  });

  it("+vol `subirTodas` = su N10·#5; `10’PZ4` en su techo se queda", () => {
    expect(casilla(filasBici, 5, "mas_vol")).toEqual({
      texto: "10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 6’PZ5/bajada; 4’PZ6/bajada; 2’all out",
      marca: "N10·#5",
    });
  });

  it("densidad vacía: descansos abiertos", () => {
    expect(casilla(filasBici, 5, "menos_dens")).toBeNull();
    expect(casilla(filasBici, 5, "mas_dens")).toBeNull();
  });

  it("§8.1 es un parámetro: «la más larga» toca una sola pieza", () => {
    const filas = derivarNivelEnCadena(bici, 7, { escalera: "la_mas_larga" });
    const d = filas.find((x) => x.variation_index === 5)!.derivadas.menos_vol[0]!;
    expect(d.operador).toBe("bajarDosis");
    expect(d.texto.startsWith("8’PZ4/bajada; 7’ prog")).toBe(true);
  });
});

describe("derivarPeldano sobre un texto que no está guardado (lo que encadena P8)", () => {
  it("deriva igual y no pinta coincidencias falsas", () => {
    const ctx = contextoDeCelda(carrera);
    const d = derivarPeldano(ctx, { texto: "6x4’Z4 r=2’Z1", nivel: 10, variation_index: null, workout_id: null });
    expect(d.menos_vol.length).toBeGreaterThan(0);
    expect(d.menos_vol.every((x) => x.de_workout_id === null)).toBe(true);
  });
});

describe("las salidas que se derivan son salidas que se creen (su «C/35’» del 16-oct)", () => {
  it("su «2x25Z6 C/35’» (35 MINUTOS para un 25, casi seguro 35\") no entra en su tabla de salidas", () => {
    const celda = celdaFija("natacion", "Z6", "mantenimiento");
    const ctx = contextoDeCelda(celda);
    expect(ctx.tabla.deLaPieza(25, "Z6")).not.toContain(2100);
    expect(ctx.tabla.deLaPieza(25, "Z6").every((s) => s < 60)).toBe(true);
  });

  it("la −dens de «6x25Z6 C/45\"» ya no es «6x25Z6 C/35’»", () => {
    const celda = celdaFija("natacion", "Z6", "mantenimiento");
    const f = derivarNivel(celda, 2).find((x) => x.texto === '6x25Z6 C/45"')!;
    expect(f.derivadas.menos_dens.map((d) => d.texto)).not.toContain("6x25Z6 C/35’");
  });

  it("el motor rechaza una salida imposible aunque se la pidan (35 min para 25 m)", () => {
    const celda = celdaFija("natacion", "Z6", "mantenimiento");
    const ctx = contextoDeCelda(celda, { ritmoDeSalida: { min: 40, max: 360 } });
    // Un peldaño suyo con la salida mal leída: ninguna derivada la conserva.
    const d = derivarPeldano(ctx, { texto: "3x25Z6 C/35’", nivel: 2, variation_index: null, workout_id: null });
    for (const col of ["menos_vol", "menos_dens", "mas_dens", "mas_vol"] as const) {
      for (const x of d[col]) expect(x.texto, `${col} ${x.texto}`).not.toMatch(/C\/3\d’/);
    }
  });

  it("barrido de las 9 celdas: ninguna derivada lleva una salida ≥ 10 minutos en una pieza ≤ 400 m", { timeout: 120_000 }, () => {
    const malas: string[] = [];
    for (const c of CELDAS_ORACULO) {
      const celda = celdaFija(c.disciplina, c.zona, c.objetivo);
      const ctx = contextoDeCelda(celda);
      for (let n = 1; n <= 10; n++) {
        for (const f of derivarNivel(celda, n, {}, ctx)) {
          for (const col of ["menos_vol", "menos_dens", "mas_dens", "mas_vol"] as const) {
            for (const d of f.derivadas[col]) {
              const s = leerSesion(d.texto, celda.disciplina, { zonaDeCelda: celda.zona });
              for (const pz of s?.piezas ?? []) {
                if (pz.unidad === "m" && pz.valor <= 400 && pz.salidaValor != null && pz.salidaValor >= 600) {
                  malas.push(`${c.zona}·${c.objetivo} N${n} ${col}: ${d.texto}`);
                }
              }
            }
          }
        }
      }
    }
    expect(malas).toEqual([]);
  });
});

describe("la dosis nueva va en SU grano para piezas de esa magnitud (16-oct)", () => {
  it("carrera·Z4·progresión N10 #10 «55’Z4»: la +vol es 60’ (sus continuos largos van de 5’ en 5’), no 61’", () => {
    const celda = celdaFija("carrera", "Z4", "desarrollo_progresion");
    const f = derivarNivelEnCadena(celda, 10).find((x) => x.variation_index === 10)!;
    expect(f.texto).toBe("55’Z4");
    expect(f.derivadas.mas_vol.map((d) => d.texto)).toEqual(["60’Z4"]);
  });

  it("natación: sus continuos de 1500·2000·2500 m van de 500 en 500 — la +vol de 2500 es 3000, no 2750", () => {
    const celda = {
      disciplina: "natacion" as const,
      zona: "Z2",
      objetivo: "desarrollo_generico",
      niveles: [],
      peldanos: [
        { workout_id: 1, nivel: 8, variation_index: 1, texto: "1500m continuo Z2", source: "coach_authored" },
        { workout_id: 2, nivel: 9, variation_index: 1, texto: "2000m continuo Z2", source: "coach_authored" },
        { workout_id: 3, nivel: 10, variation_index: 1, texto: "2500m continuo Z2", source: "coach_authored" },
      ],
    };
    expect(derivarNivelEnCadena(celda, 10)[0]!.derivadas.mas_vol.map((d) => d.texto)).toEqual(["3000m continuo Z2"]);
    // En la rejilla (generador nuevo) 3000 sería +20 %: pasa del 15 % y no se ofrece.
    expect(derivarNivel(celda, 10)[0]!.derivadas.mas_vol).toEqual([]);
  });

  it("la rejilla: la +vol de «55’Z4» también es 60’ con el generador nuevo (+9 %, en su grano)", () => {
    const celda = celdaFija("carrera", "Z4", "desarrollo_progresion");
    const f = derivarNivel(celda, 10).find((x) => x.variation_index === 10)!;
    expect(f.derivadas.mas_vol.map((d) => d.texto)).toEqual(["60’Z4"]);
  });
});

describe("la rejilla: −vol y +vol del generador nuevo (21-dic)", () => {
  it("toda −vol y +vol de las tres celdas del §4 cumple su columna (±5–15 %, densidad ±12 %, misma zona)", () => {
    for (const [celda, nivel] of [[carrera, 10], [nado, 10], [bici, 7]] as const) {
      for (const f of derivarNivel(celda, nivel)) {
        for (const col of ["menos_vol", "mas_vol"] as const) {
          for (const d of f.derivadas[col]) {
            const c = validarVariante(f.texto, d.texto, col, celda.disciplina, celda.zona);
            expect(c.ok, `${f.texto} → ${d.texto}: ${c.motivos.join("; ")}`).toBe(true);
          }
        }
      }
    }
  });

  it("carrera #8 «2x25’ Z4 r=5’ Z1»: cambia la duración y el descanso en proporción", () => {
    const f = derivarNivel(carrera, 10).find((x) => x.variation_index === 8)!;
    expect(f.derivadas.menos_vol[0]?.texto).toBe("2x22’ Z4 r=4’30 Z1");
    expect(f.derivadas.mas_vol[0]?.texto).toBe("2x28’ Z4 r=5’30 Z1");
  });
});
