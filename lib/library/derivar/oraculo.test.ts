/**
 * EL ORÁCULO sobre sus pasos reales (P1 de docs/specs/rejilla-derivada/propuesta.md).
 *
 * El fixture (`oraculo-fixture.ts`) es el SELECT del 2026-10-15 de las nueve
 * celdas medidas. Para regenerarlo, en el editor SQL del proyecto:
 *
 *   select json_agg(r order by r.d, r.z, r.o, r.n, r.vi nulls last, r.id) from (
 *     select d.code d, z.code z, o.code o, l.n n, b.id bid, b.zone_volume_meters zvm,
 *            b.zone_volume_seconds zvs, w.id, w.variation_index vi, w.source src, w.description t
 *     from workouts w join workout_blocks b on b.id = w.block_id
 *     join disciplines d on d.id = b.discipline_id join zones z on z.id = b.zone_id
 *     join objectives o on o.id = b.objective_id join athlete_levels l on l.id = b.level_id
 *     where (d.code, z.code, o.code) in (… las nueve coordenadas …)) r
 */
import { describe, expect, it } from "vitest";

import { CELDAS_ORACULO, celdaDeFixture, celdaFija } from "./oraculo-fixture";
import { explicarTransicion, frecuenciasDeCelda, medirCelda } from "./oraculo";

/**
 * EL UMBRAL. La propuesta midió el 15-oct, con un clasificador, que un operador
 * explica 158 de los 197 pasos que cambian (80 %). Aquí se mide PRODUCIENDO el
 * texto: 161 de 197 (81,7 %). Si un cambio en los operadores lo baja de aquí,
 * algo se ha roto. Es un parámetro de la vara, no de su doctrina.
 */
const UMBRAL_DEL_ORACULO = 0.8;

describe("el oráculo sobre sus 311 pasos N(k+1) → N(k)", () => {
  const medidas = CELDAS_ORACULO.map((c) => ({ c, m: medirCelda(celdaDeFixture(c)) }));
  const total = medidas.reduce((a, { m }) => a + m.total, 0);
  const iguales = medidas.reduce((a, { m }) => a + m.iguales, 0);
  const cambian = medidas.reduce((a, { m }) => a + m.cambian, 0);
  const explicadas = medidas.reduce((a, { m }) => a + m.explicadas, 0);

  it("son los mismos 311 pasos y 114 mesetas que midió la propuesta", () => {
    expect(total).toBe(311);
    expect(iguales).toBe(114);
    expect(cambian).toBe(197);
  });

  it(`UN operador explica al menos el ${UMBRAL_DEL_ORACULO * 100} % de los que cambian`, () => {
    // La tabla por celda, para el informe (sale en la salida del test).
    for (const { c, m } of medidas) {
      const pct = m.cambian ? Math.round((100 * m.explicadas) / m.cambian) : null;
      console.log(
        `${c.disciplina}·${c.zona}·${c.objetivo}`.padEnd(40),
        `pasos ${String(m.total).padStart(3)} · iguales ${String(m.iguales).padStart(3)} · cambian ${String(m.cambian).padStart(3)} · un operador ${String(m.explicadas).padStart(3)}${pct === null ? "" : ` (${pct} %)`}`,
        JSON.stringify(m.porMecanica),
      );
    }
    console.log(`TOTAL ${explicadas}/${cambian} = ${((100 * explicadas) / cambian).toFixed(1)} %`);
    expect(explicadas / cambian).toBeGreaterThanOrEqual(UMBRAL_DEL_ORACULO);
  });

  it("al bajar, él NUNCA mueve la R= ni la r= en metros: ningún paso explicado las toca", () => {
    for (const { m } of medidas) {
      for (const t of m.transiciones) {
        if (t.explicacion.tipo !== "operador") continue;
        const fijas = (x: string) => (x.match(/[rR][’']?\s*[=:]\s*\d+\s*Z1/g) ?? []).join("|");
        expect(fijas(t.desde), `${t.desde} → ${t.hacia}`).toBe(fijas(t.hacia));
      }
    }
  });
});

describe("explicarTransicion — sus pasos, uno a uno", () => {
  it("(b) en carrera·Z4 #8 N10→N9: 2x25’ → 2x23’", () => {
    expect(explicarTransicion("2x25’ Z4 r=5’ Z1", "2x23’ Z4 r=5’ Z1", "carrera", "Z4")).toMatchObject({
      tipo: "operador",
      operador: "bajarDosis",
    });
  });

  it("(a) en natación·Z6·habilidad #1 N10→N9: 8x50 → 7x50", () => {
    expect(
      explicarTransicion(
        "3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1",
        "3x(200Z6 r=100Z1 + 7x50 Z6 C/1’ )R=200Z1",
        "natacion",
        "Z6",
      ),
    ).toMatchObject({ tipo: "operador", operador: "quitarRep", pieza: 1 });
  });

  it("(b) + SU salida de esa pieza es UN operador: 4x100 C/1’45 → 4x75 C/1’30", () => {
    expect(
      explicarTransicion(
        "3x(200Z6 r=100Z1 + 4x100Z6 C/1’45)R=200Z1",
        "3x(200Z6 r=100Z1 + 4x75Z6 C/1’30)R=200Z1",
        "natacion",
        "Z6",
      ),
    ).toMatchObject({ tipo: "operador", operador: "bajarDosis" });
  });

  it("su N5→N4 de carrera·Z4 (3x6’ r=3’ → 2x8’ r=5’) son DOS cosas, no una", () => {
    const e = explicarTransicion("3x6’Z4 r=3’Z1", "2x8’ Z4 r=5’ Z1", "carrera", "Z4");
    expect(e.tipo).toBe("varios"); // diagonal + r= a la vez
  });

  it("su meseta es «igual», aunque cambie un espacio", () => {
    expect(explicarTransicion("6x4’Z4 r=2’Z1", "6x4’Z4  r=2’Z1", "carrera", "Z4")).toEqual({ tipo: "igual" });
  });
});

describe("frecuenciasDeCelda — el criterio (2) de «cuál va en la casilla»", () => {
  it("en carrera·Z4·progresión manda la (b)", () => {
    expect(frecuenciasDeCelda(medirCelda(celdaFija("carrera", "Z4", "desarrollo_progresion")))[0]).toBe("b");
  });
  it("en natación·Z6·mantenimiento manda la (a)", () => {
    expect(frecuenciasDeCelda(medirCelda(celdaFija("natacion", "Z6", "mantenimiento")))[0]).toBe("a");
  });
});
